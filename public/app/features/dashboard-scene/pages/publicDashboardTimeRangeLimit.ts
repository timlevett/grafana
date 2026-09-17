import { dateTime, rangeUtil, type DateTime, type TimeRange, type TimeZone } from '@grafana/data';

interface TimeRangeLimit {
  from: string;
  to: string;
}

// Resolves the configured limit into an absolute time range.
export function resolveTimeRangeLimit(limit: TimeRangeLimit, timeZone?: TimeZone): TimeRange {
  return rangeUtil.convertRawToRange({ from: limit.from, to: limit.to }, timeZone);
}

// Clamps a time range to the configured limit and returns epoch milliseconds.
// When the range is entirely outside the limit, the full limit window is used.
export function clampTimeRangeToLimit(
  current: TimeRange,
  limit: TimeRange
): {
  from: number;
  to: number;
} {
  const limitFrom = dateTime(limit.from).valueOf();
  const limitTo = dateTime(limit.to).valueOf();
  const currentFrom = dateTime(current.from).valueOf();
  const currentTo = dateTime(current.to).valueOf();

  let from = Math.max(currentFrom, limitFrom);
  let to = Math.min(currentTo, limitTo);
  if (from >= to) {
    from = limitFrom;
    to = limitTo;
  }

  return { from, to };
}

// Clamps a time range to the configured limit and returns a TimeRange ready to apply.
export function clampRangeToLimit(range: TimeRange, limit: TimeRange): TimeRange {
  const { from, to } = clampTimeRangeToLimit(range, limit);
  return rangeUtil.convertRawToRange({ from: String(from), to: String(to) });
}

// Clamps a time range to the configured limit, preserving the raw value for the
// unchanged side and using the limit's raw value for a clamped side. This keeps
// relative ranges (for example now-3h) relative so they keep sliding with now.
export function clampRangeRawToLimit(
  range: TimeRange,
  limit: TimeRange,
  limitRaw: TimeRangeLimit
): { from: string; to: string } {
  const currentFrom = dateTime(range.from).valueOf();
  const currentTo = dateTime(range.to).valueOf();
  const next = clampTimeRangeToLimit(range, limit);

  return {
    from: next.from !== currentFrom ? limitRaw.from : rawToString(range.raw.from),
    to: next.to !== currentTo ? limitRaw.to : rawToString(range.raw.to),
  };
}

function rawToString(raw: string | DateTime): string {
  return typeof raw === 'string' ? raw : dateTime(raw).toISOString();
}

// Shifts a time range backward or forward by half its span, matching the native picker.
export function getShiftedTimeRange(direction: 'backward' | 'forward', range: TimeRange): TimeRange {
  const oldFrom = dateTime(range.from).valueOf();
  const oldTo = dateTime(range.to).valueOf();
  const halfSpan = (oldTo - oldFrom) / 2;
  const delta = direction === 'backward' ? -halfSpan : halfSpan;

  return rangeUtil.convertRawToRange({ from: String(oldFrom + delta), to: String(oldTo + delta) });
}

// Zooms a time range out (or in) around its centre, matching the native picker.
export function getZoomedTimeRange(range: TimeRange, factor: number): TimeRange {
  const timeSpan = dateTime(range.to).valueOf() - dateTime(range.from).valueOf();
  const center = dateTime(range.to).valueOf() - timeSpan / 2;
  const newTimeSpan = timeSpan === 0 ? 30000 : timeSpan * factor;

  return rangeUtil.convertRawToRange({
    from: String(center - newTimeSpan / 2),
    to: String(center + newTimeSpan / 2),
  });
}
