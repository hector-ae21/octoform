/** Types of `init`, which writes a starting configuration from what an account has. */

import type { Octokit } from '@octokit/rest';
import type { OrganizationPolicy, PolicySet } from './config.js';
import type { OwnerKind, RepoState } from './repository.js';

/** The families `init` writes only when asked to. */
export type InitFamily = 'labels' | 'milestones';

/** Something GitHub holds that the generated file does not say, and why. */
export interface Omission {
  /** The policy key, or the part of it, that was left out. */
  family: string;
  reason: string;
}

/** An {@link Omission} with the repository it belongs to. */
export interface InitOmission extends Omission {
  /** Absent for what belongs to the owner itself. */
  repository?: string;
}

/** Omissions, apart from those that hold for every repository. */
export interface SplitOmissions {
  /** Said once for all the repositories. Empty when there is only one. */
  everywhere: Omission[];
  /** Those of the owner, and of some repositories only. */
  rest: InitOmission[];
}

/** What one resource family reads back as configuration. */
export interface Adoption<Policy> {
  /** The declarations that match what is stored. Absent when there are none. */
  policy?: Policy;
  omitted?: Omission[];
}

/** What an adapter is handed to read everything of its family. */
export interface AdoptionContexts {
  repository: {
    octokit: Octokit;
    owner: string;
    ownerKind: OwnerKind;
    repo: RepoState;
    include: ReadonlySet<InitFamily>;
    /** The slug of each team of the organization, by id. Nothing when unreadable. */
    teamSlugs: () => Promise<ReadonlyMap<number, string> | undefined>;
  };
  organization: {
    octokit: Octokit;
    owner: string;
    include: ReadonlySet<InitFamily>;
    teamSlugs: () => Promise<ReadonlyMap<number, string> | undefined>;
  };
}

/** The policy an adapter of each scope answers with. */
export interface AdoptedPolicies {
  repository: PolicySet;
  organization: OrganizationPolicy;
}

/** What `init` is asked to do. */
export interface InitOptions {
  owner: string;
  /** Where the file is written. Nothing may be there already. */
  path: string;
  /** Only these repositories. Every one that is not archived when left out. */
  repos?: readonly string[];
  include?: readonly InitFamily[];
}

/** A repository that could not be read, and is not in the file. */
export interface InitUnread {
  repository: string;
  message: string;
}

/** What `init` wrote. */
export interface InitResult {
  owner: string;
  path: string;
  /** The repositories the file governs, by name. */
  repositories: string[];
  /** Whether the file declares anything of the organization. */
  organization: boolean;
  /** The archived repositories, which are left out. */
  archived: string[];
  unread: InitUnread[];
  omitted: InitOmission[];
}

/** The content of the generated file, before it is written as YAML. */
export interface GeneratedConfig {
  /** Policy of each repository, by name, before any of it moves to `defaults`. */
  repositories: Map<string, PolicySet>;
  organization?: OrganizationPolicy;
  omitted: InitOmission[];
  archived: string[];
  unread: InitUnread[];
}
