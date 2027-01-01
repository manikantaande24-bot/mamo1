import {saveControls} from './save.js'
import {$,init,error,busy,base,svg,size} from './media.js'
const downloads=saveControls()
let worker,sourceURL,outputURL,file,info,converting=false
const duration=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].slice(t>=3600?0:1).map((n,i)=>i?String(n).padStart(2,'0'):n).join(':')
function clearOutput(){
 $('player').pause();$('player').removeAttribute('src');$('player').load()
 downloads.clear();$('result').hidden=true
 outputURL=null
}
function cleanup(){
 worker?.terminate();worker=null
 $('video').pause();$('video').removeAttribute('src');$('video').load()
 if(sourceURL)URL.revokeObjectURL(sourceURL)
 sourceURL=file=info=null
 clearOutput()
}
function lock(state){
 converting=state
 $('format').disabled=$('rate').disabled=state||!info
 $('run').disabled=state||!info
}
function options(){
 clearOutput();error()
 const format=$('format').value
 $('quality').hidden=format!=='mp3'
 $('run').innerHTML=svg('AudioLines')+'Convert to '+format.toUpperCase()
 $('explain').textContent=({mp3:'A compact audio file for listening and sharing.',wav:'Uncompressed 16-bit audio for editing. WAV files can be large.',m4a:'Save the original AAC audio without re-encoding.'})[format]
 if(info&&!info.decode)$('explain').textContent+=' Your browser supports direct extraction only for this track.'
}
function ready(track){
 info=track
 $('aac').disabled=track.codec!=='aac'
 for(let option of $('format').options)if(option.value!=='m4a')option.disabled=!track.decode
 $('format').value=track.decode?'mp3':'m4a'
 $('detail').textContent=[size(file.size),duration(track.duration),track.codec?.toUpperCase(),track.channels===1?'Mono':track.channels===2?'Stereo':track.channels+' channels'].filter(Boolean).join(' · ')
 busy();lock(false);options()
}
function finished({blob,format}){
 outputURL=downloads.prepare(blob,base(file.name)+'-audio.'+format,format.toUpperCase())
 $('player').src=outputURL
 $('outInfo').textContent=format.toUpperCase()+' · '+size(blob.size)
 $('result').hidden=false
 busy();lock(false);$('result').scrollIntoView({block:'nearest'})
}
function start(){
 worker?.terminate()
 const w=worker=new Worker(new URL('./audio-worker.js',import.meta.url),{type:'module'})
 function fail(msg){busy();lock(false);error(msg)}
 w.onerror=()=>{if(w===worker)fail('Could not run the audio converter. Reload this page and try again.')}
 w.onmessage=({data})=>{
  if(w!==worker)return
  if(data.info)return ready(data.info)
  if(data.error)return fail(data.error)
  if(data.blob)return finished(data)
  if(data.progress!==undefined)busy('Converting audio · '+data.progress+'%',data.progress)
 }
 busy('Reading audio track…');lock(true)
 w.postMessage({file})
}
function open(f){
 file=f
 $('vHint').textContent='Play your original video here.'
 $('video').src=sourceURL=URL.createObjectURL(file)
 $('format').value='mp3';options()
 if(file.size>2e9){lock(false);error('Choose a video up to 2 GB.');return}
 start()
}
$('video').onerror=()=>{if(file)$('vHint').textContent='Video preview unavailable in this browser. The audio track may still work.'}
$('player').onerror=()=>{if(outputURL)$('outInfo').textContent+=' · Preview unavailable'}
$('player').onplay=()=>$('video').pause()
$('video').onplay=()=>$('player').pause()
$('format').onchange=$('rate').onchange=options
$('run').onclick=()=>{
 if(!info||converting)return
 clearOutput();error();$('video').pause();lock(true)
 busy('Starting conversion…',0)
 worker.postMessage({format:$('format').value,bitrate:+$('rate').value*1000})
}
init(open,cleanup,()=>{if(!info)return true;info=null;start();return false})
