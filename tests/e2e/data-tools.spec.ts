import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';

const open = async (page: Page, path: string) => {
  await page.goto(path, { waitUntil: 'networkidle' });
  // Prerendered pages are inert until Angular hydrates (it removes the ngh marker); wait so input is not lost.
  await page.waitForFunction(() => !document.querySelector('app-root')?.hasAttribute('ngh'));
  await expect(page.locator('h1')).toHaveCount(1);
};

const jsonBox = (page: Page) => page.locator('textarea[aria-label="JSON input"]');
// The page is prerendered, so an early fill can land before Angular hydrates and be wiped.
// Retry until the highlight layer (rendered only by the running app) shows the text.
const fillJson = async (page: Page, text: string) => {
  const box = jsonBox(page);
  await expect(async () => {
    await box.fill(text);
    await expect(page.locator('.je-hl').first()).not.toBeEmpty({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
};

const workbookBuffer = (sheets: Record<string, unknown[][]>): Buffer => {
  const wb = XLSX.utils.book_new();
  for (const [name, aoa] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
};

const upload = async (page: Page, name: string, mimeType: string, buffer: Buffer) => {
  await page.locator('input[type="file"]').first().setInputFiles({ name, mimeType, buffer });
};
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const downloadText = async (page: Page, testId: string) => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  return { name: download.suggestedFilename(), path: (await download.path())! };
};

test.describe('JSON to Excel', () => {
  test('flattens nested JSON, lets you rename and exclude columns, and exports xlsx and csv', async ({ page }) => {
    await open(page, '/json-to-excel');
    await fillJson(page, JSON.stringify([
      { id: 1, name: 'Asha', address: { city: 'Pune', zip: '00123' }, tags: ['a', 'b'] },
      { id: 2, name: 'Ravi', address: { city: 'Delhi', zip: '110001' }, tags: [] },
    ]));
    await expect(page.getByLabel('Name for column address.city')).toBeVisible();
    await expect(page.getByTestId('stats')).toContainText('2');

    await page.getByLabel('Name for column address.city').fill('City');
    await page.getByLabel('Include column tags').uncheck();

    const xlsx = await downloadText(page, 'download-xlsx');
    expect(xlsx.name.endsWith('.xlsx')).toBe(true);
    const wb = XLSX.readFile(xlsx.path);
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]!]!, { raw: true });
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0]!)).toEqual(['id', 'name', 'City', 'address.zip']);
    expect(rows[0]!['id']).toBe(1);
    expect(rows[0]!['address.zip']).toBe('00123'); // leading zeros survive as text

    const csv = await downloadText(page, 'download-csv');
    const text = readFileSync(csv.path, 'utf8').replace(/^\uFEFF/, '');
    expect(text.split(/\r?\n/)[0]).toBe('id,name,City,address.zip');
  });

  test('shows the line and column for invalid JSON and recovers when fixed', async ({ page }) => {
    await open(page, '/json-to-excel');
    await fillJson(page, '[\n  {"a": 1},\n  {"a": 2,}\n]');
    await expect(page.getByTestId('json-error')).toContainText(/line 3/i);
    await expect(page.getByTestId('download-xlsx')).toHaveCount(0);
    await fillJson(page, '[{"a": 1}, {"a": 2}]');
    await expect(page.getByTestId('json-error')).toHaveCount(0);
    await expect(page.getByTestId('download-xlsx')).toBeEnabled();
  });

  test('protects CSV against formula injection and keeps Unicode', async ({ page }) => {
    await open(page, '/json-to-excel');
    await fillJson(page, JSON.stringify([{ note: '=HYPERLINK("http://x")', city: 'मुंबई', emoji: '😀' }]));
    const csv = await downloadText(page, 'download-csv');
    const text = readFileSync(csv.path, 'utf8');
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain('मुंबई');
    expect(text).toContain('😀');
  });

  test('Sample, Format, Minify and Clear work', async ({ page }) => {
    await open(page, '/json-to-excel');
    await page.getByRole('button', { name: 'Sample' }).click();
    await expect(page.getByTestId('download-xlsx')).toBeEnabled();
    await page.getByRole('button', { name: 'Minify' }).click();
    await expect(jsonBox(page)).not.toHaveValue(/\n/);
    await page.getByRole('button', { name: 'Format' }).click();
    await expect(jsonBox(page)).toHaveValue(/\n/);
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(jsonBox(page)).toHaveValue('');
  });

  test('a large dataset converts to a real workbook', async ({ page }) => {
    await open(page, '/json-to-excel');
    const big = Array.from({ length: 20000 }, (_, i) => ({ id: i + 1, name: `user ${i + 1}`, score: i % 100 }));
    await fillJson(page, JSON.stringify(big));
    const xlsx = await downloadText(page, 'download-xlsx');
    const wb = XLSX.readFile(xlsx.path);
    expect(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]!]!)).toHaveLength(20000);
  });
});

