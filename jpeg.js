// Baseline JPEG entropy optimisation. Retain every quantised DCT coefficient,
// quantisation table, component sampling factor and restart interval.
const be=(b,i)=>b[i]*256+b[i+1]
const invalid=()=>{throw Error('Unsupported JPEG coding')}
function decoder(buf,offset,tables){
 for(let i=offset;i<buf.length;){
  let id=buf[i++],tree=new Int16Array(131072),fast=new Uint32Array(1024),code=0,k=i+16
  if((id&~19)||tables[id]||k>buf.length)invalid()
  tree.fill(-1)
  for(let len=1;len<=16;len++){
   for(let j=0,total=buf[i++];j<total;j++){
    if(k>=buf.length||code>=1<<len)invalid()
    let symbol=buf[k++]
    tree[(1<<len)+code]=symbol
    if(len<=10)fast.fill((symbol<<8)|len,code<<(10-len),(code+1)<<(10-len))
    code++
   }
   code*=2
  }
  tables[id]={tree,fast};i=k
 }
}
function lengths(frequency){
 const items=[]
 for(let i=0;i<frequency.length;i++)if(frequency[i])items.push({sum:frequency[i],indices:[i]})
 if(!items.length)invalid()
 // JPEG reserves all-ones for padding. Add one virtual symbol then discard it.
 items.push({sum:1,indices:[256]})
 let depth=new Uint8Array(257)
 while(items.length>1){
  items.sort((a,b)=>b.sum-a.sum)
  let a=items.pop(),b=items.pop(),indices=a.indices.concat(b.indices)
  for(let id of indices)depth[id]++
  items.push({sum:a.sum+b.sum,indices})
 }
 let bins=new Array(258).fill(0),ids=[]
 for(let i=0;i<257;i++)if(depth[i]){bins[depth[i]]++;if(i!==256)ids.push(i)}
 for(let i=bins.length-1;i>16;i--)while(bins[i]>0){
  let j=i-2;while(j>0&&!bins[j])j--
  if(bins[i]<2||!j)invalid()
  bins[i]-=2;bins[i-1]++;bins[j]--;bins[j+1]+=2
 }
 let longest=16;while(!bins[longest])longest--
 bins[longest]--
 ids.sort((a,b)=>depth[a]-depth[b]||a-b)
 let code=0,k=0,enc=[]
 for(let len=1;len<=16;len++){
  for(let n=0;n<bins[len];n++)enc[ids[k++]]=[code++,len]
  code<<=1
 }
 return {data:bins.slice(1,17).concat(ids),enc}
}
// Read ahead only within a restart interval. The token includes every
// amplitude bit as well as the run/size symbol, including DC differences.
function reader(src,idx,tables){
 let left=0,bits=0
 function token(id){
  while(left<24&&idx<src.length){
   const byte=src[idx]
   if(byte===255&&src[idx+1]!==0)break
   idx+=byte===255?2:1;bits=(bits<<8)|byte;left+=8
  }
  const {fast,tree}=tables[id]
  const entry=left>=10?fast[(bits>>>(left-10))&1023]:0
  let val
  if(entry){left-=entry&255;val=entry>>>8}
  else{
   let code=1
   do{
    if(!left||code>=65536)invalid()
    code=code*2+((bits>>>--left)&1);val=tree[code]
   }while(val<0)
  }
  const len=val&15
  if(left<len){
   if(idx>=src.length)invalid()
   const byte=src[idx++]
   if(byte===255&&src[idx++]!==0)invalid()
   bits=(bits<<8)|byte;left+=8
   if(left<len)invalid()
  }
  left-=len
  return (val<<16)|((bits>>>left)&((1<<len)-1))
 }
 function marker(){
  if(left>7||src[idx++]!==255)invalid()
  left=bits=0
  return src[idx++]
 }
 return {token,marker,finished:()=>idx===src.length}
}
function optimise(b,segments,sos,scanStart,progress){
 let tables={},sof,restart=0
 for(let {id,block,offset} of segments){
  if(id===0xc4)decoder(block,offset,tables)
  if(id===0xc0)sof=block.subarray(offset)
  if(id===0xdd)restart=be(block,offset)
 }
 if(!sof||sof[0]!==8||sof[5]!==sos[0]||sos.at(-3)!==0||sos.at(-2)!==63||sos.at(-1)!==0)invalid()
 let bh=1,bv=1,seq=[],freq={},enc={}
 for(let i=0;i<sos[0];i++){
  let cid=sos[1+i*2],ht=sos[2+i*2],j=6
  for(;j<sof.length&&sof[j]!==cid;j+=3){}
  if(j>=sof.length)invalid()
  let h=sof[j+1]>>4,v=sof[j+1]&15
  bh=Math.max(bh,h);bv=Math.max(bv,v)
  let dc=ht>>4,ac=16+(ht&15)
  if(!h||!v||h>4||v>4||!tables[dc]||!tables[ac])invalid()
  freq[dc]??=new Uint32Array(256);freq[ac]??=new Uint32Array(256)
  for(let q=0;q<(sos[0]===1?1:h*v);q++)seq.push([dc,ac])
 }
 if(sos[0]===1)bh=bv=1
 let count=Math.ceil(be(sof,3)/(bh*8))*Math.ceil(be(sof,1)/(bv*8))
 if(count>4000000||!count||!seq.length||seq.length>10)invalid()
 let dst,pos=0
 function run(pass,check){
  const source=reader(b,scanStart,tables)
  let bits=0,value=0
  function push(code,n){
   bits+=n;value=(value<<n)|code
   while(bits>=8){
    bits-=8;let byte=value>>>bits&255
    if(pos>=dst.length-2)invalid()
    dst[pos++]=byte;if(byte===255)dst[pos++]=0
   }
   value&=(1<<bits)-1
  }
  function symbol(id){
   const token=source.token(id),val=token>>>16
   if(pass===0)freq[id][val]++
   else if(pass===1){let pair=enc[id][val];push(pair[0],pair[1]);push(token&65535,val&15)}
   else if(check.token(id)!==token)invalid()
   return val
  }
  for(let m=0;m<count;m++){
   if(progress&&!(m%16384))progress(Math.floor((pass+m/count)*100/3))
   if(m&&restart&&m%restart===0){
    if(pass===1&&bits)push((1<<(8-bits))-1,8-bits)
    const mark=source.marker()
    if((mark&248)!==208||(check&&check.marker()!==mark))invalid()
    if(pass===1){dst[pos++]=255;dst[pos++]=mark}
   }
   for(let [dc,ac] of seq){
    if(symbol(dc)>11)invalid()
    for(let k=1;k<64;){
     let code=symbol(ac);if(!code)break
     if(code!==240&&(!(code&15)||(code&15)>10))invalid()
     k+=1+(code>>4);if(k>64)invalid()
    }
   }
  }
  if(pass===1&&bits)push((1<<(8-bits))-1,8-bits)
  if(source.marker()!==217||!source.finished())invalid()
  if(check&&(check.marker()!==217||!check.finished()))invalid()
 }
 run(0)
 let dht=[]
 for(let key in freq){
  let h=lengths(freq[key]);enc[key]=h.enc;dht.push(+key,...h.data)
 }
 dst=new Uint8Array(b.length-scanStart+512)
 run(1)
 if(pos+2>dst.length)invalid()
 dst[pos++]=255;dst[pos++]=217
 const newTables={},scan=dst.subarray(0,pos)
 decoder(new Uint8Array(dht),0,newTables)
 // Compare the two streams directly. No pair of full-resolution RGBA
 // frames is needed, even on a 100+ MP camera image.
 run(2,reader(scan,0,newTables))
 let l=dht.length+2
 return [new Uint8Array([255,196,l>>8,l&255,...dht]),scan]
}
export function jpeg(b,remove,join,check,progress){
 let i=2,segments=[],width=0,height=0
 while(i<b.length){
  let start=i;if(b[i++]!==255)invalid()
  while(b[i]===255)i++
  let id=b[i++],length=be(b,i);if(length<2||i+length>b.length)invalid()
  const block=b.subarray(start,i+length),offset=i+2-start
  i+=length
  if([192,193,194].includes(id)){height=be(block,offset+1);width=be(block,offset+3)}
  if(remove&&(id===254||id===237||id===225&&block[offset]!==69))continue
  if(id===218){
   check(width,height)
   let base=[b.subarray(0,2),...segments.map(s=>s.block)]
   let parts=[...base,b.subarray(start)]
   const size=arr=>arr.reduce((n,x)=>n+x.length,0)
   try{
    let [dht,scan]=optimise(b,segments,block.subarray(offset),i,progress)
    let candidate=[base[0],...segments.filter(s=>s.id!==196).map(s=>s.block),dht,block,scan]
    if(size(candidate)<size(parts))parts=candidate
   }catch{/* Progressive and unusual scan types keep the exact original scan. */}
   return {bytes:size(parts)<b.length?join(parts):b,width,height}
  }
  segments.push({id,block,offset})
 }
 invalid()
}
