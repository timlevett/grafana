import { JqError, type StringSegment, type Token, TokenType } from './types';

const SINGLE: Record<string, TokenType> = {
  '(': TokenType.LParen,
  ')': TokenType.RParen,
  '[': TokenType.LBracket,
  ']': TokenType.RBracket,
  '{': TokenType.LBrace,
  '}': TokenType.RBrace,
  '|': TokenType.Pipe,
  ',': TokenType.Comma,
  ':': TokenType.Colon,
  ';': TokenType.Semicolon,
  '?': TokenType.Question,
};

const isDigit = (c: string) => c >= '0' && c <= '9';
const isIdentStart = (c: string) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
const isIdentPart = (c: string) => isIdentStart(c) || isDigit(c);

/** Tokenize a jq program. Throws {@link JqError} on invalid input. */
export function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < src.length) {
    const c = src[i];

    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }

    // Line comments: `# ...`
    if (c === '#') {
      while (i < src.length && src[i] !== '\n') {
        i++;
      }
      continue;
    }

    const start = i;

    if (c === '.') {
      tokens.push({ type: TokenType.Dot, text: '.', pos: start });
      i++;
      continue;
    }

    if (c in SINGLE) {
      tokens.push({ type: SINGLE[c], text: c, pos: start });
      i++;
      continue;
    }

    // Multi-character and single-character operators.
    const two = src.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '//') {
      tokens.push({ type: TokenType.Op, text: two, pos: start });
      i += 2;
      continue;
    }
    if (c === '+' || c === '-' || c === '*' || c === '/' || c === '%' || c === '<' || c === '>') {
      tokens.push({ type: TokenType.Op, text: c, pos: start });
      i++;
      continue;
    }

    if (c === '"') {
      const [segments, next] = scanString(src, i);
      tokens.push({ type: TokenType.String, text: src.slice(i, next), segments, pos: start });
      i = next;
      continue;
    }

    if (isDigit(c) || (c === '.' && isDigit(src[i + 1]))) {
      let j = i;
      while (j < src.length && isDigit(src[j])) {
        j++;
      }
      if (src[j] === '.') {
        j++;
        while (j < src.length && isDigit(src[j])) {
          j++;
        }
      }
      if (src[j] === 'e' || src[j] === 'E') {
        j++;
        if (src[j] === '+' || src[j] === '-') {
          j++;
        }
        while (j < src.length && isDigit(src[j])) {
          j++;
        }
      }
      tokens.push({ type: TokenType.Number, text: src.slice(i, j), pos: start });
      i = j;
      continue;
    }

    if (isIdentStart(c)) {
      let j = i;
      while (j < src.length && isIdentPart(src[j])) {
        j++;
      }
      tokens.push({ type: TokenType.Ident, text: src.slice(i, j), pos: start });
      i = j;
      continue;
    }

    throw new JqError(`Unexpected character '${c}' at position ${i}`);
  }

  tokens.push({ type: TokenType.EOF, text: '', pos: src.length });
  return tokens;
}

/** Scan a double-quoted string starting at `start` (index of the opening quote). */
function scanString(src: string, start: number): [StringSegment[], number] {
  const segments: StringSegment[] = [];
  let literal = '';
  let i = start + 1;

  const flushLiteral = () => {
    if (literal.length > 0) {
      segments.push({ value: literal, interpolated: false });
      literal = '';
    }
  };

  while (i < src.length) {
    const c = src[i];

    if (c === '"') {
      flushLiteral();
      return [segments, i + 1];
    }

    if (c === '\\') {
      const n = src[i + 1];
      if (n === '(') {
        // Interpolation: capture balanced parens as raw expression source.
        flushLiteral();
        let depth = 1;
        let j = i + 2;
        while (j < src.length && depth > 0) {
          if (src[j] === '(') {
            depth++;
          } else if (src[j] === ')') {
            depth--;
            if (depth === 0) {
              break;
            }
          }
          j++;
        }
        if (depth !== 0) {
          throw new JqError('Unterminated string interpolation');
        }
        segments.push({ value: src.slice(i + 2, j), interpolated: true });
        i = j + 1;
        continue;
      }

      switch (n) {
        case 'n':
          literal += '\n';
          break;
        case 't':
          literal += '\t';
          break;
        case 'r':
          literal += '\r';
          break;
        case '"':
          literal += '"';
          break;
        case '\\':
          literal += '\\';
          break;
        case '/':
          literal += '/';
          break;
        default:
          throw new JqError(`Invalid escape sequence '\\${n ?? ''}'`);
      }
      i += 2;
      continue;
    }

    literal += c;
    i++;
  }

  throw new JqError('Unterminated string literal');
}
