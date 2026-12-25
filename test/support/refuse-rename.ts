/** Loaded with `--import`: every rename of a file fails, as a full or locked disk would. */

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

fs.renameSync = () => {
  throw Object.assign(new Error('rename refused'), { code: 'EPERM' });
};
syncBuiltinESMExports();
