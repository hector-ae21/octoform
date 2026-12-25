/** What a plan changes of the GitHub Pages site of a repository. */

import { isManaged } from '../../config/resolve.js';
import { UNREADABLE } from '../../config/sentinels.js';
import { blockedBy, warnedBy, warnedIf } from '../diagnostics.js';
import { drafted } from '../drafts.js';
import type {
  BlockedState,
  ExistingPages,
  PagesBody,
  PagesPayload,
  PagesPolicy,
  RepoDetail,
  Risk,
} from '../../types/index.js';

type Source = NonNullable<PagesBody['source']>;

const BUILD_TYPES = { workflow: 'workflow', branch: 'legacy' } as const;

const READY_CERTIFICATES: ReadonlySet<string> = new Set(['approved', 'issued', 'uploaded']);

const MAY_BE_PUBLIC = warnedBy(
  'pages.may-be-public',
  'the repository is not public, but its site may be, depending on the plan',
);

const NO_CERTIFICATE = warnedBy(
  'pages.no-certificate',
  'GitHub refuses to enforce HTTPS until the certificate of the domain exists',
);

/** Whether GitHub holds a certificate it can serve. */
export function certificateReady(site: ExistingPages): boolean {
  return READY_CERTIFICATES.has(site.certificate ?? '');
}

const sourceText = (source: Source | undefined): string | null =>
  source ? `${source.branch} ${source.path}` : null;

const buildText = (type: ExistingPages['build_type']): string | null =>
  type === 'legacy' ? 'branch' : (type ?? null);

const siteText = (type: ExistingPages['build_type'], source: Source | undefined): string => {
  if (type === 'workflow') return 'built by a workflow';
  return source ? `built from ${sourceText(source)}` : 'a site';
};

const declaredSource = (policy: PagesPolicy): Source | undefined =>
  policy.source?.branch === undefined
    ? undefined
    : { branch: policy.source.branch, path: policy.source.path ?? '/' };

const riskOfHttps = (enforced: boolean): Risk => (enforced ? 'normal' : 'sensitive');

/**
 * @param observed - The stored site, `false` when there is none, or `UNREADABLE`.
 * @param target - The repository the site belongs to.
 * @param renamed - The name the default branch is declared to have, and whether
 *   a branch of it is known to exist. Publishing that branch waits for the
 *   rename, and is blocked with it when the branch is not known to exist.
 */
export function planPages(
  policy: PagesPolicy,
  observed: ExistingPages | false | typeof UNREADABLE,
  target: Pick<RepoDetail, 'visibility'>,
  renamed?: { name: string; exists: boolean },
): ReturnType<typeof drafted<PagesPayload>> {
  const { build, domain, https_enforced: enforced } = policy;
  const source = declaredSource(policy);
  const absent = policy.mode === 'absent';
  const wantedType = isManaged(build) ? BUILD_TYPES[build] : undefined;
  const waitingFor = (named: Source): { waitsFor: string[]; guardedBy: string[] } => {
    const ensured = `ensure_branches.${named.branch}`;
    if (named.branch !== renamed?.name) return { waitsFor: [ensured], guardedBy: [ensured] };
    const exists =
      renamed.exists ||
      (observed !== false && observed !== UNREADABLE && observed.source?.branch === named.branch);
    return {
      waitsFor: [ensured, 'default_branch.name'],
      guardedBy: exists ? [ensured] : [ensured, 'default_branch.name'],
    };
  };

  return drafted<PagesPayload>((draft) => {
    if (observed === UNREADABLE) {
      const unread = blockedBy('read.incomplete', 'could not read the Pages site');
      if (absent) {
        draft('pages', UNREADABLE, null, { ...unread, operation: 'delete', risk: 'destructive' });
        return;
      }
      const declared = [
        ['pages.build', build],
        ['pages.source', sourceText(source)],
        ['pages.domain', domain],
        ['pages.https_enforced', enforced],
      ] as const;
      for (const [key, value] of declared) {
        if (!isManaged(value)) continue;
        draft(key, UNREADABLE, value, { ...unread, operation: 'update', risk: 'sensitive' });
      }
      return;
    }

    if (absent) {
      if (observed === false) return;
      draft<PagesPayload>('pages', siteText(observed.build_type, observed.source), null, {
        operation: 'delete',
        risk: 'destructive',
        payload: { kind: 'remove' },
      });
      return;
    }

    const site: ExistingPages = observed === false ? { cname: null } : observed;
    const finalDomain = isManaged(domain) ? domain : (site.cname ?? '');
    const sameDomain = finalDomain.toLowerCase() === (site.cname ?? '').toLowerCase();
    const certificate =
      enforced === true && finalDomain !== '' && !(sameDomain && certificateReady(site))
        ? NO_CERTIFICATE
        : undefined;

    let dependent: BlockedState | undefined;
    const creation = observed === false ? { guardedBy: ['pages'] } : {};
    if (observed === false) {
      const wanted = [build, domain || undefined, enforced].some(isManaged);
      if (!wanted) return;
      const complete = wantedType === 'workflow' || (wantedType === 'legacy' && source);
      if (!complete) {
        const missing = blockedBy(
          'declaration.missing',
          wantedType
            ? 'a site built from a branch needs "source.branch"'
            : 'there is no site, and creating one needs "build"',
        );
        draft('pages', null, 'a site', { ...missing, operation: 'create', risk: 'sensitive' });
        dependent = blockedBy('dependency.blocked', 'it waits for pages, which is blocked');
      } else {
        const published = wantedType === 'legacy' ? source : undefined;
        draft<PagesPayload>('pages', null, siteText(wantedType, published), {
          operation: 'create',
          risk: 'sensitive',
          ...warnedIf(target.visibility === 'public' ? undefined : MAY_BE_PUBLIC),
          ...(published ? waitingFor(published) : {}),
          payload: {
            kind: 'create',
            body: { build_type: wantedType, ...(published ? { source: published } : {}) },
          },
        });
      }
    } else {
      const switching = wantedType !== undefined && wantedType !== site.build_type;
      if (switching) {
        const published = wantedType === 'legacy' ? source : undefined;
        draft<PagesPayload>('pages.build', buildText(site.build_type), build, {
          operation: 'update',
          risk: 'sensitive',
          ...(published ? waitingFor(published) : {}),
          payload: {
            kind: 'source',
            body: { build_type: wantedType, ...(published ? { source: published } : {}) },
          },
        });
      }
      const fromBranch = (wantedType ?? site.build_type) === 'legacy';
      if (
        fromBranch &&
        source &&
        (source.branch !== site.source?.branch || source.path !== site.source.path)
      ) {
        draft<PagesPayload>('pages.source', sourceText(site.source), sourceText(source), {
          operation: 'update',
          risk: 'sensitive',
          ...waitingFor(source),
          payload: { kind: 'source', body: { source } },
        });
      }
    }

    if (isManaged(domain) && !sameDomain) {
      draft<PagesPayload>('pages.domain', site.cname, domain === '' ? null : domain, {
        operation: 'update',
        risk: 'sensitive',
        payload: { kind: 'domain', body: { cname: domain === '' ? null : domain } },
        ...creation,
        ...dependent,
      });
    }
    if (
      isManaged(enforced) &&
      (observed === false || enforced !== (site.https_enforced ?? false))
    ) {
      draft<PagesPayload>('pages.https_enforced', site.https_enforced ?? null, enforced, {
        operation: 'update',
        risk: riskOfHttps(enforced),
        ...warnedIf(certificate),
        payload: { kind: 'https', body: { https_enforced: enforced } },
        ...creation,
        ...dependent,
      });
    }
  });
}
