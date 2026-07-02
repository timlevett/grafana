import { parse } from './parser';
import { JqError, type Node, type ObjectEntry, type StringSegment } from './types';

const MAX_DEPTH = 5000;

/** Evaluate a parsed jq AST against an input value, returning the output stream. */
export function evaluate(node: Node, input: unknown): unknown[] {
  return evalNode(node, input, 0);
}

function evalNode(node: Node, input: unknown, depth: number): unknown[] {
  if (depth > MAX_DEPTH) {
    throw new JqError('jq evaluation exceeded maximum recursion depth');
  }
  const d = depth + 1;

  switch (node.kind) {
    case 'Identity':
      return [input];

    case 'RecurseDown': {
      const out: unknown[] = [];
      recurse(input, out);
      return out;
    }

    case 'Literal':
      return [node.value];

    case 'Field':
      return evalNode(node.target, input, d).flatMap((v) => accessField(v, node.name, node.optional));

    case 'Index':
      return evalNode(node.target, input, d).flatMap((target) =>
        evalNode(node.index, input, d).flatMap((idx) => accessIndex(target, idx, node.optional))
      );

    case 'Slice':
      return evalNode(node.target, input, d).flatMap((target) => {
        const froms = node.from ? evalNode(node.from, input, d) : [null];
        const tos = node.to ? evalNode(node.to, input, d) : [null];
        return froms.flatMap((f) => tos.flatMap((t) => sliceValue(target, f, t, node.optional)));
      });

    case 'Iterate':
      return evalNode(node.target, input, d).flatMap((v) => iterate(v, node.optional));

    case 'Pipe':
      return evalNode(node.left, input, d).flatMap((v) => evalNode(node.right, v, d));

    case 'Comma':
      return [...evalNode(node.left, input, d), ...evalNode(node.right, input, d)];

    case 'Negate':
      return evalNode(node.value, input, d).map((v) => {
        if (typeof v !== 'number') {
          throw new JqError(`Cannot negate ${typeName(v)}`);
        }
        return -v;
      });

    case 'Binary':
      return evalBinary(node.op, node.left, node.right, input, d);

    case 'Alternative': {
      const left = tryEval(node.left, input, d).filter((v) => v !== null && v !== false);
      if (left.length > 0) {
        return left;
      }
      return evalNode(node.right, input, d);
    }

    case 'StringInterp':
      return interpolate(node.segments, input, d);

    case 'ArrayConstruct':
      return [node.body ? evalNode(node.body, input, d) : []];

    case 'ObjectConstruct':
      return evalObject(node.entries, input, d);

    case 'FuncCall':
      return evalFunc(node.name, node.args, input, d);
  }
}

function tryEval(node: Node, input: unknown, depth: number): unknown[] {
  try {
    return evalNode(node, input, depth);
  } catch (e) {
    if (e instanceof JqError) {
      return [];
    }
    throw e;
  }
}

// ---- path access ------------------------------------------------------------

function accessField(target: unknown, name: string, optional: boolean): unknown[] {
  if (target === null) {
    return [null];
  }
  if (isObject(target)) {
    return [name in target ? target[name] : null];
  }
  if (optional) {
    return [];
  }
  throw new JqError(`Cannot index ${typeName(target)} with "${name}"`);
}

function accessIndex(target: unknown, idx: unknown, optional: boolean): unknown[] {
  if (target === null) {
    return [null];
  }
  if (Array.isArray(target)) {
    if (typeof idx !== 'number') {
      if (optional) {
        return [];
      }
      throw new JqError(`Cannot index array with ${typeName(idx)}`);
    }
    const i = idx < 0 ? target.length + idx : idx;
    return [i >= 0 && i < target.length ? target[i] : null];
  }
  if (isObject(target)) {
    if (typeof idx !== 'string') {
      if (optional) {
        return [];
      }
      throw new JqError(`Cannot index object with ${typeName(idx)}`);
    }
    return [idx in target ? target[idx] : null];
  }
  if (optional) {
    return [];
  }
  throw new JqError(`Cannot index ${typeName(target)}`);
}

