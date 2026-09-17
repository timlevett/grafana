import { dateTime, rangeUtil, type TimeRange } from '@grafana/data';

import {
  clampRangeRawToLimit,
  clampRangeToLimit,
  clampTimeRangeToLimit,
  getShiftedTimeRange,
  getZoomedTimeRange,
  resolveTimeRangeLimit,
} from './publicDashboardTimeRangeLimit';

const toRange = (from: string, to: string): TimeRange => rangeUtil.convertRawToRange({ from, to }, 'utc');

describe('clampTimeRangeToLimit', () => {
  const limit = toRange('2024-01-01T00:00:00Z', '2024-01-10T00:00:00Z');

  it('leaves a range that is inside the limit unchanged', () => {
    const current = toRange('2024-01-03T00:00:00Z', '2024-01-05T00:00:00Z');

    const result = clampTimeRangeToLimit(current, limit);

    expect(result).toEqual({
      from: dateTime('2024-01-03T00:00:00Z').valueOf(),
      to: dateTime('2024-01-05T00:00:00Z').valueOf(),
    });
  });

  it('clamps a range that starts before and ends after the limit', () => {
    const current = toRange('2023-12-01T00:00:00Z', '2024-02-01T00:00:00Z');

    const result = clampTimeRangeToLimit(current, limit);

    expect(result).toEqual({
      from: dateTime('2024-01-01T00:00:00Z').valueOf(),
      to: dateTime('2024-01-10T00:00:00Z').valueOf(),
    });
  });

  it('falls back to the full limit when the range is entirely before it', () => {
    const current = toRange('2023-11-01T00:00:00Z', '2023-11-15T00:00:00Z');

    const result = clampTimeRangeToLimit(current, limit);

    expect(result).toEqual({
      from: dateTime('2024-01-01T00:00:00Z').valueOf(),
      to: dateTime('2024-01-10T00:00:00Z').valueOf(),
    });
  });

  it('falls back to the full limit when the range is entirely after it', () => {
    const current = toRange('2024-03-01T00:00:00Z', '2024-03-15T00:00:00Z');

    const result = clampTimeRangeToLimit(current, limit);

    expect(result).toEqual({
      from: dateTime('2024-01-01T00:00:00Z').valueOf(),
      to: dateTime('2024-01-10T00:00:00Z').valueOf(),
    });
  });
});

describe('resolveTimeRangeLimit', () => {
  it('resolves an exact limit to an absolute range', () => {
    const result = resolveTimeRangeLimit({ from: '2024-01-01T00:00:00Z', to: '2024-01-10T00:00:00Z' }, 'utc');

    expect(result.from.valueOf()).toBe(dateTime('2024-01-01T00:00:00Z').valueOf());
    expect(result.to.valueOf()).toBe(dateTime('2024-01-10T00:00:00Z').valueOf());
  });
});

describe('clampRangeToLimit', () => {
  it('returns a time range that can be applied directly', () => {
    const limit = toRange('2024-01-01T00:00:00Z', '2024-01-10T00:00:00Z');
    const current = toRange('2023-12-01T00:00:00Z', '2024-02-01T00:00:00Z');

    const result = clampRangeToLimit(current, limit);

    expect(result.from.valueOf()).toBe(dateTime('2024-01-01T00:00:00Z').valueOf());
    expect(result.to.valueOf()).toBe(dateTime('2024-01-10T00:00:00Z').valueOf());
  });
});

describe('clampRangeRawToLimit', () => {
  const limit = toRange('2024-01-01T00:00:00Z', '2024-01-10T00:00:00Z');
  const limitRaw = { from: '2024-01-01T00:00:00Z', to: '2024-01-10T00:00:00Z' };

  it('uses the limit raw value for a clamped side and keeps the other raw value', () => {
    const range = toRange('2023-12-01T00:00:00Z', '2024-01-05T00:00:00Z');

    const result = clampRangeRawToLimit(range, limit, limitRaw);

    expect(result.from).toBe(limitRaw.from);
    expect(result.to).toBe(dateTime('2024-01-05T00:00:00Z').toISOString());
  });

  it('keeps relative raw values that are inside the limit', () => {
    const range = rangeUtil.convertRawToRange({ from: 'now-1h', to: 'now' }, 'utc');
    const wideLimit = toRange('2000-01-01T00:00:00Z', '2100-01-01T00:00:00Z');

    const result = clampRangeRawToLimit(range, wideLimit, {
      from: '2000-01-01T00:00:00Z',
      to: '2100-01-01T00:00:00Z',
    });

    expect(result.from).toBe('now-1h');
    expect(result.to).toBe('now');
  });
});

describe('getShiftedTimeRange', () => {
  it('shifts a range backward by half its span', () => {
    const range = toRange('2024-01-10T00:00:00Z', '2024-01-11T00:00:00Z');

    const result = getShiftedTimeRange('backward', range);

    expect(result.from.valueOf()).toBe(dateTime('2024-01-09T12:00:00Z').valueOf());
    expect(result.to.valueOf()).toBe(dateTime('2024-01-10T12:00:00Z').valueOf());
  });
});

describe('getZoomedTimeRange', () => {
  it('doubles the span around the centre', () => {
    const range = toRange('2024-01-10T00:00:00Z', '2024-01-11T00:00:00Z');

    const result = getZoomedTimeRange(range, 2);

    expect(result.from.valueOf()).toBe(dateTime('2024-01-09T12:00:00Z').valueOf());
    expect(result.to.valueOf()).toBe(dateTime('2024-01-11T12:00:00Z').valueOf());
  });
});
