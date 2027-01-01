import {adjust} from './filters.js'
self.onmessage=async({data:{file,params,format}})=>{
 let image,canvas
 try{
  image=await createImageBitmap(file)
  const {width:w,height:h}=image
  canvas=new OffscreenCanvas(w,h)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  if(!ctx)throw Error()
  if(format==='jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h)}
  ctx.drawImage(image,0,0);image.close()
  // An overlapping row on each edge prevents seams between strips.
  let previous
  for(let y=0;y<h;y+=128){
   const rows=Math.min(128,h-y),top=y?1:0,bottom=y+rows<h?1:0
   const src=ctx.getImageData(0,y-top,w,rows+top+bottom)
   if(top)src.data.set(previous,0)
   previous=src.data.slice((top+rows-1)*w*4,(top+rows)*w*4)
   const result=ctx.createImageData(w,rows)
   adjust(src.data,w,src.height,params,result.data,top,top+rows)
   ctx.putImageData(result,0,y)
   postMessage({progress:Math.floor(92*(y+rows)/h)})
  }
  const blob=await canvas.convertToBlob({type:'image/'+format,quality:.96})
  if(!blob.size||blob.type!=='image/'+format)throw Error()
  postMessage({blob})
 }catch{postMessage({error:'This browser could not export that size or format. Try PNG or a smaller image.'})}
 finally{image?.close();if(canvas)canvas.width=0}
}