function sliceValue(target: unknown, from: unknown, to: unknown, optional: boolean): unknown[] {
  if (target === null) {
    return [null];
  }
  const norm = (v: unknown, len: number, dflt: number): number => {
    if (v === null || v === undefined) {
      return dflt;
    }
    if (typeof v !== 'number') {
      throw new JqError('Slice indices must be numbers');
    }
    const i = Math.floor(v);
    return i < 0 ? Math.max(len + i, 0) : Math.min(i, len);
  };
  if (Array.isArray(target) || typeof target === 'string') {
    const len = target.length;
    return [target.slice(norm(from, len, 0), norm(to, len, len))];
  }
  if (optional) {
    return [];
  }
  throw new JqError(`Cannot slice ${typeName(target)}`);
}

function iterate(v: unknown, optional: boolean): unknown[] {
  if (Array.isArray(v)) {
    return v;
  }
  if (isObject(v)) {
    return Object.values(v);
  }
  if (optional) {
    return [];
  }
  throw new JqError(`Cannot iterate over ${typeName(v)}`);
}

function recurse(v: unknown, out: unknown[]): void {
  out.push(v);
  if (Array.isArray(v)) {
    v.forEach((e) => recurse(e, out));
  } else if (isObject(v)) {
    Object.values(v).forEach((e) => recurse(e, out));
  }
}

// ---- operators --------------------------------------------------------------

function evalBinary(op: string, leftN: Node, rightN: Node, input: unknown, depth: number): unknown[] {
  if (op === 'and' || op === 'or') {
    const out: unknown[] = [];
    for (const l of evalNode(leftN, input, depth)) {
      const lt = truthy(l);
      if (op === 'and' && !lt) {
        out.push(false);
        continue;
      }
      if (op === 'or' && lt) {
        out.push(true);
        continue;
      }
      for (const r of evalNode(rightN, input, depth)) {
        out.push(truthy(r));
      }
    }
    return out;
  }

  const out: unknown[] = [];
  for (const l of evalNode(leftN, input, depth)) {
    for (const r of evalNode(rightN, input, depth)) {
      out.push(applyOp(op, l, r));
    }
  }
  return out;
}

function applyOp(op: string, l: unknown, r: unknown): unknown {
  switch (op) {
    case '==':
      return deepEqual(l, r);
    case '!=':
      return !deepEqual(l, r);
    case '<':
      return compareValues(l, r) < 0;
    case '<=':
      return compareValues(l, r) <= 0;
    case '>':
      return compareValues(l, r) > 0;
    case '>=':
      return compareValues(l, r) >= 0;
    case '+':
      return addOp(l, r);
    case '-':
      return subOp(l, r);
    case '*':
      return numOp('*', l, r);
    case '/':
      return divOp(l, r);
    case '%':
      return numOp('%', l, r);
    default:
      throw new JqError(`Unknown operator '${op}'`);
  }
}

function addOp(l: unknown, r: unknown): unknown {
  if (l === null) {
    return r;
  }
  if (r === null) {
    return l;
  }
  if (typeof l === 'number' && typeof r === 'number') {
    return l + r;
  }
  if (typeof l === 'string' && typeof r === 'string') {
    return l + r;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    return [...l, ...r];
  }
  if (isObject(l) && isObject(r)) {
    return { ...l, ...r };
  }
  throw new JqError(`Cannot add ${typeName(l)} and ${typeName(r)}`);
}

function subOp(l: unknown, r: unknown): unknown {
  if (typeof l === 'number' && typeof r === 'number') {
    return l - r;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    return l.filter((el) => !r.some((x) => deepEqual(x, el)));
  }
  throw new JqError(`Cannot subtract ${typeName(r)} from ${typeName(l)}`);
}

function numOp(op: '*' | '%', l: unknown, r: unknown): number {
  if (typeof l !== 'number' || typeof r !== 'number') {
    throw new JqError(`Cannot ${op === '*' ? 'multiply' : 'take modulo of'} ${typeName(l)} and ${typeName(r)}`);
  }
  if (op === '*') {
    return l * r;
  }
  if (r === 0) {
    throw new JqError('Cannot take modulo by zero');
  }
  return l % r;
}

