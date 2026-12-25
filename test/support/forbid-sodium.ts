/** Loaded with `node --import`, it makes loading the encryption library fail. */

import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('libsodium')) throw new Error('libsodium was loaded');
    return next(specifier, context);
  },
});
