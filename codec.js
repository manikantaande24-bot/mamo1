import pako from './engine/pako.js'
import {jpeg} from './jpeg.js'
const u8=arr=>new Uint8Array(arr)
export function join(parts){
 let out=u8(parts.reduce((n,b)=>n+b.length,0)),offset=0
 for(let b of parts){out.set(b,offset);offset+=b.length}
 return out
}
const table=Array.from({length:256},(_,k)=>{for(let i=0;i<8;i++)k=k&1?0xedb88320^(k>>>1):k>>>1;return k})
export function crc32(data){
 let crc=-1;for(let i=0;i<data.length;i++)crc=table[(crc^data[i])&255]^(crc>>>8)
 return (crc^-1)>>>0
}
const text=(b,i,n)=>String.fromCharCode(...b.subarray(i,i+n))
const bad=()=>{throw Error('The image is damaged or unsupported.')}
export const check=(w,h)=>{
 if(!w||!h)bad()
 if(w*h>250000000)throw Error('The image exceeds 250 megapixels.')
 if(w>32767||h>32767)throw Error('The image exceeds 32,767 pixels on one side.')
}
function idat(data){
 const out=u8(data.length+12),v=new DataView(out.buffer)
 v.setUint32(0,data.length);out.set([73,68,65,84],4);out.set(data,8);v.setUint32(out.length-4,crc32(out.subarray(4,-4)))
 return out
}
function predict(type,a,b,c){
 if(type===0)return 0
 if(type===1)return a
 if(type===2)return b
 if(type===3)return (a+b)>>1
 let x=Math.abs(b-c),y=Math.abs(a-c),z=Math.abs(a+b-2*c)
 return x<=y&&x<=z?a:y<=z?b:c
}
// Undo PNG row filters byte-for-byte, then choose a lower-cost predictor per row.
function optimiseRows(raw,stride,bpp,height){
 let prev=u8(stride),row=u8(stride),tmp=u8(stride),next=u8(stride)
 for(let y=0;y<height;y++){
  let start=y*(stride+1),kind=raw[start];if(kind>4)bad()
  for(let x=0;x<stride;x++)row[x]=raw[start+1+x]+predict(kind,x>=bpp?row[x-bpp]:0,prev[x],x>=bpp?prev[x-bpp]:0)
  let best=Infinity
  for(let mode=0;mode<5;mode++){
   let score=0
   for(let x=0;x<stride;x++){
    let v=tmp[x]=row[x]-predict(mode,x>=bpp?row[x-bpp]:0,prev[x],x>=bpp?prev[x-bpp]:0)&255
    score+=v>127?256-v:v
    if(score>=best)break
   }
   if(score<best){best=score;raw[start]=mode;next.set(tmp)}
  }
  raw.set(next,start+1);[prev,row]=[row,prev]
 }
}
// For large PNGs pass the original filtered rows through a bounded
// inflater/deflater pipeline without allocating a full pixel buffer.
function repack(input,size,progress){
 const unpack=new pako.Inflate({chunkSize:131072})
 const pack=new pako.Deflate({level:6,memLevel:8,chunkSize:131072})
 let at=0,total=0,previous=0,parts=[]
 pack.onData=chunk=>{total+=chunk.length;if(total<input.length)parts.push(chunk)}
 unpack.onData=piece=>{
  at+=piece.length
  if(at>size)bad()
  const percent=Math.floor(at/size*100)
  if(progress&&percent!==previous){previous=percent;progress(percent)}
  if(total<input.length&&!pack.push(piece,false))bad()
 }
 unpack.push(input,true)
 if(unpack.err||!unpack.ended||at!==size)bad()
 if(total>=input.length)return input
 if(!pack.push(new Uint8Array(0),true)||pack.err)bad()
 return total<input.length?join(parts):input
}
function png(b,remove,progress){
 let v=new DataView(b.buffer,b.byteOffset,b.byteLength),w=v.getUint32(16),h=v.getUint32(20)
 check(w,h)
 let offset=8,parts=[b.subarray(0,8)],packed=[],idx=-1,ended=false
 while(offset+12<=b.length){
  let l=v.getUint32(offset),tag=text(b,offset+4,4),end=offset+12+l
  if(end>b.length)bad()
  if(tag==='acTL')throw Error('Animated PNG files are not supported.')
  if(tag==='IDAT'){
   if(idx<0)idx=parts.length
   packed.push(b.subarray(offset+8,end-4))
  }else if(!(remove&&['tEXt','zTXt','iTXt','tIME'].includes(tag)))parts.push(b.subarray(offset,end))
  offset=end;if(tag==='IEND'){ended=true;break}
 }
 if(!ended||idx<0)bad()
 let bits=b[24]*[1,0,3,1,2,0,4][b[25]],stride=Math.ceil(w*bits/8),size=h*(stride+1),best=join(packed)
 if(!b[28]&&size>100000000&&size<=512000000){
  best=repack(best,size,progress)
 }else if(!b[28]&&size>0&&size<=100000000){
  let raw=u8(size),at=0,inflate=new pako.Inflate()
  inflate.onData=piece=>{if(at+piece.length>size)bad();raw.set(piece,at);at+=piece.length}
  inflate.push(best,true)
  if(inflate.err||at!==size)bad()
  for(let round=0;round<2;round++){
   if(round)optimiseRows(raw,stride,Math.ceil(bits/8),h)
   let stream=pako.deflate(raw,{level:9,memLevel:9})
   if(stream.length<best.length)best=stream
  }
 }
 parts.splice(idx,0,idat(best))
 return {bytes:join(parts),width:w,height:h}
}
let wasm
async function losslessWebP(bytes){
 if(!wasm){
  const stop=()=>{throw Error('WebP encoder stopped')}
  const env={a:()=>0,b:size=>{try{if(size>512*1024*1024)return 0;wasm.f.grow(Math.ceil((size-wasm.f.buffer.byteLength)/65536));return 1}catch{return 0}},c:stop,d:()=>{},e:stop}
  let buffer=await (await fetch(new URL('./engine/webp_codec.wasm',import.meta.url))).arrayBuffer()
  wasm=(await WebAssembly.instantiate(buffer,{a:env})).instance.exports;wasm.g()
 }
 const {f:mem,k:alloc,l:free,i:decode,h:encode,j:release}=wasm
 let buffer=alloc(bytes.length),info=alloc(12),rgba=0,encoded=0
 try{
  if(!buffer||!info)bad()
  new Uint8Array(mem.buffer).set(bytes,buffer)
  rgba=decode(buffer,bytes.length,info,info+4)
  if(!rgba)bad()
  const [w,h]=new Uint32Array(mem.buffer,info,2)
  check(w,h)
  encoded=encode(rgba,w,h,100,1,info+8)
  if(!encoded)bad()
  const size=new Uint32Array(mem.buffer,info+8,1)[0]
  const result=new Uint8Array(mem.buffer,encoded,size).slice()
  const checkPtr=decode(encoded,size,info,info+4)
  if(!checkPtr)bad()
  try{
   let raw=new Uint8Array(mem.buffer)
   for(let i=0;i<w*h*4;i++)if(raw[rgba+i]!==raw[checkPtr+i])return bytes
  }finally{release(checkPtr)}
  return result
 }finally{if(rgba)release(rgba);if(encoded)release(encoded);free(info);free(buffer)}
}
async function webp(b,remove){
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength)
 let chunks=[b.slice(0,12)],idx=12,vp8x,exif=false,xmp=false,width=0,height=0
 while(idx+8<=b.length){
  let type=text(b,idx,4),size=view.getUint32(idx+4,true),end=idx+8+size+(size%2)
  if(end>b.length)bad()
  if(type==='ANIM'||type==='ANMF')throw Error('Animated WebP files are not supported.')
  if(type==='VP8X'){vp8x=b.slice(idx,end);chunks.push(vp8x)}
  else if(type==='XMP '&&remove)xmp=true
  else{
   if(type==='VP8L'){let n=view.getUint32(idx+9,true);width=1+(n&16383);height=1+((n>>>14)&16383)}
   if(type==='VP8 '){width=view.getUint16(idx+14,true)&16383;height=view.getUint16(idx+16,true)&16383}
   chunks.push(b.subarray(idx,end))
  }
  idx=end
 }
 check(width,height)
 if(vp8x&&xmp)vp8x[8]&=~4
 let data=join(chunks);new DataView(data.buffer).setUint32(4,data.length-8,true)
 if(chunks.length===2&&text(data,12,4)==='VP8L'&&width*height<=12000000){
  try{let candidate=await losslessWebP(data);if(candidate.length<data.length)data=candidate}catch{wasm=null}
 }
 return {bytes:data,width,height}
}
export async function optimise(bytes,remove=true,progress){
 let type,result
 if(bytes[0]===137&&text(bytes,1,3)==='PNG'){type='image/png';result=png(bytes,remove,progress)}
 else if(bytes[0]===255&&bytes[1]===216){type='image/jpeg';result=jpeg(bytes,remove,join,check,progress)}
 else if(text(bytes,0,4)==='RIFF'&&text(bytes,8,4)==='WEBP'){type='image/webp';result=await webp(bytes,remove)}
 else throw Error('Choose a JPG, PNG or WebP file.')
 check(result.width,result.height)
 return {...result,type}
}
