"""Generate catalog & gallery pages from the completed audit. No Drive writes."""
from collections import Counter, defaultdict
from pathlib import Path
import colorsys, csv, hashlib, json, math, re, sys
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'codex-tools/model-assets'
CONFIG = ROOT/'config'
CACHE = ROOT/'node_modules/.cache/model-audit/v2'
SCENES = CONFIG/'sceneEnvironmentPresets'
CATEGORIES = dict(floor='地板与地面',part='建筑零件',prop='物体与道具',building='完整建筑',furniture='家具',
                  device='电器与设备',light='灯具',nature='植被与自然',vehicle='交通工具',decor='装饰物',
                  character='角色与生物',unknown='待识别',issue='资源检查')
def load(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def write(p, value, compact=False):
    text=json.dumps(value,ensure_ascii=False,indent=None if compact else 2,separators=(',',':') if compact else None)+'\n'
    if not p.exists() or p.read_text(encoding='utf8')!=text:
        p.write_text(text,encoding='utf8')

rules={}
for line in (DATA/'asset-rules.txt').read_text(encoding='utf8').splitlines():
    if not line or line.startswith('#'): continue
    group,label,*words=line.split()
    for word in words: rules.setdefault(word,(len(rules),group,label))

special=dict(pair.split('=') for pair in """
chair=椅子 chairs=椅子 stool=凳子 bench=长凳 armchair=扶手椅 desk=书桌 nightstand=床头柜 bookcase=书柜 bookshelf=书架
drawer=抽屉 locker=储物柜 wardrobe=衣柜 bed=床 mattress=床垫 sofa=沙发 table=桌子
book=书籍 books=书籍 paper=纸张 magazine=杂志 newspaper=报纸 folder=文件夹
bottle=瓶子 bottles=瓶子 can=罐装饮料 cans=罐装饮料 cup=杯子 mug=马克杯 plate=餐盘 bowl=碗 pot=锅具
crate=板条箱 barrel=桶 box=箱子 boxes=箱子 bin=垃圾桶 trash=垃圾 pallet=托盘
car=汽车 truck=卡车 bus=公交车 boat=船 bicycle=自行车 wheel=车轮
fridge=冰箱 radio=收音机 oven=烤箱 monitor=显示器 computer=电脑 washing=洗衣机
phone=电话 keyboard=键盘 cable=线缆 fan=风扇 tv=电视机 toilet=坐便器
stairs=楼梯 ladder=梯子 ramp=坡道 railings=栏杆 fence=围栏 gate=大门 ceiling=天花板 roof=屋顶
door=门 window=窗户 beam=横梁 pillar=柱子 column=柱子 vent=通风口 pipe=管道
house=房屋 building=建筑外壳 tower=塔楼 cabin=木屋 warehouse=仓库
sign=标牌 poster=海报 clock=时钟 painting=装饰画 vase=花瓶
tree=树木 bush=灌木 leaf=树叶 grass=草丛 flower=花卉 rock=岩石
""".split())

def recognize(path,info):
    stem=Path(path).stem
    stem=re.sub(r'_[0-9a-fA-F]{8,}$','',stem)
    words=re.sub(r'([a-z])([A-Z])',r'\1 \2',stem)
    words=re.sub(r'([A-Z])([A-Z][a-z])',r'\1 \2',words)
    tokens=re.findall('[a-z]+',words.lower())
    size=info.get('size',[0,0,0])
    x,y,z=size
    flat=y<max(x,z)*.22
    # Compound names take precedence over words like floor, wall, dog or house.
    phrase=''.join(tokens)
    if 'inflatable' in tokens or 'balloondog' in phrase: return 'prop','充气玩具'
    if 'mushrooms' in path.lower(): return 'nature','蘑菇'
    if 'birdofparadise' in phrase or 'cactus' in tokens: return 'nature','观赏植物'
    if 'hotdog' in phrase or 'friedchicken' in phrase or 'chicken' in tokens and 'food' in path.lower(): return 'prop','食品'
    if 'skullbook' in phrase: return 'prop','书籍'
    if 'keyskeleton' in phrase: return 'prop','钥匙'
    if 'crowbar' in phrase or 'bat' in tokens or 'proppickup' in phrase: return 'unknown','待识别'
    if 'crane' in tokens: return 'device','起重设备'
    if 'tower' in tokens and set(tokens).intersection({'base','top','mid','edge'}): return 'part','塔楼构件'
    if 'busstop' in phrase: return 'prop','公交站设施'
    if 'exercisebike' in phrase: return 'device','健身器材'
    if 'handtruck' in phrase: return 'prop','手推车'
    if 'wirefence' in phrase: return 'part','铁丝围栏'
    if 'trafficlight' in phrase: return 'device','交通信号灯'
    if 'wall' in tokens and set(tokens).intersection({'clock','lamp','light','cabinet','sign','shelf','poster'}):
        tokens.remove('wall')
    if 'floor' in tokens and 'lamp' in tokens: return 'light','落地灯'
    if 'desk' in tokens and 'lamp' in tokens: return 'light','台灯'
    if 'table' in tokens and 'lamp' in tokens: return 'light','台灯'
    if 'roof' in tokens and 'tile' in tokens: return 'part','屋瓦'
    if 'floor' in tokens and 'debris' in tokens: return 'prop','地面碎屑'
    if 'floor' in tokens and 'carpet' in tokens: return 'floor','地毯'
    if 'floor' in tokens and 'wood' in tokens and flat: return 'floor','木地板'
    if 'floor' in tokens and 'stone' in tokens and flat: return 'floor','石质地板'
    if 'floor' in tokens and 'tile' in tokens and flat: return 'floor','地砖'
    if 'wall' in tokens and 'corner' in tokens: return 'part','转角墙'
    if 'road' in tokens and 'corner' in tokens and flat: return 'floor','道路转角'
    if 'wall' in tokens and 'brick' in tokens: return 'part','砖墙'
    if 'window' in tokens and 'frame' in tokens: return 'part','窗框'
    if 'door' in tokens and 'frame' in tokens: return 'part','门框'
    matched=[rules[w] for w in tokens if w in rules]
    if 'wall' in tokens and ('window' in tokens or 'door' in tokens): return 'part','门窗墙'
    if matched:
        _,group,label=min(matched)
        if group=='floor' and not flat: return 'unknown','待识别'
        if group=='part' and label=='井盖' and flat: return 'floor','井盖'
        if group=='part' and label=='墙体' and flat and 'floor' in tokens: return 'floor','地板'
        if group=='building' and any(t in tokens for t in ('part','parts','corner','module','set','kit')): return 'part','建筑构件'
        if group=='building' and flat: return 'unknown','待识别'
        for word,kind in special.items():
            if word in tokens and rules.get(word, (None,None))[1]==group:
                label=kind
                break
        return group,label
    return 'unknown','待识别'

def recommend(name, size):
    if name in ('地板','地砖','木地板','石质地板','榻榻米','地面','人行道') and size[1] < max(size)*.25:
        return '普通阵列，贴图可无缝衔接时可试 UV 平铺' if size[1]<max(size)*.02 else '普通阵列'
    if name=='地毯' and size[1] < max(size)*.1: return '矩形带边框时可试单模型九宫格'
    if name in ('墙壁','墙体','砖墙') and size[0]>size[2]*2: return '三段式墙壁'
    if name in ('围栏','栅栏与围挡'): return '单轴阵列'
    return ''

def appearance(info):
    # Measure the dominant visible color across all four views, omitting the backdrop.
    with Image.open(CACHE/info['preview']) as im:
        samples=im.resize((192,48),Image.Resampling.NEAREST).getcolors(192*48)
    colors=Counter()
    for count,(r,g,b) in samples:
        if (r,g,b)==(53,63,76): continue
        h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255)
        if v<.13: tone='黑'
        elif s<.18: tone='白' if v>.86 else '浅灰' if v>.6 else '深灰' if v<.36 else '灰'
        elif .028<h<.145 and v<.74: tone='棕'
        else: tone=('红','橙','黄','黄绿','绿','绿','青','蓝','蓝','紫','紫','粉')[round(h*12)%12]
        colors[tone]+=count
    if not colors: return ''
    return '、'.join(c+'色' for c,n in colors.most_common(2) if n>=sum(colors.values())*.2)