test.describe('Excel to JSON', () => {
  const sheets = {
    People: [
      ['id', 'name', 'zip', 'active', 'name'],
      [1, 'Asha', '00123', true, 'dup'],
      [2, 'Ravi', '110001', false, null],
      [null, null, null, null, null],
      [3, 'मुंबई', '4000', true, 'x'],
    ],
    Other: [
      ['k', 'v'],
      ['a', 1],
    ],
  };

  test('reads a multi-sheet workbook, keeps leading zeros, handles duplicates and empty rows', async ({ page }) => {
    await open(page, '/excel-to-json');
    await upload(page, 'book.xlsx', XLSX_MIME, workbookBuffer(sheets));
    const info = page.getByTestId('file-info');
    await expect(info).toContainText('book.xlsx');
    await expect(info).toContainText('2 worksheets');
    await expect(info).toContainText('People');
    await expect(info).toContainText('Other');

    const out = page.getByTestId('json-output').locator('textarea');
    await expect(out).toHaveValue(/00123/);
    const text = await out.inputValue();
    expect(text).toContain('"zip": "00123"');
    expect(text).toContain('"active": true');
    expect(text).toContain('मुंबई');
    expect(text).toMatch(/"name_2"|"name \(2\)"|"name2"/); // duplicate header made unique

    const people = await downloadSheet(page, 'People');
    const parsed = JSON.parse(readFileSync(people, 'utf8')) as Record<string, unknown>[];
    expect(parsed).toHaveLength(3); // the empty row is skipped
    expect(parsed[0]!['id']).toBe(1);
    expect(parsed[0]!['zip']).toBe('00123');
  });

  test('combines selected worksheets into one file', async ({ page }) => {
    await open(page, '/excel-to-json');
    await upload(page, 'book.xlsx', XLSX_MIME, workbookBuffer(sheets));
    await expect(page.getByTestId('file-info')).toBeVisible();
    await page.getByLabel('Convert worksheet Other').check();
    const combined = await downloadText(page, 'download-json');
    const parsed = JSON.parse(readFileSync(combined.path, 'utf8')) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['Other', 'People']);
  });

  test('header row, structure, empty-cell handling and nested output are configurable', async ({ page }) => {
    await open(page, '/excel-to-json');
    const aoa = [['report title', null], ['id', 'address.city'], [1, 'Pune'], [2, null]];
    await upload(page, 'nested.xlsx', XLSX_MIME, workbookBuffer({ Data: aoa }));
    await expect(page.getByTestId('file-info')).toBeVisible();

    await page.getByLabel(/Header row/).fill('2');
    await page.getByLabel('JSON structure').selectOption('nested');
    const out = page.getByTestId('json-output').locator('textarea');
    await expect(out).toHaveValue(/"city": "Pune"/);
    await expect(out).toHaveValue(/"city": null/);

    await page.getByLabel('Empty cells').selectOption('omit');
    await expect(out).not.toHaveValue(/null/);

    await page.getByLabel('JSON structure').selectOption('arrays');
    await expect(out).toHaveValue(/\[\s*"id",\s*"address.city"\s*\]/);
    await page.getByLabel('Output format').selectOption('min');
    expect(await out.inputValue()).not.toContain('\n');
  });

  test('reads CSV with quoted fields and keeps leading zeros', async ({ page }) => {
    await open(page, '/excel-to-json');
    await upload(page, 'data.csv', 'text/csv', Buffer.from('code,name,qty\n007,"Smith, J",5\n010,Ann,6\n', 'utf8'));
    const out = page.getByTestId('json-output').locator('textarea');
    await expect(out).toHaveValue(/"code": "007"/);
    await expect(out).toHaveValue(/"name": "Smith, J"/);
    await expect(out).toHaveValue(/"qty": 5/);
  });

  test('rejects empty, fake and unsupported files with a clear message', async ({ page }) => {
    await open(page, '/excel-to-json');
    await upload(page, 'empty.xlsx', XLSX_MIME, Buffer.alloc(0));
    await expect(page.getByText(/empty\.xlsx: the file is empty/)).toBeVisible();

    await upload(page, 'fake.xlsx', XLSX_MIME, Buffer.from('this is not a spreadsheet at all'));
    await expect(page.getByTestId('load-error')).toBeVisible();

    await upload(page, 'notes.txt', 'text/plain', Buffer.from('hello'));
    await expect(page.getByText(/notes\.txt/).first()).toBeVisible();
    await expect(page.getByTestId('file-info')).toHaveCount(0);
  });

  test('a large sheet converts and reports its record count', async ({ page }) => {
    await open(page, '/excel-to-json');
    const aoa: unknown[][] = [['id', 'name']];
    for (let i = 1; i <= 30000; i++) aoa.push([i, `row ${i}`]);
    await upload(page, 'big.xlsx', XLSX_MIME, workbookBuffer({ Big: aoa }));
    await expect(page.getByTestId('file-info')).toContainText('30,000');
    const file = await downloadText(page, 'download-json');
    expect((JSON.parse(readFileSync(file.path, 'utf8')) as unknown[]).length).toBe(30000);
  });
});

