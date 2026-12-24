/**
 * An in-memory GitHub for running the compiled CLI end to end.
 *
 * Loaded with `node --import`, it replaces `globalThis.fetch`. The state is
 * read from the JSON file named by `FAKE_GITHUB_STATE`, and written back with
 * every request received when the process exits. A route it does not know ends
 * the process with {@link UNEXPECTED_ROUTE}, so that no behaviour can rest on
 * an answer nobody wrote.
 */

import { readFileSync, writeFileSync } from 'node:fs';

/** Exit status of a process that asked for something this fake does not serve. */
export const UNEXPECTED_ROUTE = 99;

/** One request the fake received. */
export interface FakeRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface FakeTeam {
  id: number;
  name: string;
  description?: string;
  privacy?: string;
  notification_setting?: string;
  members: Record<string, string>;
}

export interface FakeRepository {
  settings: Record<string, unknown>;
  properties: Record<string, unknown>;
  rulesets: Array<Record<string, unknown>>;
}

export interface FakeOwner {
  id: number;
  kind: 'org' | 'user';
  settings: Record<string, unknown>;
  repos: Record<string, FakeRepository>;
  properties: Record<string, Record<string, unknown>>;
  rulesets: Array<Record<string, unknown>>;
  teams: Record<string, FakeTeam>;
  roles: Array<{ id: number; name: string; users: string[]; teams: string[] }>;
}

export interface FakeState {
  actor: string;
  owners: Record<string, FakeOwner>;
  /** Status to answer with, by `METHOD /path`. */
  failures: Record<string, number>;
  nextId: number;
  requests: FakeRequest[];
}

interface Answer {
  status: number;
  data?: unknown;
}

type Handler = (match: string[], body: Record<string, unknown>, query: URLSearchParams) => Answer;

const ok = (data: unknown = {}): Answer => ({ status: 200, data });
const empty: Answer = { status: 204 };
const missing: Answer = { status: 404, data: { message: 'Not Found' } };

