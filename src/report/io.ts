/** Where text goes when nothing asks for anything else: the terminal. */

import type { Io } from '../types/index.js';

export const TEXT_IO: Io = {
  say: (line) => console.log(line),
  asks: process.stdout,
};
