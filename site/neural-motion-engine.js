/* BEGAVO Neural Motion Engine
 * Free, browser-local 2.5D motion compositor.
 * It adds cinematic camera movement, motion cues and atmosphere to approved AI keyframes.
 * It is NOT a diffusion-based text-to-video model and does not independently animate a subject's limbs.
 */
(() => {
  'use strict';
  const clamp = (n, min, max) => Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const words = (value) => String(value || '').toLocaleLowerCase('sv-SE');
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  function sceneKind(scene) {
    const text = words([scene?.action, scene?.renderPrompt, scene?.effects, scene?.sound].join(' '));
    if (/öken|sand|desert|dust|damm/.test(text)) return 'dust';
    if (/regn|rain|storm|oväder/.test(text)) return 'rain';
    if (/snö|snow|winter|frost/.test(text)) return 'snow';
    if (/eld|fire|explosion|gnistor|sparks|brand/.test(text)) return 'sparks';
    if (/rök|smoke|dimma|fog/.test(text)) return 'smoke';
    return 'none';
  }
  function drawCover(ctx, image, width, height, progress, scene, sceneIndex, alpha) {
    const text = words([scene?.action, scene?.camera, scene?.renderPrompt].join(' '));
    const fast = /spring|sprang|springer|run|running|bil|car|drive|driving|kör|race|racing|jagar|chase|flyger|flying|hopp|jump|explod|explosion/.test(text);
    const slow = /långsam|slow|dröj|still|calm|lugnt/.test(text);
    const intensity = slow ? 0.45 : fast ? 1.25 : 0.82;
    const t = clamp(progress, 0, 1);
    const ease = smooth(t);
    const base = Math.max(width / image.width, height / image.height);
    const zoom = 1.025 + ease * (fast ? 0.105 : 0.065) + Math.sin(t * Math.PI) * 0.018;
    const drawW = image.width * base * zoom;
    const drawH = image.height * base * zoom;
    let direction = /vänster|left|west/.test(text) ? -1 : /höger|right|east/.test(text) ? 1 : (sceneIndex % 2 ? -1 : 1);
    const panX = (ease - 0.5) * width * 0.055 * direction * intensity;
    const panY = Math.sin(t * Math.PI) * height * 0.022 * (sceneIndex % 2 ? -1 : 1);
    const shake = fast ? Math.sin(t * 37 + sceneIndex) * 2.3 + Math.sin(t * 61) * 1.1 : Math.sin(t * 8 + sceneIndex) * 0.65;
    const x = (width - drawW) / 2 + panX + shake;
    const y = (height - drawH) / 2 + panY;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(image, x, y, drawW, drawH);
    // A restrained directional exposure trail sells speed without pretending to move the subject itself.
    if (fast && t > 0.08 && t < 0.94) {
      ctx.globalAlpha = alpha * 0.075;
      ctx.drawImage(image, x - direction * width * 0.012, y, drawW, drawH);
    }
    ctx.restore();
    return { intensity, direction, fast, t };
  }
  function drawAtmosphere(ctx, width, height, progress, kind, sceneIndex, alpha, intensity) {
    if (kind === 'none') return;
    const count = kind === 'rain' ? 100 : kind === 'snow' ? 65 : kind === 'dust' ? 54 : 38;
    const t = progress;
    ctx.save();
    ctx.globalAlpha = alpha * (kind === 'smoke' ? 0.15 : 0.34);
    for (let i = 0; i < count; i++) {
      const seed = i + sceneIndex * 131;
      const x0 = hash(seed + 1) * width;
      const y0 = hash(seed + 2) * height;
      const speed = 0.18 + hash(seed + 3) * (kind === 'rain' ? 1.2 : 0.48);
      const drift = (hash(seed + 4) - 0.5) * (kind === 'rain' ? 26 : 70);
      const x = (x0 + drift * t + width) % width;
      const y = (y0 + t * height * speed + height) % height;
      if (kind === 'rain') {
        ctx.strokeStyle = '#d9e8f4'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 18); ctx.stroke();
      } else if (kind === 'snow') {
        ctx.fillStyle = '#f5f8ff'; ctx.beginPath(); ctx.arc(x, y, 1 + hash(seed + 5) * 2.4, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'sparks') {
        ctx.fillStyle = '#ffc06b'; ctx.fillRect(x, y, 2, 2 + hash(seed + 6) * 5);
      } else if (kind === 'smoke') {
        ctx.fillStyle = '#c4cbd2'; ctx.beginPath(); ctx.arc(x, y, 8 + hash(seed + 5) * 22, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#d7b17a'; ctx.beginPath(); ctx.arc(x, y, 1 + hash(seed + 5) * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (kind === 'dust' || kind === 'smoke') {
      const gradient = ctx.createLinearGradient(0, height * 0.55, 0, height);
      gradient.addColorStop(0, 'rgba(190,150,95,0)');
      gradient.addColorStop(1, kind === 'dust' ? 'rgba(190,150,95,.12)' : 'rgba(175,185,195,.10)');
      ctx.fillStyle = gradient; ctx.fillRect(0, height * 0.5, width, height * 0.5);
    }
    ctx.restore();
  }
  function drawFinish(ctx, width, height, progress, scene, alpha, intensity) {
    ctx.save();
    const text = words([scene?.effects, scene?.action].join(' '));
    if (/solnedgång|sunset|golden|gyllene/.test(text)) {
      const glow = ctx.createRadialGradient(width * 0.72, height * 0.28, 4, width * 0.72, height * 0.28, width * 0.8);
      glow.addColorStop(0, 'rgba(255,190,100,.10)'); glow.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.globalAlpha = alpha; ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
    }
    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.18, width / 2, height / 2, height * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,.32)');
    ctx.globalAlpha = alpha; ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
    // Light film grain, deterministic so the export remains reproducible.
    ctx.globalAlpha = alpha * 0.055; ctx.fillStyle = '#fff';
    for (let i = 0; i < 42; i++) {
      const x = hash(i * 3 + Math.floor(progress * 24)) * width;
      const y = hash(i * 7 + Math.floor(progress * 24)) * height;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.restore();
  }
  function draw(ctx, image, scene, progress, options = {}) {
    const width = options.width || ctx.canvas.width;
    const height = options.height || ctx.canvas.height;
    const sceneIndex = Number(options.sceneIndex) || 0;
    const alpha = options.alpha == null ? 1 : clamp(options.alpha, 0, 1);
    const motion = drawCover(ctx, image, width, height, progress, scene, sceneIndex, alpha);
    drawAtmosphere(ctx, width, height, progress, sceneKind(scene), sceneIndex, alpha, motion.intensity);
    drawFinish(ctx, width, height, progress, scene, alpha, motion.intensity);
  }
  window.BegavoMotionEngine = Object.freeze({ draw, version: '0.1.0-free-2.5d' });
})();