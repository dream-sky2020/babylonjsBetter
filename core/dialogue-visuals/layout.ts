import type { DialogueCharacterArt } from '../dialogue-map/dialogueMap.types.ts';

export type Pair=[number,number];
export type Points=Record<string,Pair|null>;
export type AutoLayout={
  mode?:'auto'|'row'|'column'|'grid'; columns?:number; gap?:number; rect?:[number,number,number,number];
  reference?:'viewport'|'safeArea'|'stage'|'dialogueArea';
};
export type Stage={
  points?:Points; autoLayout?:AutoLayout|null;
  referenceSize?:{width:number;height:number}; fit?:'contain'|'cover'|'height'|'width';
  anchor?:Pair; breakpoints?:[number,number,number]; safeInsets?:[number,number,number,number];
};
export const modes=['referenceHeight','referenceWidth','viewportHeight','viewportWidth','designPixels','native'] as const;
export const references=['stage','viewport','safeArea','dialogueArea','custom'] as const;
export type Variant='portrait'|'narrow'|'standard'|'ultrawide';
export type Layout={
  points?:Points; anchorPoint?:string|null; pivotPoint?:string|null; order?:number|null;
  reference?:typeof references[number]; anchor?:Pair; pivot?:Pair; offset?:Pair;
  rect?:[number,number,number,number];
  size?:{mode?:typeof modes[number];value?:number;height?:number};
  constraints?:{minWidth?:number|null;maxWidth?:number|null;minHeight?:number|null;maxHeight?:number|null;keepPivotVisible?:boolean;pivotSafeMargin?:number}|null;
};
export type Variants=Partial<Record<Variant,Layout|null>>;
export type Rect={left:number;top:number;width:number;height:number};
export type View={width:number;height:number;dialogue?:Rect};
export type ImageSize={width:number;height:number};
export const round=(n:number)=>Math.round(n*1e6)/1e6;
export function category(view:View,stage?:Stage):Variant{
  const [p,n,s]=stage?.breakpoints??[1,1.5,2],r=view.width/view.height;
  return r<p?'portrait':r<n?'narrow':r<s?'standard':'ultrawide';
}

