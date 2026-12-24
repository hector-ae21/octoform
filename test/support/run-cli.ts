/** Entry point that runs the CLI compiled beside the tests. */

import { main } from '../../src/cli.js';

process.exitCode = await main(process.argv.slice(2));
