/** The GitHub Actions configuration of a repository. */

import { UNREADABLE } from '../../config/sentinels.js';
import { applyActions } from './apply.js';
import {
  ENDPOINTS,
  PERMISSIONS,
  SECRETS_PATH,
  SELECTED_ACTIONS,
  VARIABLES_PATH,
  declaresAny,
} from './endpoints.js';
import { planActions } from './plan.js';
import { readVariables } from '../variables.js';
import { readEndpoint } from './read.js';
import { readSecrets } from '../secrets.js';
import { adoptActions } from './adopt.js';
import type { ActionsPayload } from './apply.js';
import type { ActionsEndpoint, ActionsPart } from './endpoints.js';
import type {
  ActionsPolicy,
  ExistingActionsPermissions,
  Observation,
  RepoStructure,
  ResourceAdapter,
} from '../../types/index.js';

type Observed = Required<Pick<RepoStructure, ActionsPart>>;

const declaresEntries = (entries: Readonly<Record<string, unknown>> | undefined): boolean =>
  Object.values(entries ?? {}).some((entry) => entry !== null && entry !== undefined);

/**
 * Only the keys the policy writes are read and changed. The family comes before
 * the ones that create branches and files, so that the workflows those writes
 * set off run under the declared permissions, variables and secrets.
 */
export const actions: ResourceAdapter<'repository', ActionsPolicy, Observed, ActionsPayload> = {
  id: 'actions',
  adopt: adoptActions,
  scope: 'repository',
  keys: ['actions.'],
  after: [],
  requires: ['actions.allowed_actions', 'actions.enabled'].map((requires) => ({
    dependent: 'actions.selected_actions.',
    requires,
    because: `GitHub takes a selection of actions only once ${requires} is set, which was not applied`,
  })),

  declared({ actions: declared }) {
    if (!declared) return undefined;
    const managed =
      ENDPOINTS.some((endpoint) => declaresAny(declared, endpoint)) ||
      declaresEntries(declared.variables) ||
      declaresEntries(declared.secrets);
    return managed ? declared : undefined;
  },

  observe: {
    parts: [...ENDPOINTS.map((endpoint) => endpoint.part), 'actionsVariables', 'actionsSecrets'],
    async read({ octokit, owner, repo, failed }, declared) {
      const held: Partial<Record<ActionsPart, unknown>> = {};
      const unreadFor =
        (...endpoints: ActionsEndpoint[]) =>
        (error: unknown): void => {
          for (const { fields } of endpoints) {
            for (const path of Object.keys(fields)) failed?.(`actions.${path}`, error);
          }
        };
      const asked = ENDPOINTS.filter(
        (endpoint) =>
          endpoint !== SELECTED_ACTIONS &&
          declaresAny(declared, endpoint) &&
          !(endpoint.privateOnly && repo.visibility === 'public'),
      );
      await Promise.all([
        ...asked.map(async (endpoint) => {
          /** Selected actions are only read once the permissions are. */
          const needing = endpoint === PERMISSIONS ? [endpoint, SELECTED_ACTIONS] : [endpoint];
          held[endpoint.part] = await readEndpoint(
            octokit,
            endpoint,
            owner,
            repo.name,
            unreadFor(...needing),
          );
        }),
        ...(declaresEntries(declared.secrets)
          ? [
              readSecrets(octokit, SECRETS_PATH, { owner, repo: repo.name }, (error) =>
                failed?.('actions.secrets.', error),
              ).then((secrets) => {
                held.actionsSecrets = secrets;
              }),
            ]
          : []),
        ...(declaresEntries(declared.variables)
          ? [
              readVariables(octokit, VARIABLES_PATH, { owner, repo: repo.name }, (error) =>
                failed?.('actions.variables.', error),
              ).then((variables) => {
                held.actionsVariables = variables;
              }),
            ]
          : []),
      ]);

      const permissions = held[PERMISSIONS.part] as
        ExistingActionsPermissions | typeof UNREADABLE | undefined;
      if (
        declaresAny(declared, SELECTED_ACTIONS) &&
        declared.enabled !== false &&
        permissions !== undefined &&
        permissions !== UNREADABLE &&
        permissions.allowed_actions === 'selected'
      ) {
        held[SELECTED_ACTIONS.part] = await readEndpoint(
          octokit,
          SELECTED_ACTIONS,
          owner,
          repo.name,
          unreadFor(SELECTED_ACTIONS),
        );
      }
      return Object.keys(held).length > 0 ? (held as Observation<Observed>) : undefined;
    },
  },

  plan: ({ declared, observed, target }) => planActions(declared, observed, target.visibility),

  apply: applyActions,
};
