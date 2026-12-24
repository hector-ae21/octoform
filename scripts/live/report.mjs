const OTHER = '[other repository]';

/**
 * The Markdown report of a run. It names no repository but the test one, and
 * the token is removed from any message that echoes it.
 */
export function renderReport(run, { date, version, token }) {
  const { context, phases, left, differences, comparisonError, repositories } = run;
  const others = repositories.filter((name) => name.toLowerCase() !== context.repo.toLowerCase());
  const elsewhere = new Set(
    differences
      .filter(([area, name]) => area === 'repositories' && others.includes(name))
      .map(([, name]) => name),
  );
  const here = differences.filter(
    ([area, name]) => !(area === 'repositories' && elsewhere.has(name)),
  );

  const lines = [
    '# octoform live test',
    '',
    `- Date: ${date}`,
    `- octoform: ${version}`,
    `- Organization plan: ${context.plan}`,
    `- Repository: ${context.repo} (${context.private ? 'private' : 'public'})`,
    `- Other repositories watched: ${others.length}`,
    `- Result: ${run.exitCode === 0 ? 'passed' : 'failed'}`,
    '',
    '## Phases',
    '',
  ];
  for (const phase of phases) {
    const state = phase.skipped
      ? `skipped, ${phase.skipped}`
      : `${phase.error ? 'failed' : 'passed'} in ${(phase.duration / 1000).toFixed(1)} s`;
    lines.push(`### ${phase.id}: ${state}`, '');
    if (phase.error) lines.push(`Error: ${inline(phase.error)}`, '');
    for (const step of phase.steps) {
      lines.push(
        `- ${step.name}: ${step.changes.length} change(s), ${step.blocked.length} blocked`,
      );
      for (const change of step.changes) {
        lines.push(`  - ${describeChange(change)}`);
      }
      for (const change of step.blocked) {
        lines.push(`  - blocked ${change.key}: ${inline(change.blocked ?? '')}`);
      }
      if (step.settledLate) {
        const { keys, plans } = step.settledLate;
        lines.push(`  - GitHub took ${plans} more reading(s) to show: ${keys.join(', ')}`);
      }
      if (step.uncompared?.length) lines.push(`  - not compared: ${step.uncompared.join(', ')}`);
    }
    lines.push('');
  }

  lines.push('## Cleanup', '');
  if (left.length === 0) lines.push('Everything recorded as written was removed or restored.');
  else lines.push('Left behind:', '', ...left.map((line) => `- ${inline(line)}`));

  lines.push('', '## Differences with the first reading', '');
  if (comparisonError) lines.push(`Not compared: ${inline(comparisonError)}`);
  else if (differences.length === 0) lines.push('None.');
  else {
    lines.push(...here.map((path) => `- ${path.join('/')}`));
    if (elsewhere.size > 0) lines.push(`- ${elsewhere.size} other repositories differ`);
  }
  lines.push('');
  return scrub(lines.join('\n'), others, token);
}

/** A change as `key: from -> to`, with both values as JSON. */
export function describeChange({ key, from, to }) {
  return `${key}: ${value(from)} -> ${value(to)}`;
}

function inline(text) {
  return String(text).replace(/\s+/g, ' ');
}

function value(held) {
  return inline(JSON.stringify(held ?? null));
}

/** Replace the token, and any other repository name standing as a word. */
function scrub(text, others, token) {
  let clean = token ? text.replaceAll(token, '[token]') : text;
  for (const name of [...others].sort((a, b) => b.length - a.length)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`(?<![\\w.-])${escaped}(?![\\w-]|\\.\\w)`, 'gi'), OTHER);
  }
  return clean;
}
