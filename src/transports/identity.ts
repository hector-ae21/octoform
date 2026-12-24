/** Which account the credential of a client acts as. */

import type { Octokit } from '@octokit/rest';
import { isBotLogin } from '../core/names.js';
import { isUserlessTokenRefusal } from './errors.js';
import { graphqlRequest } from './graphql.js';
import type { ViewerData } from '../types/index.js';

const logins = new WeakMap<Octokit, Promise<string | undefined>>();

/**
 * The login the token acts as: its user, or for a token of an app installation
 * the bot account of the app, such as `my-app[bot]`. Undefined when the token
 * has no user and GitHub names no bot account for it. Asked once per client.
 */
export async function authenticatedLogin(octokit: Octokit): Promise<string | undefined> {
  const cached = logins.get(octokit);
  if (cached) return cached;

  const pending = requestLogin(octokit);
  logins.set(octokit, pending);
  try {
    return await pending;
  } catch (error) {
    logins.delete(octokit);
    throw error;
  }
}

/** Keep a login already read from GitHub, so that it is not asked for again. */
export function rememberLogin(octokit: Octokit, login: string): void {
  logins.set(octokit, Promise.resolve(login));
}

async function requestLogin(octokit: Octokit): Promise<string | undefined> {
  try {
    const { data } = await octokit.users.getAuthenticated();
    return data.login;
  } catch (error) {
    if (!isUserlessTokenRefusal(error)) throw error;
  }
  const { data, failures } = await graphqlRequest<ViewerData>(
    octokit,
    'query { viewer { login databaseId } }',
  );
  const login = failures.length === 0 ? data?.viewer.login : undefined;
  return login !== undefined && isBotLogin(login) ? login : undefined;
}
