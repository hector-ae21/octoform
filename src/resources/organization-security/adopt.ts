/** The AI scans of an organization read back as configuration. */

import { readAiScan } from '../ai-scan.js';
import { omitting } from '../adoption.js';
import { AI_SCAN_PATH } from './endpoints.js';
import type {
  Adoption,
  AdoptionContexts,
  Omission,
  OrganizationPolicy,
} from '../../types/index.js';

/** Only the scans that are on are stated, since each one is off until turned on. */
export async function adoptOrganizationSecurity({
  octokit,
  owner,
}: AdoptionContexts['organization']): Promise<Adoption<OrganizationPolicy>> {
  const omitted: Omission[] = [];
  const held = await readAiScan(
    octokit,
    `GET ${AI_SCAN_PATH}`,
    { org: owner },
    omitting(omitted, 'organization.security.ai_scan'),
  );
  const on = Object.fromEntries(
    (['pull_requests', 'repository'] as const)
      .filter((scan) => held?.[scan] === true)
      .map((scan) => [scan, true as const]),
  );
  return {
    ...(Object.keys(on).length > 0 ? { policy: { security: { ai_scan: on } } } : {}),
    omitted,
  };
}
