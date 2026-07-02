import { tokenize } from './lexer';
import { JqError, type Node, type ObjectEntry, type Token, TokenType } from './types';

const COMPARISONS = new Set(['==', '!=', '<', '<=', '>', '>=']);

/** Parse a jq program into an AST. Throws {@link JqError} on invalid syntax. */
export function parse(src: string): Node {
  return new Parser(tokenize(src)).parseProgram();
}

class Parser {
  private pos = 0;

  constructor(private tokens: Token[]) {}

  parseProgram(): Node {
    const node = this.parsePipe();
    this.expect(TokenType.EOF);
    return node;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }

  private isOp(text: string): boolean {
    const t = this.peek();
    return t.type === TokenType.Op && t.text === text;
  }

  private isKeyword(text: string): boolean {
    const t = this.peek();
    return t.type === TokenType.Ident && t.text === text;
  }

  private expect(type: TokenType): Token {
    const t = this.peek();
    if (t.type !== type) {
      throw new JqError(`Expected ${type} but found '${t.text || t.type}' at position ${t.pos}`);
    }
    return this.next();
  }

  // pipe := comma ('|' pipe)?
  private parsePipe(): Node {
    const left = this.parseComma();
    if (this.peek().type === TokenType.Pipe) {
      this.next();
      return { kind: 'Pipe', left, right: this.parsePipe() };
    }
    return left;
  }

  // comma := alt (',' alt)*
  private parseComma(): Node {
    let left = this.parseAlternative();
    while (this.peek().type === TokenType.Comma) {
      this.next();
      left = { kind: 'Comma', left, right: this.parseAlternative() };
    }
    return left;
  }

  // alt := or ('//' or)*
  private parseAlternative(): Node {
    let left = this.parseOr();
    while (this.isOp('//')) {
      this.next();
      left = { kind: 'Alternative', left, right: this.parseOr() };
    }
    return left;
  }

