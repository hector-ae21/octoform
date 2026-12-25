/** The text form of what the listings of `ops` read. */

import { printable } from './format.js';
import type { DeliverySummary, Io, RunnerSummary } from '../types/index.js';

/** Print the rows under their headings, each column as wide as its widest value. */
function table(headings: string[], rows: string[][], say: Io['say']): void {
  const printed = [headings, ...rows.map((row) => row.map(printable))];
  const widths = headings.map((_, at) => Math.max(...printed.map((row) => (row[at] ?? '').length)));
  for (const row of printed) {
    say(`  ${row.map((cell, at) => cell.padEnd(widths[at] ?? 0)).join('  ')}`.trimEnd());
  }
}

/** Print the runners of an owner or a repository. */
export function reportRunners(place: string, runners: RunnerSummary[], say: Io['say']): void {
  if (runners.length === 0) {
    say(`${printable(place)} has no self-hosted runners.`);
    return;
  }
  say(`Runners of ${printable(place)}:`);
  table(
    ['NAME', 'OS', 'STATUS', 'BUSY', 'GROUP', 'VERSION', 'LABELS'],
    runners.map((runner) => [
      runner.name,
      runner.os,
      runner.status,
      runner.busy ? 'yes' : 'no',
      String(runner.groupId ?? '-'),
      runner.version ?? '-',
      runner.labels.join(', '),
    ]),
    say,
  );
}

/** Print the deliveries of a webhook, in the order given. */
export function reportDeliveries(
  hook: string,
  deliveries: DeliverySummary[],
  say: Io['say'],
): void {
  if (deliveries.length === 0) {
    say(`${printable(hook)} has no recent deliveries.`);
    return;
  }
  say(`Deliveries of ${printable(hook)}:`);
  table(
    ['ID', 'EVENT', 'ACTION', 'STATUS', 'CODE', 'DELIVERED', 'REDELIVERY'],
    deliveries.map((delivery) => [
      delivery.id,
      delivery.event,
      delivery.action ?? '-',
      delivery.status,
      String(delivery.code),
      delivery.deliveredAt,
      delivery.redelivery ? 'yes' : 'no',
    ]),
    say,
  );
}
