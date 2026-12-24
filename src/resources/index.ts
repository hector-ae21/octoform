/** Every resource family, in the order they are read, planned and applied. */

import { labels } from './labels/adapter.js';
import { milestones } from './milestones/adapter.js';
import { createRegistry, registered } from './registry.js';

export const RESOURCES = createRegistry({
  repository: [
    { segment: 'earlier' },
    registered(labels),
    registered(milestones),
    { segment: 'later' },
  ],
  organization: [],
});
