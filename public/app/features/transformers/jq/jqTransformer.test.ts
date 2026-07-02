import { type DataFrame, type Field, FieldType, toDataFrame } from '@grafana/data';

import { jqTransformer, type JqTransformerOptions } from './jqTransformer';

const ctx = { interpolate: (v: string) => v };

function run(options: JqTransformerOptions, frames: DataFrame[]): DataFrame[] {
  return jqTransformer.transformer(options, ctx)(frames);
}

function fieldMap(frame: DataFrame): Record<string, unknown[]> {
  return frame.fields.reduce<Record<string, unknown[]>>((acc, f: Field) => {
    acc[f.name] = f.values;
    return acc;
  }, {});
}

describe('jq transformer', () => {
  const input = toDataFrame({
    refId: 'A',
    name: 'series',
    fields: [
      { name: 'host', type: FieldType.string, values: ['a', 'b', 'c'] },
      { name: 'value', type: FieldType.number, values: [5, 15, 25] },
    ],
  });

  it('passes frames through unchanged for the identity program', () => {
    const out = run({ query: '.' }, [input]);
    expect(out[0]).toBe(input);
  });

  it('filters rows with map(select(...))', () => {
    const out = run({ query: 'map(select(.value > 10))' }, [input]);
    expect(out).toHaveLength(1);
    expect(fieldMap(out[0])).toEqual({ host: ['b', 'c'], value: [15, 25] });
  });

  it('projects and renames fields', () => {
    const out = run({ query: 'map({ host, v: .value * 2 })' }, [input]);
    expect(fieldMap(out[0])).toEqual({ host: ['a', 'b', 'c'], v: [10, 30, 50] });
  });

  it('preserves refId and frame name', () => {
    const out = run({ query: 'map(select(.value > 0))' }, [input]);
    expect(out[0].refId).toBe('A');
    expect(out[0].name).toBe('series');
  });

  it('wraps scalar outputs into a value field', () => {
    const out = run({ query: '.[] | .value' }, [input]);
    expect(fieldMap(out[0])).toEqual({ value: [5, 15, 25] });
  });

  it('leaves the frame unchanged when the program is invalid', () => {
    const out = run({ query: 'this is not valid jq |' }, [input]);
    expect(out[0]).toBe(input);
  });

  it('leaves the frame unchanged on an evaluation error', () => {
    const out = run({ query: '.value + "oops"' }, [input]);
    expect(out[0]).toBe(input);
  });

  it('produces an empty frame when the program filters everything out', () => {
    const out = run({ query: 'map(select(.value > 1000))' }, [input]);
    expect(out[0].length).toBe(0);
  });
});
