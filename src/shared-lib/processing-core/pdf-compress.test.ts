import assert from 'node:assert/strict';
import test from 'node:test';
import { PDF_COMPRESSION_RUNGS, parseTargetSize, searchCompressionRung } from './pdf-compress.js';

/** A fake renderer whose output shrinks by 0.7x per rung, starting at `start` bytes. */
const fakeRender = (start: number, calls: number[]) => async (rung: number) => {
  calls.push(rung);
  return Math.round(start * Math.pow(0.7, rung));
};

test('rungs get strictly more aggressive', () => {
  for (let i = 1; i < PDF_COMPRESSION_RUNGS.length; i++) {
    const a = PDF_COMPRESSION_RUNGS[i - 1];
    const b = PDF_COMPRESSION_RUNGS[i];
    assert.ok(b.scale <= a.scale && b.quality <= a.quality && (b.scale < a.scale || b.quality < a.quality));
  }
});

test('finds the gentlest rung that fits the target', async () => {
  const calls: number[] = [];
  const target = 1_000_000;
  const res = await searchCompressionRung(target, fakeRender(4_000_000, calls));
  assert.equal(res.fits, true);
  assert.ok(res.sizeBytes <= target);
  // The previous (gentler) rung must NOT fit, otherwise quality was thrown away.
  const gentler = Math.round(4_000_000 * Math.pow(0.7, res.rung - 1));
  assert.ok(res.rung === 0 || gentler > target);
});

test('uses few renders: each render redraws every page', async () => {
  const calls: number[] = [];
  await searchCompressionRung(1_000_000, fakeRender(4_000_000, calls));
  assert.ok(calls.length <= 5, `expected at most 5 renders, got ${calls.length}`);
  assert.equal(new Set(calls).size, calls.length, 'a rung was rendered twice');
});

test('picks rung 0 when the gentlest setting already fits', async () => {
  const res = await searchCompressionRung(10_000_000, fakeRender(4_000_000, []));
  assert.deepEqual([res.rung, res.fits], [0, true]);
});

test('reports fits:false with the most aggressive rung when nothing reaches the target', async () => {
  const calls: number[] = [];
  const res = await searchCompressionRung(1, fakeRender(4_000_000, calls));
  assert.equal(res.fits, false);
  assert.equal(res.rung, PDF_COMPRESSION_RUNGS.length - 1);
  assert.equal(calls.length, 1, 'should give up after one render');
});

test('parses target sizes', () => {
  assert.equal(parseTargetSize('200'), 200 * 1024);
  assert.equal(parseTargetSize('200 KB'), 200 * 1024);
  assert.equal(parseTargetSize('0.5mb'), 512 * 1024);
  assert.equal(parseTargetSize('1,024'), 1024 * 1024);
  assert.equal(parseTargetSize(500), 500 * 1024);
  for (const bad of ['', 'abc', '-5', '0', null, undefined, '5 GB']) assert.equal(parseTargetSize(bad as never), null);
});