const downloadSheet = async (page: Page, sheet: string): Promise<string> => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: `Download ${sheet} as JSON` }).click()]);
  return (await download.path())!;
};

test.describe('JSON to Table', () => {
  const data = Array.from({ length: 120 }, (_, i) => ({
    id: i + 1,
    name: i % 2 ? `Bob ${i}` : `Alice ${i}`,
    profile: { age: 20 + (i % 30), city: i % 3 ? 'Pune' : 'Delhi' },
  }));

  test('searches, sorts, filters and paginates', async ({ page }) => {
    await open(page, '/json-to-table');
    await fillJson(page, JSON.stringify(data));
    await expect(page.getByTestId('counts')).toContainText('120');
    await expect(page.getByTestId('range')).toContainText('1');

    await page.getByTestId('next').click();
    await expect(page.getByText('Page 2 of 3')).toBeVisible();
    await page.getByTestId('prev').click();

    await page.getByTestId('search').fill('Alice 10');
    await expect(page.getByTestId('counts')).toContainText('of 120');
    await page.getByTestId('search').fill('');
    await expect(page.getByTestId('counts')).not.toContainText('of 120');

    await page.getByTestId('sort-id').click();
    await page.getByTestId('sort-id').click();
    await expect(page.getByTestId('data-grid')).toContainText('120');

    await page.getByLabel('Column filters').check();
    await page.getByLabel(/Filter/).first().fill('zzzz-no-match');
    await expect(page.getByText('No records match your search or filters.')).toBeVisible();
  });

  test('expands and collapses nested columns', async ({ page }) => {
    await open(page, '/json-to-table');
    await fillJson(page, JSON.stringify(data.slice(0, 5)));
    await expect(page.getByTestId('data-grid')).toContainText('profile');
    await page.getByTestId('expand-all').click();
    await expect(page.getByTestId('data-grid')).toContainText('profile.city');
    await page.getByTestId('collapse-all').click();
    await expect(page.getByTestId('data-grid')).not.toContainText('profile.city');
  });

  test('exports the current view as Excel, CSV and escaped HTML', async ({ page }) => {
    await open(page, '/json-to-table');
    await fillJson(page, JSON.stringify([{ a: '<script>alert(1)</script>', b: '=1+1' }, { a: 'x', b: 'y' }]));

    const csv = await downloadText(page, 'export-csv');
    expect(readFileSync(csv.path, 'utf8')).toContain("'=1+1");

    const html = await downloadText(page, 'export-html');
    const markup = readFileSync(html.path, 'utf8');
    expect(markup).toContain('&lt;script&gt;');
    expect(markup).not.toContain('<script>alert(1)</script>');

    const xlsx = await downloadText(page, 'export-xlsx');
    const wb = XLSX.readFile(xlsx.path);
    expect(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]!]!)).toHaveLength(2);
  });

  test('handles invalid JSON, primitives and prototype-pollution keys safely', async ({ page }) => {
    await open(page, '/json-to-table');
    await fillJson(page, '{ nope');
    await expect(page.getByTestId('json-error')).toBeVisible();

    await fillJson(page, '[{"__proto__": {"polluted": true}, "ok": 1}]');
    await expect(page.getByTestId('data-grid')).toBeVisible();
    expect(await page.evaluate(() => ({} as Record<string, unknown>)['polluted'])).toBeUndefined();
  });

  test('renders a large dataset with a virtualised grid', async ({ page }) => {
    await open(page, '/json-to-table');
    const big = Array.from({ length: 50000 }, (_, i) => ({ id: i, v: `value ${i}` }));
    await fillJson(page, JSON.stringify(big));
    await expect(page.getByTestId('counts')).toContainText('50,000');
    expect(await page.locator('[data-testid="data-grid"] [role="row"]').count()).toBeLessThan(200);
  });
});