function routes(state: FakeState): Array<[string, Handler]> {
  const owner = (login: string): FakeOwner | undefined => state.owners[login];
  const repoOf = (login: string, name: string): FakeRepository | undefined =>
    owner(login)?.repos[name];
  const withRepo = (
    login: string,
    name: string,
    answer: (repo: FakeRepository) => Answer,
  ): Answer => {
    const repo = repoOf(login, name);
    return repo ? answer(repo) : missing;
  };
  const withOrg = (login: string, answer: (org: FakeOwner) => Answer): Answer => {
    const found = owner(login);
    return found?.kind === 'org' ? answer(found) : missing;
  };
  const repository = (login: string, name: string, repo: FakeRepository): unknown => ({
    name,
    owner: { login },
    visibility: 'public',
    private: false,
    archived: false,
    default_branch: 'main',
    description: null,
    homepage: null,
    topics: [],
    ...repo.settings,
  });
  const listed = (login: string): Answer => {
    const found = owner(login);
    return found
      ? ok(Object.entries(found.repos).map(([name, repo]) => repository(login, name, repo)))
      : missing;
  };
  const stored = (
    list: Array<Record<string, unknown>>,
    body: Record<string, unknown>,
    id?: string,
  ): Answer => {
    if (id === undefined) {
      const created = { ...body, id: state.nextId++ };
      list.push(created);
      return ok(created);
    }
    const at = list.findIndex((entry) => entry.id === Number(id));
    if (at < 0) return missing;
    list[at] = { ...body, id: Number(id) };
    return ok(list[at]);
  };
  const byId = (list: Array<Record<string, unknown>>, id: string): Answer => {
    const found = list.find((entry) => entry.id === Number(id));
    return found ? ok(found) : missing;
  };
  const team = (slug: string, held: FakeTeam): unknown => ({
    id: held.id,
    slug,
    name: held.name,
    description: held.description ?? null,
    privacy: held.privacy ?? 'secret',
    notification_setting: held.notification_setting ?? 'notifications_enabled',
    parent: null,
  });
  const values = (properties: Record<string, unknown>, sent: unknown): void => {
    for (const entry of sent as Array<{ property_name: string; value: unknown }>) {
      properties[entry.property_name] = entry.value;
    }
  };
  const role = (org: FakeOwner, id: string): FakeOwner['roles'][number] | undefined =>
    org.roles.find((entry) => entry.id === Number(id));

  const repo = '/repos/([^/]+)/([^/]+)';
  const org = '/orgs/([^/]+)';

  return [
    ['GET /user', () => ok({ login: state.actor, id: 1 })],
    ['GET /user/repos', () => listed(state.actor)],
    ['GET /users/([^/]+)/repos', ([login = '']) => listed(login)],
    [
      'GET /users/([^/]+)',
      ([login = '']) => {
        const found = owner(login);
        if (found?.kind === 'org') return missing;
        return ok({ login, id: found?.id ?? 500 });
      },
    ],
    [`GET ${org}`, ([o = '']) => withOrg(o, (held) => ok({ id: held.id, ...held.settings }))],
    [
      `PATCH ${org}`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          Object.assign(held.settings, body);
          return ok();
        }),
    ],
    [`GET ${org}/repos`, ([o = '']) => listed(o)],
    [`GET ${repo}`, ([o = '', r = '']) => withRepo(o, r, (held) => ok(repository(o, r, held)))],
    [
      `PATCH ${repo}`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          Object.assign(held.settings, body);
          return ok();
        }),
    ],
    [`GET ${repo}/vulnerability-alerts`, () => missing],
    [`GET ${repo}/automated-security-fixes`, () => ok({ enabled: false })],
    [`GET ${repo}/private-vulnerability-reporting`, () => ok({ enabled: false })],
    [`GET ${repo}/immutable-releases`, () => ok({ enabled: false, enforced_by_owner: false })],
    [`GET ${repo}/code-scanning/default-setup`, () => ok({ state: 'not-configured' })],
    [
      `GET ${repo}/properties/values`,
      ([o = '', r = '']) =>
        withRepo(o, r, (held) =>
          ok(
            Object.entries(held.properties).map(([property_name, value]) => ({
              property_name,
              value,
            })),
          ),
        ),
    ],
    [
      `PATCH ${repo}/properties/values`,
      ([o = '', r = ''], body) =>
        withRepo(o, r, (held) => {
          values(held.properties, body.properties);
          return empty;
        }),
    ],
    [
      `PATCH ${org}/properties/values`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          for (const name of body.repository_names as string[]) {
            const target = held.repos[name];
            if (target) values(target.properties, body.properties);
          }
          return empty;
        }),
    ],
    [`GET ${repo}/rulesets`, ([o = '', r = '']) => withRepo(o, r, (held) => ok(held.rulesets))],
    [
      `GET ${repo}/rulesets/(\\d+)`,
      ([o = '', r = '', id = '']) => withRepo(o, r, (held) => byId(held.rulesets, id)),
    ],
    [
      `POST ${repo}/rulesets`,
      ([o = '', r = ''], body) => withRepo(o, r, (held) => stored(held.rulesets, body)),
    ],
    [`GET ${org}/rulesets`, ([o = '']) => withOrg(o, (held) => ok(held.rulesets))],
    [
      `GET ${org}/rulesets/(\\d+)`,
      ([o = '', id = '']) => withOrg(o, (held) => byId(held.rulesets, id)),
    ],
    [`POST ${org}/rulesets`, ([o = ''], body) => withOrg(o, (held) => stored(held.rulesets, body))],
    [
      `GET ${org}/properties/schema`,
      ([o = '']) =>
        withOrg(o, (held) =>
          ok(
            Object.entries(held.properties).map(([property_name, definition]) => ({
              property_name,
              ...definition,
            })),
          ),
        ),
    ],
    [
      `PUT ${org}/properties/schema/([^/]+)`,
      ([o = '', name = ''], body) =>
        withOrg(o, (held) => {
          held.properties[name] = body;
          return ok();
        }),
    ],
    [
      `GET ${org}/teams`,
      ([o = '']) =>
        withOrg(o, (held) => ok(Object.entries(held.teams).map(([slug, t]) => team(slug, t)))),
    ],
    [
      `POST ${org}/teams`,
      ([o = ''], body) =>
        withOrg(o, (held) => {
          const slug = String(body.name);
          held.teams[slug] = { ...(body as unknown as FakeTeam), id: state.nextId++, members: {} };
          return ok(team(slug, held.teams[slug]));
        }),
    ],
    [
      `GET ${org}/teams/([^/]+)`,
      ([o = '', slug = '']) =>
        withOrg(o, (held) => {
          const found = held.teams[slug];
          return found ? ok(team(slug, found)) : missing;
        }),
    ],
    [
      `GET ${org}/teams/([^/]+)/members`,
      ([o = '', slug = ''], _body, query) =>
        withOrg(o, (held) =>
          ok(
            Object.entries(held.teams[slug]?.members ?? {})
              .filter(([, held_role]) => held_role === query.get('role'))
              .map(([login]) => ({ login })),
          ),
        ),
    ],
    [`GET ${org}/teams/([^/]+)/invitations`, () => ok([])],
    [
      `PUT ${org}/teams/([^/]+)/memberships/([^/]+)`,
      ([o = '', slug = '', login = ''], body) =>
        withOrg(o, (held) => {
          const found = held.teams[slug];
          if (!found) return missing;
          found.members[login] = String(body.role);
          return ok();
        }),
    ],
    [
      `GET ${org}/organization-roles`,
      ([o = '']) => withOrg(o, (held) => ok({ roles: held.roles })),
    ],
    [
      `GET ${org}/organization-roles/(\\d+)/users`,
      ([o = '', id = '']) =>
        withOrg(o, (held) => ok((role(held, id)?.users ?? []).map((login) => ({ login })))),
    ],
    [
      `GET ${org}/organization-roles/(\\d+)/teams`,
      ([o = '', id = '']) =>
        withOrg(o, (held) => ok((role(held, id)?.teams ?? []).map((slug) => ({ slug })))),
    ],
    [
      `PUT ${org}/organization-roles/teams/([^/]+)/(\\d+)`,
      ([o = '', slug = '', id = '']) =>
        withOrg(o, (held) => {
          role(held, id)?.teams.push(slug);
          return empty;
        }),
    ],
  ];
}

