/** The REST API version that is sent, and that it is the audited one. */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { REST_API_VERSION, createClient } from '../src/transports/rest.js';

test('the version sent is the version of the audited API register', () => {
  const register = JSON.parse(readFileSync('reference/github-api-surface.json', 'utf8')) as {
    generatedFrom: { rest: { apiVersion: string } };
  };
  assert.equal(REST_API_VERSION, register.generatedFrom.rest.apiVersion);
});

test('every REST request carries the version and a GraphQL one does not', async (context) => {
  const sent: Array<[string, string | undefined]> = [];
  context.mock.method(globalThis, 'fetch', async (input: unknown, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string>;
    sent.push([new URL(String(input)).pathname, headers['x-github-api-version']]);
    return new Response('{"data":{}}', { headers: { 'content-type': 'application/json' } });
  });
  const octokit = createClient('token');

  await octokit.request('GET /user');
  await octokit.users.getAuthenticated();
  await octokit.request('PUT /repos/{owner}/{repo}/topics', { owner: 'a', repo: 'b', names: [] });
  await octokit.graphql('query { viewer { login } }');

  assert.deepEqual(sent, [
    ['/user', REST_API_VERSION],
    ['/user', REST_API_VERSION],
    ['/repos/a/b/topics', REST_API_VERSION],
    ['/graphql', undefined],
  ]);
});
