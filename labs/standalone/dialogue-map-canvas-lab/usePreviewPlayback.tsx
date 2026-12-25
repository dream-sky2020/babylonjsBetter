import {useEffect,useRef,useState} from 'react';
import type {DialogueManagerState} from '@/labs/modules/shared/dialogue/dialogue.service';
import type {PreviewScreens} from './previewScreens';
import type {createDialogueFlowPreviewSession,Timeline} from './dialogueFlowPreviewSession';

type Runtime=ReturnType<typeof createDialogueFlowPreviewSession>;
export function usePreviewPlayback(screens:PreviewScreens,root:React.RefObject<HTMLDivElement|null>,
  runtime:React.RefObject<Runtime|undefined>,state:DialogueManagerState|undefined, report:(error:string)=>void) {
  const [timeline,setTimeline]=useState<Timeline>({labels:[],index:-1,seeking:false});
  const [paused,pause]=useState(false);
  const [auto,setAuto]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [delay,setDelay]=useState(2.5);
  const [typing,setTyping]=useState(false);
  const elapsed=useRef(0);
  const failure=(error:unknown)=>report(error instanceof Error?error.message:String(error));
  const next=()=>{
    if(screens.finish())return;
    runtime.current?.next()?.catch(failure);
  };
  const seek=(index:number)=>{
    setAuto(false);report('');
    void runtime.current?.seek(index).then(()=>screens.finish()).catch(failure);
  };
  const {index,labels,seeking}=timeline;
  const canAdvance=!!state?.playback?.canAdvance && state.status==='playing'&&!seeking;
  const onTimeline=(t:Timeline)=>{elapsed.current=0;setTimeline(t);};
  useEffect(()=>{
    const workspace=root.current?.closest('.dialogue-flow-modal');
    if(!workspace || typeof window.requestAnimationFrame!=='function')return;
    let id=0,last=performance.now();
    const tick=(now:number)=>{
      const delta=Math.min(100,Math.max(0,now-last))*speed;
      last=now;
      const animations=workspace.getAnimations?.({subtree:true})??[];
      let running=false;
      for(const animation of animations){
        const effect=animation.effect as KeyframeEffect|null;
        const target=effect?.target;
        if(!target?.closest('[data-viewport-layer="dialogue-visuals"]'))continue;
        if(animation.playbackRate!==speed)animation.playbackRate=speed;
        if(paused && animation.playState==='running')animation.pause();
        if(!paused && animation.playState==='paused')animation.play();
        running ||= animation.playState==='running';
      }
      if(!paused && !seeking){
        if(screens.revealing())screens.tick(delta);
        else if(auto && canAdvance && !running){
          elapsed.current+=delta;
          if(elapsed.current>=delay*1000){
            elapsed.current=0;
            void runtime.current?.next()?.catch(failure);
          }
        }
      }
      if(auto||typing||paused||speed!==1)id=window.requestAnimationFrame(tick);
    };
    id=window.requestAnimationFrame(tick);
    return ()=>window.cancelAnimationFrame(id);
  },[root,runtime,screens,auto,paused,speed,typing,delay,canAdvance,seeking]);
  const controls=<>
    <button disabled={seeking||index<=0} title="恢复上一句的变量和演出" onClick={()=>seek(index-1)}>◀ 上一句</button>
    <button aria-pressed={paused} onClick={()=>pause(!paused)}>{paused?'恢复演出':'暂停演出'}</button>
    <button disabled={!canAdvance} onClick={()=>{screens.finish();next();}}>下一句 ▶</button>
    <select aria-label="播放历史" value={index<labels.length?index:-1} disabled={seeking||!labels.length}
      onChange={e=>seek(+e.target.value)}>
      <option value={-1} disabled>历史 · {labels.length} 句</option>
      {labels.map((label,i)=><option key={i} value={i}>{i+1}. {label}</option>)}
    </select>
    <button aria-pressed={auto} onClick={()=>{setAuto(!auto);elapsed.current=0;pause(false);}}>自动播放</button>
    <select aria-label="自动播放间隔" value={delay} onChange={e=>setDelay(+e.target.value)}>
      {[1,1.5,2.5,4,6,10].map(d=><option key={d} value={d}>{d} 秒</option>)}
    </select>
    <select aria-label="演出速度" value={speed} onChange={e=>setSpeed(+e.target.value)}>
      {[.25,.5,1,1.5,2,4].map(n=><option key={n} value={n}>{n}×</option>)}
    </select>
    <button aria-pressed={typing} onClick={()=>{screens.typewriter(!typing);setTyping(!typing);}} title="从下一句逐字显示，按空格可直接显示全文">逐字显示</button>
  </>;
  return {next,onTimeline,controls,seeking,stop:()=>{setAuto(false);pause(false);screens.finish();},seek,timeline};
}
