/** A secret held so that printing or serializing it shows a placeholder. */

/** What stands for a secret wherever it would be shown. */
export const PLACEHOLDER = '[secret]';

/** The text of one secret, which only {@link SecretValue.reveal} gives out. */
export class SecretValue {
  readonly #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  /** The text itself, for the encryption that sends it. */
  reveal(): string {
    return this.#text;
  }

  toString(): string {
    return PLACEHOLDER;
  }

  toJSON(): string {
    return PLACEHOLDER;
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return PLACEHOLDER;
  }
}
