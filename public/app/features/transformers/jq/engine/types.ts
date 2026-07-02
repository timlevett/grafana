/**
 * AST and token type definitions for the jq-subset engine.
 *
 * The engine implements a documented subset of https://jqlang.org/ sufficient
 * for reshaping tabular data. It is a pure interpreter over plain JSON values —
 * there is no dynamic code execution.
 */

export enum TokenType {
  Dot = 'Dot',
  LBracket = 'LBracket',
  RBracket = 'RBracket',
  LParen = 'LParen',
  RParen = 'RParen',
  LBrace = 'LBrace',
  RBrace = 'RBrace',
  Pipe = 'Pipe',
  Comma = 'Comma',
  Colon = 'Colon',
  Semicolon = 'Semicolon',
  Question = 'Question',
  Op = 'Op', // arithmetic / comparison / alternative operators
  Ident = 'Ident',
  Number = 'Number',
  String = 'String',
  EOF = 'EOF',
}

export interface StringSegment {
  /** Literal text, or the raw source of an interpolated `\(...)` expression. */
  value: string;
  interpolated: boolean;
}

export interface Token {
  type: TokenType;
  /** Raw text for operators/identifiers/numbers. */
  text: string;
  /** Parsed segments for String tokens (supports `\(expr)` interpolation). */
  segments?: StringSegment[];
  pos: number;
}

export type Node =
  | { kind: 'Identity' }
  | { kind: 'RecurseDown' }
  | { kind: 'Field'; target: Node; name: string; optional: boolean }
  | { kind: 'Index'; target: Node; index: Node; optional: boolean }
  | { kind: 'Slice'; target: Node; from: Node | null; to: Node | null; optional: boolean }
  | { kind: 'Iterate'; target: Node; optional: boolean }
  | { kind: 'Pipe'; left: Node; right: Node }
  | { kind: 'Comma'; left: Node; right: Node }
  | { kind: 'Binary'; op: string; left: Node; right: Node }
  | { kind: 'Alternative'; left: Node; right: Node }
  | { kind: 'Negate'; value: Node }
  | { kind: 'Literal'; value: unknown }
  | { kind: 'StringInterp'; segments: StringSegment[] }
  | { kind: 'ArrayConstruct'; body: Node | null }
  | { kind: 'ObjectConstruct'; entries: ObjectEntry[] }
  | { kind: 'FuncCall'; name: string; args: Node[] };

export interface ObjectEntry {
  /** Key node evaluated against the input, or a literal key string. */
  key: Node;
  value: Node;
}

/** Error thrown for any lex/parse/evaluation failure in the jq engine. */
export class JqError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JqError';
  }
}
