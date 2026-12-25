import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

/** GitHub refuses an issue body over 65,536 characters. This leaves a margin below it. */
const MAX_BODY = 60_000;

const { values, positionals } = parseArgs({
  options: {
    'run-url': { type: 'string', default: '' },
    artifact: { type: 'string', default: '' },
  },
  allowPositionals: true,
  strict: true,
});

const report = readReport(positionals[0] ?? '');
const heading = [
  'The scheduled read-only contract audit requires maintainer review.',
  '',
  `[Inspect the workflow run](${values['run-url']}).`,
  '',
];
const whole = [...heading, ...report].join('\n');

process.stdout.write(whole.length <= MAX_BODY ? whole : cut());

/** The report's lines, or a sentence in their place when there is no report. */
function readReport(path) {
  try {
    return readFileSync(path, 'utf8').split('\n');
  } catch {
    return [
      'The audit did not produce a report. Inspect the workflow logs for the underlying failure.',
    ];
  }
}

/**
 * The body with as many whole lines of the report as fit, saying that it is cut
 * and where the whole report is.
 */
function cut() {
  const where = `the \`${values.artifact}\` artifact of [the workflow run](${values['run-url']})`;
  const notice = [
    `**This report is cut to fit in an issue.** The complete list is in ${where}.`,
    '',
  ];
  const closing = (left) => ['', `_${left} more lines are in ${where}._`, ''];
  const lines = [...heading, ...notice];
  let length = lines.join('\n').length + closing(report.length).join('\n').length + 1;
  let kept = 0;
  while (kept < report.length && length + report[kept].length + 1 <= MAX_BODY) {
    length += report[kept].length + 1;
    kept += 1;
  }
  return [...lines, ...report.slice(0, kept), ...closing(report.length - kept)].join('\n');
}
