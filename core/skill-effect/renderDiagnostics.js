// One reusable record per diagnostic session. The host owns aggregation.
export function createRenderFrame(){
  return {
    active:0,skipped:0,submitted:0,prewarm:0,expired:0,idleInstances:0,
    calls:0,callsAvailable:true,saves:0,wipes:0,legacy:false,
    statePath:'idle',verifyMirror:false,lastMismatch:'',
    mirrorHits:0,stateReads:0,mirrorChecks:0,mirrorResyncs:0,mirrorMismatches:0,mirrorFallbacks:0,
    saveMs:0,restoreMs:0,wipeMs:0,drawMs:0
  }
}

const methods=['drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced']

// Babylon's counters don't include the raw WebGL calls issued by Effekseer.
// Shadow only the current context, only inside a synchronous effect pass.
export function countDrawCalls(gl,frame){
  const installed=[]
  function detach(){
    for(const {name,descriptor} of installed){
      if(descriptor)Object.defineProperty(gl,name,descriptor)
      else delete gl[name]
    }
  }
  try{
    for(const name of methods){
      const original=gl[name]
      if(typeof original!=='function')continue
      const descriptor=Object.getOwnPropertyDescriptor(gl,name)
      Object.defineProperty(gl,name,{configurable:true,writable:true,value:function(...args){
        frame.calls++
        return original.apply(this,args)
      }})
      installed.push({name,descriptor})
    }
    if(!installed.length)frame.callsAvailable=false
    return detach
  }catch{
    detach()
    frame.callsAvailable=false
  }
}
