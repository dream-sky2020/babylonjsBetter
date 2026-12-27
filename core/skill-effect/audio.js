// The host owns the AudioContext. Each playback stops only its own sources.
export function createEffectAudio(audio){
  const voices=new Set()
  function silence() {
    for (const source of voices) source.stop()
    voices.clear()
  }
  function schedule(clips,from,speed=1,volume=1,end=Infinity) {
    silence()
    if(!audio)return 0
    const now=audio.currentTime
    for(const {clip:c,resource} of clips) {
      if(c.type!=='sound'||c.frame+c.duration<=from||c.frame>=end) continue
      const rate=c.pitch/100, offset=((c.offset||0)+Math.max(0,from-c.frame))/60*rate
      if(offset>=resource.duration) continue
      const source=audio.createBufferSource(), gain=audio.createGain(), pan=audio.createStereoPanner()
      source.buffer=resource
      source.playbackRate.value=rate*speed
      gain.gain.value=c.volume/100*volume
      pan.pan.value=c.pan/100
      source.connect(gain).connect(pan).connect(audio.destination)
      voices.add(source)
      source.onended=()=>{ voices.delete(source); source.disconnect(); gain.disconnect(); pan.disconnect() }
      source.start(now+Math.max(0,c.frame-from)/60/speed,offset)
      source.stop(now+(Math.min(end,c.frame+c.duration)-from)/60/speed)
    }
    return now
  }
  return {schedule,silence}
}
