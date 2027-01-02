import assert from 'node:assert/strict';
import test from 'node:test';
import { EXAM_LANDING_META, EXAM_LANDING_PAGES, describePreset } from './landing-pages.js';
import { GOVERNMENT_DOCUMENT_PRESETS } from './presets.js';
import { SITE_PAGES } from './site-pages.js';
import { TOOL_CATALOG } from './tools-catalog.js';

test('every landing page points at a preset that exists, of the matching document type', () => {
  for (const page of EXAM_LANDING_PAGES) {
    if (page.presetId === null) continue;
    const preset = GOVERNMENT_DOCUMENT_PRESETS.find((p) => p.id === page.presetId);
    assert.ok(preset, `${page.id}: unknown preset ${page.presetId}`);
    assert.equal(preset.documentType, page.tool === 'signature' ? 'signature' : 'photo', `${page.id}: wrong document type`);
  }
});

test('routes are unique, well formed and do not collide with tools or site pages', () => {
  const taken = new Set([...TOOL_CATALOG.map((t) => t.route), ...SITE_PAGES.map((p) => p.route), '/', '/all-tools']);
  for (const page of EXAM_LANDING_PAGES) {
    assert.match(page.route, /^\/[a-z0-9-]+$/, page.route);
    assert.ok(!taken.has(page.route), `duplicate route ${page.route}`);
    taken.add(page.route);
  }
});

test('titles and descriptions are unique, within search-result limits, and never claim verification', () => {
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const m of EXAM_LANDING_META) {
    assert.ok(!titles.has(m.seoTitle), `duplicate title: ${m.seoTitle}`);
    assert.ok(!descriptions.has(m.seoDescription), `duplicate description for ${m.id}`);
    titles.add(m.seoTitle);
    descriptions.add(m.seoDescription);
    assert.ok(m.seoTitle.length <= 70, `title too long (${m.seoTitle.length}): ${m.seoTitle}`);
    assert.ok(m.seoDescription.length <= 175, `description too long (${m.seoDescription.length}): ${m.id}`);
    assert.doesNotMatch(m.seoTitle + m.seoDescription, /verified|official|guaranteed/i);
  }
});

test('metadata numbers come from the preset, so editing a preset updates the page', () => {
  const ssc = EXAM_LANDING_META.find((m) => m.id === 'ssc-photo')!;
  assert.ok(ssc.preset);
  assert.ok(ssc.seoDescription.includes(describePreset(ssc.preset)));
});

test('pages without a preset say so and contain no invented numbers', () => {
  for (const m of EXAM_LANDING_META.filter((x) => x.presetId === null)) {
    assert.doesNotMatch(m.seoTitle + m.seoDescription, /\d/, `${m.id} must not state any size`);
  }
});
