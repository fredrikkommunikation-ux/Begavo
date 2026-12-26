/* BEGAVO local cinematic audio engine: original synthesized score, no external assets. */
(() => {
 'use strict';
 function createCinematicScore(context, destination) {
  if (!context || !destination) throw new Error('Ljudmotorn saknar ljudutgång.');
  const master = context.createGain();
  master.gain.value = 0.0001;
  master.connect(destination);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1250;
  filter.connect(master);
  const voices = [];
  const roots = [55, 65.41, 73.42, 49];
  roots.forEach((root, index) => {
   [1, 1.5, 2].forEach((ratio, voiceIndex) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = voiceIndex === 0 ? 'triangle' : 'sine';
    osc.frequency.value = root * ratio;
    gain.gain.value = voiceIndex === 0 ? 0.12 : 0.045;
    osc.connect(gain);
    gain.connect(filter);
    voices.push({osc, gain, root, ratio, index});
   });
  });
  const bass = context.createOscillator();
  const bassGain = context.createGain();
  bass.type = 'sine';
  bass.frequency.value = 41.2;
  bassGain.gain.value = 0.035;
  bass.connect(bassGain);
  bassGain.connect(master);
  voices.push({osc:bass, gain:bassGain});
  let started = false;
  return {
   start() {
    if (started) return;
    started = true;
    const t = context.currentTime;
    master.gain.setValueAtTime(0.0001, t);
    master.gain.linearRampToValueAtTime(0.42, t + 2.2);
    voices.forEach(v => v.osc.start(t));
    voices.forEach(v => {
     if (v.root) {
      const next = [v.root, v.root * 1.12246, v.root * 1.33484, v.root * 0.8909][v.index];
      v.osc.frequency.setValueAtTime(v.root * v.ratio, t);
      v.osc.frequency.linearRampToValueAtTime(next * v.ratio, t + 5.8);
     }
    });
   },
   stop() {
    if (!started) return;
    started = false;
    const t = context.currentTime;
    master.gain.setTargetAtTime(0.0001, t, 0.18);
    voices.forEach(v => { try { v.osc.stop(t + 1); } catch (e) {} });
    setTimeout(() => { try { master.disconnect(); filter.disconnect(); } catch (e) {} }, 1200);
   }
  };
 }
 window.BegavoAudioEngine = Object.freeze({version:'1.0.0-local-score', createCinematicScore});
})();