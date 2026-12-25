/** Every resource family, in the order they are read, planned and applied. */

import { access } from './access/adapter.js';
import { autolinks } from './autolinks/adapter.js';
import { codespaces } from './codespaces/adapter.js';
import { copilot } from './copilot/adapter.js';
import { actions } from './actions/adapter.js';
import { actionsPolicies } from './actions-policies/adapter.js';
import { deployKeys } from './deploy-keys/adapter.js';
import { dependabot } from './dependabot/adapter.js';
import { defaultBranch } from './default-branch/adapter.js';
import { ensureBranches } from './ensure-branches/adapter.js';
import { environments } from './environments/adapter.js';
import { files } from './files/adapter.js';
import { interactions } from './interactions/adapter.js';
import { labels } from './labels/adapter.js';
import { milestones } from './milestones/adapter.js';
import { pages } from './pages/adapter.js';
import { organizationActions } from './organization-actions/adapter.js';
import { organizationActionsPolicies } from './organization-actions-policies/adapter.js';
import { organizationCodespaces } from './organization-codespaces/adapter.js';
import { organizationCopilot } from './organization-copilot/adapter.js';
import { organizationDependabot } from './organization-dependabot/adapter.js';
import { organizationInteractions } from './organization-interactions/adapter.js';
import { organizationSecurity } from './organization-security/adapter.js';
import { organizationRulesets } from './organization-rulesets/adapter.js';
import { organizationSettings } from './organization-settings/adapter.js';
import { propertyDefinitions } from './property-definitions/adapter.js';
import { roles } from './roles/adapter.js';
import { teams } from './teams/adapter.js';
import { properties } from './properties/adapter.js';
import { protection } from './protection/adapter.js';
import { organizationWebhooks, webhooks } from './webhooks/adapter.js';
import { createRegistry, registered } from './registry.js';
import { settings } from './settings/adapter.js';

export const RESOURCES = createRegistry({
  repository: [
    registered(settings),
    registered(actions),
    registered(actionsPolicies),
    registered(dependabot),
    registered(codespaces),
    registered(copilot),
    registered(interactions),
    registered(webhooks),
    registered(autolinks),
    registered(deployKeys),
    registered(defaultBranch),
    registered(ensureBranches),
    registered(pages),
    registered(access),
    registered(labels),
    registered(milestones),
    registered(properties),
    registered(environments),
    registered(protection),
    registered(files),
  ],
  organization: [
    registered(organizationSettings),
    registered(propertyDefinitions),
    registered(organizationActions),
    registered(organizationActionsPolicies),
    registered(organizationDependabot),
    registered(organizationCodespaces),
    registered(organizationCopilot),
    registered(organizationInteractions),
    registered(organizationWebhooks),
    registered(organizationSecurity),
    registered(teams),
    registered(roles),
    registered(organizationRulesets),
  ],
});
