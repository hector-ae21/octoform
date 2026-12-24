import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const URL_UNDER_TEST = 'https://example.test/data.json';

test('a download succeeds after a server error and a network error', async () => {
  const download = await loadDownload();
  const fake = fakeFetch([
    new Response('busy', { status: 503 }),
    new TypeError('fetch failed'),
    new Response('data'),
  ]);
  const bytes = await download(URL_UNDER_TEST, { delay: 0, fetch: fake.fetch });
  assert.equal(bytes.toString('utf8'), 'data');
  assert.equal(fake.calls(), 3);
});

test('a download that is not found stops at once', async () => {
  const download = await loadDownload();
  const fake = fakeFetch([new Response('missing', { status: 404 })]);
  await assert.rejects(download(URL_UNDER_TEST, { delay: 0, fetch: fake.fetch }), {
    message: `Could not read ${URL_UNDER_TEST}: HTTP 404 after 1 attempt(s)`,
  });
  assert.equal(fake.calls(), 1);
});

test('a download gives up after its attempts and says how many', async () => {
  const download = await loadDownload();
  const failure = new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
  const fake = fakeFetch([failure, failure, failure]);
  await assert.rejects(download(URL_UNDER_TEST, { attempts: 3, delay: 0, fetch: fake.fetch }), {
    message: `Could not read ${URL_UNDER_TEST}: ECONNRESET after 3 attempt(s)`,
  });
  assert.equal(fake.calls(), 3);
});

async function loadDownload(): Promise<Download> {
  const url = pathToFileURL(resolve(process.cwd(), 'scripts/download.mjs')).href;
  const loaded = (await import(url)) as { download: Download };
  return loaded.download;
}

function fakeFetch(outcomes: (Response | Error)[]) {
  let count = 0;
  return {
    calls: () => count,
    fetch: async (): Promise<Response> => {
      const outcome = outcomes[count];
      count += 1;
      assert.ok(outcome, 'more requests than expected');
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
  };
}

type Download = (
  url: string,
  options: { attempts?: number; delay: number; fetch: () => Promise<Response> },
) => Promise<Buffer>;
