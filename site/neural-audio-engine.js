/* BEGAVO local cinematic audio engine: original synthesized orchestral-style score, no external assets. */
(() => {
 'use strict';
 function createCinematicScore(context, destination) {
  if (!context || !destination) throw new Error('Ljudmotorn saknar ljudutgång.');
  const master=context.createGain();
  master.gain.value=0.0001;
  master.connect(destination);
  const voices=[];
  const chords=[
   [146.83,174.61,220.00,293.66],
   [130.81,164.81,196.00,261.63],
   [110.00,146.83,174.61,220.00],
   [123.47,155.56,196.00,246.94]
  ];
  const filters=[];
  chords.forEach((chord,chordIndex)=>{
    chord.forEach((frequency,noteIndex)=>{
      const osc=context.createOscillator(),gain=context.createGain(),filter=context.createBiquadFilter();
      osc.type=noteIndex===0?'triangle':'sine';
      osc.frequency.value=frequency;
      osc.detune.value=(noteIndex%2? -4:4);
      filter.type='lowpass';filter.frequency.value=chordIndex===0?1800:2400;
      gain.gain.value=noteIndex===0?0.055:0.032;
      osc.connect(filter);filter.connect(gain);gain.connect(master);
      voices.push({osc,gain,frequency,chordIndex,noteIndex});
      filters.push(filter);
    });
  });
  const shimmer=context.createOscillator(),shimmerGain=context.createGain();
  shimmer.type='sine';shimmer.frequency.value=587.33;shimmerGain.gain.value=0.008;
  shimmer.connect(shimmerGain);shimmerGain.connect(master);
  voices.push({osc:shimmer,gain:shimmerGain});
  let started=false;
  return {
   start(){
    if(started)return;
    started=true;
    const t=context.currentTime;
    master.gain.setValueAtTime(0.0001,t);
    master.gain.linearRampToValueAtTime(0.24,t+2.8);
    voices.forEach(v=>v.osc.start(t));
    // Four slow harmonic changes create a restrained, ominous film-score progression.
    voices.forEach(v=>{
      if(v.frequency){
       const next=chords[(v.chordIndex+1)%chords.length][v.noteIndex];
       v.osc.frequency.setValueAtTime(v.frequency,t);
       v.osc.frequency.linearRampToValueAtTime(next,t+7.5);
      }
    });
    shimmerGain.gain.setValueAtTime(0.0001,t);
    shimmerGain.gain.linearRampToValueAtTime(0.012,t+4.5);
   },
   stop(){
    if(!started)return;
    started=false;
    const t=context.currentTime;
    master.gain.setTargetAtTime(0.0001,t,0.3);
    voices.forEach(v=>{try{v.osc.stop(t+1.5);}catch(e){}});
    setTimeout(()=>{try{master.disconnect();filters.forEach(f=>f.disconnect());}catch(e){}},1800);
   }
  };
 }
 window.BegavoAudioEngine=Object.freeze({version:'1.1.0-cinematic-harmonic-score',createCinematicScore});
})();