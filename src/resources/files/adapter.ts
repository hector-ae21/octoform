/** The files a repository is seeded with. */

import { readFileSync } from 'node:fs';
import { UNREADABLE } from '../../config/sentinels.js';
import { attempt } from '../outcomes.js';
import { probe } from '../reads.js';
import type { ChangeProposal, FilePolicy, ResourceAdapter } from '../../types/index.js';

interface Observed {
  files: Record<string, boolean>;
}

interface Payload {
  file: FilePolicy;
}

/**
 * `create-if-missing` is the only mode, and deliberately so: seeding what is
 * absent is safe, while overwriting whatever a repository already has at that
 * path is the fastest way to destroy work nobody asked this tool to touch.
 */
export const files: ResourceAdapter<'repository', FilePolicy[], Observed, Payload> = {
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
  ],

  declared: (policy) => (policy.files?.length ? policy.files : undefined),

  observe: {
    parts: ['files'],
    async read({ octokit, owner, repo }, declared) {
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
          );
          return [file.path, exists] as const;
        }),
      );
      return {
        files: entries.every(([, exists]) => exists !== UNREADABLE)
          ? Object.fromEntries(entries as Array<readonly [string, boolean]>)
          : UNREADABLE,
      };
    },
  },

  plan({ declared: wanted, observed }) {
    const existing = observed.files;
    const changes: Array<ChangeProposal<Payload>> = [];
    for (const declared of wanted) {
      const key = `files.${declared.path}`;
      if (existing === UNREADABLE) {
        changes.push({
          key,
          from: UNREADABLE,
          to: declared.from,
          blocked: 'could not check whether the file is already there',
        });
        continue;
      }
      if (existing[declared.path]) continue;

      changes.push({
        key,
        from: null,
        to: `seed from ${declared.from}`,
        payload: { file: declared },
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
          /**
           * Read as bytes. Decoding to a string first and encoding it back
           * replaces every byte that is not valid UTF-8, which quietly corrupts
           * anything that is not text — an icon, a font, a signature.
           */
          let content: Buffer;
          try {
            content = readFileSync(payload.file.from);
          } catch {
            throw new Error(`cannot read local file ${payload.file.from}`);
          }
          await octokit.request('PUT /repos/{owner}/{repo}/contents/{path}', {
            owner,
            repo: repo,
            path: payload.file.path,
            message: payload.file.message ?? `chore: add ${payload.file.path}`,
            content: content.toString('base64'),
            ...(payload.file.branch === undefined ? {} : { branch: payload.file.branch }),
          });
        }),
      );
    }
    return outcomes;
  },
};
