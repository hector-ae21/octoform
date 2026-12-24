/** The fingerprint of an SSH public key. */

import { createHash } from 'node:crypto';
import { deployKeyParts } from '../config/shape.js';

/** The fingerprint of one line of a public key, as GitHub shows it. */
export function fingerprint(line: string): string {
  const material = deployKeyParts(line)?.material ?? '';
  const digest = createHash('sha256').update(Buffer.from(material, 'base64')).digest('base64');
  return `SHA256:${digest.replace(/=+$/, '')}`;
}
