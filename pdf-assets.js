// Keep the character maps together for one GitHub upload. Load only when a PDF needs them.
export class PdfAssets {
 constructor(paths){this.paths=paths}
 async fetch({kind,filename}){
  if(!['cMapUrl','standardFontDataUrl','wasmUrl'].includes(kind)||!filename||/[\\/]/.test(filename))throw Error('Invalid PDF asset')
  if(kind==='cMapUrl'&&filename.endsWith('.bcmap')){
   this.maps??=fetch(this.paths.cMapUrl+'data.json').then(r=>r.json())
   const encoded=(await this.maps)[filename]
   if(!encoded)throw Error('Missing character map')
   return Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
  }
  const response=await fetch(this.paths[kind]+encodeURIComponent(filename))
  if(!response.ok)throw Error('Missing PDF asset')
  return new Uint8Array(await response.arrayBuffer())
 }
}
