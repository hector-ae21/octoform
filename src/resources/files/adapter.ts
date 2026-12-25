/** The files a repository is seeded with. */

import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { relative, resolve as resolvePath } from 'node:path';
import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { attempt } from '../outcomes.js';
import { probe } from '../reads.js';
import { blockedBy } from '../diagnostics.js';
import type { ChangeProposal, FilePolicy, ResourceAdapter, SeedFile } from '../../types/index.js';

interface Declared {
  files: FilePolicy[];
  /** The name the default branch is declared to have. */
  renamedTo?: string;
}

interface Observed {
  files: Record<string, boolean>;
  seedFiles?: Record<string, SeedFile>;
  /** Read for `ensure_branches`, and absent when the policy ensures none. */
  branches?: Record<string, boolean>;
}

interface Payload extends SeedFile {
  file: FilePolicy;
}

/** How many characters of a digest are shown. */
const SHOWN_DIGEST = 12;

/**
 * Read as bytes. Decoding to a string first and encoding it back replaces every
 * byte that is not valid UTF-8, which quietly corrupts anything that is not
 * text — an icon, a font, a signature.
 *
 * The path has to be the real one that loading the configuration accepted. The
 * file is opened once, and what was opened has to be the regular file that path
 * names with no link in it, so that replacing it or a folder above it with a
 * link is not followed.
 *
 * @returns The content and what identifies it, or nothing when unreadable.
 */
function readSeed(path: string): (SeedFile & { content: Buffer }) | undefined {
  let handle: number | undefined;
  try {
    handle = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    const opened = fstatSync(handle, { bigint: true });
    const real = realpathSync.native(path);
    const named = statSync(real, { bigint: true });
    if (
      relative(real, resolvePath(path)) !== '' ||
      !opened.isFile() ||
      opened.dev !== named.dev ||
      opened.ino !== named.ino
    ) {
      return undefined;
    }
    const content = readFileSync(handle);
    const sha256 = createHash('sha256').update(content).digest('hex');
    return { content, size: content.length, sha256 };
  } catch {
    return undefined;
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}

/**
 * `create-if-missing` is the only mode, and deliberately so: seeding what is
 * absent is safe, while overwriting whatever a repository already has at that
 * path is the fastest way to destroy work nobody asked this tool to touch.
 */
export const files: ResourceAdapter<'repository', Declared, Observed, Payload> = {
  id: 'files',
  scope: 'repository',
  keys: ['files.'],
  after: [],
  requires: [
    {
      dependent: 'files.',
      requires: 'default_branch.name',
      because: 'it writes to the default branch, which was not renamed',
    },
    {
      dependent: 'files.',
      requires: 'ensure_branches.',
      because: 'it writes to a branch that was not created',
    },
  ],

  declared(policy) {
    if (!policy.files?.length) return undefined;
    const renamedTo = policy.default_branch?.name;
    return { files: policy.files, ...(isManaged(renamedTo) ? { renamedTo } : {}) };
  },

  observe: {
    parts: ['files', 'seedFiles', 'branches'],
    async read({ octokit, owner, repo, failed }, { files: declared }) {
      const entries = await Promise.all(
        declared.map(async (file) => {
          /**
           * Probed on the branch the file would be created on. Asking the
           * default branch instead would report a file as missing because it is
           * only missing somewhere else, and seed a second copy of it.
           */
          const exists = await probe(
            octokit,
            'GET /repos/{owner}/{repo}/contents/{path}',
            owner,
            repo.name,
            { path: file.path, ...(file.branch === undefined ? {} : { ref: file.branch }) },
            (error) => failed?.('files.', error),
          );
          return [file.path, exists] as const;
        }),
      );
      const seedFiles: Record<string, SeedFile> = {};
      for (const [index, file] of declared.entries()) {
        if (entries[index]?.[1] !== false) continue;
        const seed = readSeed(file.from);
        if (seed) seedFiles[file.from] = { size: seed.size, sha256: seed.sha256 };
      }
      return {
        files: entries.every(([, exists]) => exists !== UNREADABLE)
          ? Object.fromEntries(entries as Array<readonly [string, boolean]>)
          : UNREADABLE,
        ...(Object.keys(seedFiles).length > 0 ? { seedFiles } : {}),
      };
    },
  },

  plan({ declared: { files: wanted, renamedTo }, observed, target }) {
    const existing = observed.files;
    const seeds = observed.seedFiles === UNREADABLE ? {} : (observed.seedFiles ?? {});
    const changes: Array<ChangeProposal<Payload>> = [];
    const { branches } = observed;
    const waitingFor = (branch: string): { waitsFor: string[]; guardedBy: string[] } => {
      const ensured = `ensure_branches.${branch}`;
      const broughtByRename =
        branch === renamedTo &&
        target.default_branch !== branch &&
        !(branches !== UNREADABLE && branches?.[branch] === true);
      return {
        waitsFor: [ensured],
        guardedBy: broughtByRename ? [ensured, 'default_branch.name'] : [ensured],
      };
    };
    for (const declared of wanted) {
      const key = `files.${declared.path}`;
      if (existing === UNREADABLE) {
        changes.push({
          key,
          from: UNREADABLE,
          to: declared.from,
          ...blockedBy('read.incomplete', 'could not check whether the file is already there'),
        });
        continue;
      }
      if (existing[declared.path]) continue;

      const seed = seeds[declared.from];
      if (!seed) {
        changes.push({
          key,
          from: null,
          to: `seed from ${declared.from}`,
          ...blockedBy('reference.not-found', `cannot read local file ${declared.from}`),
        });
        continue;
      }
      const size = `${seed.size} ${seed.size === 1 ? 'byte' : 'bytes'}`;
      changes.push({
        key,
        from: null,
        to: `seed from ${declared.from} (${size}, sha256 ${seed.sha256.slice(0, SHOWN_DIGEST)})`,
        payload: { file: declared, size: seed.size, sha256: seed.sha256 },
        ...(declared.branch === undefined ? {} : waitingFor(declared.branch)),
      });
    }

    return changes;
  },

  async apply({ octokit, owner, repo }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const payload = change.payload;
          if (!payload) throw new Error('no file to seed');
          const seed = readSeed(payload.file.from);
          if (!seed) throw new Error(`cannot read local file ${payload.file.from}`);
          if (seed.sha256 !== payload.sha256) {
            throw new Error(
              `${payload.file.from} changed after this change was planned, so it was not written`,
            );
          }
          await octokit.request('PUT /repos/{owner}/{repo}/contents/{path}', {
            owner,
            repo: repo,
            path: payload.file.path,
            message: payload.file.message ?? `chore: add ${payload.file.path}`,
            content: seed.content.toString('base64'),
            ...(payload.file.branch === undefined ? {} : { branch: payload.file.branch }),
          });
        }),
      );
    }
    return outcomes;
  },
};
