import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { BG_ASSET_BYTES, applyMaskToRgba, backgroundFill, batchPercent, fitWithin, foregroundShare, paintMask, paintStroke, rgbaToU2netInput, saliencyToAlpha, unionRect } from './bg-removal.js';

test('background choices map to colours; custom colours are validated', () => {
  assert.equal(backgroundFill('transparent'), null);
  assert.equal(backgroundFill('white'), '#ffffff');
  assert.equal(backgroundFill('blue'), '#1e6fd9');
  assert.equal(backgroundFill({ custom: ' #ABCDEF ' }), '#abcdef');
  assert.equal(backgroundFill({ custom: '#fff' }), '#fff');
  assert.throws(() => backgroundFill({ custom: 'red' }), /like #ffffff/);
  assert.throws(() => backgroundFill({ custom: '#12345' }));
});

test('pre-processing produces NCHW planes normalised by the brightest channel and ImageNet stats', () => {
  const size = 2;
  const rgba = new Uint8ClampedArray([200, 100, 50, 255, 0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255]);
  const out = rgbaToU2netInput(rgba, size);
  assert.equal(out.length, 12);
  // pixel 0, R: (200/200 - 0.485)/0.229
  assert.ok(Math.abs(out[0] - (1 - 0.485) / 0.229) < 1e-5);
  // pixel 1 (black), G plane starts at 4
  assert.ok(Math.abs(out[4 + 1] - (0 - 0.456) / 0.224) < 1e-5);
  // pixel 2, B plane starts at 8
  assert.ok(Math.abs(out[8 + 2] - (0.5 - 0.406) / 0.225) < 1e-5);
  assert.throws(() => rgbaToU2netInput(new Uint8ClampedArray(3), 2));
});

test('saliency map is min–max normalised to alpha', () => {
  assert.deepEqual([...saliencyToAlpha([0.1, 0.6, 1.1])], [0, 128, 255]);
  assert.deepEqual([...saliencyToAlpha([0.3, 0.3])], [0, 0]); // flat map: nothing detected
});

test('large photos are scaled to fit, small ones untouched; foreground share counts kept pixels', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 2000, height: 1500 });
  assert.deepEqual(fitWithin(600, 800), { width: 600, height: 800 });
  assert.equal(foregroundShare(new Uint8ClampedArray([0, 127, 128, 255])), 0.5);
});

test('erase brush clears the centre, feathers the rim and leaves the rest untouched', () => {
  const w = 40;
  const h = 30;
  const mask = new Uint8ClampedArray(w * h).fill(255);
  const box = paintMask(mask, w, h, 20, 15, 10, 'erase');
  assert.deepEqual(box, { x: 10, y: 5, width: 21, height: 21 });
  assert.equal(mask[15 * w + 20], 0, 'centre erased');
  const rim = mask[15 * w + 28]; // 8.5 px from the centre: inside the feathered band
  assert.ok(rim > 0 && rim < 255, `rim feathered, got ${rim}`);
  assert.equal(mask[0], 255, 'far corner untouched');
  assert.equal(mask[15 * w + 35], 255, 'outside the radius untouched');
});

test('restore brush brings pixels back to fully opaque; dabs outside the image change nothing', () => {
  const w = 20;
  const h = 20;
  const mask = new Uint8ClampedArray(w * h);
  paintMask(mask, w, h, 10, 10, 4, 'restore');
  assert.equal(mask[10 * w + 10], 255);
  assert.equal(paintMask(mask, w, h, -50, -50, 4, 'restore'), null);
  assert.throws(() => paintMask(new Uint8ClampedArray(3), w, h, 1, 1, 1, 'erase'), /Mask has 3 values/);
});

test('a stroke leaves no gaps along its path and reports the union of changed areas', () => {
  const w = 100;
  const h = 20;
  const mask = new Uint8ClampedArray(w * h).fill(255);
  const box = paintStroke(mask, w, h, { x: 5, y: 10 }, { x: 95, y: 10 }, 4, 'erase');
  // The start point is painted by the pointer-down dab, so a stroke covers from just after it to the end.
  for (let x = 8; x <= 95; x++) assert.equal(mask[10 * w + x], 0, `gap at x=${x}`);
  assert.ok(box && box.x <= 8 && box.x + box.width >= 99, JSON.stringify(box));
  assert.deepEqual(unionRect(null, { x: 1, y: 2, width: 3, height: 4 }), { x: 1, y: 2, width: 3, height: 4 });
});

test('mask becomes the alpha channel; batch percent combines finished photos and the current one', () => {
  const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
  applyMaskToRgba(rgba, new Uint8ClampedArray([0, 128]));
  assert.deepEqual([...rgba], [10, 20, 30, 0, 40, 50, 60, 128]);
  assert.throws(() => applyMaskToRgba(rgba, new Uint8ClampedArray(3)));
  assert.equal(batchPercent(0, 4), 0);
  assert.equal(batchPercent(1, 4, 0.5), 38);
  assert.equal(batchPercent(4, 4), 100);
  assert.equal(batchPercent(0, 0), 0);
});

test('known download sizes match the model and runtime files actually served', () => {
  // Run from the project root (pnpm test:shared). If this fails after updating the model or onnxruntime-web, update BG_ASSET_BYTES.
  assert.equal(statSync('public/models/u2netp.onnx').size, BG_ASSET_BYTES.model);
  assert.equal(statSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm').size, BG_ASSET_BYTES.runtime);
});
