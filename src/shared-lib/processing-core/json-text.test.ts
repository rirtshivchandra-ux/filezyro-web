import test from 'node:test';
import assert from 'node:assert/strict';
import { convertJsonText, countImpreciseIntegers, DEFAULT_JSON_TEXT_OPTIONS, JsonInputError, sortJsonKeys, type JsonTextOptions } from './index.js';

const run = (input: string, o: Partial<JsonTextOptions>) => convertJsonText(input, { ...DEFAULT_JSON_TEXT_OPTIONS, ...o });
const SRC = '{"b":1,"a":{"d":[1,2],"c":"x y"}}';

test('format indents with 2 spaces, 4 spaces or tabs', () => {
  assert.equal(run(SRC, { mode: 'format' }).text, '{\n  "b": 1,\n  "a": {\n    "d": [\n      1,\n      2\n    ],\n    "c": "x y"\n  }\n}');
  assert.ok(run(SRC, { mode: 'format', indent: '4' }).text.includes('\n    "b": 1'));
  assert.ok(run(SRC, { mode: 'format', indent: 'tab' }).text.includes('\n\t"b": 1'));
});

test('format can sort keys at every level and keeps array order', () => {
  const out = run('{"b":1,"a":{"z":1,"y":[3,1,2]}}', { mode: 'minify', sortKeys: true }).text;
  assert.equal(out, '{"a":{"y":[3,1,2],"z":1},"b":1}');
});

test('sortJsonKeys keeps a "__proto__" key as plain data', () => {
  const parsed = JSON.parse('{"b":1,"__proto__":{"x":1}}');
  const sorted = sortJsonKeys(parsed) as Record<string, unknown>;
  assert.deepEqual(Object.keys(sorted), ['__proto__', 'b']);
  assert.equal(Object.getPrototypeOf(sorted), null);
  assert.equal(({} as Record<string, unknown>)['x'], undefined);
});

test('minify removes all whitespace but keeps spaces inside strings', () => {
  assert.equal(run('{\n  "a": [ 1, 2 ],\n  "b": "x  y"\n}', { mode: 'minify' }).text, '{"a":[1,2],"b":"x  y"}');
});

test('stringify turns JSON into an escaped string literal', () => {
  const out = run('{ "name": "A \\"quoted\\" word", "n": [1, 2] }', { mode: 'stringify' }).text;
  assert.equal(out, '"{\\"name\\":\\"A \\\\\\"quoted\\\\\\" word\\",\\"n\\":[1,2]}"');
  assert.equal(JSON.parse(JSON.parse(out)).name, 'A "quoted" word');
});

test('stringify options: no quotes, and keeping indentation', () => {
  assert.equal(run('{"a":1}', { mode: 'stringify', quotes: false }).text, '{\\"a\\":1}');
  const kept = run('{"a":1}', { mode: 'stringify', minifyFirst: false }).text;
  assert.equal(kept, '"{\\n  \\"a\\": 1\\n}"');
});

test('parse unescapes a string literal back to JSON', () => {
  const r = run('"{\\"a\\":1,\\"b\\":[true,null]}"', { mode: 'parse' });
  assert.deepEqual(JSON.parse(r.text), { a: 1, b: [true, null] });
  assert.match(r.info, /Unescaped 1 level/);
});

test('parse also accepts escaped text without its outer quotes', () => {
  const r = run('{\\"a\\":\\"x\\\\ny\\"}', { mode: 'parse' });
  assert.deepEqual(JSON.parse(r.text), { a: 'x\ny' });
});

test('parse unwraps text that was escaped more than once', () => {
  const twice = JSON.stringify(JSON.stringify(JSON.stringify({ k: [1, 2] })));
  const r = run(twice, { mode: 'parse' });
  assert.deepEqual(JSON.parse(r.text), { k: [1, 2] });
  assert.match(r.info, /2 levels|3 levels/);
});

test('stringify then parse returns the original data', () => {
  const data = { s: 'tab\there "q" \\ back', u: 'héllo 👍', n: [1.5, -2, 1e3], z: null, e: {} };
  const str = run(JSON.stringify(data), { mode: 'stringify' }).text;
  assert.deepEqual(JSON.parse(run(str, { mode: 'parse' }).text), data);
});

test('parse of plain JSON just formats it and says so', () => {
  const r = run('{"a":1}', { mode: 'parse' });
  assert.equal(r.text, '{\n  "a": 1\n}');
  assert.match(r.info, /Already valid JSON/);
});

test('parse explains when the string does not contain JSON', () => {
  assert.throws(() => run('"hello world"', { mode: 'parse' }), (e: Error) => e instanceof JsonInputError && /inside the string/.test(e.message));
  assert.throws(() => run('""', { mode: 'parse' }), /empty/);
});

test('invalid input reports a line and column in every mode', () => {
  for (const mode of ['format', 'minify', 'stringify'] as const) {
    assert.throws(() => run('{\n  "a": 1,\n}', { mode }), /line 3/);
  }
  assert.throws(() => run('{"a": 1,}', { mode: 'parse' }), /line 1/);
});

test('empty input is rejected with guidance', () => {
  assert.throws(() => run('   ', { mode: 'format' }), /Paste or upload/);
});

test('huge integers produce a precision warning, strings and small numbers do not', () => {
  assert.equal(countImpreciseIntegers('{"id": 12345678901234567890, "ok": 9007199254740991, "s": "12345678901234567890"}'), 1);
  assert.equal(countImpreciseIntegers('[1.5, 1e300, -5, "x\\"12345678901234567890"]'), 0);
  assert.equal(run('{"id": 12345678901234567890}', { mode: 'format' }).warnings.length, 1);
  assert.equal(run('{"id": 123}', { mode: 'format' }).warnings.length, 0);
});

test('top-level scalars are supported', () => {
  assert.equal(run('42', { mode: 'minify' }).text, '42');
  assert.equal(run('"hi"', { mode: 'stringify' }).text, '"\\"hi\\""');
  assert.equal(run('null', { mode: 'format' }).text, 'null');
});