  private parseOr(): Node {
    let left = this.parseAnd();
    while (this.isKeyword('or')) {
      this.next();
      left = { kind: 'Binary', op: 'or', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Node {
    let left = this.parseComparison();
    while (this.isKeyword('and')) {
      this.next();
      left = { kind: 'Binary', op: 'and', left, right: this.parseComparison() };
    }
    return left;
  }

  private parseComparison(): Node {
    let left = this.parseAdditive();
    while (this.peek().type === TokenType.Op && COMPARISONS.has(this.peek().text)) {
      const op = this.next().text;
      left = { kind: 'Binary', op, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().text;
      left = { kind: 'Binary', op, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private parseMultiplicative(): Node {
    let left = this.parseUnary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().text;
      left = { kind: 'Binary', op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): Node {
    if (this.isOp('-')) {
      this.next();
      return { kind: 'Negate', value: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  // postfix := primary suffix*
  private parsePostfix(): Node {
    let node = this.parsePrimary();

    for (;;) {
      const t = this.peek();

      if (t.type === TokenType.Dot) {
        // Look ahead: `.field` or `."field"`. A bare dot here is not a suffix.
        const nxt = this.tokens[this.pos + 1];
        if (nxt.type === TokenType.Ident) {
          this.next();
          this.next();
          node = { kind: 'Field', target: node, name: nxt.text, optional: this.consumeOptional() };
          continue;
        }
        if (nxt.type === TokenType.String) {
          const name = literalStringOrThrow(nxt);
          this.next();
          this.next();
          node = { kind: 'Field', target: node, name, optional: this.consumeOptional() };
          continue;
        }
        break;
      }

      if (t.type === TokenType.LBracket) {
        node = this.parseBracketSuffix(node);
        continue;
      }

      break;
    }

    return node;
  }

  private parseBracketSuffix(target: Node): Node {
    this.expect(TokenType.LBracket);

    // Iterate: `[]`
    if (this.peek().type === TokenType.RBracket) {
      this.next();
      return { kind: 'Iterate', target, optional: this.consumeOptional() };
    }

    // Slice starting with colon: `[:to]`
    if (this.peek().type === TokenType.Colon) {
      this.next();
      const to = this.parsePipe();
      this.expect(TokenType.RBracket);
      return { kind: 'Slice', target, from: null, to, optional: this.consumeOptional() };
    }

    const first = this.parsePipe();

    if (this.peek().type === TokenType.Colon) {
      this.next();
      const to = this.peek().type === TokenType.RBracket ? null : this.parsePipe();
      this.expect(TokenType.RBracket);
      return { kind: 'Slice', target, from: first, to, optional: this.consumeOptional() };
    }

    this.expect(TokenType.RBracket);
    return { kind: 'Index', target, index: first, optional: this.consumeOptional() };
  }

  private consumeOptional(): boolean {
    if (this.peek().type === TokenType.Question) {
      this.next();
      return true;
    }
    return false;
  }

  private parsePrimary(): Node {
    const t = this.peek();

    if (t.type === TokenType.Dot) {
      this.next();
      const nxt = this.peek();
      // `..` recurse down.
      if (nxt.type === TokenType.Dot) {
        this.next();
        return { kind: 'RecurseDown' };
      }
      if (nxt.type === TokenType.Ident) {
        this.next();
        return { kind: 'Field', target: { kind: 'Identity' }, name: nxt.text, optional: this.consumeOptional() };
      }
      if (nxt.type === TokenType.String) {
        const name = literalStringOrThrow(nxt);
        this.next();
        return { kind: 'Field', target: { kind: 'Identity' }, name, optional: this.consumeOptional() };
      }
      return { kind: 'Identity' };
    }

    if (t.type === TokenType.Number) {
      this.next();
      return { kind: 'Literal', value: Number(t.text) };
    }

    if (t.type === TokenType.String) {
      this.next();
      const segments = t.segments!;
      if (segments.length === 0) {
        return { kind: 'Literal', value: '' };
      }
      if (segments.length === 1 && !segments[0].interpolated) {
        return { kind: 'Literal', value: segments[0].value };
      }
      return { kind: 'StringInterp', segments };
    }

    if (t.type === TokenType.Ident) {
      this.next();
      if (t.text === 'true') {
        return { kind: 'Literal', value: true };
      }
      if (t.text === 'false') {
        return { kind: 'Literal', value: false };
      }
      if (t.text === 'null') {
        return { kind: 'Literal', value: null };
      }
      return this.parseFuncCall(t.text);
    }

    if (t.type === TokenType.LParen) {
      this.next();
      const node = this.parsePipe();
      this.expect(TokenType.RParen);
      return node;
    }

    if (t.type === TokenType.LBracket) {
      this.next();
      if (this.peek().type === TokenType.RBracket) {
        this.next();
        return { kind: 'ArrayConstruct', body: null };
      }
      const body = this.parsePipe();
      this.expect(TokenType.RBracket);
      return { kind: 'ArrayConstruct', body };
    }

    if (t.type === TokenType.LBrace) {
      return this.parseObject();
    }

    throw new JqError(`Unexpected token '${t.text || t.type}' at position ${t.pos}`);
  }

  private parseFuncCall(name: string): Node {
    const args: Node[] = [];
    if (this.peek().type === TokenType.LParen) {
      this.next();
      args.push(this.parsePipe());
      while (this.peek().type === TokenType.Semicolon) {
        this.next();
        args.push(this.parsePipe());
      }
      this.expect(TokenType.RParen);
    }
    return { kind: 'FuncCall', name, args };
  }

  private parseObject(): Node {
    this.expect(TokenType.LBrace);
    const entries: ObjectEntry[] = [];

    if (this.peek().type === TokenType.RBrace) {
      this.next();
      return { kind: 'ObjectConstruct', entries };
    }

    for (;;) {
      entries.push(this.parseObjectEntry());
      if (this.peek().type === TokenType.Comma) {
        this.next();
        continue;
      }
      break;
    }

    this.expect(TokenType.RBrace);
    return { kind: 'ObjectConstruct', entries };
  }

  private parseObjectEntry(): ObjectEntry {
    const t = this.peek();

    // Computed key: `(expr): value`
    if (t.type === TokenType.LParen) {
      this.next();
      const key = this.parsePipe();
      this.expect(TokenType.RParen);
      this.expect(TokenType.Colon);
      return { key, value: this.parseObjectValue() };
    }

    let keyName: string;
    if (t.type === TokenType.Ident) {
      this.next();
      keyName = t.text;
    } else if (t.type === TokenType.String) {
      this.next();
      keyName = literalStringOrThrow(t);
    } else {
      throw new JqError(`Invalid object key '${t.text || t.type}' at position ${t.pos}`);
    }

    const key: Node = { kind: 'Literal', value: keyName };

    if (this.peek().type === TokenType.Colon) {
      this.next();
      return { key, value: this.parseObjectValue() };
    }

    // Shorthand `{foo}` == `{foo: .foo}`
    return { key, value: { kind: 'Field', target: { kind: 'Identity' }, name: keyName, optional: false } };
  }

  // Object values bind tighter than ',' (which separates entries).
  private parseObjectValue(): Node {
    return this.parseAlternative();
  }
}

function literalStringOrThrow(t: Token): string {
  const segments = t.segments ?? [];
  if (segments.length === 0) {
    return '';
  }
  if (segments.length === 1 && !segments[0].interpolated) {
    return segments[0].value;
  }
  throw new JqError('String interpolation is not allowed here');
}
