import {check} from './codec.js'

// Inspect before allocating a bitmap and reject animations instead of flattening them.
function inspect(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4))
 function format(type,width,height){check(width,height);return {type,width,height}}
 if(v.getUint16(0)===0xffd8){
  let i=2
  while(i+4<=bytes.length&&bytes[i]===255){
   while(bytes[i]===255)i++
   const marker=bytes[i++],n=v.getUint16(i)
   if(n<2||marker===218||marker===217)break
   if([192,193,194].includes(marker))return format('image/jpeg',v.getUint16(i+5),v.getUint16(i+3))
   i+=n
  }
 }else if(tag(0)==='\x89PNG'){
  for(let i=8;i+12<=bytes.length;i+=v.getUint32(i)+12){
   if(tag(i+4)==='acTL')throw Error('Animated PNG files are not supported.')
   if(tag(i+4)==='IDAT')return format('image/png',v.getUint32(16),v.getUint32(20))
  }
 }else if(tag(0)==='RIFF'&&tag(8)==='WEBP'){
  let result
  for(let i=12;i+8<=bytes.length;){
   const name=tag(i),n=v.getUint32(i+4,true)
   if(name==='ANIM'||name==='ANMF'||(name==='VP8X'&&(bytes[i+8]&2)))throw Error('Animated WebP files are not supported.')
   if(name==='VP8X')check((v.getUint32(i+12,true)&0xffffff)+1,(v.getUint32(i+15,true)&0xffffff)+1)
   if(name==='VP8 ')result=format('image/webp',v.getUint16(i+14,true)&16383,v.getUint16(i+16,true)&16383)
   if(name==='VP8L'){
    const d=v.getUint32(i+9,true)
    result=format('image/webp',1+(d&16383),1+((d>>>14)&16383))
   }
   i+=8+n+(n&1)
  }
  if(result)return result
 }
 throw Error('Choose a JPG, PNG or WebP file.')
}

// A PNG encoder ignores its quality argument. Quantise just the RGB channels
// in small strips and retain the alpha channel. Each trial starts from source.
function colourLevels(ctx,source,width,height,q){
 ctx.clearRect(0,0,width,height)
 ctx.drawImage(source,0,0)
 if(q===100)return
 const levels=Math.max(1,Math.round(Math.pow(255,q/100)))
 const map=Uint8Array.from({length:256},(_,k)=>Math.round(Math.round(k*levels/255)*255/levels))
 for(let y=0;y<height;y+=128){
  const strip=ctx.getImageData(0,y,width,Math.min(128,height-y)),d=strip.data
  for(let i=0;i<d.length;i+=4){d[i]=map[d[i]];d[i+1]=map[d[i+1]];d[i+2]=map[d[i+2]]}
  ctx.putImageData(strip,0,y)
 }
}

export async function target(file,input,amount,progress){
 const info=inspect(input),{type}=info,png=type==='image/png'
 const unavailable=()=>{throw Error('Use Lossless for this image on this device.')}
 // Avoid a pair of large full-size PNG buffers on memory-constrained devices.
 if(!self.OffscreenCanvas||!self.createImageBitmap||png&&info.width*info.height>64000000)unavailable()
 const source=await createImageBitmap(file)
 const {width,height}=source
 check(width,height)
 let canvas
 try{
  canvas=new OffscreenCanvas(width,height)
  let ctx
  if(!png&&canvas.getContext('bitmaprenderer')){
   canvas.getContext('bitmaprenderer').transferFromImageBitmap(source)
  }else{
   ctx=canvas.getContext('2d',{willReadFrequently:true})
   if(!ctx)unavailable()
   if(!png){ctx.drawImage(source,0,0);source.close()}
  }
  const goal=file.size*(100-amount)/100
  let best=null,bestQ=-1,lo=1,hi=100
  // Find the highest quality within budget. If it is unreachable, keep
  // the smallest useful result. Never offer a larger file than the original.
  let q=png?100:Math.round(96-amount*.53)
  for(let attempt=0;attempt<9&&lo<=hi;attempt++){
   progress(8+attempt*10)
   if(png)colourLevels(ctx,source,width,height,q)
   const blob=await canvas.convertToBlob({type,quality:q/100})
   if(!blob.size||blob.type!==type)unavailable()
   if(blob.size<=goal){
    if(q>bestQ){bestQ=q;best=blob}
    if(blob.size>=goal*.985||q===100)break
    lo=q+1
   }else{
    if(bestQ<0&&(!best||blob.size<best.size))best=blob
    hi=q-1
   }
   q=Math.floor((lo+hi)/2)
  }
  const smaller=best&&best.size<file.size
  return {type,width,height,smaller,custom:true,blob:smaller?best:file}
 }finally{
  source.close()
  if(canvas)canvas.width=0
 }
}
