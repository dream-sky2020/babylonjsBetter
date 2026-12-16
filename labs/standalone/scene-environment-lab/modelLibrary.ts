import type { CommandMenuEntry } from '../../../core/ui/menu/commandMenu.ts';

export type AssetInfo = {
  author: string; name: string; category: string; description: string;
  status: 'visual' | 'inferred' | 'unknown' | 'review';
  size?: number[]; faces?: number; source: string; gallery?: string;
  packTags?: string; layout?: string; issues?: string[]; animationCount?: number;
};
export const assetStatus = { visual:'看图初判', inferred:'名称与几何推断', unknown:'待识别', review:'需检查' };
export function assetKey(path: string) {
  const plain = path.split(/[?#]/)[0].replaceAll('\\','/').replace(/^\/?(?:public\/)?/, '');
  try { return decodeURIComponent(plain); } catch { return plain; }
}

type Entry = { path: string; info: AssetInfo; file: string; text: string };
export function createAssetIndex(data: Record<string, AssetInfo>) {
  const authors = new Map<string, Map<string, Map<string, Entry[]>>>();
  const entries: Entry[] = [];
  for (const [path,info] of Object.entries(data)) {
    const file = path.split('/').at(-1)!.replace(/\.gl(?:tf|b)$/i,'');
    const entry = { path, info, file, text: [path,info.author,info.category,info.name,info.description,info.layout,info.packTags,assetStatus[info.status]].join(' ').toLowerCase() };
    entries.push(entry);
    const byCategory = authors.get(info.author) ?? new Map<string, Map<string, Entry[]>>();
    authors.set(info.author,byCategory);
    const kinds = byCategory.get(info.category) ?? new Map<string, Entry[]>();
    byCategory.set(info.category,kinds);
    const list = kinds.get(info.name) ?? [];
    list.push(entry);
    kinds.set(info.name,list);
  }
  const leaf = ({ path, info, file }: Entry, choose: (path: string) => void): CommandMenuEntry => ({
    id:'library:' + path, label:info.name + ' · ' + file + '\n' + path.split('/').slice(3,-1).join(' / '),
    action: () => choose('/' + path),
  });
  function pages(list: Entry[], choose: (path: string) => void): CommandMenuEntry[] {
    if (list.length <= 40) return list.map(entry => leaf(entry,choose));
    return Array.from({length:Math.ceil(list.length/40)}, (_,i) => ({
      id:'page:' + list[i*40].path, label:(i*40+1) + ' – ' + Math.min(list.length,i*40+40) + ' · ' + list[i*40].file,
      children: () => pages(list.slice(i*40,i*40+40),choose),
    }));
  }
  const order = ['地板与地面','建筑零件','物体与道具','完整建筑','家具','电器与设备','灯具','植被与自然','交通工具','装饰物','角色与生物','待识别','资源检查'];
  return {
    get(path: string) { return data[path.replace(/^\//,'')] ?? data[assetKey(path)]; },
    menu(choose: (path: string) => void): CommandMenuEntry[] {
      return [...authors].sort(([a],[b])=>a.localeCompare(b,'en')).map(([author,categories])=>({
        id:'author:'+author, label:author,
        children: () => [...categories].sort(([a],[b])=>order.indexOf(a)-order.indexOf(b)).map(([category,kinds])=>({
          id:'use:'+author+':'+category, label:category,
          children: () => {
            const sorted = [...kinds].sort(([a],[b])=>a.localeCompare(b,'zh-CN'));
            const all = sorted.flatMap(([,list])=>list);
            if (all.length<=40 || sorted.length===1) return pages(all,choose);
            return sorted.map(([kind,list])=>({
              id:'kind:'+author+':'+category+':'+kind, label:kind+' · '+list.length, children:()=>pages(list,choose),
            }));
          },
        })),
      }));
    },
    search(query: string, choose: (path: string) => void): CommandMenuEntry[] {
      const words = query.trim().toLowerCase().split(/\s+/);
      const hits = entries.filter(e=>words.every(word=>e.text.includes(word)));
      hits.sort((a,b)=>Number(b.info.status==='visual')-Number(a.info.status==='visual'));
      if (!hits.length) return [{id:'none',label:'没有匹配的模型',disabled:true}];
      const first = hits.slice(0,40).map(e=>leaf(e,choose));
      if (hits.length>40) first.push({id:'more',label:'其余结果 · '+(hits.length-40),children:()=>pages(hits.slice(40),choose)});
      return first;
    },
  };
}

// Mixed-author galleries split across several pages. Keep all saved matches,
// but pick the page with greatest overlap for each history entry.
export function migrateGalleryPreferences(namespace: string, pages: Record<string,string[]>) {
  for (const suffix of ['.favorites', '.recent']) {
    try {
      const key = namespace + suffix;
      const list: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (!Array.isArray(list) || !list.some(id=>Object.hasOwn(pages,id))) continue;
      const mapped = list.flatMap(id=>{
        if (!Object.hasOwn(pages,id)) return [id];
        return suffix === '.favorites' ? pages[id] : pages[id].slice(0,1);
      });
      localStorage.setItem(key, JSON.stringify([...new Set(mapped)]));
    } catch { /* Storage may be unavailable. Leave existing preferences intact. */ }
  }
}
