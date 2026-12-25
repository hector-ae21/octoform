/**
 * The command line and the codes: what of them a script depends on, and the
 * comparison of two records of it. `cli.json` lists what a command demands only
 * in its usage line.
 */

import type { CliContract } from '../../src/types/cli.js';
import type {
  ContractFinding,
  RecordedCli,
  RecordedCodes,
  RecordedCommand,
  RecordedOption,
} from './types.js';

/** The record of `cli.json`. */
export function recordCli(cli: CliContract): RecordedCli {
  return {
    executable: cli.executable,
    commands: cli.commands.map((command) => ({
      path: command.path.join(' '),
      mode: command.mode,
      options: command.options,
      required: requiredBy(command.usage, command.path.length),
      requires: command.requires ?? {},
      forms: command.forms ?? {},
      choices: Object.fromEntries(
        Object.entries(command.choices ?? {}).map(([option, choice]) => [
          option,
          { ...choice, values: [...choice.values] },
        ]),
      ),
      classicScopes: command.classicScopes,
      mutationClassicScopes: command.mutationClassicScopes ?? [],
    })),
    options: cli.options.map((option) => {
      const names = option.syntax.match(/--?[a-zA-Z][\w-]*/g) ?? [];
      const value = /<([^>]*)>/.exec(option.syntax)?.[1];
      const values = option.values ?? (value?.includes('|') ? value.split('|') : undefined);
      return {
        id: option.id,
        names,
        takesValue: value !== undefined,
        ...(values === undefined ? {} : { values: [...values] }),
        ...(option.default === undefined ? {} : { default: option.default }),
      };
    }),
    credentials: cli.credentials.flatMap((credential) => credential.names),
    exitCodes: cli.exitCodes,
  };
}

/** What has to be typed in every form of a usage line, past the command itself. */
function requiredBy(usage: string, words: number): string[] {
  const forms = usage.split(/ \| (?=octoform )/).map((form) => {
    let text = form
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .slice(words + 1)
      .join(' ');
    while (/\[[^[\]]*\]/.test(text)) text = text.replace(/\[[^[\]]*\](\.\.\.)?/g, '');
    const items = text.matchAll(
      /<[^<> ]*> \| --[\w-]+ <[^<> ]*>|(--[\w-]+|(?<!--[\w-]+ )<[^<> ]*>)/g,
    );
    return [...items].flatMap((item) => (item[1] === undefined ? [] : [item[1]]));
  });
  const [first = [], ...others] = forms;
  return first.filter((item) => others.every((form) => form.includes(item)));
}

export function compareCli(recorded: RecordedCli, current: RecordedCli): ContractFinding[] {
  const found: ContractFinding[] = [];
  const report = (place: string, message: string): void => {
    found.push({ path: `cli.json#${place}`, message });
  };
  const gone = (
    place: string,
    what: string,
    before: readonly string[],
    after: readonly string[],
  ): void => {
    for (const item of before) {
      if (!after.includes(item)) report(`${place}.${item}`, `the ${what} "${item}" is removed`);
    }
  };
  const added = (
    place: string,
    what: string,
    before: readonly string[],
    after: readonly string[],
  ): void => {
    for (const item of after) {
      if (!before.includes(item)) report(`${place}.${item}`, `now asks for the ${what} "${item}"`);
    }
  };

  if (current.executable !== recorded.executable) report('executable', 'the executable is renamed');

  for (const before of recorded.commands) {
    const place = `commands.${before.path}`;
    const after: RecordedCommand | undefined = current.commands.find(
      ({ path }) => path === before.path,
    );
    if (!after) {
      report(place, `the command "${before.path}" is removed`);
      continue;
    }
    gone(`${place}.options`, 'option', before.options, after.options);
    for (const [form, options] of Object.entries(before.forms)) {
      const now = after.forms[form];
      if (!now) report(`${place}.forms.${form}`, `the form "${form}" is removed`);
      else gone(`${place}.forms.${form}`, 'option', options, now);
    }
    for (const [option, choice] of Object.entries(before.choices)) {
      const at = `${place}.choices.${option}`;
      const now = after.choices[option];
      if (!now) {
        report(at, `the accepted values of "${option}" are no longer listed`);
        continue;
      }
      gone(`${at}.values`, 'value', choice.values, now.values);
      if (now.default !== choice.default) {
        report(`${at}.default`, `the default goes from ${choice.default} to ${now.default}`);
      }
    }
    for (const option of Object.keys(after.choices)) {
      if (before.options.includes(option) && !before.choices[option]) {
        report(`${place}.choices.${option}`, `"${option}" is now restricted to a list`);
      }
    }
    added(`${place}.required`, 'argument', before.required, after.required);
    for (const [option, companion] of Object.entries(after.requires)) {
      if (before.options.includes(option) && before.requires[option] !== companion) {
        report(`${place}.requires.${option}`, `"${option}" now needs "${companion}"`);
      }
    }
    added(`${place}.classicScopes`, 'scope', before.classicScopes, after.classicScopes);
    added(
      `${place}.mutationClassicScopes`,
      'scope',
      before.mutationClassicScopes,
      after.mutationClassicScopes,
    );
    if (after.mode !== before.mode && after.mode !== 'read-only') {
      report(`${place}.mode`, `the mode goes from ${before.mode} to ${after.mode}`);
    }
  }

  for (const before of recorded.options) {
    const place = `options.${before.id}`;
    const after: RecordedOption | undefined = current.options.find(({ id }) => id === before.id);
    if (!after) {
      report(place, `the option "${before.id}" is removed`);
      continue;
    }
    gone(`${place}.names`, 'name', before.names, after.names);
    if (after.takesValue !== before.takesValue) {
      report(`${place}.takesValue`, `${after.takesValue ? 'starts' : 'stops'} taking a value`);
    } else if (before.values) {
      if (after.values) gone(`${place}.values`, 'value', before.values, after.values);
      else report(`${place}.values`, 'the accepted values are no longer listed');
    } else if (after.values) {
      report(`${place}.values`, 'the value is now restricted to a list');
    }
    if (after.default !== before.default) {
      report(`${place}.default`, `the default goes from ${before.default} to ${after.default}`);
    }
  }

  gone('credentials', 'variable', recorded.credentials, current.credentials);
  for (const { code, meaning } of recorded.exitCodes) {
    const after = current.exitCodes.find((exit) => exit.code === code);
    if (!after) report(`exitCodes.${code}`, `the exit class ${code} is removed`);
    else if (after.meaning !== meaning) {
      report(`exitCodes.${code}`, `the exit class ${code} has another meaning`);
    }
  }
  return found;
}

export function compareCodes(recorded: RecordedCodes, current: RecordedCodes): ContractFinding[] {
  return Object.entries(recorded).flatMap(([list, codes]) =>
    codes
      .filter((code) => !current[list]?.includes(code))
      .map((code) => ({
        path: `codes#${list}.${code}`,
        message: `the code "${code}" is removed from ${list}`,
      })),
  );
}