// Arrays are atomic coordinates. Null is a tombstone for an inherited variant or constraint group.
export function merge<T>(base:T,patch:Partial<T>):T {
  const result={...base};
  for(const k of Object.keys(patch) as (keyof T)[]){
    if(k==='__proto__')continue;
    const a=base[k],b=patch[k];
    if(b===undefined)continue;
    result[k]=(a && b && typeof a==='object' && typeof b==='object' && !Array.isArray(b)
      ? merge(a,b) : b) as T[keyof T];
  }
  return result;
}
export function difference(before:object,after:object):Record<string,unknown>{
  const result:Record<string,unknown>={};
  for(const [key,value] of Object.entries(after)){
    const old=before[key as keyof typeof before];
    if(JSON.stringify(old)===JSON.stringify(value))continue;
    result[key]=old && value && typeof old==='object' && typeof value==='object' && !Array.isArray(value)
      ? difference(old,value):value;
  }
  return result;
}
export function stageRect(view:View,stage:Stage={}){
  const design=stage.referenceSize??{width:1920,height:1080};
  const sw=view.width/design.width,sh=view.height/design.height;
  const unit=stage.fit==='width'?sw:stage.fit==='height'?sh:stage.fit==='cover'?Math.max(sw,sh):Math.min(sw,sh);
  const width=design.width*unit,height=design.height*unit,[x,y]=stage.anchor??[.5,.5];
  return {left:(view.width-width)*x,top:(view.height-height)*y,width,height,unit};
}
type Cast=Readonly<Record<string,DialogueCharacterArt>>;
function slotFor(cast:Cast,id:string,band:Variant,region:Rect,settings:AutoLayout,unit:number){
  if(settings.rect){
    const [x,y,w,h]=settings.rect;
    region={left:region.left+region.width*x,top:region.top+region.height*y,width:region.width*w,height:region.height*h};
  }
  const members=Object.entries(cast).map(([key,a])=>{
    const override=a.variants?.[band]?.order;
    const order=override===undefined?a.layout?.order:override;
    return {key,order:order===undefined?0:order};
  }).filter(m=>m.order!==null).sort((a,b)=>a.order!-b.order!);
  const i=members.findIndex(m=>m.key===id);
  if(i<0)return;
  const n=members.length,mode=settings.mode??'auto';
  const cols=mode==='row'?n:mode==='column'?1:mode==='grid'?Math.min(settings.columns??2,n)
    :Math.min(n,Math.max(1,Math.round(Math.sqrt(n*region.width/region.height))));
  const rows=Math.ceil(n/cols),row=Math.floor(i/cols);
  const count=Math.min(cols,n-row*cols);
  const gap=Math.min((settings.gap??24)*unit,region.width/(2*cols),region.height/(2*rows));
  const width=(region.width-gap*(cols-1))/cols,height=(region.height-gap*(rows-1))/rows;
  return {width,height,left:region.left+(i%cols+(cols-count)/2)*(width+gap),top:region.top+row*(height+gap)};
}
export function resolveArt(art:DialogueCharacterArt,view:View,image:ImageSize,stage:Stage={},cast?:Cast,id?:string){
  const {width:w,height:h}=view;
  const band=category(view,stage);
  const layout=merge<Layout>(art.layout??{},art.variants?.[band]??{});
  const design=stageRect(view,stage);
  const {unit}=design;
  const [t,r,b,l]=stage.safeInsets??[.05,.05,.05,.05];
  const [x,y,cw,ch]=layout.rect??[0,0,1,1];
  const viewport={left:0,top:0,width:w,height:h};
  const refs={
    viewport,stage:design,
    safeArea:{left:w*l,top:h*t,width:w*(1-l-r),height:h*(1-t-b)},
    custom:{left:x*w,top:y*h,width:cw*w,height:ch*h},
    dialogueArea:view.dialogue??{...viewport,height:h*.72},
  };
  const auto=stage.autoLayout;
  const slot=auto && cast && id?slotFor(cast,id,band,refs[auto.reference??'safeArea'],auto,unit):undefined;
  const legacy=!art.layout && !art.variants && !slot;
  const reference=slot??refs[layout.reference??(legacy?'viewport':'stage')];
  const point=(points?:Points,name?:string|null)=>name && points && Object.hasOwn(points,name)?points[name]:undefined;
  const namedAnchor=point(stage.points,layout.anchorPoint),namedPivot=point(layout.points,layout.pivotPoint);
  const anchor:Pair=namedAnchor??layout.anchor??(slot?[.5,1]:[art.position.x,art.position.y]);
  const pivot:Pair=namedPivot??layout.pivot??[.5,1],offset:Pair=layout.offset??[0,0];
  const anchorX=reference.left+reference.width*anchor[0],anchorY=reference.top+reference.height*anchor[1];
  const mode=layout.size?.mode??'referenceHeight';
  const aspect=image.width/image.height;
  const bases={referenceHeight:reference.height,referenceWidth:reference.width/aspect,viewportHeight:h,viewportWidth:w/aspect,
    designPixels:unit,native:image.height};
  const basis=bases[mode];
  const value=layout.size?.value??layout.size?.height??(mode==='designPixels'?1080:mode==='native'?1:.78*art.scale);
  const desired=legacy?Math.min(h*.78,w*.43875)*art.scale:basis*value;
  const c=layout.constraints??{};
  const low=Math.max((c.minWidth??0)*w/aspect,(c.minHeight??0)*h);
  const high=Math.min(slot?Math.min(slot.width/aspect,slot.height):Infinity,(c.maxWidth??Infinity)*w/aspect,(c.maxHeight??Infinity)*h);
  const height=Math.min(high,Math.max(low,desired)),width=height*aspect;
  // Align within spare cell space, including asymmetric and off-centre pivots.
  const ax=slot?slot.left+(slot.width-width)*anchor[0]+width*pivot[0]:anchorX;
  const ay=slot?slot.top+(slot.height-height)*anchor[1]+height*pivot[1]:anchorY;
  const margin=c.pivotSafeMargin??0;
  const limit=(n:number,max:number)=>c.keepPivotVisible?Math.max(max*margin,Math.min(max*(1-margin),n)):n;
  const px=limit(ax+offset[0]*unit,w),py=limit(ay+offset[1]*unit,h);
  return {left:px-width*pivot[0],top:py-height*pivot[1],width,height,px,py,ax,ay,
    slot,namedAnchor,namedPivot,pivot,anchor,offset,reference,design,unit,layout,band,mode,value,basis,bases,conflict:low>high};
}
export type Placement=ReturnType<typeof resolveArt>;
export function repivot(p:Placement,pivot:Pair):Layout {
  const point=p.namedPivot?{points:{[p.layout.pivotPoint!]:pivot}}:{pivot};
  if(p.slot)return point;
  return {...point,offset:[round((p.left+p.width*pivot[0]-p.ax)/p.unit),round((p.top+p.height*pivot[1]-p.ay)/p.unit)]};
}
export function editLayout(art:DialogueCharacterArt,band:Variant|undefined,patch:Layout):DialogueCharacterArt {
  if(band)return {...art,variants:{...art.variants,[band]:merge<Layout>(art.variants?.[band]??{},patch)}};
  return {...art,layout:merge<Layout>(art.layout??{},patch)};
}
