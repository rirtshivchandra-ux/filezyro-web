import { JsonInputError, MAX_JSON_CHARS, parseJsonInput } from './data-convert.js';

/** What the JSON text tool does with the input. */
export type JsonTextMode = 'format' | 'minify' | 'stringify' | 'parse';
export type JsonIndent = '2' | '4' | 'tab';

export interface JsonTextOptions {
  mode: JsonTextMode;
  /** Indentation for format, and for the result of parse. */
  indent: JsonIndent;
  /** Sort object keys alphabetically at every level (format, minify, stringify). */
  sortKeys: boolean;
  /** Stringify only: keep the surrounding double quotes so the result is a valid JSON string literal. */
  quotes: boolean;
  /** Stringify only: remove whitespace before escaping, so the string is as short as possible. */
  minifyFirst: boolean;
}

export interface JsonTextResult {
  text: string;
  /** One line describing what happened, for example "Unescaped 2 levels". */
  info: string;
  warnings: string[];
}

export const DEFAULT_JSON_TEXT_OPTIONS: JsonTextOptions = {
  mode: 'format',
  indent: '2',
  sortKeys: false,
  quotes: true,
  minifyFirst: true,
};

const MAX_UNESCAPE_LEVELS = 10;

function indentValue(indent: JsonIndent): string | number {
  return indent === 'tab' ? '\t' : Number(indent);
}

/**
 * Returns a copy with object keys in alphabetical order. Objects are rebuilt without a prototype so a
 * key called "__proto__" stays an ordinary property instead of changing the object's prototype.
 */
export function sortJsonKeys(value: unknown, depth = 0): unknown {
  if (depth > 512 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => sortJsonKeys(v, depth + 1));
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(value as object).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    out[key] = sortJsonKeys((value as Record<string, unknown>)[key], depth + 1);
  }
  return out;
}

/**
 * Whole numbers in the text that JavaScript cannot hold exactly. JSON.parse rounds them, so the
 * output would silently differ from the input. Strings are skipped.
 */
export function countImpreciseIntegers(text: string): number {
  let count = 0;
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 34) {
      // skip a string literal
      i++;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (d === 92) i += 2;
        else if (d === 34) { i++; break; }
        else i++;
      }
      continue;
    }
    if (c === 45 || (c >= 48 && c <= 57)) {
      let j = i + 1;
      while (j < n) {
        const d = text.charCodeAt(j);
        if ((d >= 48 && d <= 57) || d === 46 || d === 101 || d === 69 || d === 43 || d === 45) j++;
        else break;
      }
      const tok = text.slice(i, j);
      if (/^-?\d{16,}$/.test(tok) && String(Number(tok)) !== tok.replace(/^(-?)0+(?=\d)/, '$1')) count++;
      i = j;
      continue;
    }
    i++;
  }
  return count;
}

function precisionWarning(source: string): string[] {
  const n = countImpreciseIntegers(source);
  return n
    ? [`${n} number${n === 1 ? ' is' : 's are'} larger than 9,007,199,254,740,991 and ${n === 1 ? 'was' : 'were'} rounded, because JavaScript stores numbers as floating point. Keep such values as strings if they must stay exact.`]
    : [];
}

function sizeInfo(input: string, output: string): string {
  const fmt = (s: string): string => {
    const bytes = new TextEncoder().encode(s).length;
    return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  };
  return `${fmt(input)} → ${fmt(output)}`;
}

function levelsText(levels: number): string {
  return levels === 1 ? '1 level' : `${levels} levels`;
}

/**
 * String → JSON. Accepts a JSON string literal ("{\"a\":1}"), the same text without its outer quotes
 * ({\"a\":1}), text that was escaped more than once, or plain JSON that needs no unescaping.
 */
function parseEscaped(input: string, options: JsonTextOptions): JsonTextResult {
  const text = input.replace(/^\uFEFF/, '').trim();
  let value: unknown;
  let source = text;
  try {
    value = JSON.parse(text);
  } catch {
    // The quotes may have been left off: {\"a\":1}. Wrapping the text in quotes makes it a string literal.
    try {
      value = JSON.parse(`"${text}"`);
    } catch {
      // Neither reading works, so explain the problem in the text the person actually pasted.
      parseJsonInput(text);
      throw new JsonInputError('This is not a valid JSON string.');
    }
  }
  let levels = 0;
  while (typeof value === 'string' && levels < MAX_UNESCAPE_LEVELS) {
    const inner: string = value;
    if (inner.trim() === '') throw new JsonInputError('The string is empty, so there is no JSON inside it.');
    try {
      value = JSON.parse(inner);
      source = inner;
      levels++;
    } catch {
      if (levels > 0) throw new JsonInputError('The unescaped text is not valid JSON.');
      try {
        parseJsonInput(inner);
      } catch (e) {
        throw new JsonInputError(`The text inside the string is not valid JSON. ${e instanceof Error ? e.message : ''}`.trim());
      }
      throw new JsonInputError('The text inside the string is not valid JSON.');
    }
  }
  if (typeof value === 'string') throw new JsonInputError(`The text is escaped more than ${MAX_UNESCAPE_LEVELS} times, so it was not unescaped.`);
  const out = JSON.stringify(options.sortKeys ? sortJsonKeys(value) : value, null, indentValue(options.indent));
  const isContainer = value !== null && typeof value === 'object';
  const described = isContainer ? (Array.isArray(value) ? `array of ${value.length}` : `object with ${Object.keys(value as object).length} key${Object.keys(value as object).length === 1 ? '' : 's'}`) : typeof value === 'object' ? 'null' : typeof value;
  return {
    text: out,
    info: levels === 0 ? `Already valid JSON, so it was only formatted (${described})` : `Unescaped ${levelsText(levels)} → ${described}`,
    warnings: precisionWarning(source),
  };
}

/**
 * Runs the chosen operation. Throws JsonInputError, with a line and column where possible, when the
 * input is not valid for that operation.
 */
export function convertJsonText(input: string, options: JsonTextOptions): JsonTextResult {
  if (input.trim() === '') throw new JsonInputError('Paste or upload some JSON first.');
  if (input.length > MAX_JSON_CHARS) throw new JsonInputError('This text is larger than 10 MB. Please use a smaller file.');

  if (options.mode === 'parse') return parseEscaped(input, options);

  const parsed = parseJsonInput(input);
  const value = options.sortKeys ? sortJsonKeys(parsed) : parsed;
  const warnings = precisionWarning(input);

  if (options.mode === 'minify') {
    const text = JSON.stringify(value);
    return { text, info: sizeInfo(input, text), warnings };
  }
  if (options.mode === 'stringify') {
    const body = options.minifyFirst ? JSON.stringify(value) : JSON.stringify(value, null, indentValue(options.indent));
    let text = JSON.stringify(body);
    if (!options.quotes) text = text.slice(1, -1);
    return { text, info: sizeInfo(input, text), warnings };
  }
  const text = JSON.stringify(value, null, indentValue(options.indent));
  return { text, info: sizeInfo(input, text), warnings };
}
