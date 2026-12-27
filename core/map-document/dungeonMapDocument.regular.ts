import { dungeonMapWrapsX, dungeonMapWrapsY } from '../map/dungeonMap.topology.ts';
import { DUNGEON_MAP_DIRECTION_ORDER as directions, DUNGEON_MAP_CORNER_ORDER as corners,
  type DungeonMapDocumentGrid as Grid, type DungeonMapStorageGridV3 as Size,
  type DungeonMapDocumentV2 } from './dungeonMapDocument.types.ts';

// Cached compatibility rows may be shared by undo snapshots. Never expose mutable nested tuples.
function freezeRow<T>(row: T): T {
  if (row && typeof row === 'object') {
    for (const child of Object.values(row)) freezeRow(child);
    Object.freeze(row);
  }
  return row;
}

const regular = new WeakMap<Grid, RegularGrid>();
export const regularGrid = (grid: Grid) => regular.get(grid);

export function once<T>(create: () => T) {
  let result: T | undefined;
  return () => result ??= create();
}

// Random lookups do not construct the other entries. Full enumeration is for legacy callers.
function lookup<T>(size: number, key: (index: number) => string, index: (id: string) => number,
  value: (index: number) => T): ReadonlyMap<string, T> {
  function* entries(): Generator<[string, T]> {
    for (let i = 0; i < size; i++) yield [key(i), value(i)];
  }
  return {
    size, has: id => index(id) >= 0,
    get(id) { const i = index(id); return i < 0 ? undefined : value(i); },
    *keys(): Generator<string, undefined> { for (let i = 0; i < size; i++) yield key(i); return undefined; },
    *values(): Generator<T, undefined> { for (let i = 0; i < size; i++) yield value(i); return undefined; },
    entries, [Symbol.iterator]: entries,
    forEach(fn, receiver) { for (const [id, v] of entries()) fn.call(receiver, v, id, this); },
  };
}

const tile = (x: number, y: number) => `tile:${x},${y}`;

/** NESW side slots, NW/NE/SE/SW corners. Keep the original V1 migration order for IDs and indices. */
export class RegularGrid {
  readonly width: number;
  readonly height: number;
  readonly wrapX: boolean;
  readonly wrapY: boolean;
  readonly count: number;
  readonly pointWidth: number;
  readonly pointCount: number;
  readonly edgeCount: number;
  readonly inner: number;
  readonly horizontalStart: number;
  readonly indexes;
  readonly grid: Grid;
  readonly materialized = new Set<string>();