function serve(state: FakeState): typeof fetch {
  const table = routes(state).map(
    ([route, handler]) => [new RegExp(`^${route}$`), handler] as const,
  );

  return async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const path = decodeURIComponent(url.pathname);
    const body =
      typeof init?.body === 'string' && init.body !== ''
        ? (JSON.parse(init.body) as object)
        : undefined;
    state.requests.push({ method, path, ...(body === undefined ? {} : { body }) });

    const line = `${method} ${path}`;
    let answer: Answer | undefined;
    const failure = state.failures[line];
    if (failure !== undefined) {
      answer = { status: failure, data: { message: `forced ${failure}` } };
    } else {
      for (const [pattern, handler] of table) {
        const match = pattern.exec(line);
        if (!match) continue;
        answer = handler(match.slice(1), { ...body }, url.searchParams);
        break;
      }
    }

    if (!answer) {
      process.stderr.write(`fake GitHub: unexpected route ${line}\n`);
      process.exit(UNEXPECTED_ROUTE);
    }

    return new Response(answer.status === 204 ? null : JSON.stringify(answer.data), {
      status: answer.status,
      headers: {
        ...(answer.status === 204 ? {} : { 'content-type': 'application/json; charset=utf-8' }),
        'x-oauth-scopes': 'repo, admin:org, read:org',
      },
    });
  };
}

const statePath = process.env.FAKE_GITHUB_STATE;
if (statePath) {
  const state = JSON.parse(readFileSync(statePath, 'utf8')) as FakeState;
  globalThis.fetch = serve(state);
  process.on('exit', () => writeFileSync(statePath, JSON.stringify(state), 'utf8'));
}
