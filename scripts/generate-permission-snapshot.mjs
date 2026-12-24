import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { routePermissionData } from './permission-data.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapshotPath = resolve(root, 'reference/github-permissions.json');
const { values } = parseArgs({
  options: {
    check: { type: 'boolean', default: false },
    source: { type: 'string' },
  },
  strict: true,
});

const config = JSON.parse(
  await readFile(resolve(root, 'reference/github-api-surface.config.json'), 'utf8'),
);
const pin = config.permissionSource;
const bytes = values.source ? await readFile(resolve(values.source)) : await download(pin.url);
const digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== pin.sha256) {
  throw new Error(
    `Pinned permission source failed integrity verification: expected ${pin.sha256}, received ${digest}`,
  );
}

const implementedRoutes = Object.values(config.rest.implementedRoutes).flat().sort();
const listed = routePermissionData(JSON.parse(bytes.toString('utf8')), implementedRoutes);
const content = `${JSON.stringify(
  {
    schemaVersion: 1,
    source: {
      repository: pin.repository,
      apiVersion: pin.apiVersion,
      commit: pin.commit,
      url: pin.url,
      sha256: pin.sha256,
      license: pin.license,
      attribution: pin.attribution,
    },
    routes: Object.fromEntries(listed),
    unlisted: implementedRoutes.filter((route) => !listed.has(route)),
  },
  null,
  2,
)}\n`;

if (values.check) {
  const current = await readFile(snapshotPath, 'utf8').catch(() => '');
  if (current !== content) {
    throw new Error(
      'reference/github-permissions.json is stale. Run npm run permission-snapshot and commit it.',
    );
  }
  console.log('The GitHub permission snapshot is current.');
} else {
  await writeFile(snapshotPath, content);
  console.log(`Recorded GitHub permissions for ${listed.size} implemented routes.`);
}

async function download(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'octoform-permission-snapshot' } });
  if (!response.ok) throw new Error(`Could not read ${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
