import {$,svg} from './media.js'

// Keep the prepared file available until the user changes the source or settings.
// The download is a real link activated by the user's click, never a delayed click.
export function saveControls(){
 const link=$('save'),box=$('saveOptions')
 box.innerHTML='<div class="ways"><button type="button" id="saveAs" hidden>Save as…</button><button type="button" id="share" hidden>Share file</button><a id="openFile" target="_blank" rel="noopener">Open file</a></div><p role="status" id="saveStatus"></p>'
 const open=$('openFile'),pick=$('saveAs'),share=$('share'),status=$('saveStatus')
 let current=null
 const native=window.top===window.self&&typeof window.showSaveFilePicker==='function'
 function clear(){
  if(current)URL.revokeObjectURL(current.url)
  current=null;box.hidden=link.hidden=true
  link.removeAttribute('href');open.removeAttribute('href')
  status.textContent=''
 }
 function prepare(blob,name,label){
  clear()
  const file=new File([blob],name,{type:blob.type}),url=URL.createObjectURL(file)
  current={file,url}
  link.href=open.href=url;link.download=name
  link.innerHTML=svg('Download')+'Download '+label
  box.hidden=link.hidden=false
  pick.hidden=!native;pick.disabled=false
  share.hidden=true
  try{share.hidden=!navigator.canShare?.({files:[file]})}catch{}
  return url
 }
 link.onclick=()=>{
  status.textContent='Check your downloads. If nothing appears, '+(pick.hidden?'open the file and use your browser’s Save option.':'choose Save as… to select a folder.')
 }
 open.onclick=()=>{status.textContent='In the new tab, use the browser’s Save option or press Ctrl+S (⌘S on Mac).'}
 pick.onclick=async()=>{
  const task=current
  if(!task)return
  const {file}=task
  const extension=file.name.slice(file.name.lastIndexOf('.'))
  pick.disabled=true
  let stream
  try{
   const handle=await window.showSaveFilePicker({suggestedName:file.name,types:[{description:extension.slice(1).toUpperCase()+' file',accept:{[file.type]:[extension]}}]})
   if(task!==current)return
   status.textContent='Saving…'
   stream=await handle.createWritable()
   await stream.write(file);await stream.close()
   if(task===current)status.textContent='Saved as '+handle.name
  }catch(e){
   try{await stream?.abort()}catch{}
   if(task===current)status.textContent=e.name==='AbortError'?'Save cancelled. Your file is still ready.':'Save as is unavailable here. Use Download or Open file.'
  }finally{if(task===current)pick.disabled=false}
 }
 share.onclick=async()=>{
  const task=current
  try{await navigator.share({files:[task.file]})}
  catch(e){if(task===current&&e.name!=='AbortError')status.textContent='Sharing unavailable. Try Download or Open file.'}
 }
 clear()
 return {clear,prepare}
}
