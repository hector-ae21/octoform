/** Types describing the authored configuration shape declared in `config/shape.ts`. */

/** How a field combines when one layer is folded onto the layer beneath it. */
export type MergeSemantics =
  /** The more specific layer's value wins outright. */
  | 'scalar'
  /** Keys combine; a key present in both layers has its value merged. */
  | 'merge-by-key'
  /** The more specific layer's collection replaces the inherited one whole. */
  | 'replace'
  /** Entries from both layers, in order, with duplicates removed. */
  | 'union'
  /** Entries from both layers, most specific first, where order decides. */
  | 'ordered-append'
  /** Belongs to the file that declares it and is never inherited. */
  | 'not-layered';

/** What kind of value a field holds. */
export type ValueShape =
  /**
   * A single value. `values`, when present, is the closed set it may take —
   * the loader rejects anything else by name, rather than letting GitHub
   * refuse the whole request later for a value that was knowably wrong.
   */
  | {
      readonly kind: 'scalar';
      readonly values?: readonly string[];
      /**
       * The only type of value accepted. One without it is a closed set, or is
       * checked where its TSDoc says.
       */
      readonly type?: 'boolean' | 'integer' | 'string';
      /** The smallest integer accepted. */
      readonly minimum?: number;
      /** The largest integer accepted. */
      readonly maximum?: number;
      /**
       * How a name has to be written, when it has one form. A `segment` is one
       * segment of the path of a request and a `file-path` several, so neither
       * takes `.` or `..`; the parts of `owner/name` do not either.
       */
      readonly form?: 'owner/name' | 'segment' | 'file-path';
    }
  /** One of the closed set of `values`, or an object of the given shape. */
  | {
      readonly kind: 'value-or-object';
      readonly values: readonly string[];
      readonly of: () => ObjectShape;
    }
  /** Taken as written, unless `problem` says what is wrong with it. */
  | { readonly kind: 'any'; readonly problem?: (value: unknown) => string | undefined }
  /** A list of single values, all of one type. */
  | {
      readonly kind: 'scalar-list';
      readonly type: 'integer' | 'string';
      /** The closed set each item may take. */
      readonly values?: readonly string[];
      /** The smallest integer accepted. */
      readonly minimum?: number;
      /** Whether each item is one segment of the path of a request. */
      readonly form?: 'segment';
    }
  | { readonly kind: 'object'; readonly of: () => ObjectShape }
  | { readonly kind: 'object-list'; readonly of: () => ObjectShape }
  /**
   * `foldsCase` marks a map keyed by names GitHub treats without case, where
   * two spellings of a key are the same entry.
   */
  | {
      readonly kind: 'map';
      readonly of: () => ValueShape;
      readonly foldsCase?: true;
      /** Whether each key is one segment of the path of a request. */
      readonly names?: 'segment';
      /** Whether what the map holds is data to compare against, `null` included. */
      readonly literal?: true;
      /** What is wrong with one entry, phrased to follow its path, when something is. */
      readonly entryProblem?: (name: string, value: unknown) => string | undefined;
    };

/** One declared field of one object. */
export interface Field {
  readonly shape: ValueShape;
  readonly merge: MergeSemantics;
}

/** A named object with a closed set of keys. */
export interface ObjectShape {
  readonly name: string;
  readonly fields: Readonly<Record<string, Field>>;
  /**
   * What is wrong with a written object before its fields are looked at, for one
   * whose errors must not repeat what was written.
   */
  readonly guard?: (value: unknown) => string | undefined;
  /** What is wrong with the object as a whole, phrased to follow its path. */
  readonly problem?: (value: Readonly<Record<string, unknown>>) => string | undefined;
}

/** One published statement of how a field combines across layers. */
export interface SemanticsEntry {
  /** The named object the field belongs to, such as `PolicySet`. */
  shape: string;
  field: string;
  merge: MergeSemantics;
}

/** One layer that wrote a key, with what it wrote there. */
export interface WrittenValue {
  /** The layer as the file names it, such as `types.library`. */
  readonly layer: string;
  /** Absolute path of the file. */
  readonly file: string;
  readonly value: unknown;
}

/** Who contributed to each key of the mappings a traced load builds. */
export type MergeTrace = WeakMap<object, ReadonlyMap<string, readonly WrittenValue[]>>;

/** One leaf of a tree of mappings. */
export interface Leaf {
  /** The keys that lead to it, joined with dots. */
  path: string;
  /** The mapping that holds it, and under which key. */
  mapping: object;
  key: string;
  value: unknown;
}
