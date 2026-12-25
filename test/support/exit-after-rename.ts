/**
 * Loaded with `--import`: the process ends as soon as it has renamed a file, as
 * one killed right after writing would.
 */

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  process.exit(137);
};
syncBuiltinESMExports();
