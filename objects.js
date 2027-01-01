// Collect the actual paint operations, including multiple uses of one image resource.
const faces=new Map(), installed=new Map()
const families=['Inter','Playfair Display','Arial','Times New Roman','Courier New','Noto Sans Telugu']
const canvas=document.createElement('canvas').getContext('2d')
const familyFile=(name,b,i)=>name==='Noto Sans Telugu'?'NotoSansTelugu-'+(b?'Bold':'Regular'):name.replaceAll(' ','')+(b?'B':'R')+(i?'I':'')
const bundled=name=>['Inter','Playfair Display','Noto Sans Telugu'].includes(name)
export function warmFonts(){
 return Promise.allSettled(families.filter(bundled).flatMap(name=>[0,1,2,3].map(async k=>{
  let b=!!(k&1),i=!!(k&2),id=familyFile(name,b,i)
  if(installed.has(id))return
  let data=fetch('./fonts/'+id+'.ttf').then(r=>r.arrayBuffer())
  installed.set(id,data)
  let font=new FontFace(name==='Inter'?'Mamo Inter':name,await data,{style:i?'italic':'normal',weight:b?'700':'400'})
  await font.load();document.fonts.add(font)
 })))
}
export function fontChoices(){return families.slice()}
export async function addFont(file){
 let id='Custom '+(families.length-5)+' · '+file.name.replace(/\.[^.]+$/,'').replace(/[^a-z0-9 _-]/gi,'').slice(0,48)
 let ff=new FontFace(id,await file.arrayBuffer());await ff.load();document.fonts.add(ff);families.push(id);return id
}
function inspectFont(f,glyphs){
 const key=f.loadedName
 if(!faces.has(key)){
  let name=(f.name||'Embedded font').replace(/^[A-Z]{6}\+/,'')
  let matched=/playfairdisplay/i.test(name)?'Playfair Display':/^inter(?:-|$|regular|bold)/i.test(name)?'Inter':/times|liberationserif/i.test(name)?'Times New Roman':/arial|helvetica|liberationsans/i.test(name)?'Arial':/courier/i.test(name)?'Courier New':/notosanstelugu/i.test(name)?'Noto Sans Telugu':null
  let font={key,name,matched,bold:!!(f.bold||f.black||/bold|black|heavy/i.test(name)),italic:!!(f.italic||/italic|oblique/i.test(name)),map:new Map(),serif:f.isSerifFont||/serif|times|garamond|georgia/i.test(name),composite:f.composite,css:f.systemFontInfo?.css||'"'+key+'", '+(f.fallbackName||'sans-serif'),missing:!!f.missingFile}
  faces.set(key,font)
  let u=f.toUnicode?._map
  if(u)for(let code of Object.keys(u)){
   let ch=u[code],n=f.toFontChar?.[code],width=f.widths?.[code]
   if(!ch||typeof n!=='number'||n<0||n>1114111||!Number.isFinite(width)||!width&&ch!==' ')continue
   font.map.set(ch,{code:+code,ch:String.fromCodePoint(n),width})
  }
 }
 let font=faces.get(key)
 for(let g of glyphs)if(typeof g==='object'&&g.unicode&&g.fontChar&&g.isInFont!==false)font.map.set(g.unicode,{code:g.originalCharCode,ch:g.fontChar,width:g.width})
 return font
}
export function style(m){
 let original=faces.get(m.face),name=m.family||'Arial',same=original&&m.bold===original.bold&&m.italic===original.italic
 let telugu=/[\u0c00-\u0c7f]/.test(m.text||''),complex=/[\u0300-\u036f\u0590-\u109f]/.test(m.text||'')
 if(name==='Original'&&original){
  let mapped=same&&!complex&&[...m.text].every(ch=>ch==='\n'||original.map.has(ch))
  if(mapped&&!original.missing)return {name:original.name,embedded:original,css:original.css,label:original.name+' · Original'}
  name=original.matched||(original.serif?'Times New Roman':'Arial')
 }
 if(telugu&&!name.startsWith('Custom'))name='Noto Sans Telugu'
 const fallback=m.family==='Original'&&(name!==original?.matched||!bundled(name))
 return {name,css:'"'+(name==='Inter'?'Mamo Inter':name)+'", "Noto Sans Telugu", sans-serif',label:name+(fallback?' · Substitute':''),fallback}
}
export function font(m){
 const s=style(m)
 return (!s.embedded&&m.italic?'italic ':'')+(!s.embedded&&m.bold?'bold ':'')+m.size+'px '+s.css
}
function layoutText(ctx,m,line,draw){
 let s=style(m),x=0;ctx.font=font(m);ctx.fontKerning='none'
 if(!s.embedded&&!m.spacing&&!m.wordSpace){
  if(draw)ctx.fillText(line,0,0)
  return ctx.measureText(line).width
 }
 for(let ch of line){
  let g=s.embedded?.map.get(ch)
  if(draw)ctx.fillText(g?.ch||ch,x,0)
  x+=(g?g.width*m.size/1000:ctx.measureText(ch).width)+(m.spacing||0)+(ch===' '?(m.wordSpace||0):0)
 }
 return x-(m.spacing||0)
}
export function measureText(m){
 let lines=m.text.split('\n')
 m.w=Math.max(2,...lines.map(line=>layoutText(canvas,m,line,false)*(m.stretch||1)))
 m.h=lines.length*m.size*1.2
 if(m.center!=null)m.x=m.center-m.w/2
}
export function paintText(ctx,m){
 ctx.fillStyle=m.color;ctx.scale(m.stretch||1,1);ctx.translate(0,.93*m.size)
 for(let line of m.text.split('\n')){layoutText(ctx,m,line,true);ctx.translate(0,1.2*m.size)}
}
export function objectReader(p,vp,collect=true){
 let texts=[],images=[],nt=0,ni=0,hidden=new Set(p.hidden||[]),refs={}
 let base=new DOMMatrix(vp.transform).inverse()
 // Work in the PDF's original display orientation independently of zoom.
 let unrotated=new DOMMatrix(vp.clone({scale:1,rotation:(vp.rotation-p.turn+360)%360}).transform)
 function matrix(g){return unrotated.multiply(base).multiply(g.ctx.getTransform())}
 return {
  text(g,glyphs){
   let id='t'+nt++,hide=hidden.has(id),r={hide}
   if(!collect)return r
   let s=g.current,f=s.font
   if(!f||f.vertical||!s.fontSize||f.isType3Font||!s.textHScale||!g.contentVisible||s.textRenderingMode===3)return r
   let transform=matrix(g).multiply(new DOMMatrix(s.textMatrix?Array.from(s.textMatrix):undefined)).translate(s.x,s.y+s.textRise)
   let size=-transform.d*s.fontSize
   if(size<.1||transform.a<=0||Math.abs(transform.b)>.01||Math.abs(transform.c)>.01)return r
   let ff=inspectFont(f,glyphs),text=''
   for(let o of glyphs){
    if(typeof o==='number'){if(o< -180&&text&&!text.endsWith(' '))text+=' '}
    else text+=o.unicode||''
   }
   let scale=transform.a*s.textHScale,stretch=scale*s.fontSize/size
   const color=typeof g.ctx.fillStyle==='string'&&/^#[0-9a-f]{6}$/i.test(g.ctx.fillStyle)?g.ctx.fillStyle:'#111111'
   let line={x:transform.e,y:transform.f-size*.93,w:0,h:size*1.2,size,text,turn:0,keys:[id],face:ff.key,family:'Original',color,stretch,spacing:s.charSpacing*size/s.fontSize,wordSpace:s.wordSpacing*size/s.fontSize,bold:ff.bold,italic:ff.italic}
   r.done=advance=>{
    refs[id]={adjust:-1000*advance/(s.fontSize*s.textHScale)}
    line.w=advance*transform.a-line.spacing*stretch
    if(line.w<=0||!text)return
    let last=texts.at(-1),gap=last?line.x-last.x-last.w:0
    if(last&&last.face===line.face&&last.color===color&&Math.abs(last.y-line.y)<.12*size&&Math.abs(last.size-size)<.05*size&&gap>=-.2*size&&gap<.55*size){
     if(gap>.19*size&&!/\s$/.test(last.text)&&!/^\s/.test(text))last.text+=' '
     last.text+=text;last.keys.push(id);last.w=line.x+line.w-last.x
    }else texts.push(line)
   }
   return r
  },
  image(g,data,part){
   let id='i'+ni++,hide=hidden.has(id)
   if(!collect||!g.contentVisible)return hide
   let t=matrix(g)
   if(part)t=t.multiply(new DOMMatrix(Array.from(part.transform)))
   const {a,b,c,d,e,f}=t
   if(Math.abs(b)>.1||Math.abs(c)>.1||a<=1||d>=-1)return hide
   const left=Math.max(0,e),top=Math.max(0,f+d),right=Math.min(p.w,e+a),bottom=Math.min(p.h,f)
   if(right-left<3||bottom-top<3)return hide
   let entry={x:left,y:top,w:right-left,h:bottom-top,turn:0,keys:[id],kind:'Image',cropped:left-e>.1||top-f-d>.1||a-right+left>.1||-d-bottom+top>.1,full:(right-left)*(bottom-top)>.85*p.w*p.h}
   let src=part||{x:0,y:0,w:data.width,h:data.height}
   entry.read=()=>readImage(data,src,(left-e)/a,(top-f-d)/-d,entry.w/a,entry.h/-d)
   images.push(entry)
   return hide
  },
  result(){
   for(let line of texts)if(Math.abs(line.x+line.w/2-p.w/2)<Math.max(3,line.size*.1))line.center=p.w/2
   return {texts:texts.filter(t=>t.text.trim()),images,refs,nt,ni}
  }
 }
}
function readImage(data,src,fx,fy,fw,fh){
 let source=data.bitmap
 if(!source&&data.data){
  let c=document.createElement('canvas');c.width=data.width;c.height=data.height
  let ctx=c.getContext('2d'),pixels=ctx.createImageData(c.width,c.height),bytes=data.data
  for(let n=0;n<c.width*c.height;n++){
   let index=n*4
   if(data.kind===1){
    let v=bytes[Math.floor(n/c.width)*Math.ceil(c.width/8)+Math.floor(n%c.width/8)]&(128>>(n%c.width%8))?255:0
    pixels.data.set([v,v,v,255],index)
   }else{
    let j=n*(data.kind===3?4:3)
    pixels.data[index]=bytes[j];pixels.data[index+1]=bytes[j+1];pixels.data[index+2]=bytes[j+2];pixels.data[index+3]=data.kind===3?bytes[j+3]:255
   }
  }
  ctx.putImageData(pixels,0,0);source=c
 }
 source??=data
 let c=document.createElement('canvas'),s=Math.min(1,4096/Math.max(src.w,src.h))
 c.width=Math.max(1,Math.round(src.w*fw*s));c.height=Math.max(1,Math.round(src.h*fh*s))
 c.getContext('2d').drawImage(source,src.x+fx*src.w,src.y+fy*src.h,src.w*fw,src.h*fh,0,0,c.width,c.height)
 return c
}

