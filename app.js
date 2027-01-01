import {PdfAssets} from './pdf-assets.js'
import * as Shapes from './shapes.js'
import * as Objects from './objects.js'
const fontsReady=Objects.warmFonts()
import icons from './icons.js'
import * as PDF from './engine/pdf.min.mjs'
PDF.GlobalWorkerOptions.workerSrc='./engine/pdf.worker.min.mjs'
const $=id=>document.getElementById(id), main=document.querySelector('main'), view=$('view'), stack=$('stack'), thumbs=$('thumbs'), pop=$('popover'),modal=$('modal'),opt=$('options')
const svg=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>'
const btn=(i,label='',tip=label)=>'<button title="'+tip+'">'+(i?svg(i):'')+label+'</button>'
document.querySelectorAll('s').forEach(e=>e.outerHTML=svg(e.dataset.i))
document.querySelectorAll('button[title]').forEach(b=>b.setAttribute('aria-label',b.title))
const tools={Select:'MousePointer2',Text:'TextCursorInput',AddText:'Type',Highlight:'Highlighter',Draw:'Pencil',Shapes:'Shapes',Image:'Image',Sign:'Signature',Whiteout:'Eraser'}
const hints={Select:'Select and move edits',Text:'Replace an outlined line',AddText:'Insert a separate text box',Highlight:'Drag across the page to highlight',Draw:'Draw freehand',Shapes:'Insert a shape',Image:'Insert an image, move an object or lift an area',Sign:'Draw a signature',Whiteout:'Cover an area with white'}
for(const [key,icon] of Object.entries(tools)){
 let b=document.createElement('button');b.className='tool';b.id=key;b.innerHTML=svg(icon)+({Text:'Edit text',AddText:'Add text'}[key]||key)+(['Shapes','Image'].includes(key)?svg('ChevronDown').replace('<svg','<svg class="mini"'):'');b.title=hints[key];b.onclick=()=>activate(key);$('tools').append(b)
}
const clamp=(x,min,max)=>Math.max(min,Math.min(x,max)),copy=v=>structuredClone(v), rad=n=>n*Math.PI/180
const small=()=>matchMedia('(max-width:900px)').matches
main.classList.toggle('closed',small())
let pages=[],files=[],current=0,zoom=1,mode='Select',shape='Rectangle',selected=null,edit=null,gesture=null,serial=0,epoch=0,undo=[],redo=[],assets=[],saved='',timer,locked=false,scaleMode='auto',drag=-1,openAction='open'
const prefs={Draw:{color:'#29334d',size:3},Highlight:{color:'#ffdf29'},Shapes:{color:'#6745ea',size:3},Text:{color:'#17233c',size:20,bold:false,italic:false,family:'Arial'}}
function say(s,delay=2800){clearTimeout(timer);$('toast').textContent=s;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,delay)}
function busy(s){locked=!!s;$('busy').hidden=!s;$('busy').textContent=s||'';main.inert=locked;document.querySelector('header').inert=locked;document.querySelector('nav').inert=locked}
function dialog(title,html){modal.querySelector('h2').textContent=title;$('body').innerHTML=html;modal.showModal()}
$('close').onclick=()=>modal.close()
modal.onclick=e=>{if(e.target===modal&&e.target.closest('dialog')&&e.clientX<modal.getBoundingClientRect().left)modal.close()}
function menu(anchor,rows){
 if(!pop.hidden&&pop.anchor===anchor){pop.hidden=true;return}
 pop.className='';pop.anchor=anchor;pop.innerHTML='';pop.hidden=false
 for(let [icon,name,fn,disabled] of rows){
  pop.insertAdjacentHTML('beforeend',btn(icon,name));let b=pop.lastChild;b.disabled=!!disabled;b.onclick=()=>{pop.hidden=true;fn()};if(icon==='Trash2')b.className='danger'
 }
 const r=anchor.getBoundingClientRect();pop.style.left=clamp(r.left,8,innerWidth-pop.offsetWidth-8)+'px';pop.style.top=(r.bottom+pop.offsetHeight+12>innerHeight?Math.max(6,r.top-pop.offsetHeight-5):r.bottom+5)+'px'
}
document.addEventListener('pointerdown',e=>{if(!pop.contains(e.target)&&!pop.anchor?.contains(e.target))pop.hidden=true})
$('help').onclick=()=>dialog('Using MamoTools','<p><b>Edit text</b> outlines editable lines. Select one and confirm that the box contains the original wording. Press Enter to replace it or Escape to cancel. <b>Add text</b> creates a separate box. The original font is used when the required letters are available. Check the font label for substitutions, or load a font from your device.</p><p><b>Select</b> lets you drag embedded images. For a full-page image choose <b>Image → Move image</b>. For a flattened sheet choose <b>Image → Move area</b> and outline the item on a white background.</p><p>Choose <b>Shapes</b>, then click to place or drag to draw. Hold Shift to keep equal width and height. Use the paint bucket for a solid fill.</p><p>Double-click edited text to revise it. Drag the corner to resize. Use Delete to remove a selection or Ctrl / ⌘ + Z to undo.</p><p>Some complex pages may be flattened on export. Scans have no editable text layer. Whiteout and Move area are visual edits. Never use this editor for secure redaction.</p><p>Files stay in this tab. Download before leaving.</p>')
$('rename').onclick=()=>{
 dialog('Rename PDF','<form><input class="field" id="newname" aria-label="Document name" maxlength="150" required><div class="row"><button class="primary">Rename</button></div></form>')
 let n=$('newname');n.value=$('filename').textContent.replace(/\.pdf$/i,'');n.select();n.form.onsubmit=e=>{e.preventDefault();if(n.value.trim()){$('filename').textContent=n.value.trim().replace(/\.pdf$/i,'')+'.pdf';modal.close()}}
}
const state=()=>JSON.stringify(pages)
function snapshot(){return {pages:state(),current}}
function track(before){if(before.pages===state())return;undo.push(before);if(undo.length>60)undo.shift();redo=[];controls()}
function history(from,to){
 finish();if(!from.length)return;to.push(snapshot());let prev=from.pop(),ps=JSON.parse(prev.pages)
 let same=pages.length===ps.length&&pages.every((p,i)=>p.id===ps[i].id&&p.turn===ps[i].turn)
 pages=ps;selectMode();if(!same)layout(prev.current);else{pages.forEach((p,i)=>redraw(i));if(prev.current!==current)goto(prev.current)}controls()
}
$('undo').onclick=()=>history(undo,redo);$('redo').onclick=()=>history(redo,undo)
function controls(){
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;$('prev').disabled=current<=0;$('next').disabled=current>=pages.length-1;$('remove').disabled=pages.length<=1
 $('page').value=current+1;$('count').textContent=$('total').textContent=pages.length
 $('less').disabled=zoom<=.1;$('more').disabled=zoom>=4;$('percent').innerHTML=Math.round(zoom*100)+'% '+svg('ChevronDown')
}
const frame=(p)=>p.turn%180?{w:p.h,h:p.w}:{w:p.w,h:p.h}
function autoScale(){
 const maxW=Math.max(...pages.map(p=>frame(p).w)),avail=view.clientWidth-(innerWidth<=812?26:56)
 let fitW=avail/maxW
 if(scaleMode==='page')fitW=Math.min(fitW,(view.clientHeight-104)/frame(pages[current]).h)
 if(scaleMode==='auto')fitW=Math.min(1,fitW)
 return clamp(fitW,.1,4)
}
function rescale(v){
 if(!pages.length)return
 finish();deselect();let el=stack.children[current],where=(view.scrollTop-el.offsetTop)/zoom
 scaleMode=typeof v==='string'?v:'manual';zoom=scaleMode==='manual'?clamp(v,.1,4):autoScale();layout(current,scaleMode==='page'?0:Math.max(0,where))
}
$('more').onclick=()=>rescale(Math.round(zoom*10+1)/10);$('less').onclick=()=>rescale(Math.round(zoom*10-1)/10);$('fit').onclick=()=>rescale('page')
$('percent').onclick=()=>menu($('percent'),[['Maximize','Fit page',()=>rescale('page')],['Scan','Fit width',()=>rescale('width')],...[.5,.75,1,1.25,1.5,2,3].map(x=>[null,x*100+'%',()=>rescale(x)])])
function toggle(){main.classList.toggle('closed');if(!small()&&scaleMode!=='manual')rescale(scaleMode)}
$('toggle').onclick=$('collapse').onclick=$('backdrop').onclick=toggle
let rTimer,wasSmall=small(),lastWidth=innerWidth
window.addEventListener('resize',()=>{clearTimeout(rTimer);rTimer=setTimeout(()=>{if(lastWidth===innerWidth)return;lastWidth=innerWidth;if(small()!==wasSmall){wasSmall=small();main.classList.toggle('closed',wasSmall)}if(scaleMode!=='manual')rescale(scaleMode)},150)})
function setCurrent(i){
 if(i!==current&&mode==='Text')$('toast').hidden=true
 thumbs.querySelector('.selected')?.classList.remove('selected');current=i;let t=thumbs.children[i];t?.classList.add('selected')
 if(t){let wrap=thumbs.parentElement,box=t.getBoundingClientRect(),bounds=wrap.getBoundingClientRect();if(box.bottom>bounds.bottom)wrap.scrollTop+=box.bottom-bounds.bottom+10;else if(box.top<bounds.top)wrap.scrollTop-=bounds.top-box.top+6}
 controls();if(mode==='Text'&&!edit)textStatus()
}
function goto(i,offset=0){
 if(!pages.length)return
 i=clamp(i,0,pages.length-1);if(i!==current){finish();deselect()}
 setCurrent(i);let sheet=stack.children[i];view.scrollTop=sheet.offsetTop-stack.children[0].offsetTop+offset*zoom
}
$('page').onfocus=e=>e.target.select();$('page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};$('page').onblur=e=>goto((parseInt(e.target.value)||1)-1)
$('prev').onclick=()=>goto(current-1);$('next').onclick=()=>goto(current+1)
let scrolling=false
view.addEventListener('scroll',()=>{pop.hidden=true;if(scrolling)return;scrolling=true;requestAnimationFrame(()=>{
 scrolling=false;if(gesture||!pages.length||edit)return;let y=view.scrollTop+view.clientHeight*.42
 let i=Array.from(stack.children).findIndex(el=>el.offsetTop+el.offsetHeight>y)
 if(i>=0&&i!==current){setCurrent(i);deselect()}
})})
function pageAction(action,i=current,to){
 finish();selectMode();let before=snapshot(),p=pages[i],dest=i
 if(action==='blank'){let {w,h}=frame(p);pages.splice(i+1,0,{id:++serial,source:-1,w,h,turn:0,marks:[]});dest++}
 if(action==='copy'){pages.splice(i+1,0,{...copy(p),id:++serial});dest++}
 if(action==='delete'){if(pages.length===1)return;pages.splice(i,1);dest=Math.min(i,pages.length-1);say('Page deleted. Undo to restore.')}
 if(action==='rotate'){p.turn=(p.turn+90)%360}
 if(action==='move'){pages.splice(to,0,pages.splice(i,1)[0]);dest=to}
 track(before);current=dest;if(scaleMode!=='manual')zoom=autoScale();layout(dest)
}
$('rotate').onclick=()=>pageAction('rotate');$('duplicate').onclick=()=>pageAction('copy');$('remove').onclick=()=>pageAction('delete')
$('add').onclick=()=>menu($('add'),[['FilePlus2','Blank page',()=>pageAction('blank')],['Files','Insert PDF',()=>pick('insert')]])
function pageMenu(b,i){menu(b,[['MoveUp','Move up',()=>pageAction('move',i,i-1),i===0],['MoveDown','Move down',()=>pageAction('move',i,i+1),i===pages.length-1],['RotateCw','Rotate',()=>pageAction('rotate',i)],['Copy','Duplicate',()=>pageAction('copy',i)],['Trash2','Delete',()=>pageAction('delete',i),pages.length<2]])}
let observer,thumbObserver,queue=[],running=0
function schedule(el,mini){
 if(el.rendering||el.ready)return;el.rendering=true;queue.push({el,mini,version:epoch});pump()
}
function pump(){
 while(queue.length&&running<3){
  queue.sort((a,b)=>Number(a.mini)-Number(b.mini))
  let {el,mini,version}=queue.shift();if(version!==epoch||!el.isConnected)continue
  running++;render(el,mini,version).catch(e=>{if(el.isConnected&&e.name!=='RenderingCancelledException'){console.error(e);say('This page could not be rendered.')}}).finally(()=>{el.rendering=false;running--;if(el.refresh&&el.isConnected){el.refresh=false;schedule(el,mini)}pump()})
 }
}
async function render(el,mini,version){
 let i=+el.dataset.idx,p=pages[i],{w,h}=frame(p),canvas=el.querySelector('canvas')
 let s=mini?Math.min(256/w,322/h):Math.min(zoom*Math.min(2.5,Math.max(1.55,devicePixelRatio)),Math.sqrt(12500000/(w*h)),8000/Math.max(w,h))
 canvas.width=Math.max(1,Math.round(w*s));canvas.height=Math.max(1,Math.round(h*s))
 if(p.source>=0){
  let page=await files[p.source].pdf.getPage(p.num)
  if(epoch!==version||!el.isConnected)return
  let vp=page.getViewport({scale:s,rotation:(page.rotate+p.turn)%360})
  let ctx=canvas.getContext('2d'),reader=Objects.objectReader(p,vp,!mini)
  el.mask=mask(p);ctx.folio=reader
  el.task=page.render({canvasContext:ctx,viewport:vp});await el.task.promise
  delete ctx.folio
  if(version!==epoch)return
  if(!mini){
   let info=reader.result();el.info=info
   files[p.source].info.set(p.num,{refs:info.refs,nt:info.nt,ni:info.ni})
  }
 }
 if(version!==epoch)return;el.ready=true;redraw(i)
 if(!mini)showTextTargets(i)
}
function layout(dest,offset=0){
 epoch++;queue=[];observer?.disconnect();thumbObserver?.disconnect()
 for(let el of stack.children)el.task?.cancel()
 stack.replaceChildren();thumbs.replaceChildren()
 observer=new IntersectionObserver(entries=>entries.forEach(e=>{
  let el=e.target;if(e.isIntersecting)schedule(el,false)
  else if(el.ready){el.querySelectorAll('canvas').forEach(c=>c.width=0);el.ready=false;el.querySelector('.targets')?.remove()}
 }),{root:view,rootMargin:'550px 400px'})
 thumbObserver=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting)schedule(e.target,true)}),{root:thumbs.parentElement,rootMargin:'300px'})
 pages.forEach((p,i)=>{
  let {w,h}=frame(p),el=document.createElement('div'),t=document.createElement('div')
  el.className='sheet';el.dataset.idx=i;el.style.width=w*zoom+'px';el.style.height=h*zoom+'px';el.setAttribute('aria-label','Page '+(i+1));el.innerHTML='<canvas></canvas><canvas class="layer"></canvas><div class="hit"></div>'
  let hit=el.lastChild;hit.onpointerdown=e=>start(e,i);hit.onpointermove=e=>move(e,i);hit.onpointerup=e=>end(e,i);hit.onpointercancel=()=>cancelGesture()
  hit.ondblclick=e=>{if(edit||mode!=='Select')return;let pt=point(e,i),m=hitMark(i,pt),line=sourceLine(i,pt);if(m?.kind==='Text')typeAt(i,m);else if(!m&&line)typeAt(i,null,pt,line)}
  hit.onpointerleave=()=>el.querySelector('.replacement')?.remove()
  stack.append(el);observer.observe(el)
  let scale=Math.min(114/w,151/h)
  t.className='thumb';t.dataset.idx=i;t.draggable=true;t.tabIndex=0;t.setAttribute('aria-label','Go to page '+(i+1))
  t.innerHTML='<div class="paper" style="width:'+w*scale+'px;height:'+h*scale+'px"><canvas></canvas><canvas class="layer"></canvas></div><span>'+(i+1)+'</span>'+btn('Ellipsis','','Page options')
  let b=t.lastChild;b.className='three';b.onclick=e=>{e.stopPropagation();pageMenu(b,i)}
  t.onkeydown=e=>{if(e.key==='Enter'&&e.target===t)t.click()}
  t.onclick=()=>{goto(i);if(small())main.classList.add('closed')}
  t.oncontextmenu=e=>{e.preventDefault();pageMenu(b,i)}
  t.ondragstart=e=>{drag=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move'}
  t.ondragover=e=>{if(drag>=0&&drag!==i){e.preventDefault();t.classList.add('over')}}
  t.ondragleave=()=>t.classList.remove('over');t.ondragend=()=>{drag=-1}
  t.ondrop=e=>{if(drag>=0){e.preventDefault();pageAction('move',drag,i);drag=-1}}
  thumbs.append(t);thumbObserver.observe(t)
 })
 schedule(stack.children[dest],false);goto(dest,offset);view.scrollLeft=(view.scrollWidth-view.clientWidth)/2
}
function coords(pt,w,h,angle){
 let {x,y}=pt
 switch((angle+360)%360){case 90:return{x:h-y,y:x};case 180:return{x:w-x,y:h-y};case 270:return{x:y,y:w-x};default:return{x,y}}
}
function markFrame(p,m){return frame({...p,turn:m.turn})}
function inMark(pt,p,m){let {w,h}=frame(p);return coords(pt,w,h,m.turn-p.turn)}
function box(p,m){
 let {w,h}=markFrame(p,m),a=coords(m,w,h,p.turn-m.turn),b=coords({x:m.x+m.w,y:m.y+m.h},w,h,p.turn-m.turn)
 return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)}
}
const font=Objects.font,mask=p=>(p.hidden||[]).join(',')
function hide(p,keys){p.hidden=Array.from(new Set([...(p.hidden||[]),...keys]))}
function paint(c,m){
 c.save();c.translate(m.x,m.y);let w=m.w,h=m.h
 c.lineJoin=c.lineCap='round';c.lineWidth=m.size||1;c.strokeStyle=c.fillStyle=m.color||'white'
 if(m.kind==='Lift'){
  c.fillStyle='#7255fc24';c.strokeStyle='#6445ec';c.lineWidth=1.5/zoom;c.setLineDash([5/zoom,4/zoom]);c.fillRect(0,0,w,h);c.strokeRect(0,0,w,h)
 }else if(m.kind==='Highlight'){c.globalAlpha=.44;c.fillRect(0,0,w,h)}
 else if(m.kind==='Whiteout'){c.fillStyle='#fff';c.fillRect(0,0,w,h)}
 else if(m.kind==='Text'){
  Objects.paintText(c,m)
 }else if(m.kind==='Shapes'){
  Shapes.paintShape(c,m)
 }else if(m.kind==='Draw'){
  c.beginPath();m.points.forEach(([x,y],j)=>j?c.lineTo(x*w,y*h):c.moveTo(x*w,y*h));c.stroke()
 }else c.drawImage(assets[m.asset],0,0,w,h)
 c.restore()
}
function redraw(i){
 let p=pages[i];if(!p)return
 for(let el of [stack.children[i],thumbs.children[i]]){
  if(!el?.ready)continue
  if(p.source>=0&&mask(p)!==el.mask){
   el.ready=false
   if(el.rendering)el.refresh=true
   else schedule(el,el!==stack.children[i])
   continue
  }
  let base=el.querySelector('canvas'),layer=el.querySelector('.layer')
  if(!p.marks.length){layer.width=0;continue}
  if(layer.width!==base.width||layer.height!==base.height){layer.width=base.width;layer.height=base.height}
  let c=layer.getContext('2d'),f=frame(p);c.resetTransform();c.clearRect(0,0,layer.width,layer.height);c.scale(layer.width/f.w,layer.height/f.h)
  for(let m of p.marks){
   if(m===edit?.m&&!m.text)continue
   let b=markFrame(p,m),o=coords({x:0,y:0},b.w,b.h,p.turn-m.turn);c.save();c.translate(o.x,o.y);c.rotate(rad(p.turn-m.turn));paint(c,m);c.restore()
  }
 }
 selectionBox()
}
function rectStyle(el,b){Object.assign(el.style,{left:b.x*zoom+'px',top:b.y*zoom+'px',width:b.w*zoom+'px',height:b.h*zoom+'px'})}
function selectionBox(){
 stack.querySelector('.selection')?.remove();stack.querySelector('.manipulating')?.classList.remove('manipulating')
 if(!selected||edit||gesture?.action==='create')return
 let {i,m}=selected,p=pages[i];if(!p?.marks.includes(m))return
 stack.children[i].classList.add('manipulating');let b=box(p,m),el=document.createElement('div');el.className='selection';rectStyle(el,{x:b.x-3/zoom,y:b.y-3/zoom,w:b.w+6/zoom,h:b.h+6/zoom});stack.children[i].append(el)
}
function deselect(){selected=null;selectionBox();options()}
// Edit mode is a picker, never an insertion tool. Only expose actual text runs.
function textCandidates(i){
 const p=pages[i],sheet=stack.children[i]
 if(!p||!sheet?.ready)return []
 const result=[]
 for(const line of sheet.info?.texts||[]){
  if(!line.keys.some(id=>p.hidden?.includes(id)))result.push({line,b:box(p,line)})
 }
 for(const m of p.marks)if(m.kind==='Text'&&m.text.trim())result.push({m,b:box(p,m)})
 return result
}
function textStatus(){
 const status=$('textStatus'),sheet=stack.children[current]
 status.hidden=mode!=='Text'||!!edit||!sheet
 if(status.hidden)return
 const n=sheet.querySelector('.targets')?.childElementCount||0
 status.textContent=!sheet.ready?'Checking for editable text…':n?'Choose an outlined line to replace it.':sheet.info?.images.some(img=>img.full)?'This page appears to be an image. No editable text detected.':'No editable text detected on this page.'
 status.classList.toggle('absent',sheet.ready&&!n)
}
function showTextTargets(i){
 const sheet=stack.children[i]
 if(!sheet)return
 sheet.querySelector('.targets')?.remove()
 if(mode!=='Text'||edit||!sheet.ready)return
 const layer=document.createElement('div');layer.className='targets';layer.setAttribute('aria-hidden','true')
 for(const {b} of textCandidates(i)){
  const item=document.createElement('span');rectStyle(item,b);layer.append(item)
 }
 sheet.append(layer)
 if(i===current)textStatus()
}
function pickLine(i,t){
 const choices=textCandidates(i)
 let winner=null,score=Infinity
 for(const candidate of choices){
  const b=candidate.b
  if(!inside(b,t,Math.min(4/zoom,b.h*.24)))continue
  const distance=Math.abs(t.y-b.y-b.h/2)/b.h+(inside(b,t)?0:2)
  if(distance<=score){winner=candidate;score=distance}
 }
 return winner
}
function selectMode(k='Select'){
 mode=k;selected=null;selectionBox();stack.querySelector('.replacement')?.remove()
 for(let b of $('tools').children){b.classList.toggle('active',b.id===mode||b.id==='Image'&&['Lift','Move image'].includes(mode));b.setAttribute('aria-pressed',b.id===mode||b.id==='Image'&&['Lift','Move image'].includes(mode))}
 stack.className=mode==='AddText'?'typing':['Select','Text'].includes(mode)?'':'drawing'
 stack.querySelectorAll('.targets').forEach(el=>el.remove())
 if(mode==='Text'){ $('toast').hidden=true;for(const el of stack.children)if(el.ready)showTextTargets(+el.dataset.idx) }
 textStatus();options()
}
function activate(k){
 finish();if(small())main.classList.add('closed')
 if(k==='Image'){
  menu($('Image'),[['Image','Insert image',()=>$('picture').click()],['MousePointer2','Move image',()=>{selectMode('Move image');say('Drag an image, including a full-page picture.')}],['SquareDashed','Move area',()=>{selectMode('Lift');say('Outline an item on white, then drag it. Export flattens this page’s background.',4000)}]])
  return
 }
 if(k==='Sign'){signature();return}
 if(k==='Shapes'){
  const anchor=$('Shapes')
  if(pop.anchor===anchor&&!pop.hidden){pop.hidden=true;return}
  pop.anchor=anchor;pop.className='shapeGrid';pop.replaceChildren();pop.hidden=false
  for(let s of Shapes.names){
   const b=document.createElement('button')
   b.title=s;b.setAttribute('aria-label',s);b.innerHTML=Shapes.icon(s)
   if(shape===s)b.className='active'
   b.onclick=()=>{pop.hidden=true;shape=s;selectMode('Shapes');say(s+' selected. Click to place or drag to draw.')}
   pop.append(b)
  }
  let r=anchor.getBoundingClientRect()
  pop.style.left=clamp(r.left+r.width/2-pop.offsetWidth/2,6,innerWidth-pop.offsetWidth-6)+'px'
  pop.style.top=(r.bottom+7)+'px';return
 }
 selectMode(k)
 if(k==='Whiteout')say('Visual cover only. Original content can still be extracted.',4300)
}
function choose(i,m){selectMode();selected={i,m};selectionBox();options()}
function deleteMark(){if(!selected)return;let {i,m}=selected,b=snapshot();pages[i].marks=pages[i].marks.filter(a=>a!==m);deselect();redraw(i);track(b)}
function options(){
 let m=edit?.m||selected?.m,k=m?.kind||(mode==='AddText'?'Text':mode),p=m||prefs[k]
 if(mode==='Text'&&!m)p=null
 opt.replaceChildren();opt.hidden=!p;opt.style.top=''
 if(!p)return
 const add=(s,fn)=>{opt.insertAdjacentHTML('beforeend',s);let el=opt.lastChild;if(fn)el.onclick=fn;return el}
 function change(key,v,refresh=false){
  let before=snapshot();p[key]=v
  if(prefs[k]&&!m?.keys)prefs[k][key]=v
  if(k==='Text'&&m)measure(m)
  if(edit){sizeEditor();edit.el.focus();redraw(edit.i)}
  else if(selected){redraw(selected.i);track(before)}
  if(refresh){options();if(edit)sizeEditor()}
 }
 if(k==='Text'){
  let family=add('<select id="family" aria-label="Font family"></select>')
  let list=Objects.fontChoices()
  if(m?.face)list.unshift('Original')
  for(let name of list)family.add(new Option(name==='Original'?Objects.style({...p,family:'Original'}).label:name,name))
  family.add(new Option('Load font…','upload'))
  family.value=p.family||'Arial'
  family.title=Objects.style(p).label
  family.onchange=()=>{
   if(family.value==='upload'){
    family.value=p.family||'Arial'
    let input=document.createElement('input');input.type='file';input.accept='.ttf,.otf,.woff,.woff2'
    input.onchange=async()=>{let f=input.files[0];if(!f)return;try{let id=await Objects.addFont(f);change('family',id,true)}catch{say('That font could not be loaded. Try another font file.')}}
    input.click()
   }else change('family',family.value,true)
  }
 }
 if(p.color){
  for(let c of (k==='Highlight'?['#ffdf29','#56ec99','#60c9ff','#ff7ab7']:['#17233c','#6745ea','#ed4248','#1473df'])){
   let chip=add('<button class="color" title="'+c+'" style="--c:'+c+'"></button>',()=>change('color',c,true));chip.classList.toggle('on',p.color===c)
  }
  let picker=add('<input type="color" aria-label="Custom colour" value="'+p.color+'">');picker.onchange=()=>change('color',picker.value,true)
 }
 if(p.size){
  add('<i></i>');let num=add('<input type="number" aria-label="Size" min="1" max="250" value="'+Math.round(p.size)+'">');num.onchange=()=>{num.value=clamp(Number(num.value),1,250);change('size',+num.value)}
 }
 if(k==='Shapes'){
  const kind=m?.shape||shape
  add('<i></i>')
  if(!Shapes.openShape(kind)){
   let fill=add(btn('PaintBucket','','Toggle fill'),()=>change('fill',!p.fill,true))
   fill.classList.toggle('active',!!p.fill);fill.setAttribute('aria-pressed',!!p.fill)
   if(p.fill){
    let picker=add('<input type="color" value="'+(p.fillColor||p.color)+'" aria-label="Fill colour" title="Fill colour">')
    picker.onchange=()=>change('fillColor',picker.value)
   }
  }
  let line=add(btn('SquareDashed','','Dashed outline'),()=>change('dashed',!p.dashed,true))
  line.classList.toggle('active',!!p.dashed);line.setAttribute('aria-pressed',!!p.dashed)
 }
 if(k==='Text'){
  add(btn('Bold','','Bold'),()=>change('bold',!p.bold,true)).classList.toggle('active',p.bold)
  add(btn('Italic','','Italic'),()=>change('italic',!p.italic,true)).classList.toggle('active',p.italic)
  if(selected&&!edit)add(btn('PenLine','','Edit text'),()=>typeAt(selected.i,m))
 }
 if(edit){
  add(btn('X','','Cancel text edit'),()=>finish(true))
  add(btn('Check','','Done'),()=>finish())
 }
 else if(selected){if(p.color)add('<i></i>');add(btn('Copy','','Duplicate edit'),()=>{let {i}=selected,b=snapshot(),n=copy(m);delete n.center;n.x+=12;n.y+=12;pages[i].marks.push(n);choose(i,n);redraw(i);track(b)});add(btn('Trash2','','Delete edit'),deleteMark).className='danger'}
 else add(btn('X','','Return to select'),()=>selectMode())
}
document.addEventListener('pointerdown',e=>{
 if(edit&&!opt.contains(e.target)&&e.target!==edit.el)finish()
 if(selected&&!opt.contains(e.target)&&!e.target.closest('.hit'))deselect()
},true)
const measure=Objects.measureText
function sizeEditor(){
 let {el,m,i}=edit,p=pages[i];measure(m);let {w}=markFrame(p,m)
 let orig=coords(m,markFrame(p,m).w,markFrame(p,m).h,p.turn-m.turn)
 rectStyle(el,{x:orig.x,y:orig.y,w:Math.max(8,Math.min(w-m.x,Math.max(m.w+14,112/zoom))),h:m.h+5/zoom})
 let st=Objects.style(m)
 el.style.transformOrigin='0 0';el.style.transform='rotate('+(p.turn-m.turn)+'deg)'
 el.style.font=font({...m,size:m.size*zoom});el.style.lineHeight='1.2';el.style.letterSpacing=(m.spacing||0)*zoom+'px'
 el.style.caretColor=m.color;el.style.color='transparent';el.style.background='transparent'
 if(st.embedded){el.style.fontWeight=m.bold?'700':'400';el.style.fontFamily=/playfair/i.test(st.name)?'Playfair Display':/inter/i.test(st.name)?'Mamo Inter':/times|serif|garamond/i.test(st.name)?'serif':'Arial'}
 let top=el.getBoundingClientRect().top-view.getBoundingClientRect().top
 opt.style.top=top<opt.offsetHeight+12?Math.max(10,Math.min(view.clientHeight-140,top+el.offsetHeight+12))+'px':''
 let family=$('family')
 if(family){
  if(m.family==='Original')family.options[0].text=st.label
  family.title=st.label;family.classList.toggle('substitute',!!st.fallback)
  if(!!st.fallback&&!edit.warned){say('Using a substitute. Choose Load font to match the original if you have the font file.',4400);edit.warned=true}
 }
}
function typeAt(i,m,pt,line,insertion=false){
 if(!m&&!line&&!(insertion&&mode==='AddText'))return
 finish();let p=pages[i],before=snapshot(),fresh=!m;selectMode(insertion?'AddText':'Text')
 stack.querySelectorAll('.targets').forEach(el=>el.remove())
 $('textStatus').hidden=true;$('toast').hidden=true
 if(!m){
  let {w,h}=frame(p);m={kind:'Text',turn:p.turn,...prefs.Text,x:clamp(pt.x,0,w-50),y:clamp(pt.y-prefs.Text.size*.5,0,h-prefs.Text.size*1.25),text:''}
  if(line){Object.assign(m,copy(line));hide(p,line.keys)}
  p.marks.push(m)
 }
 let el=document.createElement('textarea');el.placeholder='Type here';el.className='editor';el.setAttribute('aria-label',insertion?'New text':'Edit text');el.wrap='off';el.spellcheck=false;el.value=m.text;stack.children[i].append(el)
 edit={i,m,el,before,fresh,old:copy(m)};options();sizeEditor();redraw(i);el.focus({preventScroll:true});el.select()
 el.oninput=()=>{m.text=el.value;sizeEditor();redraw(i)}
 el.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();finish(true)}else if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();finish()}}
}
function finish(cancel=false){
 if(!edit)return
 let {i,m,before,el,fresh,old}=edit;edit=null;el.remove()
 const unchanged=['text','bold','italic','color','size','family'].every(k=>old[k]===m[k])
 if(cancel||unchanged||(!m.text.trim()&&fresh&&!m.keys)){
  pages[i]=JSON.parse(before.pages)[i]
 }else if(!m.text.trim())pages[i].marks=pages[i].marks.filter(v=>v!==m)
 selectMode();redraw(i);track(before)
}
function point(e,i){
 let el=stack.children[i],r=el.getBoundingClientRect(),{w,h}=frame(pages[i])
 return{x:clamp((e.clientX-r.left)/zoom,0,w),y:clamp((e.clientY-r.top)/zoom,0,h)}
}
const inside=(b,t,d=0)=>t.x>=b.x-d&&t.y>=b.y-d&&t.x<=b.x+b.w+d&&t.y<=b.y+b.h+d
function hitMark(i,t){
 let p=pages[i];return p.marks.findLast(m=>!m.fixed&&inside(box(p,m),t,3/zoom))
}
function near(i,t){
 if(selected?.i!==i)return false
 let b=box(pages[i],selected.m);return Math.hypot(t.x-b.x-b.w-3/zoom,t.y-b.y-b.h-3/zoom)<12/zoom
}
function originalAt(i,t,key,allowFull=false){
 let p=pages[i],info=stack.children[i]?.info
 return info?.[key]?.findLast(l=>!l.keys.some(id=>p.hidden?.includes(id))&&(!l.full||allowFull)&&inside(box(p,l),t,.75))
}
function sourceLine(i,t){return originalAt(i,t,'texts')}
function originalImage(i,t){return originalAt(i,t,'images',mode==='Move image')}
function pullImage(p,item){
 let {read,...m}=item
 let bitmap=read()
 m.asset=assets.push(bitmap)-1;hide(p,m.keys);p.marks.push(m);return m
}
function lift(i,m){
 let p=pages[i],el=stack.children[i],base=el.querySelector('canvas'),{w,h}=frame(p),sx=base.width/w,sy=base.height/h
 let c=document.createElement('canvas')
 let bitmap=base,region=m
 const full=el.info?.images.find(item=>item.full&&item.w>=p.w-.01&&item.h>=p.h-.01)
 if(full&&!p.turn&&!el.info.texts.length&&!p.hidden?.includes(full.keys[0])){
  try{bitmap=full.read();sx=bitmap.width/w;sy=bitmap.height/h}catch{}
 }
 c.width=Math.max(1,Math.round(m.w*sx));c.height=Math.max(1,Math.round(m.h*sy))
 c.getContext('2d').drawImage(bitmap,region.x*sx,region.y*sy,region.w*sx,region.h*sy,0,0,c.width,c.height)
 p.marks.pop();p.marks.push({...m,kind:'Whiteout',fixed:true});m.kind='Image';m.asset=assets.push(c)-1;p.marks.push(m);choose(i,m)
}
function start(e,i){
 if(e.button!==0||!e.isPrimary||gesture)return
 let p=pages[i],t=point(e,i),m=hitMark(i,t)
 setCurrent(i);stack.querySelector('.replacement')?.remove()
 if(mode==='Text'){
  e.preventDefault()
  const candidate=pickLine(i,t)
  if(!candidate){
   if(!stack.children[i].ready)say('The page is still loading. Try again when the outlines appear.')
   else if(textCandidates(i).length)say('No editable text here. Choose an outlined line.')
   else say('No change made. This page has no recognised editable lines.')
   return
  }
  typeAt(i,candidate.m,t,candidate.line)
  return
 }
 if(mode==='AddText'){
  e.preventDefault()
  if(pickLine(i,t)){say('There is already text here. Choose Edit text to replace it.');return}
  typeAt(i,null,t,null,true);return
 }
 let before=snapshot(),action='create'
 if(mode==='Select'||mode==='Move image'){
  let line=sourceLine(i,t)
  if(!m&&mode==='Select'&&line&&!near(i,t)&&stack.children[i].ready){e.preventDefault();typeAt(i,null,t,line);return}
  if(!m&&!near(i,t)){
   let item=originalImage(i,t)
   if(item){
    try{m=pullImage(p,item);redraw(i)}catch{say('Try Image → Move area to lift this part of the page.');return}
   }else if(mode==='Move image'){say('No separate image here. Use Image → Move area for a flattened page.');return}
   else if(originalAt(i,t,'images',true))say('This is a page-sized image. Use Image → Move area for one part.',2600)
  }
  if(e.pointerType==='touch'&&m&&!selected){choose(i,m);track(before);return}
  if(near(i,t)){m=selected.m;action='resize'}
  else if(m)action='move'
  else{deselect();return}
  choose(i,m)
 }else{
  m={kind:mode,...prefs[mode],turn:p.turn,...t,w:.1,h:.1,shape};if(mode==='Draw')m.points=[[0,0]];p.marks.push(m)
 }
 e.currentTarget.setPointerCapture(e.pointerId)
 gesture={i,m,before,t,action,old:copy(m),pts:[t],id:e.pointerId,mode}
}
function move(e,i){
 let t=point(e,i),p=pages[i],g=gesture
 if(!g){
  if(mode==='Text'){
   const hit=pickLine(i,t)
   e.currentTarget.style.cursor=hit?'text':'default'
   stack.querySelector('.replacement')?.remove()
   if(hit){let d=document.createElement('div');d.className='replacement';rectStyle(d,hit.b);stack.children[i].append(d)}
   return
  }
  let m=hitMark(i,t),line=!m&&mode==='Select'&&sourceLine(i,t),im=!m&&!line&&['Select','Move image'].includes(mode)&&originalImage(i,t)
  e.currentTarget.style.cursor=near(i,t)?'nwse-resize':line?'text':im||m&&mode==='Select'?'move':mode==='Select'?'default':''
  stack.querySelector('.replacement')?.remove()
  if(line||im){let d=document.createElement('div');d.className='replacement';rectStyle(d,box(p,line||im));stack.children[i].append(d)}
  return
 }
 if(g.i!==i||g.id!==e.pointerId)return
 let {m,old,action}=g,origin=g.t,dx=t.x-origin.x,dy=t.y-origin.y
 if(action==='create'){
  if(m.kind==='Draw'){
   g.pts.push(t);let a=g.pts;m.x=Math.min(m.x,t.x);m.y=Math.min(m.y,t.y)
   g.maxX=Math.max(g.maxX??origin.x,t.x);g.maxY=Math.max(g.maxY??origin.y,t.y)
   m.w=Math.max(.01,g.maxX-m.x);m.h=Math.max(.01,g.maxY-m.y);m.points=a.map(q=>[(q.x-m.x)/m.w,(q.y-m.y)/m.h])
  }else{
   if(e.shiftKey&&m.kind==='Shapes'){
    let len=Math.min(Math.max(Math.abs(dx),Math.abs(dy)),dx<0?origin.x:frame(p).w-origin.x,dy<0?origin.y:frame(p).h-origin.y)
    dx=(dx<0?-1:1)*len;dy=(dy<0?-1:1)*len;t.x=origin.x+dx;t.y=origin.y+dy
   }
   Object.assign(m,{x:Math.min(origin.x,t.x),y:Math.min(origin.y,t.y),w:Math.max(.1,Math.abs(dx)),h:Math.max(.1,Math.abs(dy)),flipX:dx<0,flipY:dy<0})
  }
 }else{
  let a=inMark(origin,p,m),b=inMark(t,p,m),f=markFrame(p,m)
  if(action==='move'){
   if(Math.abs(dx)+Math.abs(dy)>.2)delete m.center
   const dxLimit=m.full?m.w*.9:0,dyLimit=m.full?m.h*.9:0
   m.x=clamp(old.x+b.x-a.x,-dxLimit,Math.max(0,f.w-m.w)+dxLimit);m.y=clamp(old.y+b.y-a.y,-dyLimit,Math.max(0,f.h-m.h)+dyLimit)
  }else{
   let r=box(p,old),factor=clamp(((r.w+dx)*r.w+(r.h+dy)*r.h)/(r.w*r.w+r.h*r.h),.08,25)
   m.w=old.w*factor;m.h=old.h*factor;if(m.kind==='Text'){m.size=old.size*factor;measure(m)}
   let n=box(p,m),o=inMark(r,p,m),k=inMark(n,p,m);m.x+=o.x-k.x;m.y+=o.y-k.y
  }
 }
 redraw(i)
}
function end(e,i){
 if(!gesture||gesture.id!==e.pointerId)return
 let {m,action,before}=gesture;gesture=null
 if(action==='create'&&m.kind==='Shapes'&&Math.max(m.w,m.h)*zoom<3){
  let f=frame(pages[i]),n=Math.min(95/zoom,f.w*.28,f.h*.28)
  m.w=n;m.h=['Line','Arrow','Double arrow'].includes(m.shape)?.01:n
  m.x=clamp(m.x-n/2,0,f.w-n);m.y=clamp(m.y-m.h/2,0,f.h-m.h)
 }
 if(action==='create'&&m.kind==='Highlight'&&m.h*zoom<6&&m.w*zoom>=3){m.h=15;m.y-=7}
 if(action==='create'&&(Math.max(m.w,m.h)*zoom<3||m.kind==='Lift'&&Math.min(m.w,m.h)*zoom<3)){pages[i].marks.pop();say('Drag on the page to use '+mode+'.')}
 else if(action==='create'&&m.kind==='Lift')lift(i,m)
 else if(action==='create'&&m.kind==='Shapes')choose(i,m)
 redraw(i);track(before)
}
function cancelGesture(){if(!gesture)return;let {i,before}=gesture;gesture=null;pages=JSON.parse(before.pages);deselect();redraw(i)}
async function insertImage(src,kind){
 let img=new Image();img.src=src;await img.decode()
 let i=current,p=pages[i],{w,h}=frame(p),ratio=img.naturalWidth/img.naturalHeight,b=snapshot()
 let width=Math.min(w*(kind==='Sign'?.32:.43),h*.43*ratio),height=width/ratio
 let center=(view.scrollTop+view.clientHeight*.5-stack.children[i].offsetTop)/zoom
 let m={kind,turn:p.turn,asset:assets.push(img)-1,w:width,h:height,x:(w-width)/2,y:clamp(center-height/2,0,h-height)}
 p.marks.push(m);choose(i,m);redraw(i);track(b)
}
$('picture').onchange=async e=>{
 let file=e.target.files[0];e.target.value='';if(!file)return
 let url=URL.createObjectURL(file)
 try{await insertImage(url,'Image')}catch{say('Choose a valid PNG, JPEG or WebP image.')}finally{URL.revokeObjectURL(url)}
}
function signature(){
 dialog('Draw your signature','<canvas id="pad" width="1000" height="460" aria-label="Signature pad"></canvas><div class="row"><button id="clear">Clear</button><div class="space"></div><button class="primary" id="apply" disabled>Insert signature</button></div>')
 let pad=$('pad'),c=pad.getContext('2d'),down=false,x1,y1,x2,y2
 function clear(){c.clearRect(0,0,1000,460);$('apply').disabled=true;x1=1000;y1=460;x2=y2=0}
 clear();c.strokeStyle='#162548';c.lineWidth=5;c.lineJoin=c.lineCap='round'
 function at(e){let r=pad.getBoundingClientRect(),x=(e.clientX-r.left)*1000/r.width,y=(e.clientY-r.top)*460/r.height;x1=Math.min(x1,x);y1=Math.min(y1,y);x2=Math.max(x2,x);y2=Math.max(y2,y);return [x,y]}
 pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);down=true;c.beginPath();c.moveTo(...at(e))}
 pad.onpointermove=e=>{if(!down)return;c.lineTo(...at(e));c.stroke();$('apply').disabled=false}
 pad.onpointerup=pad.onpointercancel=()=>down=false;$('clear').onclick=clear
 $('apply').onclick=()=>{let crop=document.createElement('canvas');crop.width=x2-x1+20;crop.height=y2-y1+20;crop.getContext('2d').drawImage(pad,10-x1,10-y1);modal.close();insertImage(crop.toDataURL(),'Sign')}
}
function pick(action){openAction=action;$('file').click()}
$('open').onclick=()=>pick('open')
$('file').onchange=e=>{let f=e.target.files[0];e.target.value='';if(f)openFile(f,openAction)}
function openFile(f,action){
 if(locked)return
 finish()
 if(action==='open'&&pages.length&&state()!==saved){
  dialog('Open another PDF?','<p>Your current changes haven’t been downloaded. Opening another file will discard them.</p><div class="row"><button id="stay">Cancel</button><button id="discard" class="primary">Discard and open</button></div>')
  $('stay').onclick=()=>modal.close();$('discard').onclick=()=>{modal.close();load(f,action)}
 }else load(f,action)
}
async function load(file,action='open'){
 busy('Opening PDF…')
 let pdf
 try{
  let bytes=new Uint8Array(file?await file.arrayBuffer():await (await fetch('./Alpine-Escape.pdf')).arrayBuffer())
  const url=path=>new URL('./engine/'+path+'/',location.href).href
  pdf=await PDF.getDocument({data:bytes.slice(),cMapUrl:url('cmaps'),cMapPacked:true,BinaryDataFactory:PdfAssets,useWorkerFetch:false,standardFontDataUrl:url('standard_fonts'),wasmUrl:url('wasm'),iccUrl:url('iccs'),fontExtraProperties:true,isEvalSupported:false}).promise
  const source=action==='open'?0:files.length,added=[]
  for(let i=1;i<=pdf.numPages;i++){
   let page=await pdf.getPage(i),v=page.getViewport({scale:1})
   added.push({id:++serial,source,num:i,w:v.width,h:v.height,turn:0,marks:[]})
  }
  if(!added.length)throw new Error('No pages')
  if(action==='open'){
   files.forEach(f=>f.pdf.destroy());files=[{pdf,bytes,info:new Map()}];pages=added;current=0;undo=[];redo=[];assets=[];scaleMode='auto';saved=state()
   $('filename').textContent=file?file.name.replace(/\.pdf$/i,'')+'.pdf':'Alpine Escape.pdf'
  }else{
   let b=snapshot();files.push({pdf,bytes,info:new Map()});pages.splice(current+1,0,...added);current++;track(b)
  }
  selectMode();if(small())main.classList.add('closed');if(scaleMode!=='manual')zoom=autoScale();layout(current)
 }catch(e){console.error(e);say(e.name==='PasswordException'?'Open an unlocked PDF. Password-protected files are unsupported.':'Could not open this PDF. Try another file.',5500)}
 finally{busy('')}
}
window.addEventListener('dragover',e=>{if(drag<0&&e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').hidden=false}})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
window.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;if(e.dataTransfer.files[0])openFile(e.dataTransfer.files[0],'open')})
window.addEventListener('beforeunload',e=>{if(pages.length&&state()!==saved){e.preventDefault();e.returnValue=true}})
document.addEventListener('keydown',e=>{
 if(locked||modal.open||e.target.matches('input,textarea,select'))return
 const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey
 if(ctrl&&['z','y','s','o'].includes(k)){e.preventDefault();if(k==='s')download();else if(k==='o')pick('open');else if(k==='y'||e.shiftKey)history(redo,undo);else history(undo,redo);return}
 if(k==='escape'){pop.hidden=true;cancelGesture();finish();selectMode()}
 if(k==='backspace'||k==='delete'){if(selected){e.preventDefault();deleteMark()}}
 if(ctrl||e.altKey)return
 if(selected&&k.startsWith('arrow')){
  e.preventDefault();let b=snapshot(),{i,m}=selected,step=e.shiftKey?10:1,r=box(pages[i],m),x=r.x+step*((k==='arrowright')-(k==='arrowleft')),y=r.y+step*((k==='arrowdown')-(k==='arrowup')),a=inMark(r,pages[i],m),d=inMark({x,y},pages[i],m)
  delete m.center;m.x+=d.x-a.x;m.y+=d.y-a.y;redraw(i);track(b)
 }
})
function raster(m){
 let pad=m.kind==='Draw'||m.kind==='Shapes'?m.size+1:1
 let w=m.w+2*pad,h=m.h+2*pad,s=Math.min(3.5,7000/Math.max(w,h),Math.sqrt(1e7/(w*h)))
 let c=document.createElement('canvas');c.width=Math.ceil(w*s);c.height=Math.ceil(h*s)
 let ctx=c.getContext('2d');ctx.scale(c.width/w,c.height/h);paint(ctx,{...m,x:pad,y:pad})
 return {data:c.toDataURL(),x:m.x-pad,y:m.y-pad,w,h}
}
async function flattenBackground(L,doc,out,page,p){
 let scale=Math.min(3,Math.sqrt(14000000/(p.w*p.h)),7000/Math.max(p.w,p.h))
 let vp=page.getViewport({scale,rotation:0}),c=document.createElement('canvas')
 c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height)
 let ctx=c.getContext('2d');ctx.folio=Objects.objectReader(p,vp,false)
 await page.render({viewport:vp,canvasContext:ctx}).promise
 let reader=ctx.folio.result()
 if(p.hidden?.some(key=>Number(key.slice(1))>=(key[0]==='i'?reader.ni:reader.nt)))throw Error('Unmatched source element')
 // Bake the cleared cutout into the background so a second editor cannot expose the source by moving a cover.
 for(let m of p.marks.filter(m=>m.fixed)){
  let current=page.getViewport({scale:1,rotation:(page.rotate+m.turn)%360})
  let points=[[m.x,m.y],[m.x+m.w,m.y+m.h]].map(pt=>vp.convertToViewportPoint(...current.convertToPdfPoint(...pt)))
  let [[x0,y0],[x1,y1]]=points
  ctx.fillStyle='white';ctx.fillRect(Math.floor(Math.min(x0,x1)),Math.floor(Math.min(y0,y1)),Math.ceil(Math.abs(x1-x0))+1,Math.ceil(Math.abs(y1-y0))+1)
 }
 let [x,y,right,top]=page.view
 out.node.set(L.PDFName.of('Contents'),doc.context.obj([]))
 out.node.delete(L.PDFName.of('Annots'))
 let bg=await doc.embedPng(c.toDataURL());out.drawImage(bg,{x,y,width:right-x,height:top-y});c.width=0
}
let flattened=false
async function exportPdf(){
 flattened=false
 let L=(await import('./engine/export.js')).default
 const docs=new Map(),fonts={}
 async function original(idx){if(!docs.has(idx))docs.set(idx,await L.PDFDocument.load(files[idx].bytes.slice(),{updateMetadata:false}));return docs.get(idx)}
 let unchangedOrder=pages.length===files[0].pdf.numPages&&pages.every((p,i)=>p.source===0&&p.num===i+1)
 let doc=unchangedOrder?await original(0):await L.PDFDocument.create()
 for(let i=0;i<pages.length;i++){
  let p=pages[i],out,page
  if(p.source>=0){
   page=await files[p.source].pdf.getPage(p.num)
   out=unchangedOrder?doc.getPage(i):doc.addPage((await doc.copyPages(await original(p.source),[p.num-1]))[0])
  }else out=doc.addPage([p.w,p.h])
  let matched={}
  if(p.marks.some(m=>m.fixed)&&page){
   await flattenBackground(L,doc,out,page,p);flattened=true
  }else if(p.hidden?.length){
   let info=files[p.source].info.get(p.num)
   try{matched=Objects.rewrite(L,doc,out,p,info)}
   catch(error){console.warn('Rebuilding complex page',i+1,error.message);await flattenBackground(L,doc,out,page,p);flattened=true}
  }
  let rotation=page?.rotate||0,unit=page?.userUnit||1
  if(p.turn)out.setRotation(L.degrees((rotation+p.turn)%360))
  for(let m of p.marks){
   if(m.fixed&&page)continue
   let angle=(rotation+m.turn)%360,v=page?.getViewport({scale:1,rotation:angle}),rotate=L.degrees(angle)
   const at=(x,y)=>{
    if(v){let [a,b]=v.convertToPdfPoint(x,y);return {x:a,y:b,rotate}}
    let f=markFrame(p,m),a=coords({x,y},f.w,f.h,-m.turn);return{x:a.x,y:p.h-a.y,rotate}
   }
   const rect=b=>({...at(b.x,b.y+b.h),width:b.w/unit,height:b.h/unit})
   const color=s=>L.rgb(...s.match(/[a-f\d]{2}/gi).map(t=>parseInt(t,16)/255))
   if(m.kind==='Whiteout'||m.kind==='Highlight'){
    out.drawRectangle({...rect(m),color:m.color?color(m.color):L.rgb(1,1,1),opacity:m.color?.44:1});continue
   }
   if(m.kind==='Text'&&await Objects.writeText(L,doc,out,m,fonts,matched,at,color,angle,unit))continue
   if(m.kind==='Image'&&m.keys&&matched[m.keys[0]]&&!m.cropped&&angle===0){
    const r=rect(m)
    out.pushOperators(L.pushGraphicsState(),L.concatTransformationMatrix(r.width,0,0,r.height,r.x,r.y),L.drawObject(L.PDFName.of(matched[m.keys[0]])),L.popGraphicsState())
    continue
   }
   let b=raster(m),image=await doc.embedPng(b.data);out.drawImage(image,rect(b))
  }
 }
 // Omit replaced, unreachable content streams from the output file.
 if(pages.some(p=>p.hidden?.length||p.marks.some(m=>m.fixed))){
  const keep=new Set(),seen=new Set()
  function visit(obj){
   if(!obj||seen.has(obj))return
   seen.add(obj)
   if(obj instanceof L.PDFRef){keep.add(obj.toString());visit(doc.context.lookup(obj))}
   else if(obj instanceof L.PDFDict)for(let [,val] of obj.entries())visit(val)
   else if(obj instanceof L.PDFArray)for(let val of obj.asArray())visit(val)
   else if(obj instanceof L.PDFStream)visit(obj.dict)
  }
  for(let root of Object.values(doc.context.trailerInfo))visit(root)
  if(keep.size>1)for(let [ref] of doc.context.enumerateIndirectObjects())if(!keep.has(ref.toString()))doc.context.delete(ref)
 }
 return doc.save({updateFieldAppearances:false})
}
async function download(){
 if(locked||!pages.length)return
 finish();deselect();busy('Preparing PDF…')
 try{
  let bytes=await exportPdf(),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
  let a=document.createElement('a');a.href=url;a.download=$('filename').textContent;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),90000);saved=state();say(flattened?'Downloaded. Some page backgrounds were flattened to preserve edits.':'PDF ready. Download started.',4100)
 }catch(e){console.error(e);say('This PDF could not be exported. Check that it is unlocked and valid.',5500)}
 finally{busy('')}
}
$('download').onclick=download
selectMode();fontsReady.then(()=>load())
