/* BEGAVO Free Character Engine
 * Procedural, browser-local 2D character animation. No API, model download or paid service.
 * Draws a complete articulated figure, including separately animated fingers.
 * This is a stylized character layer, not a photorealistic reconstruction of a flat source image.
 */
(() => {
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:a));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const TAU=Math.PI*2;
  const MODES=Object.freeze({
    idle:{rate:.65,arm:.045,leg:.015,bob:.008,hand:.08},
    walk:{rate:1.9,arm:.42,leg:.48,bob:.035,hand:.12},
    run:{rate:3.4,arm:.78,leg:.8,bob:.07,hand:.18},
    wave:{rate:1.4,arm:.12,leg:.01,bob:.012,hand:.22},
    point:{rate:.7,arm:.06,leg:.01,bob:.008,hand:.04},
    grip:{rate:1.1,arm:.025,leg:.01,bob:.008,hand:.7},\n    laugh:{rate:3.1,arm:.08,leg:.02,bob:.045,hand:.16}
  });
  function modeFor(scene={}) {
    const text=String([scene.action,scene.description,scene.renderPrompt,scene.camera,...(scene.activeEvents||[]).flatMap(e=>[e.subject,e.action,e.interaction])].join(' ')).toLocaleLowerCase('sv-SE');
    if(/skratt|skrattar|laugh|laughter|fniss/.test(text))return 'laugh';\n    if(/spring|springer|springa|rusar|run|running|jog/.test(text))return 'run';
    if(/går |går$|promenad|walk|walking|stroll/.test(text))return 'walk';
    if(/vink|hälsar|wave|waving/.test(text))return 'wave';
    if(/pek|point|pointing/.test(text))return 'point';
    if(/grepp|håller|ratten|handtag|grip|holding|grab/.test(text))return 'grip';
    return 'idle';
  }
  function hasPerson(scene={}) {
    const text=String([scene.action,scene.description,scene.renderPrompt,...(scene.activeEvents||[]).flatMap(e=>[e.subject,e.action,e.interaction])].join(' ')).toLocaleLowerCase('sv-SE');
    return /person|människa|man |woman|man\b|woman\b|kvinna|pojke|flicka|barn|förare|chaufför|säljare|passagerare|pilot|besättning|crew|passenger|springer|går |vinkar|pekar|hand|fingr|driver|personnel|character|human|people|runner/.test(text);
  }
  function line(ctx,a,b,width,color) {
    if(!a||!b)return;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=color;ctx.stroke();
  }
  function joint(ctx,p,r,color) {
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,TAU);ctx.fillStyle=color;ctx.fill();
  }
  function hand(ctx,wrist,angle,scale,phase,mode,side,skin) {
    const dir=side==='left'?-1:1;
    const palm={x:wrist.x+Math.cos(angle)*scale*.18,y:wrist.y+Math.sin(angle)*scale*.18};
    ctx.save();ctx.translate(palm.x,palm.y);ctx.rotate(angle);
    ctx.fillStyle=skin;ctx.strokeStyle='#35251f';ctx.lineWidth=scale*.012;
    ctx.beginPath();ctx.ellipse(0,0,scale*.105,scale*.075,0,0,TAU);ctx.fill();ctx.stroke();
    const curl=mode==='grip'?0.9:mode==='point'?0.04:mode==='wave'?.2:.12;
    const spread=mode==='wave'?.28:.12;
    for(let i=0;i<4;i++){
      const baseX=(i-1.5)*scale*.045;
      const len=scale*(i===1?0.145:i===2?0.13:i===0?0.12:0.105);
      const bend=curl+Math.sin(phase*1.7+i*.8)*.055;
      const root={x:baseX,y:-scale*.035};
      const midP={x:baseX+Math.sin(bend)*len*.42,y:-len*.48};
      const tip={x:baseX+Math.sin(bend)*len,y:-len*Math.cos(bend)+spread*scale*(i-1.5)*.12};
      if(mode==='point'&&i===1){midP.x=baseX;midP.y=-len*.58;tip.x=baseX;tip.y=-len*1.12;}
      line(ctx,root,midP,scale*.027,skin);line(ctx,midP,tip,scale*.022,skin);
      joint(ctx,midP,scale*.012,skin);joint(ctx,tip,scale*.012,skin);
    }
    const thumbA={x:-scale*.07,y:scale*.005};
    const thumbB={x:-scale*.13,y:-scale*(mode==='grip'?.015:.09)};
    const thumbC={x:-scale*.105,y:-scale*(mode==='grip'?.015:.15)};
    line(ctx,thumbA,thumbB,scale*.03,skin);line(ctx,thumbB,thumbC,scale*.025,skin);
    joint(ctx,thumbC,scale*.012,skin);
    ctx.restore();
  }
  function draw(ctx,scene={},progress=0,options={}) {
    if(!ctx||!ctx.canvas)return false;
    const w=options.width||ctx.canvas.width,h=options.height||ctx.canvas.height;
    if(!hasPerson(scene))return false;
    const mode=modeFor(scene),cfg=MODES[mode],t=clamp(progress,0,1)*5;
    const phase=t*cfg.rate, gait=Math.sin(phase), opposite=Math.sin(phase+Math.PI);
    const scale=Math.min(w*.38,h*.46);
    const cx=clamp(options.x??.73,.12,.88)*w;
    const floor=clamp(options.y??.84,.5,.98)*h;
    const unit=scale/4.5;
    const bob=Math.abs(Math.sin(phase*2))*cfg.bob*scale;
    const skin=options.skin||'#a96f50';
    const jacket=options.clothing||'#273746';
    const trouser=options.trousers||'#151d27';
    const head={x:cx,y:floor-scale*1.92+bob};
    const neck={x:cx,y:head.y+scale*.23};
    const shoulderY=neck.y+scale*.08;
    const hip={x:cx,y:floor-scale*.83+bob};
    const shoulderL={x:cx-scale*.19,y:shoulderY},shoulderR={x:cx+scale*.19,y:shoulderY};
    const legSwing=mode==='walk'||mode==='run'?gait*cfg.leg:0;
    const kneeL={x:cx-scale*.13+legSwing*scale*.3,y:floor-scale*.43};
    const kneeR={x:cx+scale*.13-legSwing*scale*.3,y:floor-scale*.43};
    const ankleL={x:cx-scale*.15-legSwing*scale*.55,y:floor-scale*.045};
    const ankleR={x:cx+scale*.15+legSwing*scale*.55,y:floor-scale*.045};
    const waveLift=mode==='wave'?smooth((Math.sin(phase)+1)/2)*.85:0;
    const pointLift=mode==='point'?.45:0;
    const armSwing=mode==='walk'||mode==='run'?gait*cfg.arm:0;
    const elbowL={x:shoulderL.x-scale*(.1+armSwing*.18),y:shoulderY+scale*(.25+armSwing*.12)};
    const wristL={x:elbowL.x-scale*(.03+armSwing*.2),y:elbowL.y+scale*.25};
    const elbowR={x:shoulderR.x+scale*(.1-armSwing*.18),y:shoulderY+scale*(.25-armSwing*.12)};
    const wristR={x:elbowR.x+scale*(.03-armSwing*.2),y:elbowR.y+scale*.25};
    if(mode==='wave'){elbowR.x=shoulderR.x+scale*.22;elbowR.y=shoulderY-scale*.25;wristR.x=elbowR.x+scale*.08;wristR.y=elbowR.y-scale*(.28+waveLift*.3);}
    if(mode==='point'){elbowR.x=shoulderR.x+scale*.3;elbowR.y=shoulderY+scale*.03;wristR.x=elbowR.x+scale*.28;wristR.y=elbowR.y-scale*.06;}
    if(mode==='grip'){wristR.x=cx+scale*.46;wristR.y=shoulderY+scale*.35;}
    const alpha=clamp(options.alpha??.94,0,1);
    ctx.save();ctx.globalAlpha=alpha;
    // Ground contact shadow.
    ctx.save();ctx.globalAlpha*=.25;ctx.fillStyle='#000';ctx.beginPath();ctx.ellipse(cx,floor,scale*.29,scale*.035,0,0,TAU);ctx.fill();ctx.restore();
    // Back arm, legs and shoes.
    line(ctx,shoulderL,elbowL,scale*.115,jacket);line(ctx,elbowL,wristL,scale*.082,jacket);
    line(ctx,hip,kneeL,scale*.145,trouser);line(ctx,kneeL,ankleL,scale*.105,trouser);
    line(ctx,hip,kneeR,scale*.145,trouser);line(ctx,kneeR,ankleR,scale*.105,trouser);
    line(ctx,ankleL,{x:ankleL.x+scale*.11,y:ankleL.y+scale*.015},scale*.075,'#0b1118');
    line(ctx,ankleR,{x:ankleR.x+scale*.11,y:ankleR.y+scale*.015},scale*.075,'#0b1118');
    // Torso as a tapered, softly shaded jacket.
    const grad=ctx.createLinearGradient(cx-scale*.22,shoulderY,cx+scale*.22,hip.y);
    grad.addColorStop(0,'#71808b');grad.addColorStop(.32,jacket);grad.addColorStop(1,'#101923');
    ctx.fillStyle=grad;ctx.beginPath();
    ctx.moveTo(shoulderL.x,shoulderL.y);ctx.quadraticCurveTo(cx,shoulderY-scale*.04,shoulderR.x,shoulderR.y);
    ctx.lineTo(cx+scale*.2,hip.y);ctx.quadraticCurveTo(cx,hip.y+scale*.08,cx-scale*.2,hip.y);
    ctx.closePath();ctx.fill();
    // Front arm and articulated hand.
    line(ctx,shoulderR,elbowR,scale*.115,jacket);line(ctx,elbowR,wristR,scale*.082,jacket);
    hand(ctx,wristL,Math.atan2(wristL.y-elbowL.y,wristL.x-elbowL.x)+Math.PI/2,scale*.72,phase,mode,'left',skin);
    hand(ctx,wristR,Math.atan2(wristR.y-elbowR.y,wristR.x-elbowR.x)+Math.PI/2,scale*.72,phase,mode,'right',skin);
    // Neck and head.
    ctx.fillStyle=skin;ctx.beginPath();ctx.roundRect(cx-scale*.075,neck.y-scale*.02,scale*.15,scale*.22,scale*.05);ctx.fill();
    const headGrad=ctx.createRadialGradient(head.x-scale*.04,head.y-scale*.08,scale*.02,head.x,head.y,scale*.22);
    headGrad.addColorStop(0,'#e1b18d');headGrad.addColorStop(1,skin);
    ctx.fillStyle=headGrad;ctx.beginPath();ctx.ellipse(head.x,head.y,scale*.145,scale*.19,0,0,TAU);ctx.fill();
    // Hair/helmet-like neutral cap, no identity cues.
    ctx.fillStyle=options.hair||'#20232a';ctx.beginPath();ctx.ellipse(head.x,head.y-scale*.105,scale*.15,scale*.085,0,Math.PI,TAU);ctx.fill();
    // Small cinematic rim light.
    ctx.globalAlpha*=.35;ctx.strokeStyle='#f0d4ad';ctx.lineWidth=Math.max(1,scale*.008);
    ctx.beginPath();ctx.arc(head.x,head.y,scale*.19,-Math.PI*.78,-Math.PI*.18);ctx.stroke();
    ctx.restore();
    return {mode,animated:true,fingers:10};
  }
  window.BegavoCharacterEngine=Object.freeze({version:'1.0.0-free-procedural',modeFor,hasPerson,draw});
})();
