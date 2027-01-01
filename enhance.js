import {$,base,busy,init,error,size,svg} from './media.js'
import {adjust,automatic} from './filters.js'
import {saveControls} from './save.js'
const downloads=saveControls()
const controls=[['light','Brightness',-100],['contrast','Contrast',-100],['colour','Saturation',-100],['warmth','Warmth',-100],['detail','Sharpness',0],['noise','Noise reduction',0]]
const original=$('original'),edited=$('edited'),clip=$('pair')
let file,source,params={},autoSettings,renderId,version=0,worker,timer,started=false
for(const [key,title,min] of controls){
 $('sliders').insertAdjacentHTML('beforeend','<label for="adjust-'+key+'">'+title+'<output id="'+key+'Value" for="adjust-'+key+'">0</output></label><input type="range" id="adjust-'+key+'" min="'+min+'" max="100" value="0">')
 $('adjust-'+key).oninput=()=>{
  params[key]=Number($('adjust-'+key).value)
  $(key+'Value').textContent=params[key]
  setMode(false);changed()
 }
}
function setMode(auto){
 $('strengthGroup').hidden=!auto
 $('auto').hidden=auto
 $('mode').innerHTML=svg(auto?'Sparkles':'Settings2')+(auto?'Auto enhance':'Custom settings')
 $('summary').textContent=auto?'Lighting, colour, sharpness and noise reduction are adjusted for this image.':'Each adjustment starts from your original file.'
}
function view(name){
 clip.className=name
 for(const k of ['before','after','split'])$(k).setAttribute('aria-pressed',String(k===name))
 if(name==='split'){$('compare').value=50;$('compare').oninput()}
}
for(const k of ['before','after','split'])$(k).onclick=()=>view(k)
$('compare').oninput=()=>clip.style.setProperty('--split',$('compare').value+'%')
function fit(){
 if(!source)return
 const box=clip.parentElement,s=Math.min(box.clientWidth/source.width,box.clientHeight/source.height)
 clip.style.width=source.width*s+'px';clip.style.height=source.height*s+'px'
}
new ResizeObserver(fit).observe(clip.parentElement)
function render(){
 if(!source)return
 const ctx=edited.getContext('2d'),result=ctx.createImageData(source.width,source.height)
 adjust(source.data,source.width,source.height,params,result.data)
 ctx.putImageData(result,0,0)
}
function strength(){
 if(!source)return
 const value=Number($('strength').value)
 $('amount').textContent=value+'%'
 for(const [key] of controls){
  params[key]=Math.round(autoSettings[key]*value/100)
  $('adjust-'+key).value=params[key]
  $(key+'Value').textContent=params[key]
 }
 changed()
}
function auto(){
 if(!source)return
 setMode(true);$('strength').value=100;view('after');strength()
}
$('strength').oninput=strength
$('auto').onclick=auto
$('reset').onclick=()=>{setMode(true);$('strength').value=0;view('after');strength()}
$('format').onchange=()=>changed(0)
function stop(){
 clearTimeout(timer);worker?.terminate();worker=null
 busy()
 $('run').hidden=!source
 return !source
}
function cleanup(){
 version++;source=file=null;started=false
 cancelAnimationFrame(renderId)
 stop();downloads.clear()
 $('outInfo').textContent='';$('manual').open=false
 original.width=edited.width=0
}
function changed(delay=350){
 if(!source)return
 if(clip.className==='before')view('after')
 cancelAnimationFrame(renderId);renderId=requestAnimationFrame(render)
 stop();downloads.clear();error()
 $('run').hidden=true;$('outInfo').textContent=''
 busy('Preparing full-size image…')
 timer=setTimeout(prepare,started?delay:0)
 started=true
}
async function open(f){
 const v=version
 $('summary').textContent='Analysing your image…'
 busy('Preparing the preview…')
 const inputs=document.querySelectorAll('.controls input,.controls select,#auto,#reset')
 inputs.forEach(el=>el.disabled=true)
 let photo
 try{
  if(f.size>1e8)throw Error('Select an image up to 100 MB.')
  if(!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Choose a JPG, PNG or WebP file.')
  photo=await createImageBitmap(f)
  if(v!==version)return
  const {width,height}=photo
  if(width*height>120e6||Math.max(width,height)>32767)throw Error('Use a photo up to 120 megapixels and 32,767 pixels per side.')
  const scale=Math.min(1,1152/Math.max(width,height))
  original.width=edited.width=Math.max(1,Math.round(width*scale))
  original.height=edited.height=Math.max(1,Math.round(height*scale))
  const ctx=original.getContext('2d',{willReadFrequently:true})
  ctx.imageSmoothingQuality='high';ctx.drawImage(photo,0,0,original.width,original.height)
  source=ctx.getImageData(0,0,original.width,original.height)
  $('detail').textContent=width+' × '+height+' · '+size(f.size)
  $('format').value=f.type.split('/')[1]
  file=f;fit()
  autoSettings=automatic(source.data,source.width,source.height)
  inputs.forEach(el=>el.disabled=false)
  auto()
 }catch(e){
  if(v!==version)return
  busy();$('summary').textContent='No preview available.'
  error(/^(Select|Use|Choose)/.test(e.message)?e.message:'Could not open this image. Try another JPG, PNG or WebP.')
 }finally{photo?.close()}
}
function prepare(){
 if(!source||worker)return
 error();$('run').hidden=true;busy('Enhancing at full resolution…')
 const format=$('format').value
 const w=worker=new Worker(new URL('./enhance-worker.js',import.meta.url),{type:'module'})
 w.onerror=()=>{if(w===worker){stop();error('Unable to export on this device. Try a smaller image.')}}
 w.onmessage=({data})=>{
  if(w!==worker)return
  if(data.progress!==undefined){busy(data.progress===92?'Encoding image…':'Enhancing at full resolution…',data.progress);return}
  stop()
  if(data.error){error(data.error);return}
  $('run').hidden=true
  const ext=format==='jpeg'?'jpg':format
  downloads.prepare(data.blob,base(file.name)+'-enhanced.'+ext,'Image')
  $('outInfo').textContent=ext.toUpperCase()+' · '+size(data.blob.size)+' · Full resolution'
 }
 w.postMessage({file,params,format})
}
$('run').onclick=prepare
init(open,cleanup,stop)