  constructor({width: w, height: h, topologyMode = 'bounded'}: Size) {
    if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0 || w*h*4 > 0xffffffff)
      throw new RangeError('地图尺寸超出可表示的格边索引范围。');
    if (!['bounded','loop-horizontal','loop-vertical','loop'].includes(topologyMode)) throw Error('地图拓扑模式无效。');
    this.width = w; this.height = h;
    this.wrapX = dungeonMapWrapsX(topologyMode);
    this.wrapY = dungeonMapWrapsY(topologyMode);
    this.count = w*h;
    this.pointWidth = w + (this.wrapX ? 0 : 1);
    this.pointCount = this.pointWidth * (h + (this.wrapY ? 0 : 1));
    this.inner = 2*w*h-w-h;
    this.horizontalStart = this.inner + h * (this.wrapX ? 1 : 2);
    this.edgeCount = this.horizontalStart + w * (this.wrapY ? 1 : 2);
    this.indexes = {
      tileIndexById: lookup(this.count, i=>this.tileId(i), id=>this.tileIndex(id), i=>i),
      sideById: lookup(this.count*4, i=>this.sideId(i), id=>this.sideIndex(id), i=>this.side(i)),
      edgeById: lookup(this.edgeCount, i=>this.edgeId(i), id=>this.edgeIndex(id), i=>this.edge(i)),
      pointById: lookup(this.pointCount, i=>this.pointId(i), id=>this.pointIndex(id), i=>this.point(i)),
    };
    // Enumerable getters keep JSON/structuredClone and explicit structural edits compatible.
    const table = <T>(name: string, count: number, get: (i: number)=>T) => once(() => {
      this.materialized.add(name);
      return Object.freeze(Array.from({length:count}, (_,i)=>freezeRow(get(i)))) as T[];
    });
    const tileIds = table('tileIds', this.count, i=>this.tileId(i));
    const tileSides = table('tileSides', this.count, i=>directions.map((_,d)=>this.sideId(i*4+d)) as unknown as Grid['tileSides'][number]);
    const tilePoints = table('tilePoints', this.count, i=>corners.map((_,c)=>this.pointId(this.corner(i,c))) as unknown as Grid['tilePoints'][number]);
    const sides = table('sides', this.count*4, i=>this.side(i));
    const edges = table('edges', this.edgeCount, i=>this.edge(i));
    const points = table('points', this.pointCount, i=>this.point(i));
    this.grid = Object.freeze({width:w,height:h,topologyMode,
      get tileIds(){return tileIds()}, get tileSides(){return tileSides()}, get sides(){return sides()},
      get edges(){return edges()}, get tilePoints(){return tilePoints()}, get points(){return points()},
    });
    regular.set(this.grid,this);
  }

  tileId(i: number) { return tile(i%this.width,Math.floor(i/this.width)); }
  sideId(s: number) { return this.tileId(Math.floor(s/4))+':'+directions[s%4]; }
  pointId(i: number) { return `point:${i%this.pointWidth},${Math.floor(i/this.pointWidth)}`; }
  tileIndex(id: string) {
    const m = /^tile:(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(id);
    return m && +m[1]<this.width && +m[2]<this.height ? +m[2]*this.width + +m[1] : -1;
  }
  sideIndex(id: string) {
    const m = /^(tile:\d+,\d+):(north|east|south|west)$/.exec(id);
    const i = m ? this.tileIndex(m[1]) : -1;
    return !m || i<0 ? -1 : i*4+directions.indexOf(m[2] as typeof directions[number]);
  }
  pointIndex(id: string) {
    const m = /^point:(0|[1-9]\d*),(0|[1-9]\d*)$/.exec(id);
    if (!m || +m[1]>=this.pointWidth) return -1;
    const i = +m[2]*this.pointWidth + +m[1];
    return i<this.pointCount ? i : -1;
  }
  edgeIndex(id: string) {
    const m = /^shared(?:-boundary)?:(\d+,\d+:\w+)$/.exec(id);
    const s = m ? this.sideIndex('tile:'+m[1]) : -1;
    if (s<0) return -1;
    const e = this.edgeFor(Math.floor(s/4),s%4);
    return this.edgeId(e)===id ? e : -1;
  }

  neighbor(i: number,d: number) {
    const w=this.width;
    switch(d) {
      case 0: return i>=w ? i-w : this.wrapY ? i+this.count-w : -1;
      case 1: return i%w<w-1 ? i+1 : this.wrapX ? i-w+1 : -1;
      case 2: return i<this.count-w ? i+w : this.wrapY ? i+w-this.count : -1;
      default: return i%w ? i-1 : this.wrapX ? i+w-1 : -1;
    }
  }
  corner(i: number,c: number) {
    const x=i%this.width + (c===1||c===2 ? 1 : 0), y=Math.floor(i/this.width) + (c>=2 ? 1 : 0);
    return ((y*this.pointWidth)%this.pointCount)+x%this.pointWidth;
  }
  // Interior rows interleave east and south. Then come the X seams and the Y seams.
  edgeFor(i: number,d: number) {
    const w=this.width, h=this.height;
    let x=i%w, y=Math.floor(i/w);
    if (d===3) x--;
    if (d===0) y--;
    if (d%2 && (x<0||x===w-1)) return this.inner+(this.wrapX ? y : 2*y+(x>=0 ? 1 : 0));
    if (!(d%2) && (y<0||y===h-1)) return this.horizontalStart+(this.wrapY ? x : 2*x+(y>=0 ? 1 : 0));
    return y*(2*w-1)+(y===h-1 ? x : 2*x+(!(d%2)&&x<w-1 ? 1 : 0));
  }
  private first(e: number) {
    const w=this.width;
    if(e<this.inner){
      const y=Math.floor(e/(2*w-1)), k=e%(2*w-1);
      if(y===this.height-1) return 4*(y*w+k)+1;
      return 4*(y*w+Math.floor(k/2))+(k%2 || k===2*w-2 ? 2 : 1);
    }
    if(e<this.horizontalStart){
      const k=e-this.inner;
      if(this.wrapX || k%2===0) return 4*(this.wrapX?k:k/2)*w+3;
      return 4*((k+1)/2*w-1)+1;
    }
    const k=e-this.horizontalStart;
    if(this.wrapY || k%2===0) return 4*(this.wrapY?k:k/2);
    return 4*(this.count-w+(k-1)/2)+2;
  }
  edgeId(e: number) {
    const s=this.first(e);
    const prefix=this.neighbor(Math.floor(s/4),s%4)<0?'shared-boundary':'shared';
    return prefix+this.sideId(s).slice(4);
  }
  side(s: number): Grid['sides'][number] {
    const i=Math.floor(s/4), d=s%4;
    return {id:this.sideId(s),tileId:this.tileId(i),direction:directions[d],edgeId:this.edgeId(this.edgeFor(i,d))};
  }
  edge(e: number): Grid['edges'][number] {
    const s=this.first(e), n=this.neighbor(Math.floor(s/4),s%4);
    const a=this.sideId(s);
    return {id:this.edgeId(e), sideIds:n<0?[a]:[a,this.sideId(4*n+(s+2)%4)]};
  }
  point(p: number): Grid['points'][number] {
    const x=p%this.pointWidth, y=Math.floor(p/this.pointWidth);
    const positions=[{gridX:x,gridY:y}];
    if(!x && this.wrapX) positions.push({gridX:this.width,gridY:y});
    if(!y && this.wrapY) positions.push(...positions.map(pos=>({...pos,gridY:this.height})));
    const adjacent: Grid['points'][number]['corners']=[];
    for(const c of [2,3,0,1]){
      let tx=x-(c===1||c===2 ? 1 : 0), ty=y-(c>=2 ? 1 : 0);
      if(tx<0 && this.wrapX) tx=this.width-1;
      if(ty<0 && this.wrapY) ty=this.height-1;
      if(tx>=0 && ty>=0 && tx<this.width && ty<this.height) adjacent.push({tileId:tile(tx,ty),corner:corners[c]});
    }
    return {id:this.pointId(p),gridX:x,gridY:y,positions,corners:adjacent};
  }
}

// React's development inspector recursively enumerates prop values. Keep compatibility
// tables off the enumerable surface of the editor view, never of persistence snapshots.
export function editorDocument(document: DungeonMapDocumentV2): DungeonMapDocumentV2 {
  const r = regularGrid(document.grid);
  if (!r || !Object.prototype.propertyIsEnumerable.call(document.grid,'tileIds')) return document;
  const {width,height,topologyMode} = document.grid;
  const grid = {width,height,topologyMode} as Grid;
  for (const field of ['tileIds','tileSides','sides','edges','tilePoints','points'] as const)
    Object.defineProperty(grid,field,{get:()=>r.grid[field]});
  Object.defineProperty(grid,'toJSON',{value:()=>r.grid});
  regular.set(grid,r);
  return {...document, grid:Object.freeze(grid)};
}

export function cloneDocument(source: DungeonMapDocumentV2): DungeonMapDocumentV2 {
  if (!regularGrid(source.grid)) return structuredClone(source);
  const {grid, ...data} = source;
  return {...structuredClone(data), grid};
}
