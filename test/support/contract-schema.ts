/**
 * Comparison of two JSON Schema documents, over the keywords the generated
 * schemas use. A keyword outside them is reported, so that a new one cannot
 * pass unread.
 */

import type { ContractFinding, Schema, SchemaBranch, SchemaDirection } from './types.js';

const ANNOTATIONS = ['$id', '$schema', 'description'];
const CONSTRAINTS = [
  '$ref',
  'definitions',
  'type',
  'properties',
  'additionalProperties',
  'items',
  'const',
  'enum',
  'required',
  'anyOf',
  'minimum',
  'maximum',
  'not',
];
/** Lists of codes that grow, so a reader has to expect values it does not know. */
const OPEN = new Set(['ErrorCode', 'BlockedCode', 'WarningCode']);
const NAMED = ['properties', 'definitions'];

/** A copy without the given keywords, keeping properties that bear the same names. */
export function withoutKeywords(schema: unknown, keywords: readonly string[]): unknown {
  if (Array.isArray(schema)) return schema.map((item) => withoutKeywords(item, keywords));
  if (!isObject(schema)) return schema;
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => !keywords.includes(key))
      .map(([key, value]) => [
        key,
        NAMED.includes(key) && isObject(value)
          ? Object.fromEntries(
              Object.entries(value).map(([name, item]) => [name, withoutKeywords(item, keywords)]),
            )
          : withoutKeywords(value, keywords),
      ]),
  );
}

/**
 * For a writer, everything the recorded schema accepts has to be accepted
 * still. For a reader, everything the current schema allows has to be something
 * the recorded one announced, except new properties, new commands and new codes.
 */
