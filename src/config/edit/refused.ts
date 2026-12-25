/** How the editor stops from anywhere inside one edit. */

import type { EditRefusal, RefusalReason } from '../../types/index.js';

/** Thrown inside the editor and turned into the refusal it returns. */
export class Refused extends Error {
  readonly refusal: EditRefusal;

  constructor(reason: RefusalReason, detail: string, line?: number) {
    super(detail);
    this.refusal = { reason, detail, ...(line === undefined ? {} : { line }) };
  }
}
