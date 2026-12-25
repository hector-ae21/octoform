/** The rulesets of an organization. */

import { UNREADABLE } from '../../config/sentinels.js';
import { drafted } from '../drafts.js';
import { attempt } from '../outcomes.js';
import { identityKey, namesToResolve, restoreContext } from '../rules/identity.js';
import { resolveIdentities } from '../rules/resolve.js';
import { rulesetBody } from '../rules/rulesets.js';
import { repositoryConditions } from './model.js';
import { planOrganizationRulesets } from './plan.js';
import { readOrganizationRulesets } from './read.js';
import { adoptOrganizationRulesets } from './adopt.js';
import type { RuleContext } from '../rules/rulesets.js';
import type {
  ExistingRuleset,
  OrganizationRulesetPolicy,
  Resolution,
  ResourceAdapter,
  StoredRuleContext,
} from '../../types/index.js';

interface Observed {
  rulesets: ExistingRuleset[];
  resolved: Resolution;
  movedRepositories: Record<string, string>;
}

interface Payload {
  ruleset: OrganizationRulesetPolicy;
  id?: number;
  existing?: ExistingRuleset;
  context?: RuleContext | StoredRuleContext;
}

export const organizationRulesets: ResourceAdapter<
  'organization',
  OrganizationRulesetPolicy[],
  Observed,
  Payload
> = {
  id: 'organization_rulesets',
  adopt: adoptOrganizationRulesets,
  scope: 'organization',
  keys: ['organization.rulesets.'],
  /** A ruleset can select repositories by a property the same run defines. */
  after: ['property_definitions'],
  requires: [
    {
      dependent: 'organization.rulesets.',
      requires: 'organization.properties.',
      because: 'it selects repositories by a property that was not changed',
    },
  ],

  declared: (policy) => (policy.rulesets?.length ? policy.rulesets : undefined),

  observe: {
    parts: ['rulesets', 'resolved', 'movedRepositories'],
    async read({ octokit, owner, failed }, declared) {
      const found = await readOrganizationRulesets(octokit, owner, (error) =>
        failed?.('organization.rulesets.', error),
      );
      /**
       * The names a ruleset has to send as numbers are looked up once for the
       * whole organization, so a team named by three rulesets costs one request
       * and a name nobody can find becomes a blocked line rather than an
       * exception raised part way through applying.
       */
      const unresolved = new Map<string, unknown>();
      const movedRepositories: Record<string, string> = {};
      const resolved = await resolveIdentities(
        octokit,
        owner,
        namesToResolve({ rulesets: declared }, ''),
        (error, resolvable) => unresolved.set(identityKey(resolvable), error),
        (resolvable, now) => {
          movedRepositories[resolvable.name] = now;
        },
      );
      for (const ruleset of declared) {
        for (const resolvable of namesToResolve({ rulesets: [ruleset] }, '')) {
          const key = identityKey(resolvable);
          if (unresolved.has(key)) {
            failed?.(`organization.rulesets.${ruleset.name}`, unresolved.get(key));
          }
        }
      }
      return { rulesets: found ?? UNREADABLE, resolved, movedRepositories };
    },
  },

  plan({ declared, observed, owner, options }) {
    const state = {
      ...(observed.rulesets === UNREADABLE ? {} : { rulesets: observed.rulesets }),
      ...(observed.resolved === UNREADABLE ? {} : { resolved: observed.resolved }),
      ...(observed.movedRepositories === UNREADABLE
        ? {}
        : { movedRepositories: observed.movedRepositories }),
    };
    return drafted<Payload>((draft) =>
      planOrganizationRulesets(owner, options.ownerKind, state, { rulesets: declared }, draft),
    );
  },

  async apply({ octokit, owner }, changes) {
    const outcomes = [];
    for (const change of changes) {
      outcomes.push(
        await attempt(change, async () => {
          const { payload } = change;
          if (!payload) throw new Error('no ruleset to apply');
          const context = restoreContext(payload.ruleset, payload.context);
          const body = rulesetBody(payload.ruleset, payload.existing, context);
          body.conditions = {
            ...(body.conditions as Record<string, unknown>),
            ...repositoryConditions(payload.ruleset.repositories ?? {}),
          };

          /**
           * The routes are held in variables so their typing does not fix the
           * body's shape here: it is assembled by `rulesetBody` from the policy
           * and whatever the stored ruleset had, which is the only place that
           * knows what belongs in it.
           */
          if (payload.id === undefined) {
            const create: string = 'POST /orgs/{org}/rulesets';
            await octokit.request(create, { org: owner, ...body });
            return;
          }
          const update: string = 'PUT /orgs/{org}/rulesets/{ruleset_id}';
          await octokit.request(update, { org: owner, ruleset_id: payload.id, ...body });
        }),
      );
    }
    return outcomes;
  },
};
