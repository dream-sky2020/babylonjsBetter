"""Local GLB audit + orthographic contact sheets. Requires numpy, scipy, Pillow, numba.
Run from the project root. Cache is per model and includes external image changes.
"""
import argparse, csv, hashlib, io, json, math, struct
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote
import numpy as np
from numba import njit
from PIL import Image, ImageDraw
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
CACHE = ROOT / 'node_modules/.cache/model-audit/v2'
SIZE = 96
VIEWS = [(32, 27), (0, 0), (90, 0), (0, 90)]

@njit(cache=True)
def draw_triangles(p, faces, uv, tex, output, depth):
    for f in faces:
        i,j,k = f
        x,y,z = p[i]
        ax,ay,az = p[j]-p[i]
        bx,by,bz = p[k]-p[i]
        det = ax*by-ay*bx
        if abs(det)<1e-8:
            continue
        nx,ny = ay*bz-az*by, az*bx-ax*bz
        light = .62+.42*abs((nx*.32-ny*.65+det*.65)/math.sqrt(nx*nx+ny*ny+det*det))
        for r in range(max(0,math.ceil(min(y,y+ay,y+by))), min(output.shape[0],math.floor(max(y,y+ay,y+by))+1)):
            for c in range(max(0,math.ceil(min(x,x+ax,x+bx))),min(output.shape[1],math.floor(max(x,x+ax,x+bx))+1)):
                a = ((c-x)*by-(r-y)*bx)/det
                b = ((r-y)*ax-(c-x)*ay)/det
                if a<0 or b<0 or a+b>1: continue
                d = z+a*az+b*bz
                if d<=depth[r,c]: continue
                u = (1-a-b)*uv[i,0]+a*uv[j,0]+b*uv[k,0]
                v = (1-a-b)*uv[i,1]+a*uv[j,1]+b*uv[k,1]
                rgba = tex[math.floor(v*tex.shape[0])%tex.shape[0],math.floor(u*tex.shape[1])%tex.shape[1]]
                if rgba[3]<80: continue
                depth[r,c]=d
                for ch in range(3):
                    output[r,c,ch]=min(255,rgba[ch]*light)

@lru_cache(96)
def image_data(src):
    with Image.open(io.BytesIO(src) if isinstance(src,bytes) else src) as im:
        im.thumbnail((512,512))
        return np.array(im.convert('RGBA'))

