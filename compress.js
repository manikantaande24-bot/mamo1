import {svg} from './site.js'
import {archive} from './archive.js'
const $=id=>document.getElementById(id),main=document.querySelector('main')
const size=n=>n<1000?n+' B':n<1e6?(n/1e3).toFixed(1)+' KB':(n/1e6).toFixed(2)+' MB'
const percent=(a,b)=>{let num=100*(a-b)/a;return num>0&&num<.1?'<0.1%':+num.toFixed(1)+'%'}
let items=[],runId=0,worker,active,building=false,timer
const slider=$('amount')
const reduction=()=>Number(slider.value)
function showTarget(){
 const value=reduction(),label=value?value+'% smaller':'Lossless'
 slider.style.setProperty('--level',100*value/Number(slider.max)+'%')
 slider.setAttribute('aria-valuetext',label)
 $('level').textContent=label
 const accepted=items.filter(item=>!item.error)
 const sum=accepted.reduce((total,item)=>total+item.file.size,0)
 $('estimate').textContent=value&&sum?(accepted.length>1?'Batch target':'Target')+' ≈ '+size(sum*(1-value/100)):''
 $('hint').textContent=value?'This is a target. Actual savings vary. Higher compression can reduce image quality.':'Keep the original quality. Move the slider right to reduce file size further.'
 $('quality').innerHTML=value?'Re-encoded images omit metadata':svg('ShieldCheck')+'Lossless compression'
 $('stripLabel').hidden=$('about').hidden=!!value
}
function restart(delay=0){
 clearTimeout(timer);cancel()
 for(const item of items){
  destroy(item)
  if(!item.rejected)item.error=null
  draw(item)
 }
 update()
 timer=delay&&items.length?setTimeout(()=>{timer=null;next()},delay):null
 if(!timer)next()
}
slider.oninput=()=>restart(400)
$('reset').onclick=()=>{if(reduction()){slider.value=0;restart()}}
showTarget()
function note(s=''){$('note').textContent=s;$('note').hidden=!s}
function download(blob,name){
 let url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
function destroy(item){
 if(item.originalURL)URL.revokeObjectURL(item.originalURL)
 if(item.outputURL)URL.revokeObjectURL(item.outputURL)
 item.blob=null;item.originalURL=item.outputURL=null
}
function update(){
 showTarget()
 const list=items.filter(i=>i.blob),pending=items.filter(i=>!i.error&&!i.blob).length
 const a=list.reduce((s,i)=>s+i.file.size,0),b=list.reduce((s,i)=>s+i.blob.size,0)
 $('results').hidden=!items.length;main.classList.toggle('active',!!items.length)
 $('summary').textContent=items.length+' image'+(items.length===1?'':'s')
 $('gain').textContent=pending?'Processing '+(items.length-pending+1)+' of '+items.length:!list.length?'No files ready':a>b?size(a-b)+' saved ('+percent(a,b)+')':'Original size retained'
 $('numbers').textContent=pending?'Checking image data and file size…':!list.length?'Check the message beside each image.':a>b?size(a)+' original · '+size(b)+' after compression':reduction()?'No smaller version found at this setting.':'No smaller lossless version found.'
 $('save').disabled=!!pending||!list.length||building
 $('save').innerHTML=svg(list.length>1?'FileArchive':'Download')+(building?'Preparing ZIP…':list.length>1?'Download ZIP':list[0]?.smaller?'Download Image':list.length?'Download Original':'Download')
 slider.disabled=$('reset').disabled=$('clear').disabled=$('strip').disabled=building
}
function draw(item){
 const {el,file,error,blob,smaller}=item
 el.replaceChildren()
 let thumbnail=document.createElement('button'),title=document.createElement('div'),name=document.createElement('b'),sub=document.createElement('p'),buttons=document.createElement('div')
 thumbnail.className='preview';thumbnail.innerHTML=svg('FileImage');thumbnail.disabled=!blob||!item.originalURL;thumbnail.title='Preview image';thumbnail.setAttribute('aria-label','Preview '+file.name)
 title.className='name';name.textContent=file.name;name.title=file.name;buttons.className='ops'
 title.append(name,sub);el.append(thumbnail,title)
 function action(icon,description,fn){
  let btn=document.createElement('button');btn.innerHTML=svg(icon);btn.title=description;btn.setAttribute('aria-label',description+' '+file.name);btn.onclick=fn;buttons.append(btn)
 }
 if(error){sub.className='error';sub.textContent=error}
 else if(blob){
  if(item.originalURL){
   const img=new Image();img.alt='';img.src=item.originalURL;thumbnail.replaceChildren(img);thumbnail.onclick=()=>preview(item)
  }else thumbnail.title="Preview unavailable on this device"
  sub.textContent=item.width+' × '+item.height+' · '+size(file.size)+(smaller?' to '+size(blob.size):' · Original retained')
  if(item.fallback)sub.textContent+=' · Used lossless mode due to browser limits'
  else if(item.custom&&blob.size>file.size*(1-reduction()/100))sub.textContent+=' · Target unavailable'
  let badge=document.createElement('span');badge.className='percent'+(smaller?'':' same');badge.textContent=smaller?percent(file.size,blob.size)+' saved':'0% saved'
  el.append(badge)
  if(item.originalURL)action('Eye','Compare',()=>preview(item))
  action('Download','Download',()=>download(blob,item.filename))
 }else sub.textContent=size(file.size)+' · '+(item===active?'Optimising…':'Waiting')
 action('X','Remove',()=>{if(building)return;items=items.filter(i=>i!==item);destroy(item);el.remove();if(active===item)cancel();update();next()})
 el.append(buttons)
}
async function decode(blob){
 const url=URL.createObjectURL(blob),img=new Image()
 try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
}
// Large JPEGs are verified in the worker by comparing each encoded
// coefficient. Only decode a small preview, never two full-size canvases.
async function smallPreview(blob,{type,width,height}){
 const scale=Math.min(1,1200/Math.max(width,height))
 const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
 const canvas=document.createElement('canvas')
 let decoder,frame
 try{
  if(type==='image/jpeg'&&typeof ImageDecoder!=='undefined'&&await ImageDecoder.isTypeSupported(type)){
   decoder=new ImageDecoder({data:blob.stream(),type,desiredWidth:w,desiredHeight:h})
   frame=(await decoder.decode()).image
  }else if(width*height<=64000000){
   frame=await createImageBitmap(blob,{resizeWidth:w,resizeHeight:h,resizeQuality:'medium'})
  }else return null
  canvas.width=w;canvas.height=h
  canvas.getContext('2d').drawImage(frame,0,0,w,h)
  return await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.9))
 }catch{return null}
 finally{frame?.close();decoder?.close();canvas.width=0}
}
async function verify(file,output){
 if(output.width*output.height>24000000){
  const before=await smallPreview(file,output)
  const after=before&&output.smaller?await smallPreview(output.blob,output):before
  return {w:output.width,h:output.height,ok:true,limited:true,before,after}
 }
 let original=await decode(file)
 const w=original.naturalWidth,h=original.naturalHeight
 if(!output.smaller)return {w,h,ok:true}
 const after=await decode(output.blob)
 if(w!==after.naturalWidth||h!==after.naturalHeight)return {w,h,ok:false}
 if(output.custom)return {w,h,ok:true}
 const c=document.createElement('canvas');c.width=Math.min(w,2048);c.height=Math.min(h,192)
 const ctx=c.getContext('2d',{willReadFrequently:true})
 for(let y=0;y<h;y+=c.height){
  for(let x=0;x<w;x+=c.width){
   let a=Math.min(w-x,c.width),b=Math.min(h-y,c.height)
   function pixels(image){
    ctx.clearRect(0,0,a,b);ctx.drawImage(image,x,y,a,b,0,0,a,b)
    return new Uint32Array(ctx.getImageData(0,0,a,b).data.buffer)
   }
   const left=pixels(original),right=pixels(after)
   for(let i=0;i<left.length;i++)if(left[i]!==right[i])return {w,h,ok:false}
  }
  if(y%1536===0)await new Promise(f=>setTimeout(f,0))
 }
 c.width=0
 return {w,h,ok:true}
}
function cancel(){runId++;worker?.terminate();worker=active=null}
function next(){
 if(active||timer)return
 let item=items.find(i=>!i.error&&!i.blob)
 if(!item){cancel();update();return}
 active=item;let id=++runId;draw(item);update()
 const fail=message=>{
  if(id!==runId)return
  item.error=message;draw(item);cancel();next()
 }
 try{
  worker??=new Worker(new URL('./image-worker.js',import.meta.url),{type:'module'})
  worker.onerror=()=>fail('Processing failed. Try another image or reload the tool.')
  worker.onmessage=async e=>{
   if(id!==runId)return
   let data=e.data
   if(data.progress!==undefined){
    item.el.querySelector('.name p').textContent=size(item.file.size)+' · Optimising '+data.progress+'%'
    return
   }
   if(data.error){fail(data.error);return}
   try{
    item.el.querySelector('.name p').textContent=size(item.file.size)+' · Checking result…'
    let {ok,w,h,limited,before,after}=await verify(item.file,data)
    if(id!==runId)return
    const smaller=ok&&data.smaller
    item.blob=smaller?data.blob:item.file
    const ext=data.type.split('/')[1].replace('jpeg','jpg')
    item.filename=smaller?item.file.name.replace(/\.[^./]+$/,'')+'-compressed.'+ext:item.file.name
    item.width=w;item.height=h;item.smaller=smaller
    item.limited=limited;item.custom=data.custom;item.fallback=data.fallback
    if(!limited||(before&&after)){
     item.originalURL=URL.createObjectURL(before||item.file)
     item.outputURL=URL.createObjectURL(after||item.blob)
    }
    draw(item);active=null;update();next()
   }catch{fail('Could not verify the image. No changes made.')}
  }
  worker.postMessage({file:item.file,strip:!reduction()&&$('strip').checked,amount:reduction()})
 }catch{fail('This browser could not start the compressor.')}
}
function add(files){
 if(building)return
 let skipped=0
 for(let file of files){
  if(items.length>=30){skipped++;continue}
  const el=document.createElement('div');el.className='entry'
  const item={el,file}
  if(file.size>100000000)item.rejected=item.error='File exceeds the 100 MB limit.'
  items.push(item);$('rows').append(el);draw(item)
 }
 note(skipped?'Up to 30 images per batch. '+skipped+' not added.':'')
 update();next()
}
$('files').onchange=e=>{add(e.target.files);e.target.value=''}
$('choose').onclick=()=>$('files').click()
window.ondragover=e=>{e.preventDefault();main.classList.add('dropping')}
window.ondragleave=e=>{if(!e.relatedTarget)main.classList.remove('dropping')}
window.ondrop=e=>{e.preventDefault();main.classList.remove('dropping');if(e.dataTransfer.files.length)add(e.dataTransfer.files)}
$('clear').onclick=()=>{clearTimeout(timer);timer=null;cancel();items.forEach(destroy);items=[];$('rows').replaceChildren();note();update()}
$('strip').onchange=()=>restart()
$('save').onclick=async()=>{
 let list=items.filter(i=>i.blob)
 if(!list.length||building)return
 if(list.length===1){download(list[0].blob,list[0].filename);return}
 building=true;update()
 try{download(await archive(list),'MamoTools-Images.zip')}catch{note('Could not create the ZIP. Please download each image separately.')}finally{building=false;update()}
}
function preview(item){
 $('before').src=item.originalURL;$('after').src=item.outputURL
 $('fileInfo').textContent=item.file.name+' · '+item.width+' × '+item.height+' · '+(item.smaller?(item.custom?'Target '+reduction()+'% · Saved '+percent(item.file.size,item.blob.size)+(item.limited?' · Scaled preview':''):item.limited?'Lossless · Scaled preview':'Pixels verified'):'Original retained')
 $('left').textContent='Before · '+size(item.file.size);$('right').textContent='After · '+size(item.blob.size)
 $('split').value=50;$('split').oninput();$('compare').showModal()
}
$('compare').onclose=()=>{for(const id of ['before','after'])$(id).removeAttribute('src')}
$('split').oninput=()=>document.querySelector('.beforeAfter').style.setProperty('--at',$('split').value+'%')
$('about').onclick=()=>$('metadata').showModal()
for(let el of [$('metadata'),$('compare')])el.querySelector('button').onclick=()=>el.close()
