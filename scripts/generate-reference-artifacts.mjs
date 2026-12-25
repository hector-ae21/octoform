import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGenerator } from 'ts-json-schema-generator';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const referenceRoot = resolve(root, 'reference');
const check = parseArgs(process.argv.slice(2));
const temporaryRoot = check ? await mkdtemp(resolve(tmpdir(), 'octoform-reference-')) : undefined;
const outputRoot = temporaryRoot ?? referenceRoot;
const diagnosticHost = {
  getCanonicalFileName: (path) => path,
  getCurrentDirectory: () => root,
  getNewLine: () => '\n',
};

try {
  const packageMetadata = parseJson(await readFile(resolve(root, 'package.json'), 'utf8'));
  const capabilityConfig = parseJson(
    await readFile(resolve(referenceRoot, 'capabilities.config.json'), 'utf8'),
  );
  const apiSurfaceConfig = parseJson(
    await readFile(resolve(referenceRoot, 'github-api-surface.config.json'), 'utf8'),
  );
  const permissionSnapshot = parseJson(
    await readFile(resolve(referenceRoot, 'github-permissions.json'), 'utf8'),
  );
  const cliContract = await loadTypeScriptExport(
    resolve(root, 'src/cli-contract.ts'),
    'CLI_CONTRACT',
  );
  const buildConfigModel = await loadTypeScriptExport(
    resolve(root, 'src/config/shape.ts'),
    'configModel',
  );
  const docsLine = documentationLine(packageMetadata.version);
  const schema = generateConfigurationSchema(docsLine);
  const planArtifactSchema = generatePlanArtifactSchema(docsLine);
  const cliOutputSchema = generateCliOutputSchema(docsLine);
  const capabilities = generateCapabilities(capabilityConfig, packageMetadata.version);
  const permissions = generatePermissions(
    capabilityConfig,
    apiSurfaceConfig,
    permissionSnapshot,
    packageMetadata.version,
  );
  const cli = { ...cliContract, productVersion: packageMetadata.version };
  const configModel = { ...buildConfigModel(), productVersion: packageMetadata.version };
  const generated = new Map([
    ['config.schema.json', json(schema)],
    ['plan-artifact.schema.json', json(planArtifactSchema)],
    ['cli-output.schema.json', json(cliOutputSchema)],
    ['config-model.json', json(configModel)],
    ['cli.json', json(cli)],
    ['capabilities.json', json(capabilities)],
    ['permissions.json', json(permissions)],
  ]);

  await mkdir(outputRoot, { recursive: true });
  for (const [name, content] of generated) {
    assertSafe(name, content);
    await writeFile(resolve(outputRoot, name), content);
  }

  const checksums = await generateChecksums(generated);
  assertSafe('SHA256SUMS', checksums);
  await writeFile(resolve(outputRoot, 'SHA256SUMS'), checksums);

  if (check) {
    for (const name of [...generated.keys(), 'SHA256SUMS']) {
      await assertCurrent(name);
    }
    console.log('Generated reference artifacts are current.');
  } else {
    console.log(`Generated ${generated.size} reference artifacts and SHA256SUMS.`);
  }
} finally {
  if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true });
}

function parseArgs(args) {
  if (args.length === 0) return false;
  if (args.length === 1 && args[0] === '--check') return true;
  throw new Error(`Unknown argument: ${args.join(' ')}`);
}

/**
 * The documentation site publishes one edition per major version from `1.0.0`,
 * such as `1.x`, and one per MAJOR.MINOR before it. The schema URL of a release
 * follows its version rather than a literal that has to be changed by hand.
 */
function documentationLine(version) {
  const [major, minor] = version.split('.');
  return major === '0' ? `0.${minor}` : `${major}.x`;
}

/** The published address of one generated schema. */
function schemaUrl(docsLine, name) {
  return 'https://hector-ae21.github.io/octoform-docs/' + docsLine + '/assets/' + name;
}

