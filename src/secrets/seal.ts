/** Encrypting a secret for GitHub. */

import type { SecretValue } from './value.js';

/**
 * The secret in a sealed box for a public key, as GitHub takes it in
 * `encrypted_value`. The library that does it is loaded on the first call.
 *
 * @param publicKey - The key of the scope, in base64.
 * @returns The box, in base64.
 */
export async function seal(value: SecretValue, publicKey: string): Promise<string> {
  const { default: sodium } = await import('libsodium-wrappers');
  await sodium.ready;
  const { ORIGINAL } = sodium.base64_variants;
  const key = sodium.from_base64(publicKey, ORIGINAL);
  const plain = sodium.from_string(value.reveal());
  try {
    return sodium.to_base64(sodium.crypto_box_seal(plain, key), ORIGINAL);
  } finally {
    plain.fill(0);
  }
}
