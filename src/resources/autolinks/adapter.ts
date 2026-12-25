/** The autolinks of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { nameKey } from '../../core/names.js';
import { omitting } from '../adoption.js';
import { applyReplaceable, planReplaceable, readReplaceable } from '../replaceable.js';
import type {
  AutolinkBody,
  AutolinkPolicy,
  Omission,
  ReplaceableFamily,
  ReplacementPayload,
  ResourceAdapter,
  StoredEntry,
} from '../../types/index.js';

interface Observed {
  autolinks: Array<StoredEntry<AutolinkBody>>;
}

const PREFIX = 'autolinks.';

const described = ({ url_template, is_alphanumeric }: AutolinkBody): string =>
  `${url_template}, ${is_alphanumeric === false ? 'numbers only' : 'alphanumeric'}`;

const family: ReplaceableFamily<AutolinkBody> = {
  path: '/repos/{owner}/{repo}/autolinks',
  idName: 'autolink_id',
  named: 'autolinks',
  risk: 'normal',
  listed: (raw) => {
    const { key_prefix, url_template, is_alphanumeric } = raw as AutolinkBody;
    return { key_prefix, url_template, is_alphanumeric };
  },
  /** GitHub compares prefixes without case. */
  identity: ({ key_prefix }) => nameKey(key_prefix),
  /** What a body leaves out is as GitHub would fill it in. */
  same: (wanted, held) =>
    wanted.url_template === held.url_template &&
    (wanted.is_alphanumeric ?? true) === (held.is_alphanumeric ?? true),
  describe: described,
};

/** Only the prefixes the policy names are changed. */
export const autolinks: ResourceAdapter<
  'repository',
  AutolinkPolicy[],
  Observed,
  ReplacementPayload<AutolinkBody>
> = {
  id: 'autolinks',
  async adopt({ octokit, owner, repo }) {
    const omitted: Omission[] = [];
    const held = await readReplaceable(
      octokit,
      family.path,
      { owner, repo: repo.name },
      family.listed,
      omitting(omitted, 'autolinks'),
    );
    if (held === UNREADABLE || held.length === 0) return { omitted };
    const entries = held
      .map(({ body }) => ({
        prefix: body.key_prefix,
        url: body.url_template,
        alphanumeric: body.is_alphanumeric ?? true,
      }))
      .sort((a, b) => a.prefix.localeCompare(b.prefix));
    return { policy: { autolinks: entries }, omitted };
  },
  scope: 'repository',
  keys: [PREFIX],
  after: [],
  requires: [],

  declared: (policy) => (policy.autolinks?.length ? policy.autolinks : undefined),

  observe: {
    parts: ['autolinks'],
    async read({ octokit, owner, repo, failed }) {
      const held = await readReplaceable(
        octokit,
        family.path,
        { owner, repo: repo.name },
        family.listed,
        (error) => failed?.(PREFIX, error),
      );
      return { autolinks: held };
    },
  },

  plan: ({ declared, observed }) =>
    planReplaceable(
      family,
      declared.map(({ prefix, url = '', alphanumeric, mode }) => ({
        key: `${PREFIX}${prefix}`,
        identity: nameKey(prefix),
        absent: mode === 'absent',
        /** An undeclared flag keeps what is stored. */
        body: (held?: AutolinkBody): AutolinkBody => {
          const flag = alphanumeric ?? held?.is_alphanumeric;
          return {
            key_prefix: prefix,
            url_template: url,
            ...(flag === undefined ? {} : { is_alphanumeric: flag }),
          };
        },
      })),
      observed.autolinks,
    ),

  apply: (context, changes) => applyReplaceable(family, context, changes),
};
