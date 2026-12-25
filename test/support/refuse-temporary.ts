/**
 * Loaded with `--import`: no temporary file can be created, as in a folder that
 * is read-only.
 */

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const write = fs.writeFileSync;
fs.writeFileSync = (file, data, options) => {
  if (String(file).endsWith('.tmp')) {
    throw Object.assign(new Error('read-only folder'), { code: 'EACCES' });
  }
  write(file, data, options);
};
syncBuiltinESMExports();