function generateConfigurationSchema(docsLine) {
  const generated = createGenerator({
    path: resolve(root, 'src/types/config.ts'),
    tsconfig: resolve(root, 'tsconfig.json'),
    type: 'Config',
    expose: 'export',
    jsDoc: 'extended',
    skipTypeCheck: false,
    additionalProperties: false,
    sortProps: true,
  }).createSchema('Config');
  return {
    $id: schemaUrl(docsLine, 'config.schema.json'),
    ...constrainIntegers(generated),
  };
}

function generatePlanArtifactSchema(docsLine) {
  const generated = createGenerator({
    path: resolve(root, 'src/types/plan-artifact.ts'),
    tsconfig: resolve(root, 'tsconfig.json'),
    type: 'PlanArtifact',
    expose: 'export',
    jsDoc: 'extended',
    skipTypeCheck: false,
    additionalProperties: false,
    sortProps: true,
  }).createSchema('PlanArtifact');
  return {
    $id: schemaUrl(docsLine, 'plan-artifact.schema.json'),
    ...constrainIntegers(generated),
  };
}

function generateCliOutputSchema(docsLine) {
  const generated = createGenerator({
    path: resolve(root, 'src/types/output.ts'),
    tsconfig: resolve(root, 'tsconfig.json'),
    type: 'CliOutput',
    expose: 'export',
    jsDoc: 'extended',
    skipTypeCheck: false,
    additionalProperties: false,
    sortProps: true,
  }).createSchema('CliOutput');
  return {
    $id: schemaUrl(docsLine, 'cli-output.schema.json'),
    ...constrainIntegers(generated),
  };
}

/**
 * TypeScript has no integer type, so the named ones the configuration uses are
 * narrowed in every schema that holds them.
 */
function constrainIntegers(schema) {
  for (const [name, bounds] of [
    ['PositiveInteger', { minimum: 1 }],
    ['WaitMinutes', { minimum: 0, maximum: 43200 }],
    ['OpenPullRequestLimit', { minimum: 1, maximum: 1000 }],
    ['NonNegativeInteger', { minimum: 0 }],
    ['RulesetApprovals', { minimum: 0, maximum: 10 }],
    ['ProtectionApprovals', { minimum: 0, maximum: 6 }],
    ['MergeQueueEntries', { minimum: 0, maximum: 100 }],
    ['MergeQueueWaitMinutes', { minimum: 0, maximum: 360 }],
    ['CheckTimeoutMinutes', { minimum: 1, maximum: 360 }],
    ['FileSizeMegabytes', { minimum: 1, maximum: 100 }],
    ['FilePathLength', { minimum: 1, maximum: 32767 }],
  ]) {
    const integer = schema.definitions?.[name];
    if (integer) Object.assign(integer, { type: 'integer', ...bounds });
  }
  return schema;
}

