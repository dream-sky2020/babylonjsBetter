// Integer mixing for independent, reproducible visual samples.
function mix(x){
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
export function derive(seed,key){
  if(typeof key==='number')return mix(seed^mix(key+0x9e3779b9))
  let x=seed
  for(let i=0;i<key.length;i++)x=Math.imul(x^key.charCodeAt(i),16777619)
  return mix(x)
}
export function validSeed(seed){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('种子需要 0 到 4294967295 的整数')
  return seed
}
export function freshSeed(previous){
  const next=crypto.getRandomValues(new Uint32Array(1))[0]
  return next===previous?(next+1)>>>0:next
}

// Smooth value noise. Coordinates, not call order or frame number, choose the lattice.
const fade=t=>t*t*t*(t*(t*6-15)+10)
const blend=(a,b,t)=>a+(b-a)*t
export function noise(seed,x,y=0){
  const i=Math.floor(x),j=Math.floor(y),u=fade(x-i),v=fade(y-j)
  const row=k=>{
    const s=derive(seed,k)
    return blend(derive(s,i),derive(s,i+1),u)
  }
  return blend(row(j),row(j+1),v)/2147483648-1
}

export function randomCalls(seed,frame,budget){
  let state=frame===undefined?seed:derive(seed,frame)
  const next=()=>mix(state=(state+0x9e3779b9)>>>0)/4294967296
  return (name,args)=>{
    const [a,b]=args
    if(name==='randomPick'||name==='shuffle'){
      if(args.length!==1||!Array.isArray(a))throw Error(name+' 需要数组')
      if(name==='randomPick'){
        if(!a.length)throw Error('不能从空数组抽取')
        return a[Math.floor(next()*a.length)]
      }
      if((budget.left-=a.length)<0)throw Error('打乱数组超出计算预算')
      const copy=a.slice()
      for(let i=copy.length-1;i>0;i--){
        const k=Math.floor(next()*(i+1))
        ;[copy[i],copy[k]]=[copy[k],copy[i]]
      }
      return copy
    }
    if(!args.every(Number.isFinite))throw Error(name+' 需要有限数值')
    const n=args.length
    switch(name){
      case 'random':
        if(!n)return next()
        if(n===2&&a<=b&&Number.isFinite(b-a))return a+(b-a)*next()
        break
      case 'randomInt':
        if(n===2&&args.every(Number.isSafeInteger)&&a<=b&&b-a<4294967296)return a+Math.floor(next()*(b-a+1))
        break
      case 'randomSign':if(!n)return next()<0.5?-1:1
        break
      case 'randomBool':if(n===1&&a>=0&&a<=1)return next()<a
        break
      case 'randomPoint':if(n===1&&a>=0){
        const radius=a*Math.sqrt(next()),angle=next()*2*Math.PI
        return {x:radius*Math.cos(angle),y:radius*Math.sin(angle)}
      }
        break
      case 'noise':if(n===1||n===2)return noise(seed,a,b)
    }
    throw Error(name+' 的参数数量或范围无效')
  }
}
export const randomNames=new Set(['random','randomInt','randomBool','randomSign','randomPick','shuffle','randomPoint','noise'])
