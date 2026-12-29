import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TSDocParser } from '@microsoft/tsdoc';
import ts from 'typescript';
import { executablePath } from './release-metadata.mjs';

const defaultRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = resolve(process.argv[2] ?? defaultRoot);
const versioned = existsSync(resolve(root, '.git')) ? listVersioned() : undefined;
const codeRoots = ['src', 'bin', 'scripts'];
const codeExtensions = new Set(['.ts', '.js', '.mjs']);
const ignoredDirectories = new Set(['.git', '.test-build', 'build', 'dist', 'node_modules']);
const privateMarkers = [
  ['.codex', 'proposal'].join('/'),
  ['.codex', 'personal', 'octoform', 'proposal'].join('/'),
];
const allowedDirectives = new Set();
const executor =
  /^src[/](?:commands[/](?:apply|apply-plan|execute)|github[/]apply|resources[/]engine)\.ts$/;
/**
 * Which files may not import which, so that applying a configuration cannot
 * reach an operation or write the configuration. A transitive rule also follows what the imported files
 * import.
 */
const forbiddenImports = [
  {
    from: /^src[/](?:resources[/]|core[/]|commands[/](?:apply|apply-plan|execute|plan)\.ts$|github[/]apply\.ts$)/,
    to: /^src[/]operations[/]/,
    why: 'planning and applying do not import operations',
    transitive: true,
  },
  { from: /^src[/]operations[/]/, to: executor, why: 'operations do not import the executor' },
  {
    from: /^src[/](?:resources[/]|core[/]|commands[/](?:apply|apply-plan|execute|plan)\.ts$)/,
    to: /^src[/](?:commands[/]edit|config[/]edit[/]write)\.ts$/,
    why: 'planning and applying do not write the configuration',
    transitive: true,
  },
];
/** British forms that printed and published text spells the American way. */
const britishSpelling =
  /\b(?:organis(?:ation|ations|e|ed|es|ing)|(?:behavi|col|fav|hon|neighb)our(?:s|al|ed|ing)?|catalogue[sd]?|(?:un)?recognis(?:e|ed|es|ing)|(?:un)?(?:labell|cancell)(?:ed|ing)|modell(?:ed|ing)|unmodelling|normalis(?:e|ed|es|ing|ation)|artefacts?|licence[sd]?|analys(?:ed|ing))\b/i;
/** History keeps its words, and tests hold the words this rule rejects. */
const spellingExempt = /^(?:CHANGELOG\.md|package-lock\.json|test\/)/;
const textKinds = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);
const parser = new TSDocParser();
const violations = [];

for (const directory of codeRoots) {
  for (const path of await files(resolve(root, directory))) {
    if (!codeExtensions.has(extname(path))) continue;
    await verifyComments(path);
    await verifyStringSpelling(path);
    await verifyImports(path);
  }
}

for (const path of await files(root)) {
  const extension = extname(path);
  if (!codeExtensions.has(extension) && !['.json', '.md', '.yml', '.yaml'].includes(extension))
    continue;
  const text = await readFile(path, 'utf8');
  if (!codeExtensions.has(extension) && !spellingExempt.test(name(path)))
    verifySpelling(path, text);
  const source = text.replaceAll('\\', '/');
  for (const marker of privateMarkers) {
    if (source.includes(marker))
      violations.push(`${name(path)}: references private planning material`);
  }
}

if (violations.length > 0) {
  throw new Error(
    `Source policy violations:\n${violations.map((violation) => `- ${violation}`).join('\n')}`,
  );
}

console.log('Source comments and public-reference boundaries are valid.');

async function verifyComments(path) {
  const source = await readFile(path, 'utf8');
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    path.endsWith('.tsx') || path.endsWith('.jsx')
      ? ts.LanguageVariant.JSX
      : ts.LanguageVariant.Standard,
    source,
  );

  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (
      token !== ts.SyntaxKind.SingleLineCommentTrivia &&
      token !== ts.SyntaxKind.MultiLineCommentTrivia
    )
      continue;
    const comment = scanner.getTokenText();
    const location = lineAndColumn(source, scanner.getTokenPos());
    if (allowedDirectives.has(comment.trim())) continue;
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || !comment.startsWith('/**')) {
      violations.push(`${name(path)}:${location}: only TSDoc block comments are permitted`);
      continue;
    }
    for (const message of parser.parseString(comment).log.messages) {
      violations.push(`${name(path)}:${location}: ${message.text}`);
    }
  }
}

async function verifyStringSpelling(path) {
  const source = ts.createSourceFile(
    path,
    await readFile(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const visit = (node) => {
    if (textKinds.has(node.kind) && britishSpelling.test(node.text)) {
      const location = lineAndColumn(source.text, node.getStart(source));
      violations.push(
        `${name(path)}:${location}: British spelling "${britishSpelling.exec(node.text)[0]}"`,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

async function verifyImports(path) {
  const rules = forbiddenImports.filter((rule) => rule.from.test(name(path)));
  for (const rule of rules) {
    const seen = new Set([path]);
    const pending = [{ path, through: [] }];
    for (const { path: importer, through } of pending) {
      for (const imported of await localImports(importer)) {
        const target = name(imported);
        if (rule.to.test(target)) {
          const via = through.length === 0 ? '' : ` through ${through.join(' and ')}`;
          violations.push(`${name(path)}: imports ${target}${via}; ${rule.why}`);
        } else if (rule.transitive && !seen.has(imported)) {
          seen.add(imported);
          pending.push({ path: imported, through: [...through, target] });
        }
      }
    }
  }
}

/** The files of the repository a file imports, nothing for one that does not exist. */
async function localImports(path) {
  let source;
  try {
    source = await readFile(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.filter(({ fileName }) => fileName.startsWith('.'))
    .map(({ fileName }) => resolve(dirname(path), fileName.replace(/\.js$/, '.ts')));
}

/** Escaped line breaks, as JSON writes them, do not join a word to the one before. */
function verifySpelling(path, text) {
  text.split('\n').forEach((line, index) => {
    const found = britishSpelling.exec(line.replace(/\\[nrt]/g, ' '));
    if (found) violations.push(`${name(path)}:${index + 1}: British spelling "${found[0]}"`);
  });
}

async function files(directory) {
  if (versioned) {
    const under = directory === root ? '' : `${directory}${sep}`;
    return versioned.filter((path) => path.startsWith(under));
  }
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const paths = [];
  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) paths.push(...(await files(path)));
    if (entry.isFile()) paths.push(path);
  }
  return paths;
}

/**
 * The files Git tracks or would track under the root, so that what it ignores
 * is not checked.
 */
function listVersioned() {
  const git = executablePath(process.platform === 'win32' ? 'git.exe' : 'git');
  const listed = spawnSync(git, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (listed.status !== 0) throw new Error(`git could not list the files of ${root}`);
  return listed.stdout
    .split('\0')
    .filter(Boolean)
    .map((path) => resolve(root, path))
    .filter((path) => statSync(path, { throwIfNoEntry: false })?.isFile());
}

function lineAndColumn(source, position) {
  const before = source.slice(0, position);
  const line = before.split('\n').length;
  const lastBreak = before.lastIndexOf('\n');
  return `${line}:${position - lastBreak}`;
}

function name(path) {
  return relative(root, path).replaceAll('\\', '/');
}
