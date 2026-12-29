import { resolveAppAssetUrl } from '../../../resources/appAssetUrl';
import { prefab, read, type Props } from './hud';

export default function Monster(p: Props) {
  const v = read(p);
  return <div data-ui-part="root" className="cb-monster" data-active={Number(v('active'))} style={{color:String(v('accent'))}}>
    <img data-ui-part="image" src={resolveAppAssetUrl(String(v('image')))} alt={String(v('name'))} />
    <span data-ui-part="caption" style={{background:String(v('fill'))}}>{String(v('name'))}　{String(v('status'))}</span>
  </div>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('monster','怪物显示',256,244,{
  name:['名称','蜘蛛'],status:['行动状态','等待'],active:['当前行动 (0/1)',0],
  image:['图片地址',"resources/hexanys_monster_menagerie_0.3.0/Hexany's Monster Menagerie/Tiles/Transparent/creature_042.png"],
});
