import icons from './ui-icons.js'
export const svg=name=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none">'+icons[name]+'</svg>'
const root=document.documentElement,site=document.querySelector('#site')
const onTool=!!document.querySelector('.compress,.media')
site.innerHTML='<div class="bar"><a href="./" class="brand" aria-label="MamoTools home"><img src="mark.svg" alt=""><span>Mamo<b>Tools</b></span></a>'+(onTool?'<a class="all" href="./">'+svg('LayoutGrid')+'All tools</a>':'')+'<button id="help" title="How it works" aria-label="How it works">'+svg('CircleHelp')+'<span>How it works</span></button><span class="divider"></span><button id="theme"></button></div>'
for(let s of document.querySelectorAll('s[data-icon]'))s.outerHTML=svg(s.dataset.icon)
const theme=document.querySelector('#theme')
function drawTheme(){
 let dark=root.dataset.theme==='dark'
 theme.innerHTML=svg(dark?'Sun':'Moon')
 theme.title='Switch to '+(dark?'light':'dark')+' mode';theme.setAttribute('aria-label',theme.title)
}
drawTheme()
theme.onclick=()=>{root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';drawTheme();try{localStorage.setItem('mamoTheme',root.dataset.theme)}catch{}}
for(let art of document.querySelectorAll('.art')){
 for(let n=0;n<3;n++)art.insertAdjacentHTML('beforeend','<svg class="spark" viewBox="0 0 32 32"><path d="M16 0C18 12 20 14 32 16C20 18 18 20 16 32C14 20 12 18 0 16C12 14 14 12 16 0Z" fill="currentColor"/></svg>')
}
const help=document.createElement('dialog');help.className='how';document.body.append(help)
help.innerHTML='<div class="row"><h2>How it works</h2><button aria-label="Close">'+svg('X')+'</button></div><h3>PDF Editor</h3><p>Choose Open PDF or drop a document in the editor. Use Edit text for outlined lines, or pick a shape and drag on the page. Download your PDF before leaving.</p><h3>Image Compressor</h3><p>Choose one or more JPG, PNG or WebP images. Compression starts automatically. Download individual files or get the batch as a ZIP.</p><p>Lossless mode preserves image quality. Move the slider right to target a percentage reduction for every file. A 50% target aims to halve the file size. This can reduce quality and removes metadata when re-encoding. Actual savings vary. Move back to Lossless to start over from the original files.</p><p>MamoTools keeps the original format and dimensions. Each image can be up to 100 MB, 250 megapixels and 32,767 pixels per side. Large previews may be reduced to fit device memory. If the output would be larger, you keep the original.</p><h3>Image Enhancer</h3><p>Open a photo to enhance it automatically. Select Compare and drag the divider to see the difference. Adjust the strength or fine-tune individual settings. The download uses the full enhanced image at its original dimensions. JPG uses a white background for transparency. Exported images omit original metadata.</p><h3>Video to Audio</h3><p>Choose a video and select MP3 for everyday listening or WAV for editing. For AAC sources, M4A keeps the original track. Conversion uses the main soundtrack. Supported codecs depend on your browser.</p><h3>Saving images and audio</h3><p>Once your file is ready, use Download. If your browser blocks a download, try Save as where available or Open file and save from that tab. Keep the tool open until you finish saving.</p><h3>Privacy</h3><p>Files you open from your device stay in your browser.</p>'
document.querySelector('#help').onclick=()=>help.showModal()
help.querySelector('button').onclick=()=>help.close()
help.onclick=e=>{if(e.target===help){let r=help.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)help.close()}}
