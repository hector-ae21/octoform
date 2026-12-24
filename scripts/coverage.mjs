import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const tests = '.test-build/test';
const report = '.test-build/coverage.json';

const files = readdirSync(tests)
  .filter((name) => name.endsWith('.test.js'))
  .map((name) => `${tests}/${name}`);

run([
  '--enable-source-maps',
  '--test',
  '--experimental-test-coverage',
  '--test-reporter=dot',
  '--test-reporter-destination=stdout',
  '--test-reporter=./scripts/coverage-reporter.mjs',
  `--test-reporter-destination=${report}`,
  ...files,
]);
run(['scripts/check-coverage.mjs', report]);

/**
 * Run Node, and end this process with its status when it fails.
 *
 * @param args - Arguments to the Node executable.
 */
function run(args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