function divOp(l: unknown, r: unknown): unknown {
  if (typeof l === 'string' && typeof r === 'string') {
    return r === '' ? l.split('') : l.split(r);
  }
  if (typeof l === 'number' && typeof r === 'number') {
    if (r === 0) {
      throw new JqError('Cannot divide by zero');
    }
    return l / r;
  }
  throw new JqError(`Cannot divide ${typeName(l)} by ${typeName(r)}`);
}

// ---- string interpolation ---------------------------------------------------

const interpCache = new Map<string, Node>();

function interpolate(segments: StringSegment[], input: unknown, depth: number): unknown[] {
  let results = [''];
  for (const seg of segments) {
    if (!seg.interpolated) {
      results = results.map((s) => s + seg.value);
      continue;
    }
    let expr = interpCache.get(seg.value);
    if (!expr) {
      expr = parse(seg.value);
      interpCache.set(seg.value, expr);
    }
    const values = evalNode(expr, input, depth).map(stringify);
    const next: string[] = [];
    for (const prefix of results) {
      for (const v of values) {
        next.push(prefix + v);
      }
    }
    results = next;
  }
  return results;
}

// ---- object construction ----------------------------------------------------

function evalObject(entries: ObjectEntry[], input: unknown, depth: number): unknown[] {
  let objects: Array<Record<string, unknown>> = [{}];
  for (const entry of entries) {
    const keys = evalNode(entry.key, input, depth);
    const values = evalNode(entry.value, input, depth);
    const next: Array<Record<string, unknown>> = [];
    for (const obj of objects) {
      for (const key of keys) {
        if (typeof key !== 'string') {
          throw new JqError(`Object keys must be strings, got ${typeName(key)}`);
        }
        for (const value of values) {
          next.push({ ...obj, [key]: value });
        }
      }
    }
    objects = next;
  }
  return objects;
}

// ---- builtins ---------------------------------------------------------------

function evalFunc(name: string, args: Node[], input: unknown, depth: number): unknown[] {
  const arity = args.length;
  const one = (f: Node, v: unknown) => evalNode(f, v, depth);

  switch (`${name}/${arity}`) {
    case 'empty/0':
      return [];
    case 'not/0':
      return [!truthy(input)];
    case 'length/0':
      return [lengthOf(input)];
    case 'keys/0':
      return [keysOf(input, true)];
    case 'keys_unsorted/0':
      return [keysOf(input, false)];
    case 'values/0':
      return input === null ? [] : [input];
    case 'type/0':
      return [typeName(input)];
    case 'tostring/0':
      return [stringify(input)];
    case 'tonumber/0':
      return [toNumber(input)];
    case 'ascii_downcase/0':
      return [asStr(input, name).toLowerCase()];
    case 'ascii_upcase/0':
      return [asStr(input, name).toUpperCase()];
    case 'floor/0':
      return [Math.floor(asNum(input, name))];
    case 'ceil/0':
      return [Math.ceil(asNum(input, name))];
    case 'round/0':
      return [Math.round(asNum(input, name))];
    case 'reverse/0':
      return [reverse(input)];
    case 'sort/0':
      return [[...asArray(input, name)].sort(compareValues)];
    case 'unique/0':
      return [uniqueSorted(asArray(input, name))];
    case 'add/0':
      return [addAll(asArray(input, name))];
    case 'min/0':
      return [minMax(asArray(input, name), 'min')];
    case 'max/0':
      return [minMax(asArray(input, name), 'max')];
    case 'flatten/0':
      return [flatten(asArray(input, name), Infinity)];
    case 'any/0':
      return [asArray(input, name).some(truthy)];
    case 'all/0':
      return [asArray(input, name).every(truthy)];
    case 'map/1':
      return [asArray(input, name).flatMap((el) => one(args[0], el))];
    case 'select/1':
      return one(args[0], input).some(truthy) ? [input] : [];
    case 'has/1':
      return one(args[0], input).map((k) => hasKey(input, k));
    case 'in/1':
      return one(args[0], input).map((container) => hasKey(container, input));
    case 'contains/1':
      return one(args[0], input).map((x) => contains(input, x));
    case 'sort_by/1':
      return [sortBy(asArray(input, name), args[0], depth)];
    case 'group_by/1':
      return [groupBy(asArray(input, name), args[0], depth)];
    case 'flatten/1':
      return one(args[0], input).map((n) => flatten(asArray(input, name), asNum(n, 'flatten')));
    case 'test/1':
      return one(args[0], input).map((re) => regexTest(asStr(input, name), re, ''));
    case 'test/2':
      return one(args[0], input).flatMap((re) =>
        one(args[1], input).map((flags) => regexTest(asStr(input, name), re, String(flags)))
      );
    case 'range/1':
      return one(args[0], input).flatMap((to) => range(0, asNum(to, 'range'), 1));
    case 'range/2':
      return one(args[0], input).flatMap((from) =>
        one(args[1], input).flatMap((to) => range(asNum(from, 'range'), asNum(to, 'range'), 1))
      );
    case 'range/3':
      return one(args[0], input).flatMap((from) =>
        one(args[1], input).flatMap((to) =>
          one(args[2], input).flatMap((step) => range(asNum(from, 'range'), asNum(to, 'range'), asNum(step, 'range')))
        )
      );
    default:
      throw new JqError(`Unknown function ${name}/${arity}`);
  }
}