def audit(path):
    raw=(PUBLIC/path).read_bytes()
    if raw[:4]!=b'glTF': raise ValueError('invalid GLB')
    end=20+struct.unpack_from('<I',raw,12)[0]
    data=json.loads(raw[20:end])
    binary=memoryview(raw)[end+8:]
    digest=hashlib.sha256(raw)
    sources=[]
    for im in data.get('images',[]):
        if 'uri' in im:
            uri=unquote(im['uri'])
            if uri.startswith('__shared_textures__/'):
                src=(PUBLIC/'resources/Model/SharedTextures'/uri.split('/',1)[1]).resolve()
            else:
                src=((PUBLIC/path).parent/uri).resolve()
            if not src.is_relative_to(PUBLIC): raise ValueError('external texture outside public')
            digest.update(str(src.stat().st_mtime_ns if src.is_file() else -1).encode())
        else: src=im['bufferView']
        sources.append(src)
    key=hashlib.sha1(path.encode()).hexdigest()
    out=CACHE/(key+'.png')
    meta=CACHE/(key+'.json')
    stamp=digest.hexdigest()
    if meta.exists() and out.exists():
        info=json.loads(meta.read_text(encoding='utf8'))
        if info['stamp']==stamp: return info
    def view(n):
        v=data['bufferViews'][n]
        a=v.get('byteOffset',0)
        return binary[a:a+v['byteLength']]
    def read(n):
        ac=data['accessors'][n]
        v=data['bufferViews'][ac['bufferView']]
        dt=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4',5122:'<i2',5120:'i1'}[ac['componentType']])
        width={'VEC3':3,'SCALAR':1,'VEC2':2}[ac['type']]
        arr=np.ndarray((ac['count'],width),dt,view(ac['bufferView']),ac.get('byteOffset',0),(v.get('byteStride',width*dt.itemsize),dt.itemsize))
        return arr/np.iinfo(dt).max if ac.get('normalized') else arr
    issues=set()
    textures=[]
    for src in sources:
        try: textures.append(image_data(bytes(view(src)) if isinstance(src,int) else src))
        except Exception:
            issues.add('贴图缺失或无法解码')
            textures.append(np.array([[[255,0,255,255]]],dtype=np.uint8))
    pieces=[]
    def visit(n,parent):
        node=data['nodes'][n]
        if 'matrix' in node: matrix=np.array(node['matrix']).reshape(4,4).T
        else:
            matrix=np.eye(4)
            matrix[:3,:3]=Rotation.from_quat(node.get('rotation',[0,0,0,1])).as_matrix()*node.get('scale',[1,1,1])
            matrix[:3,3]=node.get('translation',[0,0,0])
        world=parent@matrix
        for child in node.get('children',[]): visit(child,world)
        if 'mesh' not in node: return
        for prim in data['meshes'][node['mesh']]['primitives']:
            if prim.get('mode',4)!=4: raise ValueError('non-triangle mesh')
            attr=prim['attributes']
            xyz=read(attr['POSITION'])@world[:3,:3].T+world[:3,3]
            indices=read(prim['indices']) if 'indices' in prim else np.arange(len(xyz))
            faces=indices.reshape(-1,3).astype('int32')
            if faces.min()<0 or faces.max()>=len(xyz): raise ValueError('invalid index')
            mat=data['materials'][prim['material']] if 'material' in prim else {}
            pbr=mat.get('pbrMetallicRoughness',{})
            ref=pbr.get('baseColorTexture')
            uv=np.zeros((len(xyz),2))
            if ref:
                tex=textures[data['textures'][ref['index']]['source']]
                channel='TEXCOORD_'+str(ref.get('texCoord',0))
                if channel in attr: uv=read(attr[channel]).astype(float)
                else: issues.add('缺少贴图 UV')
            else:
                tex=np.array([[np.array(pbr.get('baseColorFactor',[.85,.85,.85,1]))*255]],dtype=np.uint8)
            pieces.append((xyz,faces,uv,tex))
    for n in data['scenes'][data.get('scene',0)]['nodes']: visit(n,np.eye(4))
    points=np.concatenate([p[0] for p in pieces])
    low=points.min(0)
    high=points.max(0)
    extent=high-low
    if not np.isfinite(extent).all() or extent.max()<1e-8: raise ValueError('empty bounds')
    canvas=Image.new('RGB',(SIZE*4,SIZE))
    visible=False
    for i,(yaw,pitch) in enumerate(VIEWS):
        basis=Rotation.from_euler('YX',[yaw,-pitch],degrees=True).as_matrix()
        basis[:,1]*=-1
        q=(points-(low+high)/2)@basis
        scale=(SIZE-8)/max(np.ptp(q[:,:2],axis=0).max(),extent.max()*.1)
        center=(q.min(0)+q.max(0))*.5
        pixels=np.full((SIZE,SIZE,3),[53,63,76],dtype=np.uint8)
        depth=np.full((SIZE,SIZE),-np.inf)
        offset=0
        for xyz,faces,uv,tex in pieces:
            draw_triangles((q[offset:offset+len(xyz)]-center)*scale+SIZE/2,faces,uv,tex,pixels,depth)
            offset+=len(xyz)
        visible |= bool(np.isfinite(depth).any())
        canvas.paste(Image.fromarray(pixels),(i*SIZE,0))
    if not visible: issues.add('预览无可见像素')
    info=dict(path=path,stamp=stamp,preview=out.name,size=extent.round(6).tolist(),center=((high+low)/2).round(6).tolist(),issues=sorted(issues),faces=sum(len(p[1]) for p in pieces))
    canvas.save(out,compress_level=1)
    meta.write_text(json.dumps(info,ensure_ascii=False),encoding='utf8')
    return info

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--match',default='')
    parser.add_argument('--limit',type=int)
    args=parser.parse_args()
    CACHE.mkdir(parents=True,exist_ok=True)
    with (ROOT/'codex-tools/model-assets/model-catalog.csv').open(encoding='utf-8-sig') as f:
        rows=[r[8] for r in list(csv.reader(f))[1:] if args.match.lower() in r[8].lower()][:args.limit]
    rows.sort(key=lambda p:(not any(s in p for s in ['/Alley/','/DungeonTiles/','/ApartmentKit/','/Furniture/']),p))
    if not rows: raise ValueError('No matching models')
    with (CACHE/('sample.jsonl' if args.match or args.limit else 'audit.jsonl')).open('w',encoding='utf8') as stream:
        for i,path in enumerate(rows):
            if i%100==0:
                sheet=Image.new('RGB',(1000,1100),'#19202b')
                draw=ImageDraw.Draw(sheet)
            try:
                info=audit(path)
                with Image.open(CACHE/info['preview']) as im:
                    sheet.paste(im.crop((0,0,SIZE,SIZE)),(i%10*100,i%100//10*110))
            except Exception as e:
                info=dict(path=path,issues=['预览解析失败'],error=str(e))
            stream.write(json.dumps(info,ensure_ascii=False)+'\n')
            draw.text((i%10*100+3,i%100//10*110+95),str(i),fill='white')
            if i%100==99 or i==len(rows)-1:
                stream.flush()
                sheet.save(CACHE/(('sample' if args.match or args.limit else 'sheet')+str(i//100)+'.jpg'),quality=90)
                print(i+1,flush=True)

if __name__=='__main__': main()
