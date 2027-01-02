import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundFill, fitWithin, foregroundShare, rgbaToU2netInput, saliencyToAlpha } from './bg-removal.js';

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
