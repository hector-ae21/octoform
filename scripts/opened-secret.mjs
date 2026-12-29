import sodium from 'libsodium-wrappers';

/**
 * A key pair to hand to the fake GitHub, and the opening of what is sealed for it.
 *
 * @returns The public key in base64, and `open`, which gives the text of a sealed box.
 */
export async function secretKeys() {
  await sodium.ready;
  const { ORIGINAL } = sodium.base64_variants;
  const { publicKey, privateKey } = sodium.crypto_box_keypair();
  return {
    publicKey: sodium.to_base64(publicKey, ORIGINAL),
    open: (sealed) =>
      sodium.to_string(
        sodium.crypto_box_seal_open(sodium.from_base64(sealed, ORIGINAL), publicKey, privateKey),
      ),
  };
}
