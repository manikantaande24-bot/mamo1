const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const luma=(pixels,i)=>.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]
// Sample visible neighbours only. A high-key layout or a page with a
// white background should not be forced towards middle grey.
export function automatic(data,w,h){
 const hist=new Uint32Array(256)
 let n=0,chroma=0,neutral=0,cast=0,edges=0,flat=0,residual=0
 const stride=w*4
 for(let y=0;y<h;y+=2)for(let x=y%3;x<w;x+=3){
  const i=y*stride+x*4
  if(data[i+3]<110)continue
  const r=data[i],g=data[i+1],b=data[i+2],Y=luma(data,i)
  const spread=Math.max(r,g,b)-Math.min(r,g,b)
  hist[Math.round(Y)]++;n++;chroma+=spread
  if(Y>70&&Y<238&&spread<20){neutral++;cast+=r-b}
  if(x<1||x>=w-1||y<1||y>=h-1||!data[i-1]||!data[i+7]||!data[i-stride+3]||!data[i+stride+3])continue
  const L=luma(data,i-4),R=luma(data,i+4),T=luma(data,i-stride),B=luma(data,i+stride)
  const change=Math.max(L,R,T,B)-Math.min(L,R,T,B)
  if(change>36)edges++
  if(change<18){residual+=Math.min(10,Math.abs(Y-(L+R+T+B)/4));flat++}
 }
 if(!n)return {light:0,contrast:0,colour:0,warmth:0,detail:0,noise:0}
 function percentile(f){
  let count=0
  for(let i=0;i<256;i++){count+=hist[i];if(count>=f*n)return i}
  return 255
 }
 const low=percentile(.025),mid=percentile(.5),high=percentile(.975)
 const grain=residual/Math.max(1,flat)
 const bright=mid>170&&high>229
 const light=bright?0:clamp((132-mid)*.44,-8,39)
 const contrast=clamp((245-high+low)*.2,4,clamp(mid*.22,6,30))
 const colour=chroma===0?0:clamp(19-chroma/n*.18,3,17)
 const warmth=neutral>n*.12?clamp(-cast/neutral*.58,-8,8):0
 const detail=clamp(46-edges/n*85-grain*2.5,18,45)
 const noise=clamp((grain-.5)*10,0,60)
 return {light,contrast,colour,warmth,detail,noise}
}
// A smooth tone curve preserves black and white endpoints. Local contrast
// is limited on strong edges so small lettering does not develop halos.
export function adjust(input,w,h,p,output,start=0,end=h){
 const a=p.detail*.019,blend=p.noise*.009,exposure=Math.pow(2,p.light/60),sat=p.colour/100
 const curve=Math.pow(2,p.contrast/80),temp=p.warmth*.42
 const table=new Float32Array(256)
 for(let i=0;i<=255;i++){
  const x=i*exposure/(255+i*(exposure-1))
  table[i]=255/(1+Math.pow((1-x)/x,curve))
 }
 const stride=w*4
 let j=0
 for(let y=start;y<end;y++)for(let x=0,i=y*stride;x<w;x++,i+=4){
  const l=x?i-4:i,r=x<w-1?i+4:i,t=y?i-stride:i,b=y<h-1?i+stride:i
  const red=table[input[i]],green=table[input[i+1]],blue=table[input[i+2]]
  const lum=.213*red+.715*green+.072*blue
  const warmth=temp*Math.max(0,1-((lum-128)/128)**2)
  const texture=input[l+3]&&input[r+3]&&input[t+3]&&input[b+3]
  const saturation=1+sat*(sat>0?1-(Math.max(red,green,blue)-Math.min(red,green,blue))/265:1)
  for(let k=0;k<3;k++){
   const local=input[i+k]-(input[l+k]+input[r+k]+input[t+k]+input[b+k])*.25
   const mag=Math.abs(local)
   const sharpen=a*clamp((mag-blend*6)/7,0,1)/(1+mag*mag/500)
   const correction=texture?local*(sharpen-blend/(1+mag*mag/100)):0
   output[j+k]=lum+(table[input[i+k]]-lum)*saturation+correction+(k===0?warmth:k===2?-warmth:0)
  }
  output[j+3]=input[i+3];j+=4
 }
}
