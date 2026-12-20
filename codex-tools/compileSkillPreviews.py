"""Compile editor-only variants without overwriting imported projects or textures."""
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET


def compile_previews(root, cli):
    catalog_path = root / 'catalog.json'
    assets = json.loads(catalog_path.read_text(encoding='utf8'))
    asset = next(a for a in assets if a['path'] == 'CC0/tktk01/Cure2.efkefc')
    original = root / asset['path']
    tree = ET.parse(original.with_suffix('.efkproj'))
    # The tracking stars use the same luminous image as the other star layers.
    # Their implicit alpha blend darkens the destination at the sprite edges.
    node, = tree.findall(".//Node[Name='光追跡']/RendererCommonValues")
    if node.findtext('ColorTexture') != 'Texture/star.png' or node.find('AlphaBlend') is not None:
        raise ValueError('Cure2 source changed; recheck the tracking-star blend mode')
    ET.SubElement(node, 'AlphaBlend').text = '2'
    variant = original.with_suffix('.preview.efkefc')
    # The converter resolves texture names relative to the project and output.
    with tempfile.NamedTemporaryFile(dir=original.parent, suffix='.efkproj', delete=False) as tmp:
        source = Path(tmp.name)
    try:
        tree.write(source, encoding='utf-8', xml_declaration=True)
        subprocess.run([str(cli), '-cui', '-in', str(source), '-o', str(variant)],
                       cwd=cli.parent, check=True, timeout=40,
                       creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    finally:
        source.unlink(missing_ok=True)
    if not variant.read_bytes().startswith(b'EFKE'):
        raise ValueError('Invalid output for Cure2')
    asset['previewPath'] = variant.relative_to(root).as_posix()
    catalog_path.write_text(json.dumps(assets, ensure_ascii=False, indent=2), encoding='utf8', newline='\n')


if __name__ == '__main__':
    compile_previews(Path(__file__).resolve().parents[1] / 'public' / 'resources' / 'SkillEffects', Path(sys.argv[1]).resolve(strict=True))
