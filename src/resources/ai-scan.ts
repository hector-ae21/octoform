/**
 * The AI scans of code scanning, which a repository and an organization hold
 * in the same shape.
 */

import type { Octokit } from '@octokit/rest';
import { isManaged } from '../config/resolve.js';
import { UNREADABLE } from '../config/sentinels.js';
import { blockedBy, readFailure, warnedBy, warnedIf, UNANSWERED } from './diagnostics.js';
import type {
  AiScanBody,
  AiScanPolicy,
  Blocked,
  ChangeProposal,
  ExistingAiScan,
  OnReadError,
} from '../types/index.js';

type Scan = keyof AiScanPolicy;

/** The field of GitHub each scan is, in the order they are planned. */
const FIELDS: Readonly<Record<Scan, keyof AiScanBody>> = {
  pull_requests: 'pr_scan',
  repository: 'repository_scan',
  scheduled: 'scheduled_repository_scan',
};

const SCANS = Object.entries(FIELDS) as Array<[Scan, keyof AiScanBody]>;

/**
 * Read the stored scans.
 *
 * @param onError - Told why the read failed or answered without any scan.
 * @returns What GitHub holds, with `refused` set when it answered 403 or 404,
 *   or nothing when the read failed otherwise.
 */
export async function readAiScan(
  octokit: Octokit,
  route: string,
  parameters: Record<string, string>,
  onError: OnReadError,
): Promise<ExistingAiScan | undefined> {
  try {
    const { data } = await octokit.request(route, parameters);
    const answer = (data ?? {}) as Record<string, unknown>;
    const found: ExistingAiScan = {};
    for (const [scan, field] of SCANS) {
      const status = answer[field];
      if (status === 'enabled' || status === 'disabled') found[scan] = status === 'enabled';
    }
    if (Object.keys(found).length === 0) onError(UNANSWERED);
    return found;
  } catch (error) {
    onError(error);
    const refused = readFailure(error);
    return refused.code === 'read.forbidden' || refused.code === 'read.not-found'
      ? { refused }
      : undefined;
  }
}

const unread = (): Blocked => blockedBy('read.incomplete', 'could not read the AI scan settings');

/** Why a scheduled scan cannot be turned on without the repository scan. */
function unmetSchedule(
  declared: AiScanPolicy,
  held: ExistingAiScan,
  repositoryBlocked: boolean,
): Blocked | undefined {
  /** A type read at run time can combine what loading would refuse. */
  if (declared.repository === false) {
    return blockedBy('declaration.invalid', 'ai_scan.repository is declared false');
  }
  if (declared.repository === true) {
    return repositoryBlocked
      ? blockedBy('dependency.blocked', 'it waits for the repository scan, which is blocked')
      : undefined;
  }
  if (held.repository === false) {
    return blockedBy('declaration.missing', 'declare ai_scan.repository: true');
  }
  return held.repository === undefined ? unread() : undefined;
}

/**
 * The declared scans that differ from the stored ones, or cannot be compared.
 * Where GitHub refuses to serve the feature, a scan declared off is already so.
 *
 * @param prefix - The key the name of each scan is added to.
 */
export function planAiScan(
  prefix: string,
  declared: AiScanPolicy,
  held: ExistingAiScan | undefined,
): Array<ChangeProposal<AiScanBody>> {
  const proposals: Array<ChangeProposal<AiScanBody>> = [];
  let repositoryBlocked = false;
  for (const [scan, field] of SCANS) {
    const wanted = declared[scan];
    if (!isManaged(wanted)) continue;
    const change = {
      key: `${prefix}${scan}`,
      to: wanted,
      operation: 'update' as const,
      risk: wanted ? ('normal' as const) : ('sensitive' as const),
    };
    const stored = held?.[scan];
    let blocked: Blocked | undefined;
    if (held?.refused) {
      if (!wanted) continue;
      blocked = blockedBy(
        'unsupported.plan',
        `AI scan is not available here: ${held.refused.reason}`,
      );
    } else if (held === undefined || stored === undefined) {
      blocked = unread();
    } else {
      if (stored === wanted) continue;
      if (scan === 'scheduled' && wanted) {
        blocked = unmetSchedule(declared, held, repositoryBlocked);
      }
    }
    if (scan === 'repository') repositoryBlocked = blocked !== undefined;
    const from = stored ?? UNREADABLE;
    if (blocked) {
      proposals.push({ ...change, from, ...blocked });
      continue;
    }
    const costs =
      scan === 'scheduled' && wanted
        ? warnedBy('ai-scan.credits', 'each scheduled scan uses AI credits')
        : undefined;
    const payload: AiScanBody = { [field]: wanted ? 'enabled' : 'disabled' };
    proposals.push({ ...change, from, payload, ...warnedIf(costs) });
  }
  return proposals;
}

/** Whether the answer to a write shows that one of the scans sent was not taken. */
export function scanKept(sent: AiScanBody, answer: unknown): boolean {
  const held = (answer ?? {}) as Record<string, unknown>;
  return Object.entries(sent).some(
    ([field, status]) => held[field] !== undefined && held[field] !== status,
  );
}
