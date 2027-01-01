import {optimise} from './codec.js'
import {target} from './target.js'
self.onmessage=async({data:{file,strip,amount}})=>{
 try{
  const input=new Uint8Array(await file.arrayBuffer())
  const progress=progress=>self.postMessage({progress})
  if(amount){
   try{
    self.postMessage(await target(file,input,amount,progress))
    return
   }catch(e){
    if(/^(Choose |Animated |The image )/.test(e.message))throw e
    // Keep large images usable if the local canvas encoder has a lower limit.
   }
  }
  let {type,bytes,width,height}=await optimise(input,strip,progress)
  const smaller=bytes.length<input.length
  self.postMessage({blob:smaller?new Blob([bytes],{type}):file,smaller,width,height,type,fallback:!!amount})
 }catch(e){
  self.postMessage({error:/^(Choose |Animated |The image )/.test(e.message)?e.message:'Unable to read this image. Please check the file.'})
 }
}
