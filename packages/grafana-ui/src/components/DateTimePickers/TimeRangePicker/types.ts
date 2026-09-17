/**
 * A time range bound that is either a fixed date, a function that resolves the
 * date when needed, or a bound that resolves itself and can carry a display
 * label. Use a function for relative limits (for example `now`) so the bound
 * stays current instead of being frozen when the picker first renders. Set a
 * label to show the original expression (for example `now-3h`) in messages
 * instead of the resolved absolute time.
 */
export interface ResolvableTimeRangeBound {
  resolve: () => Date;
  label?: string;
}

export type TimeRangeBound = Date | (() => Date) | ResolvableTimeRangeBound;

export function resolveTimeRangeBound(bound?: TimeRangeBound): Date | undefined {
  if (!bound) {
    return undefined;
  }
  if (bound instanceof Date) {
    return bound;
  }
  if (typeof bound === 'function') {
    return bound();
  }
  return bound.resolve();
}

export function getTimeRangeBoundLabel(bound?: TimeRangeBound): string | undefined {
  if (!bound || bound instanceof Date || typeof bound === 'function') {
    return undefined;
  }
  return bound.label;
}