function sortBy(arr: unknown[], f: Node, depth: number): unknown[] {
  return [...arr].sort((a, b) => compareValues(firstOutput(f, a, depth), firstOutput(f, b, depth)));
}

function groupBy(arr: unknown[], f: Node, depth: number): unknown[][] {
  const keyed = arr.map((el) => ({ el, key: firstOutput(f, el, depth) }));
  keyed.sort((a, b) => compareValues(a.key, b.key));
  const groups: unknown[][] = [];
  for (let i = 0; i < keyed.length; i++) {
    if (i > 0 && compareValues(keyed[i].key, keyed[i - 1].key) === 0) {
      groups[groups.length - 1].push(keyed[i].el);
    } else {
      groups.push([keyed[i].el]);
    }
  }
  return groups;
}

function firstOutput(f: Node, input: unknown, depth: number): unknown {
  const out = evalNode(f, input, depth);
  return out.length > 0 ? out[0] : null;
}

// ---- helpers ----------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function truthy(v: unknown): boolean {
  return v !== null && v !== false;
}

function typeName(v: unknown): string {
  if (v === null) {
    return 'null';
  }
  if (Array.isArray(v)) {
    return 'array';
  }
  return typeof v === 'object' ? 'object' : typeof v;
}

function lengthOf(v: unknown): number {
  if (v === null) {
    return 0;
  }
  if (typeof v === 'string' || Array.isArray(v)) {
    return v.length;
  }
  if (typeof v === 'number') {
    return Math.abs(v);
  }
  if (isObject(v)) {
    return Object.keys(v).length;
  }
  throw new JqError(`${typeName(v)} has no length`);
}

function keysOf(v: unknown, sorted: boolean): unknown[] {
  if (Array.isArray(v)) {
    return v.map((_, i) => i);
  }
  if (isObject(v)) {
    const keys = Object.keys(v);
    return sorted ? keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) : keys;
  }
  throw new JqError(`Cannot get keys of ${typeName(v)}`);
}

function reverse(v: unknown): unknown {
  if (typeof v === 'string') {
    return v.split('').reverse().join('');
  }
  if (Array.isArray(v)) {
    return [...v].reverse();
  }
  throw new JqError(`Cannot reverse ${typeName(v)}`);
}

function uniqueSorted(arr: unknown[]): unknown[] {
  const sorted = [...arr].sort(compareValues);
  return sorted.filter((v, i) => i === 0 || compareValues(v, sorted[i - 1]) !== 0);
}

function addAll(arr: unknown[]): unknown {
  if (arr.length === 0) {
    return null;
  }
  return arr.reduce((acc, v) => addOp(acc, v));
}

