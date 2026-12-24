/** Where text for people goes. Everything printed passes through here. */

import { terminalSafe } from './format.js';
import type { Io } from '../types/index.js';

/** Print on standard output. */
export function say(line: string): void {
  console.log(terminalSafe(line));
}

/** Print on standard error. */
export function complain(line: string): void {
  console.error(terminalSafe(line));
}

export const TEXT_IO: Io = { say, asks: process.stdout };
