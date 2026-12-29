import type {LabUiOverlay,LabUiOverlayOptions,LabUiRuntimeService} from '@/labs/modules/shared/ui-runtime/uiRuntime.service';
import type {DialogueVisualLayer} from '@/labs/modules/shared/dialogue/dialogueVisualLayer';
import type {DialogueVisualFrame} from '@/core/dialogue-map/dialogueVisuals';

type Screen={ui:LabUiRuntimeService; art:DialogueVisualLayer; overlay?:LabUiOverlay; error:(message:string)=>void};
type Surface={primary:LabUiRuntimeService; owner:LabUiOverlay; options:LabUiOverlayOptions; visible:boolean; context:Record<string,unknown>};

// One playable session owns all commands. Additional viewports only project its UI and artwork.
export function createPreviewScreens(){
  const screens=new Set<Screen>();
  let surface:Surface|undefined,frame:DialogueVisualFrame|undefined,shown=true,serial=0;
  let typing=false,letters:string[]=[],progress=0;
  const revealing=()=>typing && progress<letters.length;
  function context(){
    const data=surface?.context??{};
    return revealing()?{...data,'dialogue.text':letters.slice(0,Math.floor(progress)).join('')}:data;
  }
  function render(){
    const values=context();
    surface?.owner.update(values);
    for(const s of screens)s.overlay?.update(values);
  }
  function finish(){
    if(!revealing())return false;
    progress=letters.length;render();return true;
  }
  async function project(screen:Screen){
    const source=surface;
    if(!source)return;
    try{
      const overlay=await screen.ui.open({...source.options,id:'comparison-'+(++serial),context:context(),
        onAction(...args){if(source===surface && screens.has(screen))return source.options.onAction?.(...args);}});
      if(!screens.has(screen)||source!==surface){overlay.dispose();return;}
      screen.overlay=overlay;
      overlay.update(context());
      if(!source.visible)overlay.hide();
      screen.error('');
    }catch(e){if(screens.has(screen)&&source===surface)screen.error(String(e));}
  }
  function visibility(visible:boolean){
    if(!surface)return;
    surface.visible=visible;
    const method=visible?'show':'hide';
    surface.owner[method]();
    for(const s of screens)s.overlay?.[method]();
  }
  return {
    async refresh(){
      const current=surface;
      if(!current)return;
      const replacement=await current.primary.open({...current.options,id:'preview-reload-'+(++serial),context:context()});
      if(surface!==current){replacement.dispose();return;}
      if(!current.visible)replacement.hide();
      current.owner.dispose();
      current.owner=replacement;
      replacement.update(context());
    },
    attach(screen:Screen){
      screens.add(screen);
      if(frame)screen.art.update({...frame,transition:undefined});
      if(!shown)screen.art.hide();
      void project(screen);
      return ()=>{screens.delete(screen);screen.overlay?.dispose();screen.art.dispose();};
    },
    ui(primary:LabUiRuntimeService):LabUiRuntimeService{
      return {async open(options){
        const owner=await primary.open(options);
        const current=surface={primary,owner,options,visible:true,context:options.context??{}};
        for(const s of screens)void project(s);
        return {
          get scripts(){return current.owner.scripts;},
          call(path,...args){return current.owner.call(path,...args);},
          on(path,fn){return current.owner.on(path,fn);},
          setInputs(values,id){current.owner.setInputs(values,id);for(const screen of screens)screen.overlay?.setInputs(values,id);},
          get nodes(){return current.owner.nodes;},
          update(data){
            if(surface!==current)return;
            surface.context=data;
            letters=Array.from(String(data['dialogue.text']??''));progress=typing?0:letters.length;
            render();
          },
          show(){visibility(true);},hide(){visibility(false);},
          dispose(){
            if(surface===current){
              surface=undefined;letters=[];
              for(const s of screens){s.overlay?.dispose();s.overlay=undefined;}
            }
            current.owner.dispose();
          },
        };
      }};
    },
    visuals(primary:DialogueVisualLayer):DialogueVisualLayer{
      return {
        update(next){
          frame=next;primary.update(next);
          for(const s of screens)s.art.update(next);
        },
        hide(){shown=false;primary.hide();for(const s of screens)s.art.hide();},
        show(){shown=true;primary.show();for(const s of screens)s.art.show();},
        dispose(){
          frame=undefined;shown=false;primary.dispose();
          for(const s of screens){s.art.update({revision:-1,characters:{},illustration:null});s.art.hide();}
        },
      };
    },
    revealing,finish,
    typewriter(enabled:boolean){if(!enabled)finish();typing=enabled;},
    tick(ms:number){
      if(!revealing())return;
      const old=Math.floor(progress);
      progress+=ms/46;
      if(Math.floor(progress)!==old)render();
    },
  };
}
export type PreviewScreens=ReturnType<typeof createPreviewScreens>;
