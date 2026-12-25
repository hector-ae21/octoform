import type { CapabilityResult, CapabilitySource, CapabilityStatus } from '../types/index.js';

/** Build one capability decision, stamped with when the evidence was gathered. */
export function capability(
  status: CapabilityStatus,
  reason: string,
  source: CapabilitySource,
): CapabilityResult {
  return { status, reason, source, observedAt: new Date().toISOString() };
}
