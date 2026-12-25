/* BEGAVO Neural Video Engine — local deterministic 2.5D prototype.
 * Animates transparent subject artwork with a gravity-driven fall and synthesized Foley.
 * This is a controllable compositor, not generative image-to-video AI.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const input = $('engineImage');
  if (!input) return;
  const canvas = $('engineCanvas');
  const ctx = canvas.getContext('2d');
  const preview = $('enginePreview');
  const status = $('engineStatus');
  const render = $('engineRender');
  const download = $('engineDownload');
  const duration = 5;
  let image = null, objectUrl = '', animationId = 0, audioContext = null;
  let renderedUrl = '', imageApproved = false;

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Bilden kunde inte läsas.'));
      reader.readAsDataURL(file);
    });
  }

  async function requireImageApproval(imageDataUrl, kind) {
    const response = await fetch('/api/neural-director/moderate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: kind || 'image', imageDataUrl }),
      cache: 'no-store'
    });
    let result = null;
    try { result = await response.json(); } catch (_) {}
    if (!response.ok || !result || result.approved !== true) {
      throw new Error((result && result.error) || 'Säkerhetskontrollen kunde inte godkänna bilden.');
    }
  }

  async function loadImage(file) {
    if (!file || !file.type.startsWith('image/')) {
      status.textContent = 'Välj en bildfil.';
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      status.textContent = 'Bilden får vara högst 12 MB.';
      return;
    }
    imageApproved = false;
    status.textContent = 'Kontrollerar bilden automatiskt innan den får användas…';
    try {
      await requireImageApproval(await readAsDataURL(file), 'image');
      imageApproved = true;
    } catch (error) {
      status.textContent = 'Bilden stoppades: ' + (error.message || 'Säkerhetskontrollen är inte tillgänglig.');
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    const next = new Image();
    next.onload = () => {
      image = next;
      status.textContent = file.type === 'image/png'
        ? 'Bilden är klar. Transparent PNG ger bäst resultat.'
        : 'Bilden är klar. För frilagd rörelse behövs helst en transparent PNG där motivet är frilagt från bakgrunden.';
      drawFrame(0);
    };
    next.onerror = () => { status.textContent = 'Bilden kunde inte öppnas.'; };
    next.src = objectUrl;
  }

  function fit() {
    const maxW = 960, maxH = 540;
    const ratio = image ? image.width / image.height : 16 / 9;
    let w = maxW, h = w / ratio;
    if (h > maxH) { h = maxH; w = h * ratio; }
    const nextW = Math.round(w), nextH = Math.round(h);
    if (canvas.width !== nextW) canvas.width = nextW;
    if (canvas.height !== nextH) canvas.height = nextH;
  }

  function drawFrame(t) {
    if (!image) return;
    fit();
    const w = canvas.width, h = canvas.height;
    const p = Math.max(0, Math.min(1, t / duration));
    const fall = Math.max(0, Math.min(1, (p - .18) / .62));
    const ease = fall * fall * (3 - 2 * fall);
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#27313b'); bg.addColorStop(1, '#080b0f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const ground = h * .82;
    ctx.fillStyle = '#111820'; ctx.fillRect(0, ground, w, h-ground);
    ctx.strokeStyle = '#59636d'; ctx.globalAlpha = .45; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, ground); ctx.lineTo(w, ground); ctx.stroke(); ctx.globalAlpha = 1;
    const scale = Math.min((w * .72) / image.width, (h * .60) / image.height);
    const iw = image.width * scale, ih = image.height * scale;
    const x = w * .5 + ease * w * .035;
    const angle = ease * (Math.PI * .49);
    ctx.save();
    ctx.globalAlpha = .25 + ease * .15;
    ctx.fillStyle = '#000'; ctx.filter = 'blur(13px)';
    ctx.beginPath(); ctx.ellipse(x + ease*iw*.22, ground + 4, iw*.34, 13 + ease*7, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore();
    // Rotate around the lower centre so the subject tips onto the ground instead of spinning around its centre.
    ctx.save();
    ctx.translate(x, ground);
    ctx.rotate(angle);
    ctx.shadowColor = '#0009'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
    ctx.drawImage(image, -iw/2, -ih, iw, ih);
    ctx.restore();
    ctx.fillStyle = '#e8c27d'; ctx.font = '600 13px system-ui';
    ctx.fillText('BEGAVO NEURAL ENGINE · LOCAL PREVIEW', 18, 26);
  }

  function makeAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const ac = new AudioCtx();
    const destination = ac.createMediaStreamDestination();
    const master = ac.createGain(); master.gain.value = .42;
    master.connect(destination); master.connect(ac.destination);
    const now = ac.currentTime;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 2.7);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.linearRampToValueAtTime(.18, now + .25);
    gain.gain.exponentialRampToValueAtTime(.0001, now + 3.2);
    osc.connect(gain); gain.connect(master); osc.start(now); osc.stop(now + 3.25);
    const length = Math.floor(ac.sampleRate * .7);
    const buffer = ac.createBuffer(1, length, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i=0;i<length;i++) data[i] = (Math.random()*2-1) * (1-i/length);
    const noise = ac.createBufferSource(), filter = ac.createBiquadFilter(), ng = ac.createGain();
    noise.buffer = buffer; filter.type='lowpass'; filter.frequency.value=1200;
    ng.gain.setValueAtTime(.0001, now+2.35); ng.gain.linearRampToValueAtTime(.65,now+2.42);
    ng.gain.exponentialRampToValueAtTime(.0001,now+3.05);
    noise.connect(filter); filter.connect(ng); ng.connect(master); noise.start(now+2.35);
    const hit = ac.createOscillator(), hg = ac.createGain();
    hit.type='triangle'; hit.frequency.setValueAtTime(150,now+2.42); hit.frequency.exponentialRampToValueAtTime(42,now+2.8);
    hg.gain.setValueAtTime(.0001,now+2.42); hg.gain.linearRampToValueAtTime(.8,now+2.44); hg.gain.exponentialRampToValueAtTime(.0001,now+2.95);
    hit.connect(hg); hg.connect(master); hit.start(now+2.42); hit.stop(now+3);
    return {stream: destination.stream, context: ac};
  }

  function animate() {
    cancelAnimationFrame(animationId);
    const start = performance.now();
    function frame(now) {
      const t = Math.min(duration, (now-start)/1000);
      drawFrame(t);
      if (t < duration) animationId = requestAnimationFrame(frame);
    }
    animationId = requestAnimationFrame(frame);
  }

  input.addEventListener('change', e => loadImage(e.target.files && e.target.files[0]));
  $('enginePreview').addEventListener('click', async () => {
    if (!image || !imageApproved) { status.textContent='Bilden måste först godkännas av BEGAVO:s säkerhetskontroll.'; return; }
    const audio = makeAudio();
    if (audio) await audio.context.resume();
    animate();
    status.textContent='Förhandsvisar fall runt markkontakten med syntetiskt effektljud.';
    if (audio) setTimeout(() => audio.context.close(), 6500);
  });
  render.addEventListener('click', async () => {
    if (!image || !imageApproved) { status.textContent='Bilden måste först godkännas av BEGAVO:s säkerhetskontroll.'; return; }
    if (!window.MediaRecorder || !canvas.captureStream) { status.textContent='Webbläsaren stöder inte lokal WebM-export.'; return; }
    render.disabled = true; download.hidden = true; status.textContent='Skapar video lokalt på enheten…';
    const videoStream = canvas.captureStream(30);
    const audio = makeAudio();
    if (audio) audio.stream.getAudioTracks().forEach(track => videoStream.addTrack(track));
    const mime = ['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    if (!mime) { render.disabled=false; status.textContent='WebM-export stöds inte i den här webbläsaren.'; return; }
    const chunks = [];
    let recorder;
    try { recorder = new MediaRecorder(videoStream,{mimeType:mime,videoBitsPerSecond:5000000}); }
    catch (e) { render.disabled=false; status.textContent='Kunde inte starta videokodaren.'; return; }
    recorder.ondataavailable = e => { if(e.data && e.data.size) chunks.push(e.data); };
    recorder.onerror = () => { render.disabled=false; status.textContent='Ett fel uppstod vid videokodning.'; };
    recorder.onstop = () => {
      videoStream.getTracks().forEach(t=>t.stop());
      if(audio) audio.context.close();
      const blob = new Blob(chunks,{type:mime});
      if(renderedUrl) URL.revokeObjectURL(renderedUrl);
      renderedUrl = URL.createObjectURL(blob);
      download.href=renderedUrl; download.hidden=false;
      status.textContent='Klart. WebM-video med animerad rörelse och syntetiskt effektljud är skapad lokalt.';
      render.disabled=false;
    };
    await (audio ? audio.context.resume() : Promise.resolve());
    recorder.start(200);
    const start=performance.now();
    function frame(now) {
      const t=(now-start)/1000; drawFrame(t);
      if(t<duration) requestAnimationFrame(frame); else setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},150);
    }
    requestAnimationFrame(frame);
  });
  window.addEventListener('beforeunload',()=>{cancelAnimationFrame(animationId);if(objectUrl)URL.revokeObjectURL(objectUrl);if(renderedUrl)URL.revokeObjectURL(renderedUrl);});
})();
