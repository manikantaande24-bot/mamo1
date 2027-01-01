// Use the same paths for the picker, page, thumbnails and PDF output.
const polygon=(n,inner=1)=>Array.from({length:n},(_,i)=>{
 const a=Math.PI*2*i/n,r=i%2?inner:1
 return (i?'L':'M')+(50+50*r*Math.sin(a))+','+(50-50*r*Math.cos(a))
}).join('')+'Z'
const paths={
 Rectangle:'M0 0H100V100H0Z',
 'Rounded box':'M18 0H82Q100 0 100 18V82Q100 100 82 100H18Q0 100 0 82V18Q0 0 18 0Z',
 Ellipse:'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z',
 Triangle:'M50 0L100 100H0Z',
 Diamond:'M50 0L100 50 50 100 0 50Z',
 Pentagon:polygon(5),
 Hexagon:polygon(6),
 Octagon:'M30 0H70L100 30V70L70 100H30L0 70V30Z',
 Star:polygon(10,.44),
 Heart:'M50 100C38 87 0 59 0 29C0 -4 36 -10 50 18C64 -10 100 -4 100 29C100 59 62 87 50 100Z',
 Plus:'M35 0H65V35H100V65H65V100H35V65H0V35H35Z',
 Callout:'M11 0H89Q100 0 100 11V66Q100 77 89 77H46L19 100V77H11Q0 77 0 66V11Q0 0 11 0Z',
 'Block arrow':'M0 31H55V0L100 50 55 100V69H0Z',
 'Up arrow':'M50 0L100 46H69V100H31V46H0Z',
 Cloud:'M23 92C-8 92 -6 52 12 49C5 23 27 13 38 19C49 -9 84 -2 84 33C110 37 103 78 89 79C85 99 60 105 50 91C41 103 27 102 23 92Z',
 Burst:polygon(24,.72),
 Line:'M0 100L100 0',
 Arrow:'M0 100L100 0M100 52V0H48',
 'Double arrow':'M0 100L100 0M100 49V0H51M0 51V100H49',
 Check:'M0 54L36 93 100 7',
 Cross:'M0 0L100 100M100 0L0 100',
 Bracket:'M27 0H0V100H27M73 0H100V100H73',
 Underline:'M0 85Q52 64 100 85M11 100Q63 80 90 100',
 Curve:'M0 100 C0 0 100 100 100 0'
}
export const names=Object.keys(paths),openShape=s=>names.indexOf(s)>=16
export function icon(s){
 return '<svg viewBox="-9 -9 118 118" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[s]+'"/></svg>'
}
export function paintShape(c,m){
 const w=m.w,h=m.h,s=m.shape
 const path=new Path2D()
 if(['Arrow','Line','Double arrow'].includes(s)){
  const x=m.flipX?w:0,y=m.flipY?h:0
  path.moveTo(x,y);path.lineTo(w-x,h-y)
  function head(x,y,a){
   let len=Math.min(Math.hypot(w,h)*.38,10+3*m.size)
   for(let side of [-.5,.5]){path.moveTo(x,y);path.lineTo(x-len*Math.cos(a+side),y-len*Math.sin(a+side))}
  }
  let a=Math.atan2(h-2*y,w-2*x)
  if(s!=='Line')head(w-x,h-y,a)
  if(s==='Double arrow')head(x,y,a+Math.PI)
 }else{
  const flipX=s==='Block arrow'&&m.flipX,flipY=s==='Up arrow'&&m.flipY
  path.addPath(new Path2D(paths[s]),new DOMMatrix([w/100*(flipX?-1:1),0,0,h/100*(flipY?-1:1),flipX?w:0,flipY?h:0]))
 }
 if(m.fill&&!openShape(s)){c.fillStyle=m.fillColor||m.color;c.fill(path)}
 if(m.dashed)c.setLineDash([m.size*3,m.size*2])
 c.stroke(path)
}
