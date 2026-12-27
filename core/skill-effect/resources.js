export const root='/resources/SkillEffects/'

// Electron file pages support local XMLHttpRequest but not fetch(file://...).
export async function readEffectResource(url,signal){
  signal.throwIfAborted()
  if(!url.startsWith('file:'))return fetch(url,{signal,cache:'no-store'})
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    xhr.open('GET',url)
    xhr.responseType='arraybuffer'
    const abort=()=>xhr.abort()
    const fail=()=>reject(Error('无法读取本地特效资源 '+url))
    xhr.onload=()=>{
      if(xhr.response && (xhr.status===0 || xhr.status===200))resolve(new Response(xhr.response))
      else fail()
    }
    xhr.onerror=fail
    xhr.onabort=()=>reject(signal.reason)
    xhr.onloadend=()=>signal.removeEventListener('abort',abort)
    signal.addEventListener('abort',abort,{once:true})
    xhr.send()
  })
}

// Resources are bound to this Effekseer context, never shared between WebGL engines.
export function createEffectResources(fx,assetMap,audio,assetRoot=root){
  const cache=new Map()
  const loaded=new Set()
  const controller=new AbortController()
  let closed=false
  async function load(asset) {
    if(closed)throw Error('特效资源已释放')
    if (!cache.has(asset.path)) {
      const job=(async()=>{
        if (asset.type==='sound') {
          const response=await readEffectResource(asset.blob || assetRoot+asset.path,controller.signal)
          if (!response.ok) throw Error('音效读取失败 '+asset.name)
          return audio.decodeAudioData(await response.arrayBuffer())
        }
        // Local folder imports supply the binary directly. Relative texture/model
        // references resolve only inside the supplied set of files.
        const data=asset.file ? await asset.file.arrayBuffer() : assetRoot+(asset.previewPath ?? asset.path)
        const redirect=asset.file ? path=>{
          const key=decodeURIComponent(new URL(path.replaceAll('\\','/'),'https://local/'+asset.path).pathname.slice(1))
          const blob=assetMap.get(key)?.blob
          if(!blob) return assetRoot+'missing/'+encodeURIComponent(key)
          // Effekseer chooses the image decoder by the last file extension.
          return /\.(png|jpe?g)$/i.test(key) ? blob+'#.png' : blob
        } : undefined
        if(closed)throw Error('特效资源已释放')
        return new Promise((resolve,reject)=>{
          let expired=false
          const timer=setTimeout(()=>{
            expired=true
            reject(Error('特效加载超时 '+asset.name))
          },20000)
          const result=fx.loadEffect(data,1,()=>{
            clearTimeout(timer)
            queueMicrotask(()=>{
              if(expired){if(!closed)fx.releaseEffect(result);return}
              loaded.add(result)
              resolve(result)
            })
          },(reason,path)=>{
            clearTimeout(timer)
            reject(Error('资源缺失或格式不支持 '+(path || asset.name)))
          },redirect)
        })
      })()
      cache.set(asset.path,job)
      job.catch(()=>cache.delete(asset.path))
    }
    return cache.get(asset.path)
  }
  // Let outstanding native loaders finish before their context is destroyed.
  async function dispose(){
    closed=true
    controller.abort()
    await Promise.allSettled(cache.values())
    for(const effect of loaded)fx.releaseEffect(effect)
    loaded.clear()
    cache.clear()
  }
  return {load,dispose,get size(){return cache.size}}
}
