import { map } from 'rxjs/operators';

import {
  arrayToDataFrame,
  type DataFrame,
  DataTransformerID,
  getFieldDisplayName,
  type SynchronousDataTransformerInfo,
} from '@grafana/data';

import { runJq } from './engine';
import { JqError } from './engine/types';

export interface JqTransformerOptions {
  /** The jq program to run against each frame's rows. */
  query: string;
}

export const DEFAULT_JQ_QUERY = '.';

/**
 * Runs a jq-subset program against each data frame. Each frame is converted to
 * an array of row objects (keyed by field display name); the program's output
 * is rebuilt into a frame. Frames are processed independently and a program
 * that fails leaves its frame unchanged.
 */
export const jqTransformer: SynchronousDataTransformerInfo<JqTransformerOptions> = {
  id: DataTransformerID.jq,
  name: 'jq',
  description: 'Reshape data with a jq (jqlang.org) program',
  defaultOptions: {
    query: DEFAULT_JQ_QUERY,
  },

  operator: (options, ctx) => (source) =>
    source.pipe(map((data) => jqTransformer.transformer(options, ctx)(data))),

  transformer: (options: JqTransformerOptions) => {
    const query = options.query?.trim() || DEFAULT_JQ_QUERY;
    return (data: DataFrame[]) => {
      if (query === DEFAULT_JQ_QUERY) {
        return data;
      }
      return data.map((frame) => applyJq(frame, query));
    };
  },
};

function applyJq(frame: DataFrame, query: string): DataFrame {
  const rows = frameToRows(frame);

  let outputs: unknown[];
  try {
    outputs = runJq(query, rows);
  } catch (e) {
    if (e instanceof JqError) {
      // Leave the frame untouched so a partially-typed or invalid program does
      // not blow away the panel's data.
      return frame;
    }
    throw e;
  }

  const outRows = normalizeOutputs(outputs);
  const names = orderedFieldNames(outRows);
  const result = arrayToDataFrame(outRows, names);
  result.refId = frame.refId;
  result.name = frame.name;
  return result;
}

function frameToRows(frame: DataFrame): Array<Record<string, unknown>> {
  const names = frame.fields.map((field) => getFieldDisplayName(field, frame));
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < frame.length; i++) {
    const row: Record<string, unknown> = {};
    frame.fields.forEach((field, fieldIdx) => {
      row[names[fieldIdx]] = field.values[i];
    });
    rows.push(row);
  }
  return rows;
}

function normalizeOutputs(outputs: unknown[]): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const out of outputs) {
    if (Array.isArray(out)) {
      out.forEach((el) => rows.push(toRow(el)));
    } else {
      rows.push(toRow(out));
    }
  }
  return rows;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toRow(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : { value };
}

function orderedFieldNames(rows: Array<Record<string, unknown>>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        names.push(key);
      }
    }
  }
  return names;
}
