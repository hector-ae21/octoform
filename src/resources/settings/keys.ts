/** The settings keys that are written in a way of their own. */

/**
 * Settings GitHub only changes through a GraphQL mutation, which addresses the
 * repository by node id rather than by owner and name.
 *
 * The id is read alongside them. Without it there is no identity to send the
 * mutation against, so the change is blocked rather than attempted — the same
 * treatment an unreadable current value gets, and for the same reason.
 */
export const CHANGED_BY_MUTATION: ReadonlySet<string> = new Set([
  'features.discussions',
  'features.sponsorships',
  'features.pull_requests',
  'repo.issue_creation',
  'repo.pull_request_creation',
]);
