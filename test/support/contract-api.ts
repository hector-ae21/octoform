/**
 * The library: the record of what TypeDoc documents, without ids, sources or
 * comments, and the comparison of two records.
 */

import type {
  ContractFinding,
  RecordedCall,
  RecordedCodes,
  RecordedExport,
  RecordedMember,
  RecordedParameter,
  RecordedSignature,
} from './types.js';

/** The parts of a TypeDoc reflection or type that a signature is made of. */
interface Node {
  [key: string]: unknown;
  name?: string;
  kind?: number;
  type?: unknown;
  flags?: Record<string, boolean>;
  children?: Node[];
  signatures?: Node[];
  indexSignatures?: Node[];
  parameters?: Node[];
  typeParameters?: Node[];
}

const KINDS: Record<number, RecordedExport['kind']> = {
  32: 'variable',
  64: 'function',
  128: 'class',
  256: 'interface',
  2097152: 'type',
};

/**
 * The record of `api.json`, sorted by name. A union that holds a whole list of
 * codes is written as the name of its type, so that a new code changes no
 * signature.
 */
export function recordApi(reference: unknown, codes: RecordedCodes): RecordedExport[] {
  const lists: Array<[string, string[]]> = Object.entries(codes).map(([list, held]) => [
    `${list[0]}${list.slice(1, list.indexOf('_')).toLowerCase()}Code`,
    held.map((code) => JSON.stringify(code)),
  ]);

  function text(type: unknown): string {
    const node = type as Node | undefined;
    if (!node) return 'unknown';
    const many = (items: unknown): string[] => (items as unknown[]).map(text);
    switch (node.type as string) {
      case 'intrinsic':
        return node.name as string;
      case 'literal':
        return JSON.stringify(node.value);
      case 'reference': {
        const args = node.typeArguments ? `<${many(node.typeArguments).join(', ')}>` : '';
        return `${node.name}${args}`;
      }
      case 'union':
        return union(many(node.types));
      case 'intersection':
        return many(node.types).map(wrapped).join(' & ');
      case 'array':
        return `${wrapped(text(node.elementType))}[]`;
      case 'tuple':
        return `[${many(node.elements ?? []).join(', ')}]`;
      case 'namedTupleMember':
        return `${node.name}${node.isOptional ? '?' : ''}: ${text(node.element)}`;
      case 'optional':
        return `${text(node.elementType)}?`;
      case 'rest':
        return `...${text(node.elementType)}`;
      case 'typeOperator':
        return `${node.operator as string} ${wrapped(text(node.target))}`;
      case 'query':
        return `typeof ${text(node.queryType)}`;
      case 'indexedAccess':
        return `${wrapped(text(node.objectType))}[${text(node.indexType)}]`;
      case 'predicate':
        return `${node.asserts ? 'asserts ' : ''}${node.name}${
          node.targetType ? ` is ${text(node.targetType)}` : ''
        }`;
      case 'templateLiteral':
        return `\`${node.head as string}${(node.tail as Array<[unknown, string]>)
          .map(([part, after]) => `\${${text(part)}}${after}`)
          .join('')}\``;
      case 'reflection':
        return inline(node.declaration as Node);
      default:
        throw new Error(`api.json holds a type the record does not read: ${String(node.type)}`);
    }
  }

  function union(parts: string[]): string {
    let held = [...new Set(parts)];
    for (const [name, list] of [...lists].sort((a, b) => b[1].length - a[1].length)) {
      if (list.length > 0 && list.every((code) => held.includes(code))) {
        held = [...held.filter((part) => !list.includes(part)), name];
      }
    }
    return held.map(wrapped).sort().join(' | ');
  }

  function wrapped(part: string): string {
    return / => | \| | & /.test(part) && !/^[{[(]/.test(part) ? `(${part})` : part;
  }

  function inline(declaration: Node): string {
    const written = (call: RecordedCall): string =>
      `(${call.parameters
        .map((parameter) => `${parameter.name}${parameter.optional ? '?' : ''}: ${parameter.type}`)
        .join(', ')}) => ${call.returns}`;
    const members = [
      ...(declaration.indexSignatures ?? []).map(index),
      ...membersOf(declaration).map(
        (member) =>
          `${member.name}${member.optional ? '?' : ''}: ${
            member.type ?? (member.calls ?? []).map(written).join(' & ')
          }`,
      ),
    ];
    const calls = (declaration.signatures ?? []).map(call).map(written);
    if (members.length === 0 && calls.length === 1) return calls[0]!;
    return `{ ${[...calls, ...members].join('; ')} }`;
  }

  function index(signature: Node): string {
    const [key] = signature.parameters ?? [];
    return `[${key?.name}: ${text(key?.type)}]: ${text(signature.type)}`;
  }

  function generics(node: Node): { typeParameters?: string[] } {
    const declared = node.typeParameters;
    if (!declared) return {};
    return {
      typeParameters: declared.map(
        (parameter) =>
          `${parameter.name}${parameter.type ? ` extends ${text(parameter.type)}` : ''}${
            parameter.default ? ` = ${text(parameter.default)}` : ''
          }`,
      ),
    };
  }

  function parameter(node: Node): RecordedParameter {
    const rest = node.flags?.isRest === true;
    return {
      name: `${rest ? '...' : ''}${node.name}`,
      type: text(node.type),
      optional: rest || node.flags?.isOptional === true || node.defaultValue !== undefined,
    };
  }

  function call(signature: Node): RecordedCall {
    return {
      ...generics(signature),
      parameters: (signature.parameters ?? []).map(parameter),
      returns: text(signature.type),
    };
  }

  function membersOf(declaration: Node): RecordedMember[] {
    return (declaration.children ?? [])
      .filter((child) => !child.flags?.isExternal)
      .map((child) => ({
        name: `${child.flags?.isStatic ? 'static ' : ''}${child.name}`,
        optional: child.flags?.isOptional === true,
        ...(child.signatures
          ? { calls: child.signatures.map(call) }
          : { type: text(child.type ?? (child.getSignature as Node | undefined)?.type) }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }

  function signatureOf(declaration: Node, kind: RecordedExport['kind']): RecordedSignature {
    if (kind === 'function') return { calls: (declaration.signatures ?? []).map(call) };
    const type = declaration.type as Node | undefined;
    const shape = type?.type === 'reflection' ? (type.declaration as Node) : declaration;
    const parents = [
      ...((declaration.extendedTypes as unknown[] | undefined) ?? []),
      ...((declaration.implementedTypes as unknown[] | undefined) ?? []),
    ].map(text);
    const structured =
      kind === 'class' || kind === 'interface' || shape.children || shape.signatures;
    if (!structured && !shape.indexSignatures) {
      return { ...generics(declaration), type: text(type) };
    }
    const members = membersOf(shape);
    return {
      ...generics(declaration),
      ...(shape.indexSignatures ? { type: shape.indexSignatures.map(index).join('; ') } : {}),
      ...(parents.length > 0 ? { extends: parents.sort() } : {}),
      members:
        declaration.name! in codes
          ? members.map((member) => ({ ...member, type: 'string' }))
          : members,
      ...(shape.signatures ? { calls: shape.signatures.map(call) } : {}),
    };
  }

  return ((reference as Node).children ?? [])
    .map((declaration) => {
      const kind = KINDS[declaration.kind!];
      if (!kind) throw new Error(`api.json: ${declaration.name} is of an unread kind`);
      return { name: declaration.name!, kind, signature: signatureOf(declaration, kind) };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** Why a caller of the recorded signature could not call the current one. */
function callProblems(before: RecordedCall, after: RecordedCall): Array<[string, string]> {
  const found: Array<[string, string]> = [];
  const names = after.parameters.map(({ name }) => name);
  for (const [position, held] of before.parameters.entries()) {
    const now = after.parameters[position];
    const moved = names.indexOf(held.name);
    if (moved >= 0 && moved !== position) {
      found.push([`(${held.name})`, `the parameter "${held.name}" is reordered`]);
    } else if (!now) {
      found.push([`(${held.name})`, `the parameter "${held.name}" is removed`]);
    } else if (now.type !== held.type) {
      found.push([`(${held.name})`, `the parameter "${held.name}" is retyped`]);
    } else if (held.optional && !now.optional) {
      found.push([`(${held.name})`, `the parameter "${held.name}" is now required`]);
    }
  }
  for (const added of after.parameters.slice(before.parameters.length)) {
    if (!added.optional && !before.parameters.some(({ name }) => name === added.name)) {
      found.push([`(${added.name})`, `the required parameter "${added.name}" is added`]);
    }
  }
  if (after.returns !== before.returns) found.push([':returns', 'the return type is changed']);
  if (!keepsGenerics(before.typeParameters, after.typeParameters)) {
    found.push(['<>', 'the type parameters are changed']);
  }
  return found;
}

/** Type parameters stay as they are, and a new one has a default. */
function keepsGenerics(before: string[] = [], after: string[] = []): boolean {
  return (
    before.every((held, position) => after[position] === held) &&
    after.slice(before.length).every((added) => added.includes(' = '))
  );
}

function compareCalls(
  place: string,
  before: RecordedCall[] = [],
  after: RecordedCall[] = [],
): ContractFinding[] {
  return before.flatMap((held) => {
    if (after.length === 0) return [{ path: place, message: 'can no longer be called' }];
    return after
      .map((now) => callProblems(held, now))
      .reduce((best, problems) => (problems.length < best.length ? problems : best))
      .map(([part, message]) => ({ path: `${place}${part}`, message }));
  });
}

export function compareApi(
  recorded: RecordedExport[],
  current: RecordedExport[],
): ContractFinding[] {
  return recorded.flatMap((before) => {
    const place = `api.json#${before.name}`;
    const after = current.find(({ name }) => name === before.name);
    if (!after) return [{ path: place, message: 'the export is removed' }];
    if (after.kind !== before.kind) {
      return [{ path: place, message: `is a ${after.kind} and was a ${before.kind}` }];
    }
    const held = before.signature;
    const now = after.signature;
    const found = compareCalls(place, held.calls, now.calls);
    if (held.type !== now.type) found.push({ path: place, message: 'the type is changed' });
    if (!keepsGenerics(held.typeParameters, now.typeParameters)) {
      found.push({ path: `${place}<>`, message: 'the type parameters are changed' });
    }
    for (const parent of held.extends ?? []) {
      if (!now.extends?.includes(parent)) {
        found.push({ path: place, message: `no longer extends ${parent}` });
      }
    }
    for (const member of held.members ?? []) {
      const path = `${place}.${member.name}`;
      const kept = now.members?.find(({ name }) => name === member.name);
      if (!kept) {
        found.push({ path, message: 'the member is removed' });
        continue;
      }
      if (kept.type !== member.type) found.push({ path, message: 'the member is retyped' });
      if (kept.optional !== member.optional) {
        found.push({
          path,
          message: `the member is now ${kept.optional ? 'optional' : 'required'}`,
        });
      }
      found.push(...compareCalls(path, member.calls, kept.calls));
    }
    if (before.kind === 'interface' || before.kind === 'type') {
      for (const member of now.members ?? []) {
        if (member.optional || held.members?.some(({ name }) => name === member.name)) continue;
        if (!held.members) continue;
        found.push({ path: `${place}.${member.name}`, message: 'a required member is added' });
      }
    }
    return found;
  });
}