export function compareSchemas(
  source: string,
  recorded: Schema,
  current: Schema,
  direction: SchemaDirection,
): ContractFinding[] {
  const writer = direction === 'writer';
  const wideRoot = writer ? current : recorded;
  const narrowRoot = writer ? recorded : current;
  const seen = new Map<Schema, Map<Schema, ContractFinding[] | null>>();

  const finding = (place: string, message: string): ContractFinding => ({
    path: `${source}#${place}`,
    message,
  });

  function branches(node: Schema, root: Schema, place: string, open = false): SchemaBranch[] {
    if (typeof node.$ref === 'string') {
      const name = decodeURIComponent(node.$ref.replace('#/definitions/', ''));
      const target = (root.definitions as Record<string, Schema>)[name];
      if (!target) throw new Error(`${source}: ${node.$ref} names no definition`);
      return branches(target, root, name, OPEN.has(name));
    }
    if (Array.isArray(node.anyOf)) {
      return (node.anyOf as Schema[]).flatMap((item) => branches(item, root, place));
    }
    if (node.not !== undefined) return [];
    const values = 'const' in node ? [node.const] : (node.enum as unknown[] | undefined);
    const declared = node.type === undefined ? undefined : [node.type].flat();
    const kinds = (declared ??
      (values
        ? [...new Set(values.map((value) => (value === null ? 'null' : typeof value)))]
        : [node.properties ? 'object' : 'any'])) as SchemaBranch['kind'][];
    return kinds.map((kind) => ({
      kind,
      node,
      place,
      open,
      values: values?.filter((value) => kinds.length === 1 || typeOf(value) === kind),
      minimum: node.minimum as number | undefined,
      maximum: node.maximum as number | undefined,
    }));
  }

  /** Scalar branches of one kind count as one, whatever the unions that split them. */
  function merged(list: SchemaBranch[]): SchemaBranch[] {
    const scalars = new Map<string, SchemaBranch>();
    const rest: SchemaBranch[] = [];
    for (const branch of list) {
      if (branch.kind === 'object' || branch.kind === 'array') {
        rest.push(branch);
        continue;
      }
      const held = scalars.get(branch.kind);
      scalars.set(
        branch.kind,
        held
          ? {
              ...held,
              open: held.open || branch.open,
              values: held.values && branch.values && [...held.values, ...branch.values],
              minimum: bound(Math.min, held.minimum, branch.minimum),
              maximum: bound(Math.max, held.maximum, branch.maximum),
            }
          : branch,
      );
    }
    return [...scalars.values(), ...rest];
  }

  function accepts(wide: SchemaBranch[], narrow: SchemaBranch[]): ContractFinding[] {
    if (wide.some((branch) => branch.kind === 'any')) return [];
    return narrow.flatMap((branch) => acceptsBranch(wide, branch));
  }

  function acceptsBranch(wide: SchemaBranch[], narrow: SchemaBranch): ContractFinding[] {
    const change = writer ? 'no longer accepted' : 'new to a reader';
    if (narrow.kind === 'any') return [finding(narrow.place, `any value is ${change}`)];
    const commands = commandsOf(narrow);
    if (!writer && commands) {
      const known = wide.flatMap((branch) => commandsOf(branch) ?? []);
      if (commands.every((command) => !known.includes(command))) return [];
    }
    const candidates = wide.filter(
      (branch) =>
        (branch.kind === narrow.kind || (branch.kind === 'number' && narrow.kind === 'integer')) &&
        (writer ||
          !commands ||
          (commandsOf(branch)?.some((command) => commands.includes(command)) ?? true)),
    );
    if (candidates.length === 0) {
      return [finding(narrow.place, `the type "${narrow.kind}" is ${change}`)];
    }
    const results = candidates.map((candidate) => compareBranch(candidate, narrow));
    return results.reduce((best, result) => (result.length < best.length ? result : best));
  }

  function compareBranch(wide: SchemaBranch, narrow: SchemaBranch): ContractFinding[] {
    if (wide.kind === 'object') return compareObjects(wide, narrow);
    if (wide.kind === 'array') {
      return accepts(itemsOf(wide, wideRoot), itemsOf(narrow, narrowRoot));
    }
    const found: ContractFinding[] = [];
    if (wide.values) {
      if (!narrow.values) {
        found.push(
          finding(
            narrow.place,
            writer ? 'is now restricted to a list of values' : 'is no longer restricted to a list',
          ),
        );
      }
      for (const value of narrow.values ?? []) {
        if (wide.values.includes(value) || (!writer && wide.open)) continue;
        found.push(
          finding(
            `${narrow.place}=${JSON.stringify(value)}`,
            `the value ${JSON.stringify(value)} is ${writer ? 'no longer accepted' : 'new to a reader'}`,
          ),
        );
      }
    }
    if (
      (wide.minimum !== undefined && !((narrow.minimum ?? -Infinity) >= wide.minimum)) ||
      (wide.maximum !== undefined && !((narrow.maximum ?? Infinity) <= wide.maximum))
    ) {
      found.push(finding(narrow.place, writer ? 'the range is tighter' : 'the range is wider'));
    }
    return found;
  }

  function itemsOf(branch: SchemaBranch, root: Schema): SchemaBranch[] {
    const items = branch.node.items ?? {};
    if (Array.isArray(items)) throw new Error(`${source}: ${branch.place} is a tuple`);
    return merged(branches(items as Schema, root, `${branch.place}[]`));
  }

  function compareObjects(wide: SchemaBranch, narrow: SchemaBranch): ContractFinding[] {
    const held = seen.get(wide.node) ?? new Map<Schema, ContractFinding[] | null>();
    seen.set(wide.node, held);
    const known = held.get(narrow.node);
    if (known !== undefined) return known ?? [];
    held.set(narrow.node, null);

    const wideProperties = (wide.node.properties ?? {}) as Record<string, Schema>;
    const narrowProperties = (narrow.node.properties ?? {}) as Record<string, Schema>;
    const wideExtra = wide.node.additionalProperties ?? true;
    const narrowExtra = narrow.node.additionalProperties ?? true;
    const sideOf = (schema: unknown, root: Schema, place: string): SchemaBranch[] =>
      merged(branches(schema === true ? {} : (schema as Schema), root, place));
    const found: ContractFinding[] = [];

    for (const [key, property] of Object.entries(narrowProperties)) {
      const place = `${narrow.place}.${key}`;
      const target = wideProperties[key];
      if (target) {
        const sides = [
          sideOf(target, wideRoot, `${wide.place}.${key}`),
          sideOf(property, narrowRoot, place),
        ] as const;
        const command = !writer && key === 'command';
        found.push(
          ...accepts(
            command ? sides[0].map((branch) => ({ ...branch, open: true })) : sides[0],
            sides[1],
          ),
        );
      } else if (typeof wideExtra === 'object') {
        found.push(
          ...accepts(sideOf(wideExtra, wideRoot, place), sideOf(property, narrowRoot, place)),
        );
      } else if (writer && wideExtra === false) {
        found.push(finding(place, 'the key is removed'));
      }
    }

    for (const [key, property] of Object.entries(wideProperties)) {
      if (narrowProperties[key]) continue;
      const place = `${writer ? wide.place : narrow.place}.${key}`;
      if (!writer) found.push(finding(place, 'the property is removed'));
      else if (narrowExtra !== false) {
        found.push(
          ...accepts(sideOf(property, wideRoot, place), sideOf(narrowExtra, narrowRoot, place)),
        );
      }
    }

    const place = `${narrow.place}.*`;
    if (writer && narrowExtra !== false && wideExtra !== true) {
      if (wideExtra === false) {
        found.push(finding(place, 'additional properties are now refused'));
      } else {
        found.push(
          ...accepts(sideOf(wideExtra, wideRoot, place), sideOf(narrowExtra, narrowRoot, place)),
        );
      }
    } else if (!writer && typeof wideExtra === 'object' && narrowExtra !== false) {
      found.push(
        ...accepts(sideOf(wideExtra, wideRoot, place), sideOf(narrowExtra, narrowRoot, place)),
      );
    }

    const required = (narrow.node.required ?? []) as string[];
    for (const key of (wide.node.required ?? []) as string[]) {
      if (required.includes(key) || (!writer && !narrowProperties[key])) continue;
      found.push(
        finding(
          `${narrow.place}.${key}`,
          writer ? 'the key is now required' : 'the required property is now optional',
        ),
      );
    }

    held.set(narrow.node, found);
    return found;
  }

  /** The values of `command`, which tell one document from another. */
  function commandsOf(branch: SchemaBranch): unknown[] | undefined {
    const command = (branch.node.properties as Record<string, Schema> | undefined)?.command;
    if (!command) return undefined;
    return 'const' in command ? [command.const] : (command.enum as unknown[] | undefined);
  }

  const unknown = [...new Set([...unreadKeywords(recorded), ...unreadKeywords(current)])].map(
    (keyword) => finding(keyword, `the comparison does not read the keyword "${keyword}"`),
  );
  const start = (root: Schema): SchemaBranch[] => merged(branches(root, root, '(root)'));
  const wide = start(wideRoot);
  const narrow = start(narrowRoot);
  const found = [...unknown, ...accepts(wide, narrow)];

  if (!writer) {
    const produced = narrow.flatMap((branch) => commandsOf(branch) ?? []);
    for (const branch of wide) {
      for (const command of commandsOf(branch) ?? []) {
        if (produced.includes(command)) continue;
        found.push(
          finding(
            `${branch.place}.command=${JSON.stringify(command)}`,
            `the document of ${JSON.stringify(command)} is removed`,
          ),
        );
      }
    }
  }
  return [...new Map(found.map((item) => [`${item.path} ${item.message}`, item])).values()];
}

