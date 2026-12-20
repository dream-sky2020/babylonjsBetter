import { Frame, prefab, read, type Props } from './hud';
export default function Log(p: Props) {
  const v = read(p);
  return <Frame view={p} kind="log">
    <small>{String(v('title'))}</small><span>{String(v('last'))}</span><strong>{String(v('message'))}</strong>
  </Frame>;
}
// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('log','战斗记录',410,106,{
  title:['标题','战斗记录'],last:['上一条','战斗开始。'],message:['最新消息','轮到你了，选择行动与目标。'],
});
