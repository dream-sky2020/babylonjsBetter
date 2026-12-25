const positive=v=>Number.isFinite(v)&&v>0;
const finite=Number.isFinite;
const fields=(obj,rules)=>!!obj && typeof obj==='object' && !Array.isArray(obj)
  && Object.entries(obj).every(([key,v])=>Object.hasOwn(rules,key)&&rules[key](v));
const list=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite);
const pair=v=>list(v,2);
const optional=check=>v=>v===null||check(v);
const name=v=>typeof v==='string' && !!v.trim() && v!=='__proto__';
const points=v=>!!v && typeof v==='object' && !Array.isArray(v)
  && Object.entries(v).every(([k,p])=>name(k)&&optional(pair)(p));
export const validStage=optional(v=>fields(v,{
  points,autoLayout:optional(a=>fields(a,{
    mode:m=>['auto','grid','row','column'].includes(m),
    columns:n=>Number.isSafeInteger(n)&&positive(n),
    reference:r=>['stage','safeArea','viewport','dialogueArea'].includes(r),
    gap:g=>finite(g)&&g>=0,
    rect:x=>list(x,4)&&positive(x[2])&&positive(x[3]),
  })),
  referenceSize:s=>fields(s,{width:positive,height:positive})&&positive(s.width)&&positive(s.height),
  anchor:pair,fit:x=>['contain','cover','width','height'].includes(x),
  safeInsets:x=>list(x,4)&&x.every(n=>n>=0)&&x[0]+x[2]<1&&x[1]+x[3]<1,
  breakpoints:x=>list(x,3)&&0<x[0]&&x[0]<x[1]&&x[1]<x[2],
}));
export const validLayout=v=>fields(v,{
  points,anchorPoint:optional(name),pivotPoint:optional(name),order:optional(finite),
  reference:x=>['stage','viewport','safeArea','dialogueArea','custom'].includes(x),
  rect:x=>list(x,4)&&positive(x[2])&&positive(x[3]),
  anchor:pair,pivot:pair,offset:pair,
  size:s=>fields(s,{mode:m=>['referenceHeight','referenceWidth','viewportHeight','viewportWidth','designPixels','native'].includes(m),value:positive,height:positive}),
  constraints:optional(c=>fields(c,{minHeight:optional(positive),maxHeight:optional(positive),minWidth:optional(positive),maxWidth:optional(positive),
    keepPivotVisible:x=>typeof x==='boolean',pivotSafeMargin:x=>finite(x)&&x>=0&&x<.5})),
});
export const validVariants=optional(v=>fields(v,Object.fromEntries(['portrait','narrow','standard','ultrawide'].map(k=>[k,optional(validLayout)]))));