/** Every difference between two schemas, whichever way it goes. */
export function schemaDifferences(
  source: string,
  recorded: unknown,
  current: unknown,
  place = '',
): ContractFinding[] {
  if (JSON.stringify(recorded) === JSON.stringify(current)) return [];
  if (!isObject(recorded) || !isObject(current)) {
    return [{ path: `${source}#${place}`, message: 'changed without a new schema version' }];
  }
  return [...new Set([...Object.keys(recorded), ...Object.keys(current)])].flatMap((key) =>
    schemaDifferences(source, recorded[key], current[key], place ? `${place}.${key}` : key),
  );
}

function unreadKeywords(schema: unknown): string[] {
  if (Array.isArray(schema)) return schema.flatMap(unreadKeywords);
  if (!isObject(schema)) return [];
  return Object.entries(schema).flatMap(([key, value]) => {
    if (ANNOTATIONS.includes(key)) return [];
    if (!CONSTRAINTS.includes(key)) return [key];
    if (key === 'const' || key === 'enum' || key === 'required') return [];
    if (NAMED.includes(key)) return Object.values(value as object).flatMap(unreadKeywords);
    return unreadKeywords(value);
  });
}

function isObject(value: unknown): value is Schema {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typeOf(value: unknown): string {
  return value === null ? 'null' : typeof value;
}

function bound(
  pick: (...values: number[]) => number,
  left: number | undefined,
  right: number | undefined,
): number | undefined {
  return left === undefined || right === undefined ? undefined : pick(left, right);
}
