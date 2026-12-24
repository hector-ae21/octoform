/** Public key lines that are well formed and belong to nobody. */

const field = (bytes: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return Buffer.concat([length, bytes]);
};

/** One line of a public key of `type`, made different by `seed`. */
export function publicKeyLine(type: string, seed: number): string {
  const material = Buffer.concat([field(Buffer.from(type)), field(Buffer.alloc(32, seed))]);
  return `${type} ${material.toString('base64')}`;
}
