import {svg} from './site.js'
export {svg}
export const $=id=>document.getElementById(id)
export const size=n=>n<1e6?(n/1000).toFixed(1)+' KB':(n/1e6).toFixed(2)+' MB'
export const base=name=>name.replace(/\.[^.]+$/,'')
export function error(msg=''){
 $('error').textContent=msg
 $('error').hidden=!msg
}
export function busy(status='',pct){
 $('wait').hidden=!status
 $('status').textContent=status
 $('run').disabled=!!status
 const bar=document.querySelector('progress')
 if(pct===undefined)bar.removeAttribute('value')
 else bar.value=pct
}
export function init(open,cleanup,stop){
 const main=document.querySelector('main')
 function clear(){
  cleanup()
  busy();error()
  main.classList.remove('active')
  document.querySelector('.work').hidden=true
  $('zone').hidden=false
  $('file').value=''
 }
 function choose(file){
  if(!file)return
  clear()
  $('filename').textContent=file.name
  $('detail').textContent=size(file.size)
  main.classList.add('active')
  document.querySelector('.work').hidden=false
  $('zone').hidden=true
  open(file)
 }
 $('pick').onclick=$('change').onclick=()=>$('file').click()
 $('remove').onclick=clear
 $('cancel').onclick=()=>{if(stop())clear()}
 $('file').onchange=e=>choose(e.target.files[0])
 window.ondragover=e=>{e.preventDefault();main.classList.add('dropping')}
 window.ondragleave=e=>{if(!e.relatedTarget)main.classList.remove('dropping')}
 window.ondrop=e=>{e.preventDefault();main.classList.remove('dropping');choose(e.dataTransfer.files[0])}
}
