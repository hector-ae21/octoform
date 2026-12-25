/** Milestones, between the shape a policy declares and the one GitHub stores. */

import { instantOf } from '../../config/shape.js';
import type { ExistingMilestone, MilestonePolicy } from '../../types/index.js';

/** A date, or a timestamp of one with or without its offset. */
const WRITTEN_DUE =
  /^(\d{4}-\d{2}-\d{2})([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i;

/** A timestamp without an offset, which is read as UTC. */
const ZONELESS = /^\d{4}-\d{2}-\d{2}[T ][\d:.]+$/i;

/** Whether a declared due date can be sent. The empty string declares none. */
export function writableDue(value: string): boolean {
  if (value === '') return true;
  const day = WRITTEN_DUE.exec(value)?.[1];
  return day !== undefined && instantOf(day) !== undefined && dueDate(value) !== undefined;
}

/**
 * The calendar day of a milestone's due date, in UTC.
 *
 * A due date is a day, but GitHub stores it as a timestamp and picks the time
 * itself. That time is not something a policy states and not something anyone
 * asked for, so comparing it would report a difference nobody could resolve.
 */
export function dueDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(ZONELESS.test(value) ? `${value}Z` : value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

/**
 * The calendar day of a declared due date as the timestamp GitHub's endpoints
 * take. GitHub stores the day before for a time near midnight UTC, so noon is
 * sent. The empty string is sent as it is.
 */
export function dueTimestamp(value: string): string {
  return value === '' ? value : `${dueDate(value)}T12:00:00Z`;
}

/** Whether a stored milestone already says everything the policy declares. */
export function sameMilestone(current: ExistingMilestone, declared: MilestonePolicy): boolean {
  if (current.title !== declared.title) return false;
  if (declared.state !== undefined && current.state !== declared.state) return false;
  if (declared.description !== undefined && (current.description ?? '') !== declared.description) {
    return false;
  }
  if (declared.due !== undefined && current.due !== dueDate(declared.due)) {
    return false;
  }
  return true;
}

/** A milestone in one line, for the report. */
export function describeMilestone(milestone: MilestonePolicy | ExistingMilestone): string {
  const parts = [milestone.title];
  if (milestone.state) parts.push(milestone.state);
  const due = 'due' in milestone ? milestone.due : undefined;
  if (due) parts.push(`due ${writableDue(due) ? dueDate(due) : due}`);
  if (milestone.description) parts.push(milestone.description);
  return parts.join('; ');
}

/** A milestone as GitHub returns it, reduced to what octoform compares. */
export function readMilestone(raw: {
  number?: number;
  title?: string;
  description?: string | null;
  state?: string;
  due_on?: string | null;
}): ExistingMilestone | undefined {
  if (!raw.title || raw.number === undefined) return undefined;
  const due = dueDate(raw.due_on);
  return {
    number: raw.number,
    title: raw.title,
    description: raw.description ?? null,
    state: raw.state === 'closed' ? 'closed' : 'open',
    ...(due === undefined ? {} : { due }),
  };
}

/** The request body that creates or updates a milestone. */
export function milestoneBody(declared: MilestonePolicy): Record<string, unknown> {
  return {
    title: declared.title,
    ...(declared.state === undefined ? {} : { state: declared.state }),
    ...(declared.description === undefined ? {} : { description: declared.description }),
    ...(declared.due === undefined ? {} : { due_on: dueTimestamp(declared.due) }),
  };
}
