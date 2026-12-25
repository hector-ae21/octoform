/** Removing the secrets of a run from everything it prints or reports. */

import { external, printable, terminalSafe } from '../report/format.js';
import { PLACEHOLDER } from './value.js';

/** The shortest value that is replaced. */
const SHORTEST_VALUE = 4;

/** The shortest line of a multi-line value that is replaced on its own. */
const SHORTEST_LINE = 8;

const forms = new Set<string>();

/**
 * Remember a secret, so that {@link redact} removes it as it is and as output
 * writes it: inside a JSON string, and with its control characters escaped or
 * marked. Each line of a multi-line value is remembered too when it has at
 * least 8 characters. A value shorter than 4 characters is not replaced,
 * because that would garble unrelated text.
 */
export function register(value: string): void {
  if (value.length < SHORTEST_VALUE) return;
  const lines = value.split(/\r?\n/).filter((line) => line.length >= SHORTEST_LINE);
  for (const text of [value, ...lines]) {
    const json = JSON.stringify(text).slice(1, -1);
    for (const form of [
      text,
      json,
      external(text),
      printable(text),
      terminalSafe(text),
      printable(json),
    ]) {
      forms.add(form);
    }
  }
}

/**
 * Whether a value holds a remembered secret, in any key or text of it, or in a
 * number written as text.
 */
export function holdsSecret(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value !== 'object') return redact(String(value)) !== String(value);
  return Object.entries(value).some(([key, entry]) => holdsSecret(key) || holdsSecret(entry));
}

/**
 * The text with every remembered secret replaced by `[secret]`. Where two of
 * them overlap, the whole stretch they cover is replaced once.
 */
export function redact(text: string): string {
  const found: Array<[number, number]> = [];
  for (const form of forms) {
    for (let at = text.indexOf(form); at >= 0; at = text.indexOf(form, at + 1)) {
      found.push([at, at + form.length]);
    }
  }
  if (found.length === 0) return text;
  found.sort(([first], [second]) => first - second);

  let redacted = '';
  let done = 0;
  for (const [start, end] of found) {
    if (start >= done) redacted += `${text.slice(done, start)}${PLACEHOLDER}`;
    done = Math.max(done, end);
  }
  return redacted + text.slice(done);
}
