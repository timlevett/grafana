import { evaluate } from './interpreter';
import { parse } from './parser';
import { type Node } from './types';

const programCache = new Map<string, Node>();

/**
 * Compile (with caching) and run a jq-subset program against a JSON input,
 * returning every value the program emits.
 *
 * Throws {@link JqError} on lex/parse/evaluation failure.
 */
export function runJq(program: string, input: unknown): unknown[] {
  let ast = programCache.get(program);
  if (!ast) {
    ast = parse(program);
    programCache.set(program, ast);
  }
  return evaluate(ast, input);
}

/**
 * Validate a jq program's syntax without running it. Returns an error message
 * on failure, or null when the program parses cleanly.
 */
export function validateJq(program: string): string | null {
  try {
    parse(program);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
