/**
 * The key pair the fake GitHub encrypts secrets with, the same for every
 * repository and environment, and the opening of what it keeps.
 */

import sodium from 'libsodium-wrappers';
import type { FakeSecret } from './fake-github.js';
import { PUBLIC_KEY } from './secret-public-key.js';

const PRIVATE_KEY = 'L605/v1/o+IAqcYm7vWZ5hotBVxIqCiKTn5MS8o5KPg=';

/** The text of a stored secret. */
export async function opened(secret: FakeSecret): Promise<string> {
  await sodium.ready;
  const decoded = (text: string): Uint8Array =>
    sodium.from_base64(text, sodium.base64_variants.ORIGINAL);
  const plain = sodium.crypto_box_seal_open(
    decoded(secret.encrypted_value),
    decoded(PUBLIC_KEY),
    decoded(PRIVATE_KEY),
  );
  return sodium.to_string(plain);
}
