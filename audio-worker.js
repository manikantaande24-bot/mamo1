import {Input,BlobSource,Output,BufferTarget,Conversion,MP4,QTFF,WEBM,MATROSKA,Mp3OutputFormat,Mp4OutputFormat,WavOutputFormat} from './engine/mediabunny.min.mjs'
let input,info,registered=false
const send=message=>postMessage(message)
async function inspect(file){
 input=new Input({source:new BlobSource(file),formats:[MP4,QTFF,WEBM,MATROSKA]})
 const video=await input.getPrimaryVideoTrack(),track=await input.getPrimaryAudioTrack()
 if(!video)return send({error:'Choose a video with an audio track.'})
 if(!track)return send({error:'This video has no audio track. Choose a different video.'})
 const codec=await track.getCodec()
 const duration=await track.computeDuration()
 const channels=await track.getNumberOfChannels()
 const rate=await track.getSampleRate()
 let decode=false
 try{decode=await track.canDecode()}catch{}
 if(!decode&&codec!=='aac')return send({error:'Your browser cannot decode this audio track. Try another video or a recent version of Chrome.'})
 info={duration,channels,rate,codec,decode}
 send({info})
}
async function convert(format,bitrate){
 if(format==='mp3'&&!registered){
  const {registerMp3Encoder}=await import('./engine/mp3.mjs')
  registerMp3Encoder();registered=true
 }
 const {duration,channels,rate}=info
 const options={
  mp3:{type:'audio/mpeg',format:new Mp3OutputFormat(),audio:{codec:'mp3',bitrate,forceTranscode:true,numberOfChannels:Math.min(channels,2),sampleRate:rate===44100?44100:48000}},
  m4a:{type:'audio/mp4',format:new Mp4OutputFormat(),audio:{codec:'aac'}},
  wav:{type:'audio/wav',format:new WavOutputFormat(),audio:{codec:'pcm-s16'}}
 }[format]
 const expected=duration*(format==='wav'?rate*channels*2:format==='mp3'?bitrate/8:0)
 if(expected>512e6)return send({error:'The output would exceed 512 MB. Choose a smaller format or a shorter video.'})
 const output=new Output({format:options.format,target:new BufferTarget()})
 const job=await Conversion.init({input,output,tracks:'primary',video:{discard:true},audio:options.audio,tags:{}})
 if(!job.isValid)throw Error('Unsupported audio')
 let last=-1
 job.onProgress=f=>{
  const progress=Math.floor(f*100)
  if(progress!==last){last=progress;send({progress})}
 }
 await job.execute()
 const bytes=output.target.buffer
 if(!bytes||bytes.byteLength<48)throw Error('Empty track')
 const blob=new Blob([bytes],{type:options.type})
 send({blob,format})
}
self.onmessage=async({data})=>{
 try{
  if(data.file)await inspect(data.file)
  else await convert(data.format,data.bitrate)
 }catch(e){
  console.warn(e.message)
  send({error:data.file?'Could not open this video. Try an MP4, MOV, WebM or MKV file.':'Conversion failed for this track. Try another audio format or a shorter video.'})
 }
}
