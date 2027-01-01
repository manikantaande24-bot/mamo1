// A stored ZIP keeps the already compressed binary files intact.
export async function archive(items){
 const {crc32}=await import('./codec.js')
 let files=[],catalog=[],offset=0,total=0,names=new Set(),clock=new Date()
 const time=(clock.getHours()<<11)|(clock.getMinutes()<<5)|(clock.getSeconds()>>1)
 const date=((clock.getFullYear()-1980)<<9)|((clock.getMonth()+1)<<5)|clock.getDate()
 for(const {blob,filename} of items){
  let path=filename.replace(/[\\/]/g,'_'),count=1
  while(names.has(path.toLowerCase()))path=(++count)+'-'+filename.replace(/[\\/]/g,'_')
  names.add(path.toLowerCase())
  let name=new TextEncoder().encode(path),crc=crc32(new Uint8Array(await blob.arrayBuffer()))
  function entry(central){
   let header=new Uint8Array(central?46:30),v=new DataView(header.buffer),i=central?6:4
   v.setUint32(0,central?0x02014b50:0x04034b50,true)
   if(central){v.setUint16(4,20,true);v.setUint32(42,offset,true)}
   v.setUint16(i,20,true);v.setUint16(i+2,2048,true)
   v.setUint16(i+6,time,true);v.setUint16(i+8,date,true)
   v.setUint32(i+10,crc,true);v.setUint32(i+14,blob.size,true);v.setUint32(i+18,blob.size,true);v.setUint16(i+22,name.length,true)
   return header
  }
  files.push(entry(false),name,blob);catalog.push(entry(true),name)
  offset+=30+name.length+blob.size;total+=46+name.length
 }
 let end=new Uint8Array(22),v=new DataView(end.buffer)
 v.setUint32(0,0x06054b50,true);v.setUint16(8,items.length,true);v.setUint16(10,items.length,true)
 v.setUint32(12,total,true);v.setUint32(16,offset,true)
 return new Blob([...files,...catalog,end],{type:'application/zip'})
}