def make_description(name,info):
    x,y,z=info['size']
    wide=max(x,z)
    form='扁平' if y<wide*.08 else '低矮' if y<wide*.45 else '高窄' if y>wide*1.6 else '立体'
    ratio='沿 X 轴延伸' if x>2*z else '沿 Z 轴延伸' if z>2*x else '平面占地接近方形' if abs(x-z)<wide*.2 else '平面占地呈长方形'
    color=appearance(info)
    prefix=f'预览以{color}为主，' if color else ''
    return f'{name}，{prefix}外形{form}，{ratio}。'

def build():
    with (DATA/'model-catalog.csv').open(encoding='utf-8-sig') as f:
        raw={r[8]:r for r in list(csv.reader(f))[1:]}
    scanned={m['path']:m for m in (json.loads(line) for line in (CACHE/'audit.jsonl').read_text(encoding='utf8').splitlines())}
    if scanned.keys()!=raw.keys(): raise RuntimeError('Incomplete audit. Run scanModelAssets.py first.')
    reviewed=load(DATA/'visual-reviews.json')
    catalog={}
    nav=load(CONFIG/'sceneEnvironmentCatalog.json')
    showcase=next(f for f in nav['folders'] if f['id']=='showcase')
    labels={f['id']:f['name'] for f in showcase['children']}
    labels.update({'philip-erd':'Philip Erd','root':'本地模型'})
    buckets=defaultdict(list)
    for path,r in raw.items():
        info=scanned[path]
        seen=reviewed.get(path)
        if info['issues']: group,name='issue','资源检查'
        elif 'collider' in path.lower() or 'collision' in path.lower(): group,name='unknown','待识别'
        elif seen: group,name=seen['category'],seen['name']
        else: group,name=recognize(path,info)
        status='review' if group=='issue' else 'unknown' if group=='unknown' else 'visual' if seen else 'inferred'
        desc=seen['description'] if status=='visual' else make_description(name,info) if status=='inferred' else ''
        author=r[0].removeprefix('artist_') if r[0].startswith('artist_') else 'root'
        if not re.fullmatch(r'[a-z0-9-]+',author): raise ValueError(author)
        author_name=labels.get(author,author[0].upper()+author[1:])
        m=dict(author=author_name,category=CATEGORIES[group],name=name,status=status,description=desc,
               size=info.get('size'),faces=info.get('faces'),source=r[7])
        if info['issues']: m['issues']=info['issues']
        if r[3] and status not in ('unknown','review'): m['packTags']=r[3]
        if r[5]!='0': m['animationCount']=int(r[5])
        if status in ('visual','inferred'):
            hint='' if '椭圆' in desc else recommend(name,m['size'])
            if hint: m['layout']=hint
        catalog[path]=m
        if 'size' in info: buckets[author,group].append(path)
    print(Counter(m['status'] for m in catalog.values()),len(buckets),'author/category pairs')
    write(CACHE/'draft.json',catalog,True)
    if '--preview' in sys.argv: return
    index=load(SCENES/'index.json')
    lights=load(SCENES/'model-carpet-slice.json')['lights']
    groups={}
    previous=load(DATA/'gallery-files.json') if (DATA/'gallery-files.json').exists() else {}
    pages={}
    order=list(CATEGORIES)
    for author,group in sorted(buckets,key=lambda pair:(pair[0]=='root',pair[0],order.index(pair[1]))):
        title=CATEGORIES[group]
        paths=sorted(buckets[author,group],key=lambda p:(catalog[p]['name'],p))
        author_name=catalog[paths[0]]['author']
        folder=groups.setdefault(author,dict(id=author,name=author_name,children=[]))
        keys=[]
        chunks=[]
        weight=0
        for path in paths:
            cost=catalog[path]['faces']
            if not chunks or len(chunks[-1])>=48 or (weight+cost>180000 and chunks[-1]):
                chunks.append([])
                weight=0
            chunks[-1].append(path)
            weight+=cost
        for page,chunk in enumerate(chunks,1):
            key=f'asset-gallery-{author}-{group}-{page:03}'
            keys.append(key)
            models=[]
            columns=min(8,math.ceil(math.sqrt(len(chunk)*1.35)))
            rows=math.ceil(len(chunk)/columns)
            pitch=80 if group=='floor' else 42 if group=='part' else 55
            # Separate projected rows and compensate the glTF-to-Babylon X reflection.
            angle=math.radians(pitch)
            for i,path in enumerate(chunk):
                a=scanned[path]
                m=catalog[path]
                m['gallery']=key
                cx,cy,cz=a['center']
                sx,sy,sz=a['size']
                turn=sz>2*sx and group in ('part','furniture','device')
                if turn:
                    sx,sz=sz,sx
                    cx,cz=-cz,cx
                scale=2.65/max(sx,sy,sz,sy*math.cos(angle)+sz*math.sin(angle))
                px=((columns-1)/2-i%columns)*3.6
                pz=(i//columns-(rows-1)/2)*3.6/math.sin(angle)
                pos=[px+cx*scale,1.35-cy*scale,pz-cz*scale]
                models.append(dict(id='asset-'+hashlib.sha1(path.encode()).hexdigest()[:14],name=m['name']+' · '+Path(path).stem,
                                   **({'rotation':[0,math.pi/2,0]} if turn else {}),modelPath=path,position=[round(v,6) for v in pos],scaling=[float(f'{scale:.8g}')]*3))
            labels=list(dict.fromkeys(catalog[p]['name'] for p in chunk))
            caption=labels[0] if len(labels)==1 else labels[0]+'至'+labels[-1]
            view=dict(target=[0,1.35,0],yaw=0,pitch=pitch,orthographicSize=max(columns*1.58,rows*2.12,4))
            pages[key]=dict(presetKey=key,name=f'{author_name} · {title} {page:02} · {caption}（{len(chunk)}）',clearColor='#26323d',
                            lights=lights,objects=[],models=models,previewCamera=view)
        folder['children'].append(dict(id=group,name=title,presets=keys))
    # A regenerated page must never silently replace a hand-edited scene.
    for k in set(previous)|set(pages):
        p=SCENES/(k+'.json')
        if p.exists() and (k not in previous or hashlib.sha256(p.read_text(encoding='utf8').encode()).hexdigest()!=previous[k]):
            raise RuntimeError(f'Protected scene {k}. Preserve edits before rebuilding.')
    manifests={}
    for k,page in pages.items():
        p=SCENES/(k+'.json')
        write(p,page,True)
        index['presets'][k]=p.name
        manifests[k]=hashlib.sha256(p.read_text(encoding='utf8').encode()).hexdigest()
    for k in previous.keys()-pages.keys():
        index['presets'].pop(k,None)
        if k.startswith('asset-gallery-') and re.fullmatch(r'[a-z0-9-]+',k):
            (SCENES/(k+'.json')).unlink(missing_ok=True)
    nav['folders']=[f for f in nav['folders'] if f['id']!='by-use']
    nav['folders'].insert(next(i for i,g in enumerate(nav['folders']) if g['id']=='showcase'),dict(id='by-use',name='模型 · 作者与种类',children=list(groups.values())))
    write(SCENES/'index.json',index)
    write(CONFIG/'sceneEnvironmentCatalog.json',nav)
    write(DATA/'gallery-files.json',manifests)
    dst=CONFIG/'modelAssetMetadata'
    dst.mkdir(exist_ok=True)
    authors=defaultdict(dict)
    for path,m in catalog.items(): authors[raw[path][0] or 'root'][path]=m
    for author,items in authors.items():
        (dst/(author+'.json')).write_text('{\n'+',\n'.join(json.dumps(k,ensure_ascii=False)+':'+json.dumps(v,ensure_ascii=False,separators=(',',':')) for k,v in items.items())+'\n}\n',encoding='utf8')
    print(len(pages),'pages')

if __name__=='__main__': build()