function minMax(arr: unknown[], which: 'min' | 'max'): unknown {
  if (arr.length === 0) {
    return null;
  }
  return arr.reduce((best, v) => {
    const cmp = compareValues(v, best);
    return which === 'min' ? (cmp < 0 ? v : best) : cmp > 0 ? v : best;
  });
}

function flatten(arr: unknown[], depth: number): unknown[] {
  const out: unknown[] = [];
  for (const v of arr) {
    if (Array.isArray(v) && depth > 0) {
      out.push(...flatten(v, depth - 1));
    } else {
      out.push(v);
    }
  }
  return out;
}

function hasKey(container: unknown, key: unknown): boolean {
  if (isObject(container) && typeof key === 'string') {
    return key in container;
  }
  if (Array.isArray(container) && typeof key === 'number') {
    return key >= 0 && key < container.length;
  }
  throw new JqError(`Cannot check key ${typeName(key)} in ${typeName(container)}`);
}

function contains(a: unknown, b: unknown): boolean {
  if (typeof a === 'string' && typeof b === 'string') {
    return a.includes(b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return b.every((bv) => a.some((av) => contains(av, bv) || deepEqual(av, bv)));
  }
  if (isObject(a) && isObject(b)) {
    return Object.keys(b).every((k) => k in a && contains(a[k], b[k]));
  }
  return deepEqual(a, b);
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  if (step === 0) {
    return out;
  }
  if (step > 0) {
    for (let i = from; i < to; i += step) {
      out.push(i);
    }
  } else {
    for (let i = from; i > to; i += step) {
      out.push(i);
    }
  }
  return out;
}

function regexTest(s: string, pattern: unknown, flags: string): boolean {
  if (typeof pattern !== 'string') {
    throw new JqError('test() pattern must be a string');
  }
  // Only allow standard, non-global flags; the pattern is authored by the same
  // user as the rest of the query and applied to their own data.
  const safeFlags = flags.replace(/[^gimsuy]/g, '');
  try {
    return new RegExp(pattern, safeFlags).test(s);
  } catch (e) {
    throw new JqError(`Invalid regular expression: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function stringify(v: unknown): string {
  return typeof v === 'string' ? v : JSON.stringify(v) ?? 'null';
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') {
    return v;
  }
  if (typeof v === 'string') {
    const n = Number(v);
    if (v.trim() === '' || Number.isNaN(n)) {
      throw new JqError(`Cannot parse '${v}' as a number`);
    }
    return n;
  }
  throw new JqError(`Cannot convert ${typeName(v)} to a number`);
}

function asArray(v: unknown, fn: string): unknown[] {
  if (!Array.isArray(v)) {
    throw new JqError(`${fn} expects an array, got ${typeName(v)}`);
  }
  return v;
}

function asStr(v: unknown, fn: string): string {
  if (typeof v !== 'string') {
    throw new JqError(`${fn} expects a string, got ${typeName(v)}`);
  }
  return v;
}

function asNum(v: unknown, fn: string): number {
  if (typeof v !== 'number') {
    throw new JqError(`${fn} expects a number, got ${typeName(v)}`);
  }
  return v;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (typeName(a) !== typeName(b)) {
    return false;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    return ak.length === bk.length && ak.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

const TYPE_ORDER: Record<string, number> = { null: 0, boolean: 1, number: 2, string: 3, array: 4, object: 5 };

/** jq total ordering across all JSON types. */
function compareValues(a: unknown, b: unknown): number {
  const ta = typeName(a);
  const tb = typeName(b);
  if (ta !== tb) {
    return TYPE_ORDER[ta] - TYPE_ORDER[tb];
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? 0 : a ? 1 : -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compareValues(a[i], b[i]);
      if (c !== 0) {
        return c;
      }
    }
    return a.length - b.length;
  }
  if (isObject(a) && isObject(b)) {
    const ak = Object.keys(a).sort();
    const bk = Object.keys(b).sort();
    const kc = compareValues(ak, bk);
    if (kc !== 0) {
      return kc;
    }
    for (const k of ak) {
      const c = compareValues(a[k], b[k]);
      if (c !== 0) {
        return c;
      }
    }
    return 0;
  }
  // Both null, or any residual same-type case.
  return 0;
}
