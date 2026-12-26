'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('site/neural-motion-engine.js', 'utf8');

function makeContext() {
  const calls = { drawImage: 0, fillRect: 0, arc: 0, stroke: 0, gradients: 0, saves: 0, restores: 0 };
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    canvas: { width: 540, height: 960 },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    save() { calls.saves++; }, restore() { calls.restores++; },
    translate() {}, rotate() {}, drawImage() { calls.drawImage++; }, fillRect() { calls.fillRect++; },
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() { calls.stroke++; },
    arc() { calls.arc++; }, fill() {},
    createLinearGradient() { calls.gradients++; return gradient(); },
    createRadialGradient() { calls.gradients++; return gradient(); }
  };
  return { ctx, calls };
}

test('exports a versioned, dependency-free browser API', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { timeout: 1000 });
  assert.equal(sandbox.window.BegavoMotionEngine.version, '0.2.0-free-turbo-2.5d');
  assert.equal(typeof sandbox.window.BegavoMotionEngine.draw, 'function');
});

test('draws all supported scene atmospheres without throwing', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { timeout: 1000 });
  const engine = sandbox.window.BegavoMotionEngine;
  const scenes = [
    { action: 'springer genom öken', renderPrompt: 'sand desert dust' },
    { action: 'kraftigt regn', renderPrompt: 'rain storm' },
    { action: 'snöfall', renderPrompt: 'snow winter' },
    { action: 'gnistor från eld', renderPrompt: 'sparks fire' },
    { action: 'rök fyller rummet', renderPrompt: 'smoke fog' },
    { action: 'stillsam promenad', renderPrompt: 'quiet street' }
  ];
  for (const [index, scene] of scenes.entries()) {
    const { ctx, calls } = makeContext();
    engine.draw(ctx, { width: 1920, height: 1080 }, scene, 0.5, { sceneIndex: index });
    assert.ok(calls.drawImage >= 1, 'a scene image should be drawn');
    assert.equal(calls.saves, calls.restores, 'canvas state should be restored');
  }
});

test('clamps progress and alpha at boundary values', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { timeout: 1000 });
  for (const progress of [-10, 0, 0.5, 1, 10, NaN]) {
    const { ctx, calls } = makeContext();
    assert.doesNotThrow(() => sandbox.window.BegavoMotionEngine.draw(
      ctx, { width: 1280, height: 720 }, { action: 'car racing' }, progress,
      { width: 540, height: 960, alpha: 4, sceneIndex: 2 }
    ));
    assert.ok(calls.drawImage >= 1);
    assert.equal(calls.saves, calls.restores);
  }
});
