from pathlib import Path
import json, zipfile, sys
base = Path(__file__).resolve().parents[1]
dest = base/'public'/'resources'/'SkillEffects'
src = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True,exist_ok=True)
packs = ['Effekseer01','NextSoft01','Pierre01','Pierre02','MAGICALxSPIRAL','Suzuki01','AndrewFM01','tktk01','tktk02','HATO01']
catalog = []
def write(path,data):
    assert path.resolve().is_relative_to(dest.resolve())
    path.parent.mkdir(parents=True,exist_ok=True)
    if not path.exists() or path.read_bytes()!=data: path.write_bytes(data)
def asset(pack,path,credit,license,url,**extra):
    catalog.append(dict(pack=pack,name=path.stem,path=path.relative_to(dest).as_posix(),
        type='sound' if path.suffix=='.ogg' else 'effect',credit=credit,license=license,url=url,**extra))
for name in packs:
    with zipfile.ZipFile(src/(name+'.zip'),metadata_encoding='cp932') as z:
        for n in z.namelist():
            if n.endswith('/'):continue
            path=dest/'CC0'/n
            write(path,z.read(n))
            if path.suffix in ['.efkproj','.efkefc']:
                asset(name,path.with_suffix('.efkefc'), 'Effekseer / '+name,'CC0',
                    'https://effekseer.github.io/en/contributes/'+name+'/index.html')
for key in ['sanctuary','inventor']:
    name='EVFX '+key.title()
    folder=dest/'DreamsCircle'/key
    with zipfile.ZipFile(src/(key+'.zip')) as z:
        animations=json.loads(z.read(next(n for n in z.namelist() if n.endswith('/data/Animations.json'))))
        for n in z.namelist():
            if n.endswith('_Sample_Edition_Manual.txt'):write(folder/Path(n).name,z.read(n))
            if n.endswith('/') or not n.startswith(('VFX/','SFX/')):continue
            path=folder/n
            write(path,z.read(n))
            if path.suffix not in ['.efkefc','.ogg']:continue
            extra={}
            if path.suffix=='.efkefc':
                a=next(a for a in animations if a and a.get('effectName')==path.stem)
                extra['sounds']=[dict(path=(folder/'SFX'/(t['se']['name']+'.ogg')).relative_to(dest).as_posix(),
                    frame=t['frame'],volume=t['se']['volume'],pitch=t['se']['pitch'],pan=t['se']['pan']) for t in a['soundTimings']]
                extra.update(scale=a['scale'],speed=a['speed'],x=a['offsetX'],y=-a['offsetY'])
            asset(name,path,name+' © Dreams Circle','署名 · 仅随作品分发','https://dreams-circle.itch.io/evfx-'+key,**extra)
with zipfile.ZipFile(src/'webgl.zip') as z:
    for n in ['effekseer.min.js','effekseer.wasm']:write(dest/'runtime'/n,z.read(n))
write(dest/'runtime/LICENSE', (src/'webgl-license.txt').read_bytes())
assert len(set(a['path'] for a in catalog))==len(catalog)
write(dest/'catalog.json',json.dumps(catalog,ensure_ascii=False,indent=2).encode())
print(len(catalog),'assets')

# Use the official offline converter only when its path is supplied explicitly.
if len(sys.argv)>2:
    import re, subprocess
    cli=Path(sys.argv[2]).resolve(strict=True)
    def convert(path):
        out=path.with_suffix('.efkefc')
        # Legacy exports contain project filenames in image fields and three
        # unavailable WAV references. Drop these links only in the compile input.
        clean=path.parent.name=='MAGICALxSPIRAL' and path.stem in {
            'A_Salamander2','A_Undine2','Gohlem11','Gohlem_Shield2','Salamander11','Undine1','Salamander3','Salamander4'}
        clean=clean or (path.parent.name=='NextSoft01' and path.stem in {'MagicFire1','MagicWater'})
        if not clean and out.exists() and out.stat().st_mtime >= path.stat().st_mtime:return
        source=path
        if clean:
            source=path.with_suffix('.compile.efkproj')
            data=re.sub(rb'<(ColorTexture|NormalTexture)>[^<]*\.efkproj</\1>',b'',path.read_bytes())
            data=re.sub(rb'<ColorTexture>Texture/\s*</ColorTexture>',b'',data)
            source.write_bytes(re.sub(rb'<Wave>Sound/effects_(35|36|79)\.wav</Wave>',b'',data))
        try:
            subprocess.run([str(cli),'-cui','-in',str(source),'-o',str(out)],cwd=cli.parent,
                check=True,timeout=40,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        finally:
            if clean: source.unlink()
        assert out.stat().st_size>0, str(out)
    for path in (dest/'CC0').rglob('*.efkproj'):
        convert(path)
    assert all((dest/a['path']).is_file() for a in catalog)
    from compileSkillPreviews import compile_previews
    compile_previews(dest,cli)
    print('All paths verified.')

