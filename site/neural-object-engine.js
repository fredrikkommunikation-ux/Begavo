/* BEGAVO Free Object Motion Engine
 * Local procedural motion layers for described objects and vehicles.
 * Adds readable, stylized animated objects over generated keyframes; it does not
 * segment or physically deform objects inside a photorealistic source image.
 */
(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const TAU=Math.PI*2;
  const textOf=s=>String([s?.action,s?.description,s?.renderPrompt,s?.effects,...(s?.activeEvents||[]).flatMap(e=>[e.subject,e.action,e.interaction])].join(' ')).toLocaleLowerCase('sv-SE');
  const TYPES=[
    ['car',/\b(bil|bilen|bilar|car|cars|vehicle|fordon|mustang|taxi|truck|lastbil|van)\b/],
    ['motorcycle',/\b(motorcykel|motorcykeln|motorbike|motorcycle|mc|moped)\b/],
    ['aircraft',/\b(flygplan|flygplanet|airplane|plane|jet|helicopter|helikopter|drönare|drone)\b/],
    ['boat',/\b(båt|båten|båtar|boat|ship|skepp|fartyg|yacht|segelbåt)\b/],
    ['ball',/\b(boll|bollen|ball|basketboll|fotboll)\b/],
    ['door',/\b(dörr|dörren|door|port|grind|gate)\b/],
    ['flag',/\b(flagga|flaggan|flag|banner|cape|mantel)\b/],
    ['animal',/\b(hund|hunden|dog|cat|katt|horse|häst|wolf|varg|bird|fågel)\b/]
  ];
  function typesFor(scene={}){const t=textOf(scene);return TYPES.filter(([,re])=>re.test(t)).map(([type])=>type);}
  function typeFor(scene={}){return typesFor(scene)[0]||null;}
  function actionFor(scene={}){const t=textOf(scene);
    if(/landar|landning|touchdown|lands|landing/.test(t))return 'land';
    if(/lyfter|startar|take.?off|takes off|takeoff/.test(t))return 'takeoff';
    if(/explod|explosion|blow up/.test(t))return 'explode';
    if(/flyger|flygande|flyga|flying|fly/.test(t))return 'fly';
    if(/öppn|öppnas|open|opening/.test(t))return 'open';
    if(/stäng|stängs|close|closing/.test(t))return 'close';
    if(/studs|bounce|bouncing/.test(t))return 'bounce';
    if(/snurr|roter|spin|rotate|rotating/.test(t))return 'spin';
    if(/sväng|svänger|turn|turning|curve/.test(t))return 'turn';
    if(/kör|kör iväg|acceler|driv|driving|drive|race|racing|åker|rullar|roll|moving|moves|moves forward|rusar|sailing|seglar|flyter|simmar|springer/.test(t))return 'move';
    if(/vink|fladdr|blåser|flap|wave|wind/.test(t))return 'flutter';
    return 'idle';
  }
  function draw(ctx,scene={},progress=0,options={}){
    const type=typeFor(scene);if(!type||!ctx)return null;
    const action=actionFor(scene),w=options.width||ctx.canvas?.width||720,h=options.height||ctx.canvas?.height||1280;
    const t=clamp(progress,0,1),phase=t*TAU*(action==='spin'?2:1),moving=action!=='idle';
    const direction=/vänster|left/.test(textOf(scene))?-1:1;
    const x=(type==='aircraft'?.5:type==='boat'?.52:.5)*w+(moving?Math.sin(t*Math.PI*2)*w*.17*direction:0);
    const landingProgress=action==='land'?t:action==='takeoff'?1-t:0;
    const y=(type==='aircraft'?(action==='land'?.24+landingProgress*.22:.31):type==='boat'?.68:type==='ball'?.53:.73)*h+(action==='bounce'?Math.abs(Math.sin(phase))*-h*.13:action==='fly'||action==='takeoff'?Math.sin(phase)*h*.07:0);
    const scale=Math.min(w/720,h/1280);
    ctx.save();ctx.globalAlpha=clamp(options.alpha??.96,0,1);
    if(action==='turn')ctx.translate(x,y),ctx.rotate(Math.sin(phase)*.24),ctx.translate(-x,-y);
    if(action==='spin')ctx.translate(x,y),ctx.rotate(phase),ctx.translate(-x,-y);
    const ellipse=(cx,cy,rx,ry,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,0,TAU);ctx.fill();};
    const rect=(a,b,c,d,color)=>{ctx.fillStyle=color;ctx.fillRect(a,b,c,d);};
    if(type==='car'||type==='motorcycle'){
      const body=type==='car';
      if(body){
        rect(x-w*.105*scale,y-h*.012*scale,w*.21*scale,h*.055*scale,'#c7d3dc');
        ctx.fillStyle='#526c80';ctx.beginPath();ctx.moveTo(x-w*.07*scale,y-h*.012*scale);ctx.lineTo(x-w*.045*scale,y-h*.05*scale);ctx.lineTo(x+w*.045*scale,y-h*.05*scale);ctx.lineTo(x+w*.075*scale,y-h*.012*scale);ctx.closePath();ctx.fill();
        ellipse(x-w*.065*scale,y+h*.04*scale,w*.025*scale,h*.025*scale,'#111820');ellipse(x+w*.065*scale,y+h*.04*scale,w*.025*scale,h*.025*scale,'#111820');
        rect(x+w*.085*scale,y+h*.005*scale,w*.018*scale,h*.012*scale,'#ffdf9c');
      }else{
        rect(x-w*.09*scale,y,w*.18*scale,h*.012*scale,'#d7e0e8');
        ellipse(x-w*.06*scale,y+h*.025*scale,w*.027*scale,h*.027*scale,'#111820');ellipse(x+w*.065*scale,y+h*.025*scale,w*.027*scale,h*.027*scale,'#111820');
        line(ctx,x-w*.025*scale,y-h*.025*scale,x+w*.025*scale,y-h*.04*scale,'#b7c8d4',w*.012*scale);
      }
    }else if(type==='aircraft'){
      ctx.fillStyle='#d5e0e8';ctx.beginPath();ctx.moveTo(x-w*.14*scale,y);ctx.lineTo(x-w*.025*scale,y-h*.012*scale);ctx.lineTo(x-w*.01*scale,y-h*.07*scale);ctx.lineTo(x+w*.012*scale,y-h*.07*scale);ctx.lineTo(x+w*.025*scale,y-h*.012*scale);ctx.lineTo(x+w*.14*scale,y);ctx.lineTo(x+w*.025*scale,y+h*.012*scale);ctx.lineTo(x+w*.012*scale,y+h*.06*scale);ctx.lineTo(x-w*.01*scale,y+h*.06*scale);ctx.lineTo(x-w*.025*scale,y+h*.012*scale);ctx.closePath();ctx.fill();
      rect(x-w*.17*scale,y-h*.004*scale,w*.34*scale,h*.008*scale,'#e6edf2');
      if(action==='land'||action==='takeoff'){
        const gear=action==='land'?1:Math.max(0,1-t*1.5);
        for(const side of [-1,1]){
          line(ctx,x+side*w*.045*scale,y+h*.008*scale,x+side*w*.05*scale,y+h*.035*scale,'#aebbc5',Math.max(1,w*.003*scale));
          ellipse(x+side*w*.05*scale,y+h*.038*scale,w*.009*scale*gear,h*.009*scale*gear,'#202830');
        }
      }
      if(/helicopter|helikopter/.test(textOf(scene))){rect(x-w*.11*scale,y-h*.055*scale,w*.22*scale,h*.006*scale,'#dce5eb');}
    }else if(type==='boat'){
      ctx.fillStyle='#d5e0e8';ctx.beginPath();ctx.moveTo(x-w*.13*scale,y);ctx.lineTo(x+w*.13*scale,y);ctx.lineTo(x+w*.09*scale,y+h*.045*scale);ctx.lineTo(x-w*.09*scale,y+h*.045*scale);ctx.closePath();ctx.fill();
      rect(x-w*.055*scale,y-h*.035*scale,w*.11*scale,h*.035*scale,'#71899b');
      ctx.strokeStyle='#e7f2f7';ctx.lineWidth=Math.max(1,w*.003);ctx.beginPath();ctx.moveTo(x,y-h*.035*scale);ctx.lineTo(x,y-h*.13*scale);ctx.lineTo(x+w*.075*scale,y-h*.045*scale);ctx.closePath();ctx.stroke();
      for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(x-w*.08*scale+i*w*.08*scale,y+h*.065*scale,w*.045*scale,h*.009*scale,0,0,TAU);ctx.strokeStyle='rgba(220,240,250,.7)';ctx.stroke();}
    }else if(type==='ball'){
      const lift=action==='bounce'?Math.abs(Math.sin(phase))*h*.13:0;
      ellipse(x,y-lift,w*.045*scale,h*.025*scale,'#e98a36');
      ctx.strokeStyle='#fff0d6';ctx.lineWidth=Math.max(1,w*.003);ctx.beginPath();ctx.arc(x,y-lift,w*.045*scale,0,TAU);ctx.moveTo(x-w*.045*scale,y-lift);ctx.quadraticCurveTo(x,y-lift-h*.03*scale,x+w*.045*scale,y-lift);ctx.stroke();
    }else if(type==='door'){
      const open=action==='open'?t:action==='close'?1-t:0;
      ctx.save();ctx.translate(x-w*.04*scale,y);ctx.rotate(-open*1.15);rect(0,-h*.13*scale,w*.08*scale,h*.13*scale,'#916743');ctx.restore();
      rect(x-w*.047*scale,y-h*.14*scale,w*.094*scale,h*.15*scale,'rgba(230,235,240,.3)');
    }else if(type==='flag'){
      rect(x-w*.004*scale,y-h*.13*scale,w*.008*scale,h*.27*scale,'#d6dce1');
      ctx.beginPath();ctx.moveTo(x,y-h*.13*scale);for(let i=0;i<=12;i++){const px=x+i*w*.012*scale;const py=y-h*.13*scale+Math.sin(i*.8+phase)*h*.012*scale;ctx.lineTo(px,py);}ctx.lineTo(x+w*.14*scale,y-h*.055*scale);ctx.lineTo(x,y-h*.04*scale);ctx.closePath();ctx.fillStyle='#4b83ad';ctx.fill();
    }else if(type==='animal'){
      const bob=Math.sin(phase*2)*h*.012*scale;
      ellipse(x,y+bob,w*.055*scale,h*.035*scale,'#b58a62');ellipse(x+w*.045*scale,y-h*.02*scale+bob,w*.025*scale,h*.023*scale,'#b58a62');
      for(let i=-1;i<=1;i+=2){rect(x+i*w*.03*scale,y+h*.015*scale+bob,w*.009*scale,h*.045*scale,'#806044');}
      ctx.beginPath();ctx.moveTo(x-w*.05*scale,y+bob);ctx.quadraticCurveTo(x-w*.1*scale,y-h*.03*scale+bob,x-w*.085*scale,y-h*.06*scale+bob);ctx.strokeStyle='#806044';ctx.lineWidth=w*.009*scale;ctx.stroke();
    }
    ctx.restore();return {type,action,animated:moving};
  }
  function line(ctx,x1,y1,x2,y2,color,width){ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();}
  function drawAll(ctx,scene={},progress=0,options={}){
    const types=typesFor(scene);
    if(!ctx||!types.length)return [];
    // The first detected noun receives the primary articulated motion layer.
    // Remaining nouns are exposed to the director for future multi-object staging.
    return [draw(ctx,scene,progress,options)].filter(Boolean);
  }
  window.BegavoObjectEngine=Object.freeze({version:'1.1.0-free-procedural',typesFor,typeFor,actionFor,draw,drawAll});
})();