/** Where text for people goes. Everything printed passes through here. */

import { terminalSafe } from './format.js';
import { redact } from '../secrets/redaction.js';
import type { Io } from '../types/index.js';

/** Print on standard output. */
export function say(line: string): void {
  console.log(terminalSafe(redact(line)));
}

/** Print on standard error. */
export function complain(line: string): void {
  console.error(terminalSafe(redact(line)));
}

export const TEXT_IO: Io = { say, asks: process.stdout };
