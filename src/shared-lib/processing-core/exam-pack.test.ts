import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAM_PACKS, checkOutput, detectImageFormat, presetById, requirementFromPreset } from './exam-pack.js';

test('every pack points at presets that exist, with the right document type', () => {
  for (const pack of EXAM_PACKS) {
    assert.ok(pack.photoPresetId || pack.signaturePresetId, pack.id);
    if (pack.photoPresetId) assert.equal(presetById(pack.photoPresetId)?.documentType, 'photo', pack.id);
    if (pack.signaturePresetId) assert.equal(presetById(pack.signaturePresetId)?.documentType, 'signature', pack.id);
  }
});

test('cm presets convert to pixels the same way the server does', () => {
  const r = requirementFromPreset({ width: 3.5, height: 4.5, unit: 'cm', dpi: 300, minSizeKb: 20, maxSizeKb: 50, format: 'jpeg' });
  assert.deepEqual(r, { widthPx: 413, heightPx: 531, minKb: 20, maxKb: 50, format: 'jpeg' });
});

test('file type comes from magic bytes', () => {
  assert.equal(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(detectImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(detectImageFormat(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(detectImageFormat(new Uint8Array([1, 2, 3])), 'unknown');
});

test('checkOutput passes a compliant file and explains each failure', () => {
  const req = { widthPx: 413, heightPx: 531, minKb: 20, maxKb: 50, format: 'jpeg' as const };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
  assert.equal(checkOutput(req, { head: jpeg, sizeBytes: 30 * 1024, width: 414, height: 531 }).ok, true); // 1 px rounding allowed
  const bad = checkOutput(req, { head: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), sizeBytes: 60 * 1024, width: 400, height: 531 });
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.checks.map((c) => [c.id, c.ok]), [['dimensions', false], ['format', false], ['size', false]]);
  assert.equal(bad.checks[2].expected, '20–50 KB');
  assert.equal(bad.checks[2].actual, '60.0 KB');
});