// Parse operands without treating commands inside literal strings, arrays or comments as operators.
function tokenize(s){
 let i=0,res=[]
 function skip(){
  while(i<s.length){
   if(/[\s\0]/.test(s[i])){i++;continue}
   if(s[i]==='%'){while(i<s.length&&!/[\r\n]/.test(s[i]))i++;continue}
   break
  }
 }
 function value(depth){
  if(depth>80)throw Error('Deep operand')
  let start=i,c=s[i++]
  if(c==='('){
   let n=1
   while(n&&i<s.length){let ch=s[i++];if(ch==='\\')i++;else if(ch==='(')n++;else if(ch===')')n--}
   if(n)throw Error('Bad literal')
  }else if(c==='['||c==='<'&&s[i]==='<'){
   let end=c==='['?']':'>>';if(c==='<')i++
   for(;;){skip();if(s.startsWith(end,i)){i+=end.length;break}if(i>=s.length)throw Error('Bad array');value(depth+1)}
  }else if(c==='<'){
   i=s.indexOf('>',i)+1;if(!i)throw Error('Bad hex')
  }else while(i<s.length&&!/[\s\0()[\]<>/%]/.test(s[i]))i++
  return {start,end:i,str:s.slice(start,i)}
 }
 while(i<s.length){skip();if(i<s.length){let tok=value(0);if(tok.str==='BI')throw Error('Inline image');res.push(tok)}}
 return res
}
const toBytes=str=>Uint8Array.from(str,c=>c.charCodeAt(0))
function rawString(bytes){
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return s
}
export function rewrite(L,doc,page,p,info){
 const name=L.PDFName.of
 let contents=page.node.Contents(),streams=contents instanceof L.PDFArray?contents.asArray().map(r=>doc.context.lookup(r)):[contents]
 let source=streams.map(s=>rawString(L.decodePDFRawStream(s).decode())).join('\n')
 let tokens=tokenize(source),font=null,stack=[],nt=0,ni=0,changes=[],selected=new Set(p.hidden),matched={},resources=page.node.Resources(),images=resources.lookupMaybe(name('XObject'),L.PDFDict)
 for(let [idx,op] of tokens.entries()){
  let k=op.str,arg=tokens[idx-1]
  if(k==='q')stack.push(font)
  else if(k==='Q')font=stack.pop()
  else if(k==='Tf')font=tokens[idx-2]?.str
  else if(['Tj','TJ',"'",'"'].includes(k)){
   let id='t'+nt++;if(!selected.has(id))continue
   let a=info.refs[id]?.adjust
   if(!Number.isFinite(a)||!arg||!font?.startsWith('/'))throw Error('No matching run')
   let pre=k==="'"?'T* ':k==='"'?tokens[idx-3].str+' Tw '+tokens[idx-2].str+' Tc T* ':''
   changes.push([k==='"'?tokens[idx-3].start:arg.start,op.end,pre+'['+a.toFixed(5)+'] TJ'])
   matched[id]=font.slice(1)
  }else if(k==='Do'){
   if(!arg?.str.startsWith('/'))throw Error('Missing XObject')
   let obj=images?.lookup(name(arg.str.slice(1))),kind=obj?.dict?.get(name('Subtype'))?.toString()
   if(kind==='/Form')continue
   if(kind!=='/Image'||obj.dict.get(name('ImageMask'))?.toString()==='true')continue
   let id='i'+ni++
   if(!selected.has(id))continue
   changes.push([arg.start,op.end,' ']);matched[id]=arg.str.slice(1)
  }
 }
 if((p.hidden.some(x=>x[0]==='t')&&nt!==info.nt)||(p.hidden.some(x=>x[0]==='i')&&ni!==info.ni)||changes.length!==selected.size)throw Error('Complex page')
 let str='',last=0
 for(let [start,end,patch] of changes){str+=source.slice(last,start)+patch;last=end}
 str+=source.slice(last)
 page.node.set(name('Contents'),doc.context.register(doc.context.flateStream(toBytes(str))))
 return matched
}
function encoded(m,font){
 let bytes=[]
 for(let ch of m){
  let glyph=font.map.get(ch)
  if(!glyph||!Number.isInteger(glyph.code)||glyph.code>65535||!font.composite&&glyph.code>255)return null
  bytes.push(glyph.code.toString(16).padStart(font.composite?4:2,'0'))
 }
 return bytes.join('')
}
async function simpleFont(L,doc,page,m,s,cache){
 let id=familyFile(s.name,m.bold,m.italic)
 let key='Mamo'+id
 if(!cache[key]){
  let data=new Uint8Array(await installed.get(id)),ctx=doc.context
  let raw=ctx.register(ctx.flateStream(data,{Length1:data.length}))
  let desc=ctx.register(ctx.obj({Type:'FontDescriptor',FontName:id,Flags:32,FontBBox:[-500,-420,1800,1400],ItalicAngle:m.italic?-12:0,Ascent:1000,Descent:-270,CapHeight:720,StemV:90,FontFile2:raw}))
  canvas.font=font({...m,size:1000});canvas.fontKerning='none'
  let widths=Array.from({length:224},(_,n)=>Math.round(canvas.measureText(String.fromCharCode(32+n)).width))
  cache[key]=ctx.register(ctx.obj({Type:'Font',Subtype:'TrueType',BaseFont:id,FirstChar:32,LastChar:255,Widths:widths,Encoding:'WinAnsiEncoding',FontDescriptor:desc}))
 }
 page.node.setFontDictionary(L.PDFName.of(key),cache[key])
 return key
}
export async function writeText(L,doc,page,m,cache,matched,at,color,angle,unit){
 let s=style(m),key=m.keys&&matched[m.keys[0]],lines=m.text.split('\n'),hex
 if(s.embedded&&key){
  let resource=page.node.Resources().lookup(L.PDFName.of('Font'),L.PDFDict).lookup(L.PDFName.of(key))
  if(!resource||resource.get(L.PDFName.of('Subtype'))?.toString()==='/Type0'&&resource.get(L.PDFName.of('Encoding'))?.toString()!=='/Identity-H')return false
  hex=lines.map(l=>encoded(l,s.embedded))
  if(hex.includes(null))return false
 }else if(!s.embedded&&['Inter','Playfair Display'].includes(s.name)&&lines.every(l=>/^[\x20-\x7e\xa0-\xff]*$/.test(l))){
  key=await simpleFont(L,doc,page,m,s,cache);hex=lines.map(l=>[...l].map(ch=>ch.charCodeAt(0).toString(16).padStart(2,'0')).join(''))
 }else if(!s.embedded&&['Arial','Times New Roman','Courier New'].includes(s.name)){
  let base=s.name==='Times New Roman'?'Times':s.name==='Courier New'?'Courier':'Helvetica'
  let face=base+(m.bold?'Bold':'')+(m.italic?(base==='Times'?'Italic':'Oblique'):base==='Times'&&!m.bold?'Roman':'')
  let f=cache[face]??=await doc.embedFont(L.StandardFonts[face]);key='Mamo'+face
  try{hex=lines.map(l=>f.encodeText(l).asString())}catch{return false}
  page.node.setFontDictionary(L.PDFName.of(key),f.ref)
 }else return false
 let a=angle*Math.PI/180,c=Math.cos(a),d=Math.sin(a),scale=m.stretch||1
 for(let [j,str] of hex.entries()){
  if(!str)continue
  let pt=at(m.x,m.y+m.size*(.93+1.2*j))
  page.pushOperators(L.pushGraphicsState(),L.beginText(),L.setFillingColor(color(m.color)),L.setFontAndSize(L.PDFName.of(key),m.size/unit),L.setCharacterSpacing((m.spacing||0)/unit),L.setWordSpacing((m.wordSpace||0)/unit),L.setTextMatrix(c*scale,d*scale,-d,c,pt.x,pt.y),L.showText(L.PDFHexString.of(str)),L.endText(),L.popGraphicsState())
 }
 return true
}