async function loadTypeScriptExport(path, name) {
  const source = await readFile(path, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const errors = result.diagnostics?.filter(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  if (errors?.length) {
    throw new Error(ts.formatDiagnostics(errors, diagnosticHost));
  }
  const encoded = Buffer.from(result.outputText).toString('base64');
  const contractModule = await import(`data:text/javascript;base64,${encoded}`);
  return contractModule[name];
}

function generateCapabilities(config, productVersion) {
  validateCapabilityConfig(config);
  return {
    schemaVersion: config.schemaVersion,
    productVersion,
    sources: config.sources,
    capabilities: config.capabilities
      .map((capability) => ({
        ...capability,
        configPaths: [...capability.configPaths].sort(),
        commands: [...capability.commands].sort(),
        ownerKinds: [...capability.ownerKinds].sort(),
        readRoutes: [...capability.readRoutes].sort(),
        writeRoutes: [...capability.writeRoutes].sort(),
        writeMutations: [...capability.writeMutations].sort(),
        readPermissions: [...capability.readPermissions].sort(),
        writePermissions: [...capability.writePermissions].sort(),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  };
}

function generatePermissions(config, apiSurfaceConfig, permissionSnapshot, productVersion) {
  const implementedRoutes = Object.values(apiSurfaceConfig.rest.implementedRoutes).flat().sort();
  const knownRoutes = new Set(implementedRoutes);
  const usedRoutes = new Set(
    config.capabilities.flatMap((capability) => [
      ...capability.readRoutes,
      ...capability.writeRoutes,
    ]),
  );
  const missing = implementedRoutes.filter((route) => !usedRoutes.has(route));
  const unknown = [...usedRoutes].filter((route) => !knownRoutes.has(route)).sort();
  if (missing.length || unknown.length) {
    throw new Error(
      `Capability route coverage differs from the implementation register.\nMissing: ${missing.join(', ') || 'none'}\nUnknown: ${unknown.join(', ') || 'none'}`,
    );
  }

  /**
   * The same coverage check for the other transport. A capability naming a
   * mutation the register does not record as implemented would claim support
   * the register contradicts.
   */
  const implementedMutations = new Set(
    Object.values(apiSurfaceConfig.graphql.implementedMutations ?? {}).flat(),
  );
  const unknownMutations = [
    ...new Set(config.capabilities.flatMap((capability) => capability.writeMutations ?? [])),
  ]
    .filter((mutation) => !implementedMutations.has(mutation))
    .sort();
  if (unknownMutations.length > 0) {
    throw new Error(
      `Capabilities name GraphQL mutations the register does not record as implemented: ${unknownMutations.join(', ')}`,
    );
  }

  const permissionIds = new Set(config.permissions.map((permission) => permission.id));
  const operations = implementedRoutes.map((route) => {
    const access = route.startsWith('GET ') ? 'read' : 'write';
    const matching = config.capabilities.filter((capability) =>
      [...capability.readRoutes, ...capability.writeRoutes].includes(route),
    );
    const configured = config.routePermissions[route];
    const inferred = matching.flatMap((capability) =>
      access === 'read' ? capability.readPermissions : capability.writePermissions,
    );
    const permissions = [...new Set(configured ?? inferred)].sort();
    for (const permission of permissions) {
      if (!permissionIds.has(permission)) {
        throw new Error(`${route} references unknown permission profile ${permission}`);
      }
    }
    const flagged = permissionSnapshot.routes[route]?.some((entry) => entry.additionalPermissions);
    const alternatives = config.alternativeProfiles[route];
    const unlisted = config.unlistedRoutes[route];
    return {
      route,
      access,
      capabilityIds: matching.map((capability) => capability.id).sort(),
      permissionProfiles: permissions,
      ...(flagged ? { additionalPermissions: true } : {}),
      ...(alternatives ? { alternativeProfiles: [...alternatives].sort() } : {}),
      ...(unlisted ? { unlistedReason: unlisted } : {}),
    };
  });
  assertAgreesWithGitHub(config, apiSurfaceConfig, permissionSnapshot, operations);

  return {
    schemaVersion: config.schemaVersion,
    productVersion,
    sources: config.sources,
    tokenModel:
      "Profiles for classic and fine-grained credentials are alternatives, not cumulative grants. The fine-grained profiles of an operation are what GitHub's permission data lists for its route. Where alternativeProfiles is present, any one of those is enough. additionalPermissions repeats GitHub's mark that the route involves additional permissions; the data does not say when each applies.",
    fineGrainedSource: permissionSnapshot.source,
    profiles: config.permissions
      .map((permission) => ({
        ...permission,
        capabilityIds: config.capabilities
          .filter((capability) =>
            [...capability.readPermissions, ...capability.writePermissions].includes(permission.id),
          )
          .map((capability) => capability.id)
          .sort(),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    operations,
  };
}

/**
 * Fails unless every implemented route states exactly the fine-grained
 * permissions the pinned snapshot records for it, or says why the snapshot has
 * none.
 */
function assertAgreesWithGitHub(config, apiSurfaceConfig, snapshot, operations) {
  const pin = apiSurfaceConfig.permissionSource;
  if (snapshot.source.url !== pin.url || snapshot.source.sha256 !== pin.sha256) {
    throw new Error(
      'The permission snapshot is not the pinned one. Run npm run permission-snapshot.',
    );
  }
  const profiles = new Map(config.permissions.map((permission) => [permission.id, permission]));
  const problems = [];
  for (const { route, permissionProfiles } of operations) {
    const stated = permissionProfiles
      .map((id) => profiles.get(id))
      .filter((profile) => profile.tokenType === 'fine-grained')
      .map((profile) => `${profile.githubPermission}:${profile.access}`)
      .sort()
      .join(', ');
    const listed = snapshot.routes[route];
    if (listed) {
      const expected = listed
        .map((entry) => `${entry.permission}:${entry.access}`)
        .sort()
        .join(', ');
      if (stated !== expected) {
        problems.push(`${route} states ${stated || 'nothing'}; GitHub lists ${expected}`);
      }
      if (config.unlistedRoutes[route]) {
        problems.push(`${route} is in unlistedRoutes but GitHub lists it`);
      }
    } else if (!snapshot.unlisted.includes(route)) {
      problems.push(`${route} is not in the snapshot. Run npm run permission-snapshot`);
    } else if (!config.unlistedRoutes[route]) {
      problems.push(`${route} is not listed by GitHub and unlistedRoutes gives no reason`);
    }
  }
  const implemented = new Set(operations.map((operation) => operation.route));
  for (const route of Object.keys(config.unlistedRoutes)) {
    if (!implemented.has(route)) problems.push(`unlistedRoutes names an unknown route: ${route}`);
  }
  for (const [route, alternatives] of Object.entries(config.alternativeProfiles)) {
    const stated = operations.find((operation) => operation.route === route)?.permissionProfiles;
    if (alternatives.length < 2 || !alternatives.every((id) => stated?.includes(id))) {
      problems.push(`alternativeProfiles for ${route} are not profiles that route states`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`Permissions disagree with GitHub's data:\n${problems.join('\n')}`);
  }
}

function validateCapabilityConfig(config) {
  if (config.schemaVersion !== 1) throw new Error('Unsupported capability schema version');
  const permissionIds = uniqueIds(config.permissions, 'permission');
  uniqueIds(config.capabilities, 'capability');
  for (const capability of config.capabilities) {
    for (const permission of [...capability.readPermissions, ...capability.writePermissions]) {
      if (!permissionIds.has(permission)) {
        throw new Error(`${capability.id} references unknown permission profile ${permission}`);
      }
    }
  }
  for (const [route, permissions] of Object.entries(config.routePermissions)) {
    for (const permission of permissions) {
      if (!permissionIds.has(permission)) {
        throw new Error(`${route} references unknown permission profile ${permission}`);
      }
    }
  }
}

function uniqueIds(items, kind) {
  const ids = new Set();
  for (const item of items) {
    if (!item.id || ids.has(item.id)) throw new Error(`Duplicate or empty ${kind} id: ${item.id}`);
    ids.add(item.id);
  }
  return ids;
}

async function generateChecksums(generated) {
  const releaseAssets = [
    'api.json',
    'capabilities.json',
    'cli-output.schema.json',
    'cli.json',
    'config-model.json',
    'config.schema.json',
    'github-api-surface.json',
    'permissions.json',
    'plan-artifact.schema.json',
  ];
  const lines = [];
  for (const name of releaseAssets.sort()) {
    const content = generated.get(name) ?? (await readFile(resolve(referenceRoot, name), 'utf8'));
    assertSafe(name, content);
    lines.push(`${createHash('sha256').update(content).digest('hex')}  ${name}`);
  }
  return `${lines.join('\n')}\n`;
}

function assertSafe(name, content) {
  const forbidden = [
    /github_pat_[A-Za-z0-9_]{20,}/,
    /gh[pousr]_[A-Za-z0-9]{20,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /[A-Za-z]:\\\\(?:Users|GitHub)\\\\/,
    /\/(?:home|Users)\/[^/\s]+\//,
    /\.codex[\\/]personal[\\/]octoform[\\/]proposal/i,
  ];
  for (const pattern of forbidden) {
    if (pattern.test(content))
      throw new Error(`${name} contains forbidden private or credential data`);
  }
}

async function assertCurrent(name) {
  const [actual, expected] = await Promise.all([
    readFile(resolve(outputRoot, name), 'utf8'),
    readFile(resolve(referenceRoot, name), 'utf8').catch(() => ''),
  ]);
  if (actual !== expected) {
    throw new Error(
      `Generated artifact ${name} is stale. Run npm run reference-artifacts and commit it.`,
    );
  }
}

function parseJson(source) {
  return JSON.parse(source);
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}
