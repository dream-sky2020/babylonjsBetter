import {useEffect,useState} from 'react';
export type Crop={x:number;y:number;width:number;height:number};
export function useCrop(src:string,raw:unknown){
  const r=raw as Crop|undefined;
  const key=r?JSON.stringify([src,r.x,r.y,r.width,r.height]):'';
  const [result,set]=useState({key:'',url:''});
  useEffect(()=>{
    if(!key)return;
    const [url,x,y,w,h]=JSON.parse(key);
    const image=new Image();
    const fail=()=>set({key,url:''});
    image.onload=()=>{
      if(![x,y,w,h].every(Number.isInteger)||w<1||h<1||x<0||y<0||x+w>image.width||y+h>image.height||w*h>16777216)return fail();
      try{
        const c=document.createElement('canvas');c.width=w;c.height=h;
        c.getContext('2d')!.drawImage(image,x,y,w,h,0,0,w,h);
        set({key,url:c.toDataURL()});
      }catch{fail();}
    };
    image.onerror=fail;image.src=url;
    return ()=>{image.onload=null;image.onerror=null;};
  },[key]);
  return !key?src:result.key===key?result.url:'';
}
