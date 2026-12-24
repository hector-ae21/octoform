/** Collecting the proposals of a plan that is built one call at a time. */

import type { ChangeProposal } from '../types/index.js';

/** Propose one change. A member left out is left out of the proposal. */
export type Draft = <Payload>(
  key: string,
  from: unknown,
  to: unknown,
  extra?: Omit<ChangeProposal<Payload>, 'key' | 'from' | 'to'>,
) => void;

/** The proposals `build` drafted, in the order it drafted them. */
export function drafted<Payload>(build: (draft: Draft) => void): Array<ChangeProposal<Payload>> {
  const changes: Array<ChangeProposal<Payload>> = [];
  build((key, from, to, extra) => {
    changes.push({ key, from, to, ...extra } as ChangeProposal<Payload>);
  });
  return changes;
}
