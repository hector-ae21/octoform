/**
 * A stand-in for `api.github.com` that one run of octoform plans and applies a
 * secret against. It is an HTTPS proxy that answers itself and forwards nothing,
 * so it works with a program whose API address cannot be set. It needs only
 * Node.js, to run inside the container image too.
 */

import { spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The secret value the run has to deliver sealed. */
export const SECRET = 'verification-secret-value';

const HOST = 'api.github.com';

const policy = `version: 1
owner: acme
repos:
  app:
    actions:
      secrets:
        DEPLOY_KEY: { from_env: OCTOFORM_SECRET_VERIFY }
`;

/**
 * Runs `octoform apply --yes` against the fake, with a policy that declares one
 * missing secret.
 *
 * @param command - The program and its first arguments.
 * @param publicKey - The key the fake gives for the repository, in base64.
 * @param env - The whole environment of the run, besides what reaches the fake.
 * @returns The exit status, the output, and `encrypted_value` as it was written.
 */
export async function applySecret(command, publicKey, env) {
  const workspace = await mkdtemp(join(tmpdir(), 'octoform-fake-github-'));
  let sealed;
  const unknown = [];
  const answer = secureServer();
  const proxy = createServer();
  const sockets = new Set();
  try {
    answer.server.on('request', (request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        const path = new URL(request.url, `https://${HOST}`).pathname;
        const [status, data] = route(`${request.method} ${path}`, publicKey);
        if (request.method === 'PUT' && status === 201) sealed = JSON.parse(body).encrypted_value;
        if (data === undefined) unknown.push(`${request.method} ${path}`);
        response.writeHead(status, {
          'content-type': 'application/json',
          'x-oauth-scopes': 'repo, admin:org',
        });
        response.end(JSON.stringify(data ?? { message: 'Not Found' }));
      });
    });
    proxy.on('connect', (request, socket, head) => {
      sockets.add(socket);
      socket.on('error', () => {});
      if (request.url !== `${HOST}:443`) return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      socket.unshift(head);
      answer.server.emit('connection', socket);
    });
    await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));

    const authority = join(workspace, 'authority.pem');
    await writeFile(authority, answer.certificate);
    await writeFile(join(workspace, 'octoform.yml'), policy);
    const [program, ...first] = command;
    const child = spawn(program, [...first, 'apply', '--yes'], {
      cwd: workspace,
      env: {
        ...env,
        GITHUB_TOKEN: 'not-a-real-token',
        OCTOFORM_SECRET_VERIFY: SECRET,
        NODE_USE_ENV_PROXY: '1',
        HTTPS_PROXY: 'http://127.0.0.1:' + proxy.address().port,
        NODE_EXTRA_CA_CERTS: authority,
      },
      timeout: 60_000,
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    const status = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', resolve);
    });
    return { status, output, sealed, unknown };
  } finally {
    for (const socket of sockets) socket.destroy();
    proxy.close();
    await rm(workspace, { recursive: true, force: true });
  }
}

function route(request, publicKey) {
  const repository = {
    name: 'app',
    full_name: 'acme/app',
    owner: { login: 'acme', type: 'User' },
    private: false,
    visibility: 'public',
    default_branch: 'main',
    archived: false,
    fork: false,
    permissions: { admin: true },
  };
  const routes = {
    'GET /user': [200, { login: 'acme', type: 'User' }],
    'GET /users/acme': [200, { login: 'acme', type: 'User' }],
    'GET /user/repos': [200, [repository]],
    'GET /users/acme/repos': [200, [repository]],
    'GET /repos/acme/app': [200, repository],
    'GET /repos/acme/app/actions/secrets': [200, { total_count: 0, secrets: [] }],
    'GET /repos/acme/app/actions/secrets/public-key': [200, { key: publicKey, key_id: '1' }],
    'PUT /repos/acme/app/actions/secrets/DEPLOY_KEY': [201, {}],
  };
  return routes[request] ?? [404];
}

/** An HTTPS server for the host, with a certificate made for this run only. */
function secureServer() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const algorithm = der(0x30, oid('2a8648ce3d040302'));
  const name = der(0x30, der(0x31, der(0x30, oid('550403'), der(0x0c, Buffer.from(HOST)))));
  const time = (offset) => {
    const at = new Date(Date.now() + offset).toISOString().replace(/[-:T]|\.\d+/g, '');
    return der(0x18, Buffer.from(at));
  };
  const extension = (id, value) => der(0x30, oid(id), der(0x04, value));
  const serial = randomBytes(8);
  serial[0] = 1;
  const body = der(
    0x30,
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, serial),
    algorithm,
    name,
    der(0x30, time(-3_600_000), time(3_600_000)),
    name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(
      0xa3,
      der(
        0x30,
        extension('551d13', der(0x30, der(0x01, Buffer.from([0xff])))),
        extension('551d11', der(0x30, der(0x82, Buffer.from(HOST)))),
      ),
    ),
  );
  const signature = sign('sha256', body, privateKey);
  const signed = der(0x30, body, algorithm, der(0x03, Buffer.from([0]), signature));
  const lines = signed.toString('base64').match(/.{1,64}/g);
  const certificate = `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`;
  const key = privateKey.export({ type: 'pkcs8', format: 'pem' });
  return { certificate, server: createSecureServer({ key, cert: certificate }) };
}

function der(tag, ...parts) {
  const content = Buffer.concat(parts);
  const size = content.length;
  const length = size < 128 ? [size] : size < 256 ? [0x81, size] : [0x82, size >> 8, size & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), content]);
}

function oid(hex) {
  return der(0x06, Buffer.from(hex, 'hex'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [publicKey, ...command] = process.argv.slice(2);
  console.log(JSON.stringify(await applySecret(command, publicKey, process.env)));
}
