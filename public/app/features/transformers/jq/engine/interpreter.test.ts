import { JqError } from './types';

import { runJq } from './index';

describe('jq engine', () => {
  const cases: Array<[string, unknown, unknown[]]> = [
    // identity + field access
    ['.', { a: 1 }, [{ a: 1 }]],
    ['.a', { a: 1 }, [1]],
    ['.a.b', { a: { b: 2 } }, [2]],
    ['.["a"]', { a: 5 }, [5]],
    ['.missing', { a: 1 }, [null]],
    ['.a?', 3, []],
    // indexing / slicing / iteration
    ['.[1]', [10, 20, 30], [20]],
    ['.[-1]', [10, 20, 30], [30]],
    ['.[1:3]', [1, 2, 3, 4], [[2, 3]]],
    ['.[]', [1, 2, 3], [1, 2, 3]],
    ['.a[]', { a: [1, 2] }, [1, 2]],
    // pipes + comma
    ['.a | .b', { a: { b: 7 } }, [7]],
    ['.a, .b', { a: 1, b: 2 }, [1, 2]],
    // arithmetic + comparison
    ['1 + 2', null, [3]],
    ['.x * 2', { x: 4 }, [8]],
    ['10 / 4', null, [2.5]],
    ['5 % 3', null, [2]],
    ['.x > 3', { x: 4 }, [true]],
    ['"a" + "b"', null, ['ab']],
    ['[1,2] + [3]', null, [[1, 2, 3]]],
    ['{a:1} + {b:2}', null, [{ a: 1, b: 2 }]],
    ['1 == 1', null, [true]],
    ['1 != 2', null, [true]],
    // boolean logic
    ['true and false', null, [false]],
    ['false or true', null, [true]],
    ['.x > 1 and .x < 5', { x: 3 }, [true]],
    // literals + construction
    ['[1, 2, 3]', null, [[1, 2, 3]]],
    ['{ host: .h, v: .v }', { h: 'a', v: 1 }, [{ host: 'a', v: 1 }]],
    ['{host}', { host: 'z', extra: 1 }, [{ host: 'z' }]],
    ['[.[] | . * 2]', [1, 2, 3], [[2, 4, 6]]],
    // string interpolation
    ['"v=\\(.v)"', { v: 9 }, ['v=9']],
    // alternative
    ['.a // "default"', { a: null }, ['default']],
    ['.a // "default"', { a: 5 }, [5]],
    // builtins
    ['length', [1, 2, 3], [3]],
    ['length', 'hello', [5]],
    ['keys', { b: 1, a: 2 }, [['a', 'b']]],
    ['type', [1], ['array']],
    ['map(. + 1)', [1, 2], [[2, 3]]],
    ['map(select(. > 2))', [1, 2, 3, 4], [[3, 4]]],
    ['select(.ok)', { ok: true }, [{ ok: true }]],
    ['select(.ok)', { ok: false }, []],
    ['sort', [3, 1, 2], [[1, 2, 3]]],
    ['sort_by(.n)', [{ n: 2 }, { n: 1 }], [[{ n: 1 }, { n: 2 }]]],
    ['unique', [3, 1, 1, 2, 3], [[1, 2, 3]]],
    ['group_by(.k)', [{ k: 'a', v: 1 }, { k: 'b' }, { k: 'a', v: 2 }],
      [[[{ k: 'a', v: 1 }, { k: 'a', v: 2 }], [{ k: 'b' }]]]],
    ['add', [1, 2, 3], [6]],
    ['min', [3, 1, 2], [1]],
    ['max', [3, 1, 2], [3]],
    ['has("a")', { a: 1 }, [true]],
    ['contains("ell")', 'hello', [true]],
    ['flatten', [1, [2, [3]]], [[1, 2, 3]]],
    ['reverse', [1, 2, 3], [[3, 2, 1]]],
    ['tostring', 5, ['5']],
    ['tonumber', '42', [42]],
    ['floor', 2.9, [2]],
    ['ascii_upcase', 'abc', ['ABC']],
    ['test("^h")', 'hello', [true]],
    ['[range(3)]', null, [[0, 1, 2]]],
    ['[range(1;5;2)]', null, [[1, 3]]],
    ['empty', 1, []],
    ['not', false, [true]],
  ];

  it.each(cases)('%s', (program, input, expected) => {
    expect(runJq(program, input)).toEqual(expected);
  });

  it('throws JqError on unsupported syntax', () => {
    expect(() => runJq('reduce .[] as $x (0; . + $x)', [])).toThrow(JqError);
  });

  it('throws JqError on unknown function', () => {
    expect(() => runJq('bogus_fn', null)).toThrow(JqError);
  });

  it('throws JqError on parse error', () => {
    expect(() => runJq('.a |', null)).toThrow(JqError);
  });

  it('throws JqError when indexing a number', () => {
    expect(() => runJq('.foo', 5)).toThrow(JqError);
  });

  it('throws JqError on divide by zero', () => {
    expect(() => runJq('1 / 0', null)).toThrow(JqError);
  });
});
