import type {View} from './layout.ts';

// UI rectangles use screen pixels. Project them back through the editor camera.
export function observeVisualView(host:HTMLElement,change:(view:View)=>void){
  let last='';
  let observed:HTMLElement|null=null;
  function measure(){
    const width=host.clientWidth,height=host.clientHeight;
    if(!width||!height)return;
    const view:View={width,height};
    const box=host.querySelector<HTMLElement>('[data-dialogue-layout-box]');
    if(observed!==box){
      if(observed)resize.unobserve(observed);
      if(box)resize.observe(box);
      observed=box;
    }
    if(box){
      const screen=host.getBoundingClientRect(),rect=box.getBoundingClientRect();
      if(rect.height && screen.height){
        const top=Math.min(height,Math.max(0,(rect.top-screen.top)*height/screen.height));
        const bottom=Math.max(0,Math.min(height,(rect.bottom-screen.top)*height/screen.height));
        view.dialogue=top>=height-bottom?{left:0,top:0,width,height:Math.max(1,top)}
          :{left:0,top:bottom,width,height:Math.max(1,height-bottom)};
      }
    }
    const key=JSON.stringify(view);
    if(last!==key){last=key;change(view);}
  }
  const resize=new ResizeObserver(measure);
  resize.observe(host);
  const mutations=new window.MutationObserver(records=>{
    if(records.some(r=>!(r.target as Element).closest?.('[data-viewport-layer="dialogue-visuals"]')))measure();
  });
  mutations.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['style','hidden']});
  measure();
  return ()=>{resize.disconnect();mutations.disconnect();};
}
