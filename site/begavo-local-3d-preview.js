/* BEGAVO Neural Director — deterministic local 3D preview.
 * Lightweight Canvas 2D projection of real 3D cube geometry.
 * No external libraries, network calls, uploads, or generated VFX.
 * This is a preview foundation, not a production renderer.
 */
(() => {
  "use strict";
  if (typeof window === "undefined" || window.BEGAVO_Local3DPreview) return;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const vertices=[
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]
  ];
  const faces=[
    {v:[0,1,2,3],c:[55,75,105],n:[0,0,-1]},
    {v:[4,7,6,5],c:[205,155,75],n:[0,0,1]},
    {v:[0,4,5,1],c:[115,135,165],n:[0,-1,0]},
    {v:[3,2,6,7],c:[175,125,65],n:[0,1,0]},
    {v:[0,3,7,4],c:[75,95,125],n:[-1,0,0]},
    {v:[1,5,6,2],c:[145,165,190],n:[1,0,0]}
  ];
  const rotate=(p,rx,ry)=>{
    const cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx);
    const x=p[0]*cy-p[2]*sy,z=p[0]*sy+p[2]*cy;
    return [x,p[1]*cx-z*sx,p[1]*sx+z*cx];
  };
  function mount(){
    const host=document.getElementById("nd3d-preview");
    if(!host || host.dataset.ready) return;
    host.dataset.ready="1";
    host.innerHTML='<div class="nd3d-head"><strong>3D-scen – lokal förhandsvisning</strong><span>Ingen uppladdning</span></div><canvas class="nd3d-canvas" aria-label="Interaktiv 3D-förhandsvisning av en testkub"></canvas><div class="nd3d-controls"><button type="button" data-rotate="-1" aria-label="Rotera vänster">↶</button><button type="button" data-rotate="1" aria-label="Rotera höger">↷</button><button type="button" data-reset="1">Återställ kamera</button><button type="button" data-auto="1" aria-pressed="false">Automatisk rotation: av</button></div><p class="nd3d-help">Dra för att rotera · nyp/scrolla för zoom. Testobjektet är en geometrisk kub – ännu ingen AI-genererad modell.</p>';
    const canvas=host.querySelector("canvas"),ctx=canvas.getContext("2d");
    if(!ctx){host.querySelector(".nd3d-help").textContent="Canvas stöds inte i den här webbläsaren.";return;}
    let rx=-.42,ry=.72,zoom=1,drag=null,auto=false,last=0,raf=0;
    const resize=()=>{
      const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
      canvas.width=Math.max(1,Math.round(rect.width*dpr));canvas.height=Math.max(1,Math.round(rect.height*dpr));
      ctx.setTransform(dpr,0,0,dpr,0,0);draw();
    };
    function draw(time=0){
      const w=canvas.clientWidth,h=canvas.clientHeight,cx=w/2,cy=h/2;
      ctx.clearRect(0,0,w,h);
      const bg=ctx.createLinearGradient(0,0,w,h);bg.addColorStop(0,"#111923");bg.addColorStop(1,"#202a35");ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
      const scale=Math.min(w,h)*.29*zoom;
      const transformed=vertices.map(p=>rotate(p,rx,ry));
      const project=p=>{const z=p[2]+5.2,f=3.8/z;return [cx+p[0]*scale*f,cy-p[1]*scale*f,p[2]];};
      // Ground grid.
      ctx.strokeStyle="rgba(170,190,215,.12)";ctx.lineWidth=1;
      for(let i=-5;i<=5;i++){
        const a=project(rotate([i*.48,-1.18,-2.5],rx,ry)),b=project(rotate([i*.48,-1.18,2.5],rx,ry));
        const c=project(rotate([-2.5,-1.18,i*.48],rx,ry)),d=project(rotate([2.5,-1.18,i*.48],rx,ry));
        ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.moveTo(c[0],c[1]);ctx.lineTo(d[0],d[1]);ctx.stroke();
      }
      const ordered=faces.map(face=>{
        const pts=face.v.map(i=>project(transformed[i]));
        const depth=pts.reduce((s,p)=>s+p[2],0)/pts.length;
        const normal=rotate(face.n,rx,ry),light=clamp(.42+Math.max(0,normal[0]*-.45+normal[1]*.72+normal[2]*.55)*.7,.28,1);
        return {pts,depth,color:face.c.map(v=>Math.round(v*light))};
      }).sort((a,b)=>a.depth-b.depth);
      for(const face of ordered){
        ctx.beginPath();ctx.moveTo(face.pts[0][0],face.pts[0][1]);face.pts.slice(1).forEach(p=>ctx.lineTo(p[0],p[1]));ctx.closePath();
        ctx.fillStyle="rgb("+face.color.join(",")+")";ctx.fill();
        ctx.strokeStyle="rgba(245,248,255,.82)";ctx.lineWidth=1.5;ctx.stroke();
      }
      ctx.fillStyle="rgba(230,237,247,.8)";ctx.font="12px system-ui";ctx.fillText("BEGAVO · SCENE PREVIEW",14,22);
      if(auto){const dt=Math.min(.05,(time-last)/1000||0);ry+=dt*.42;}
      last=time;
      if(auto)raf=requestAnimationFrame(draw);
    }
    const startAuto=()=>{cancelAnimationFrame(raf);auto=true;last=0;host.querySelector("[data-auto]").textContent="Automatisk rotation: på";host.querySelector("[data-auto]").setAttribute("aria-pressed","true");raf=requestAnimationFrame(draw);};
    const stopAuto=()=>{auto=false;cancelAnimationFrame(raf);host.querySelector("[data-auto]").textContent="Automatisk rotation: av";host.querySelector("[data-auto]").setAttribute("aria-pressed","false");draw();};
    host.addEventListener("click",e=>{
      const b=e.target.closest("button");if(!b)return;
      if(b.dataset.rotate){ry+=Number(b.dataset.rotate)*.22;draw();}
      if(b.dataset.reset){rx=-.42;ry=.72;zoom=1;draw();}
      if(b.dataset.auto){auto?stopAuto():startAuto();}
    });
    canvas.addEventListener("pointerdown",e=>{drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);stopAuto();});
    canvas.addEventListener("pointermove",e=>{if(!drag)return;ry+=(e.clientX-drag.x)*.009;rx=clamp(rx+(e.clientY-drag.y)*.009,-1.45,1.45);drag={x:e.clientX,y:e.clientY};draw();});
    canvas.addEventListener("pointerup",()=>drag=null);canvas.addEventListener("pointercancel",()=>drag=null);
    canvas.addEventListener("wheel",e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.55,2.4);draw();},{passive:false});
    if("ResizeObserver" in window)new ResizeObserver(resize).observe(canvas);else window.addEventListener("resize",resize);
    resize();
  }
  window.BEGAVO_Local3DPreview=Object.freeze({mount});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();
