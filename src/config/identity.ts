/**
 * The field that names each entry of the lists whose entries have a name, keyed
 * by the shape of an entry.
 */

import { nameKey } from '../core/names.js';
import { fingerprint } from '../core/fingerprint.js';
import { deployKeyParts } from './shape.js';
import type { EntryIdentity } from '../types/index.js';

/** A name matched as written. */
const exact = (value: string): string => value;

/** URLs, two spellings of which can be one. */
const address = (value: string): string => (URL.canParse(value) ? new URL(value).href : value);

function by(field: string, same: (written: string) => string): EntryIdentity {
  return { field, written: (entry) => entry[field], same, named: same, creates: () => true };
}

/** A deploy key is named by its fingerprint, or by the public key line that has it. */
const deployKey: EntryIdentity = {
  field: 'key',
  written: (entry) => (typeof entry.key === 'string' ? fingerprint(entry.key) : undefined),
  same: exact,
  named: (name) => (deployKeyParts(name) ? fingerprint(name) : name),
  creates: (name) => deployKeyParts(name) !== undefined,
};

/** The lists of names GitHub compares without case, by the key that holds each. */
const FOLDED_LISTS: ReadonlySet<string> = new Set([
  'apps',
  'bypass',
  'labels',
  'maintainers',
  'members',
  'properties',
  'protection_apps',
  'repositories',
  'reviewers',
  'roles',
  'team_reviewers',
  'teams',
  'users',
]);

/**
 * The form two spellings of one item of a list share.
 *
 * @param list - The key that holds the list.
 */
export function listItemForm(list: string): (item: string) => string {
  return FOLDED_LISTS.has(list) ? nameKey : exact;
}

export const ENTRY_IDENTITY = {
  ActionsProtectionPolicy: by('name', exact),
  AutolinkPolicy: by('prefix', nameKey),
  BranchProtectionPolicy: by('branch', exact),
  DeployKeyPolicy: deployKey,
  EnvironmentPolicy: by('name', nameKey),
  FilePolicy: by('path', exact),
  LabelPolicy: by('name', nameKey),
  MilestonePolicy: by('title', exact),
  OrganizationActionsProtectionPolicy: by('name', exact),
  OrganizationRulesetPolicy: by('name', exact),
  RulesetPolicy: by('name', exact),
  SecurityConfigurationPolicy: by('name', nameKey),
  WebhookPolicy: by('url', address),
} satisfies Record<string, EntryIdentity>;
