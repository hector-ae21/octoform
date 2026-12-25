/** Reading YAML without repeating any of its text. */

import { LineCounter, isAlias, parseDocument, visit } from 'yaml';
import type { Document, ErrorCode as YamlCode, YAMLError } from 'yaml';

/** What each code of the parser means. Its own messages quote the text, so they are not used. */
const REASONS: Record<YamlCode, string> = {
  ALIAS_PROPS: 'an alias cannot have an anchor or a tag',
  BAD_ALIAS: 'an alias or an anchor is empty or ambiguous',
  BAD_COLLECTION_TYPE: 'a tag does not fit the collection it is on',
  BAD_DIRECTIVE: 'a directive is not one the parser takes',
  BAD_DQ_ESCAPE: 'a double-quoted value has an invalid escape',
  BAD_INDENT: 'the indentation is wrong',
  BAD_PROP_ORDER: 'an anchor or a tag is in the wrong place',
  BAD_SCALAR_START: 'a plain value starts with a reserved character',
  BLOCK_AS_IMPLICIT_KEY: 'a block collection is used where a key on one line belongs',
  BLOCK_IN_FLOW: 'a block collection is inside [] or {}',
  DUPLICATE_KEY: 'a mapping has the same key twice',
  IMPOSSIBLE: 'the parser cannot read this part',
  KEY_OVER_1024_CHARS: 'a key is too long',
  MISSING_CHAR: 'a character is missing, such as a quote, a bracket, a colon or a space',
  MULTILINE_IMPLICIT_KEY: 'a key runs over more than one line',
  MULTIPLE_ANCHORS: 'a value has two anchors',
  MULTIPLE_DOCS: 'the file holds more than one document',
  MULTIPLE_TAGS: 'a value has two tags',
  NON_STRING_KEY: 'a key is not text',
  RESOURCE_EXHAUSTION: 'the file is nested too deeply',
  TAB_AS_INDENT: 'a tab is used to indent',
  TAG_RESOLVE_FAILED: 'a tag cannot be resolved',
  UNEXPECTED_TOKEN: 'something is where it cannot be',
};

/**
 * Where a problem the parser found is, and what it is, to follow the name of a
 * file: ` at line 1, column 2: reason`, or `: reason` with no position.
 */
export function yamlProblem(problem: YAMLError): string {
  const at = problem.linePos?.[0];
  const where = at ? ` at line ${at.line}, column ${at.col}` : '';
  return `${where}: ${REASONS[problem.code]}`;
}

/**
 * Parse one document into data. The parser prints nothing: what it fails on and
 * what it only warns about are returned, described as {@link yamlProblem} does.
 */
export function readYaml(
  raw: string,
): { value: unknown; warnings: string[] } | { problem: string } {
  const lines = new LineCounter();
  let document: Document | undefined;
  try {
    document = parseDocument(raw, { logLevel: 'error', lineCounter: lines });
    const [error] = document.errors;
    if (error) return { problem: yamlProblem(error) };
    const value: unknown = document.toJS();
    return { value, warnings: document.warnings.map(yamlProblem) };
  } catch {
    return { problem: whyNotData(document, lines) };
  }
}

/** The same description for what the parser throws, which has no code. */
function whyNotData(document: Document | undefined, lines: LineCounter): string {
  const anchors = new Set<string>();
  let offset: number | undefined;
  if (document) {
    visit(document, {
      Node: (_key, node) => {
        if (!isAlias(node)) {
          if (node.anchor) anchors.add(node.anchor);
          return undefined;
        }
        if (anchors.has(node.source)) return undefined;
        offset = node.range?.[0];
        return visit.BREAK;
      },
    });
  }
  if (offset === undefined) {
    return ': it cannot be turned into data; check its aliases, merge keys and nesting';
  }
  const at = lines.linePos(offset);
  return ` at line ${at.line}, column ${at.col}: an alias names no anchor set before it`;
}
