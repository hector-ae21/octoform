/**
 * One run of the command line: where its text goes, and what it collects for
 * the single document `--format json` writes.
 */

import { noteSingleOwnerForm } from '../cli-notes.js';
import { EXIT_FAILED } from '../cli-exit-codes.js';
import { TEXT_IO, complain } from '../report/io.js';
import { printable } from '../report/format.js';
import { redact } from '../secrets/redaction.js';
import { createClient, rateLimitWarning } from '../transports/rest.js';
import type {
  CliOutput,
  ErrorCode,
  Io,
  OwnerEntry,
  Problem,
  RateLimitStatus,
} from '../types/index.js';
import type { Octokit } from '@octokit/rest';

export class Run {
  private json: boolean;
  private error?: Problem;
  private readonly warnings: Problem[] = [];
  private readonly ownerWarnings = new Map<string, Problem[]>();

  /** One entry per owner, in run order, for a command that works per owner. */
  owners?: Array<OwnerEntry<object>>;
  /** The result of a command without owners. */
  result?: object;

  constructor(
    json: boolean,
    private readonly command: string,
    private readonly version: () => string,
  ) {
    this.json = json;
  }

  get machine(): boolean {
    return this.json;
  }

  /** Where text for people goes: stderr, questions included, when stdout holds the document. */
  get io(): Io {
    return this.json ? { say: (line) => complain(line), asks: process.stderr } : TEXT_IO;
  }

  /** Write no document, for a run that only prints help. */
  textOnly(): void {
    this.json = false;
  }

  /** Record why the run ended. */
  fail(code: ErrorCode, message: string): void {
    this.error = { code, message };
  }

  /** Record a note already printed, about the run or about one owner. */
  warn(warning: Problem | undefined, owner?: string): void {
    if (!warning) return;
    if (owner === undefined) {
      this.warnings.push(warning);
      return;
    }
    const held = this.ownerWarnings.get(owner) ?? [];
    this.ownerWarnings.set(owner, [...held, warning]);
  }

  /** Say so when the request budget is running low. */
  noteRateLimit(budget: RateLimitStatus): void {
    const note = rateLimitWarning(budget);
    if (!note) return;
    complain(`Note: ${note}.`);
    this.warn({ code: 'github.rate-limit', message: `${note}.` });
  }

  /** Note what loading the configuration warned about, and the form in use. */
  configurationLoaded(singleOwnerForm: boolean, warnings: readonly Problem[]): void {
    for (const warning of warnings) {
      complain(`Note: ${printable(warning.message)}`);
      this.warn(warning);
    }
    this.warn(noteSingleOwnerForm(singleOwnerForm));
  }

  /** A client whose rate-limit waits are recorded. */
  client(): Octokit {
    return createClient(undefined, {
      announce: (message) => {
        complain(message);
        this.warn({ code: 'github.rate-limit', message });
      },
    });
  }

  /**
   * Write the document to stdout, when JSON was asked for.
   *
   * @returns The exit code of the process: `status`, or `5` when what was
   *   collected cannot be written as JSON.
   */
  finish(status: number): number {
    if (!this.json) return status;
    try {
      console.log(serialized(this.document(status)));
      return status;
    } catch (error) {
      this.owners = undefined;
      this.result = undefined;
      this.fail('run.unexpected', (error as Error).message);
      console.log(serialized(this.document(EXIT_FAILED)));
      return EXIT_FAILED;
    }
  }

  private document(exitCode: number): CliOutput {
    const listed = new Set(this.owners?.map((entry) => entry.owner));
    const warnings = [
      ...this.warnings,
      ...[...this.ownerWarnings].flatMap(([owner, held]) => (listed.has(owner) ? [] : held)),
    ];
    const owners = this.owners?.map((entry) => {
      const held = this.ownerWarnings.get(entry.owner);
      return held ? { ...entry, warnings: held } : entry;
    });
    return {
      schemaVersion: 2,
      octoformVersion: this.version(),
      command: this.command,
      exitCode,
      ...(warnings.length === 0 ? {} : { warnings }),
      ...(this.error === undefined ? {} : { error: this.error }),
      ...(owners === undefined ? {} : { owners }),
      ...(this.result === undefined ? {} : { result: this.result }),
    } as CliOutput;
  }
}

/**
 * The document as printed, with the secrets removed from each of its strings.
 * The controls JSON leaves as they are, and the separators of lines and
 * paragraphs, are written as `\\u` escapes, which parse to the same value.
 */
function serialized(document: CliOutput): string {
  return JSON.stringify(
    document,
    (_key, value: unknown) => (typeof value === 'string' ? redact(value) : value),
    2,
  ).replace(
    /[\u007f-\u009f\u2028\u2029]/gu,
    (found) => `\\u${found.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
