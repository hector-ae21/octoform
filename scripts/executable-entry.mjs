import { refuseUnexpected } from '../bin/refusal.js';
import { main } from '../dist/cli.js';
import { packageVersion } from '../dist/shared/version.js';

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    refuseUnexpected(error, packageVersion);
  });