test.describe('Excel to JSON to Excel round trip', () => {
  test('keeps values through JSON → xlsx → JSON', async ({ page }) => {
    await open(page, '/json-to-excel');
    const source = [
      { id: 1, name: 'Asha', zip: '00123', active: true, ratio: 1.5 },
      { id: 2, name: 'मुंबई', zip: '110001', active: false, ratio: 0 },
    ];
    await fillJson(page, JSON.stringify(source));
    const xlsx = await downloadText(page, 'download-xlsx');
    const buffer = readFileSync(xlsx.path);

    await open(page, '/excel-to-json');
    await upload(page, 'roundtrip.xlsx', XLSX_MIME, buffer);
    const file = await downloadText(page, 'download-json');
    expect(JSON.parse(readFileSync(file.path, 'utf8'))).toEqual(source);
  });
});

test.describe('JSON Formatter & String Converter', () => {
  const input = (page: Page) => page.locator('textarea[aria-label="JSON input"], textarea[aria-label="String input"]');
  const output = (page: Page) => page.locator('textarea[aria-label="Formatted JSON"], textarea[aria-label="Minified JSON"], textarea[aria-label="Escaped string"], textarea[aria-label="JSON"]');
  // Prerendered pages are inert until hydration, so retry the fill until the result editor reacts.
  const fillInput = async (page: Page, text: string) => {
    await expect(async () => {
      await input(page).fill(text);
      await expect(page.getByTestId('result-info').or(page.getByTestId('json-error'))).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15000 });
  };

  test('formats, minifies and sorts keys', async ({ page }) => {
    await open(page, '/json-formatter');
    await fillInput(page, '{"b":1,"a":{"d":[1,2],"c":"x"}}');
    await expect(output(page)).toHaveValue('{\n  "b": 1,\n  "a": {\n    "d": [\n      1,\n      2\n    ],\n    "c": "x"\n  }\n}');

    await page.getByLabel('Sort keys A–Z').check();
    await page.getByLabel('Indent').selectOption('tab');
    await expect(output(page)).toHaveValue('{\n\t"a": {\n\t\t"c": "x",\n\t\t"d": [\n\t\t\t1,\n\t\t\t2\n\t\t]\n\t},\n\t"b": 1\n}');

    await page.getByTestId('mode-minify').click();
    await expect(output(page)).toHaveValue('{"a":{"c":"x","d":[1,2]},"b":1}');
  });

  test('shows the line and column for invalid JSON and recovers', async ({ page }) => {
    await open(page, '/json-formatter');
    await fillInput(page, '{\n  "a": 1,\n}');
    await expect(page.getByTestId('json-error')).toContainText(/line 3/i);
    await expect(page.getByTestId('download')).toBeDisabled();
    await fillInput(page, '{"a": 1}');
    await expect(page.getByTestId('json-error')).toHaveCount(0);
    await expect(page.getByTestId('download')).toBeEnabled();
  });

  test('JSON → String escapes quotes and String → JSON returns the original', async ({ page }) => {
    await open(page, '/json-formatter');
    await page.getByTestId('mode-stringify').click();
    await fillInput(page, '{ "name": "A \\"quoted\\" word", "n": [1, 2] }');
    await expect(output(page)).toHaveValue('"{\\"name\\":\\"A \\\\\\"quoted\\\\\\" word\\",\\"n\\":[1,2]}"');

    await page.getByLabel('Keep the surrounding quotes').uncheck();
    await expect(output(page)).toHaveValue('{\\"name\\":\\"A \\\\\\"quoted\\\\\\" word\\",\\"n\\":[1,2]}');
    await page.getByLabel('Keep the surrounding quotes').check();

    // chain: use the escaped string as the input of String → JSON
    await page.getByTestId('use-as-input').click();
    await page.getByTestId('mode-parse').click();
    await expect(output(page)).toHaveValue('{\n  "name": "A \\"quoted\\" word",\n  "n": [\n    1,\n    2\n  ]\n}');
    await expect(page.getByTestId('result-info')).toContainText('Unescaped 1 level');
  });

  test('String → JSON accepts escaped text without outer quotes and explains non-JSON strings', async ({ page }) => {
    await open(page, '/json-formatter');
    await page.getByTestId('mode-parse').click();
    await fillInput(page, '{\\"a\\":\\"x\\\\ny\\"}');
    await expect(output(page)).toHaveValue('{\n  "a": "x\\ny"\n}');
    await fillInput(page, '"just words"');
    await expect(page.getByTestId('json-error')).toContainText(/not valid JSON/i);
  });

  test('warns when a number is too large for JavaScript', async ({ page }) => {
    await open(page, '/json-formatter');
    await fillInput(page, '{"id": 12345678901234567890}');
    await expect(page.getByTestId('result-warning')).toContainText(/rounded/i);
  });

const NESTED = JSON.stringify({ company: { name: 'TechNova', office: { city: 'Pune', geo: { lat: 12.9, lng: 77.6 } }, teams: [{ id: 1, tags: ['a', 'b'] }, { id: 2, tags: [] }] }, active: true, owner: null });

  test('collapsible tree: open and close one object at a time, expand all, collapse all', async ({ page }) => {
    await open(page, '/json-formatter');
    await page.getByTestId('mode-parse').click();
    await fillInput(page, JSON.stringify(NESTED));
    await expect(page.getByTestId('view-tree')).toBeEnabled();
    await page.getByTestId('view-tree').click();

    const rows = page.locator('.jt-row');
    // default: two levels open, deeper objects closed
    await expect(rows.filter({ hasText: '"company"' })).toBeVisible();
    await expect(rows.filter({ hasText: '"office"' })).toContainText('{ … }');
    await expect(rows.filter({ hasText: '"city"' })).toHaveCount(0);

    // open one object
    await page.getByRole('button', { name: 'Expand office' }).click();
    await expect(rows.filter({ hasText: '"city": "Pune"' })).toBeVisible();
    await expect(rows.filter({ hasText: '"geo"' })).toContainText('{ … }');
    // close it again
    await page.getByRole('button', { name: 'Collapse office' }).click();
    await expect(rows.filter({ hasText: '"city"' })).toHaveCount(0);

    await page.getByTestId('tree-expand-all').click();
    await expect(rows.filter({ hasText: '"lat": 12.9' })).toBeVisible();
    await expect(rows.filter({ hasText: '"tags"' })).toHaveCount(2);
    await expect(rows.filter({ hasText: '[]' })).toHaveCount(1); // the empty tags array has nothing to expand

    await page.getByTestId('tree-collapse-all').click();
    await expect(rows.filter({ hasText: '"company"' })).toContainText('{ … }');
    await expect(rows.filter({ hasText: '"name"' })).toHaveCount(0);
    await expect(rows.filter({ hasText: '"active": true' })).toBeVisible();

    // back to text
    await page.getByTestId('view-text').click();
    await expect(output(page)).toHaveValue(/"company": \{/);
  });

  test('tree view is available for Format and unavailable for JSON → String', async ({ page }) => {
    await open(page, '/json-formatter');
    await fillInput(page, NESTED);
    await page.getByTestId('view-tree').click();
    await expect(page.locator('.jt-row').first()).toBeVisible();
    await page.getByTestId('mode-stringify').click();
    await expect(page.getByTestId('view-tree')).toBeDisabled();
    await expect(output(page)).toBeVisible(); // falls back to the text view
    await page.getByTestId('mode-minify').click();
    await expect(page.locator('.jt-row').first()).toBeVisible(); // choice is remembered
  });

  test('tree stays fast on a large document', async ({ page }) => {
    await open(page, '/json-formatter');
    const big = JSON.stringify({ items: Array.from({ length: 20000 }, (_, i) => ({ id: i, name: 'item ' + i, tags: ['x'] })) });
    await fillInput(page, big);
    await page.getByTestId('view-tree').click();
    await page.getByTestId('tree-expand-all').click();
    await expect(page.getByTestId('tree-count')).toContainText(/\d/);
    // only the visible rows are in the DOM
    expect(await page.locator('.jt-row').count()).toBeLessThan(120);
    await page.locator('[role="tree"]').evaluate((el) => { el.scrollTop = 22 * 50000; });
    await expect(page.locator('.jt-row', { hasText: '"id"' }).first()).toBeVisible();
  });

  test('full screen fills the window and can be exited', async ({ page }) => {
    await open(page, '/json-formatter');
    await fillInput(page, NESTED);
    const ws = page.getByTestId('workspace');
    const before = await ws.boundingBox();
    expect(before!.height).toBeLessThan(900);
    await page.getByTestId('fullscreen').click();
    await expect(page.getByTestId('fullscreen')).toContainText('Exit full screen');
    const vp = page.viewportSize()!;
    await expect(async () => {
      const box = (await ws.boundingBox())!;
      expect(Math.round(box.width)).toBe(vp.width);
      expect(Math.round(box.height)).toBe(vp.height);
    }).toPass({ timeout: 5000 });
    // the editors grow with the window
    const editor = page.locator('.je').first();
    expect((await editor.boundingBox())!.height).toBeGreaterThan(420);
    await page.getByTestId('fullscreen').click();
    await expect(page.getByTestId('fullscreen')).toContainText('Full screen');
    expect((await editor.boundingBox())!.height).toBeCloseTo(420, -1);
  });

  test('sample button and download work in every mode', async ({ page }) => {
    await open(page, '/json-formatter');
    await expect(async () => {
      await page.getByRole('button', { name: 'Sample' }).click();
      await expect(output(page)).not.toHaveValue('', { timeout: 1000 });
    }).toPass({ timeout: 15000 });
    const fmt = await downloadText(page, 'download');
    expect(fmt.name).toBe('data-formatted.json');
    expect(JSON.parse(readFileSync(fmt.path, 'utf8')).name).toBe('Asha Verma');

    await page.getByTestId('mode-parse').click();
    await page.getByRole('button', { name: 'Sample' }).click();
    await expect(page.getByTestId('result-info')).toContainText('Unescaped 1 level');
    const parsed = await downloadText(page, 'download');
    expect(parsed.name).toBe('data-parsed.json');
    expect(JSON.parse(readFileSync(parsed.path, 'utf8')).skills).toEqual(['Angular', 'Node']);

    await page.getByTestId('mode-stringify').click();
    await page.getByRole('button', { name: 'Sample' }).click();
    const str = await downloadText(page, 'download');
    expect(str.name).toBe('data-string.txt');
    expect(JSON.parse(JSON.parse(readFileSync(str.path, 'utf8'))).name).toBe('Asha Verma');
  });
});
