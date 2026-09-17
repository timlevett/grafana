import { rangeUtil, type TimeRange } from '@grafana/data';
import { sceneGraph, type SceneTimePicker } from '@grafana/scenes';
import { TimeRangePicker } from '@grafana/ui';
import { type PublicDashboardTimeRangeLimit } from 'app/features/dashboard/components/ShareModal/SharePublicDashboard/SharePublicDashboardUtils';

import {
  clampRangeRawToLimit,
  getShiftedTimeRange,
  getZoomedTimeRange,
  resolveTimeRangeLimit,
} from './publicDashboardTimeRangeLimit';

interface Props {
  model: SceneTimePicker;
  limit: PublicDashboardTimeRangeLimit;
}

/**
 * A time picker for public dashboards that enforces the configured time range
 * limit. It replaces the scene time picker so the calendar, quick ranges and
 * move/zoom controls cannot produce a range outside the limit.
 */
export function PublicDashboardTimePicker({ model, limit }: Props) {
  const timeRange = sceneGraph.getTimeRange(model);
  const timeRangeState = timeRange.useState();
  const timeZone = timeRange.getTimeZone();

  const resolveLimit = () => resolveTimeRangeLimit(limit, timeZone);

  const applyRange = (range: TimeRange) => {
    // Resolve the limit again so relative limits stay anchored to the current time.
    const raw = clampRangeRawToLimit(range, resolveLimit(), limit);
    timeRange.onTimeRangeChange(rangeUtil.convertRawToRange(raw, timeZone));
  };

  return (
    <TimeRangePicker
      isOnCanvas
      value={timeRangeState.value}
      onChange={applyRange}
      timeZone={timeZone}
      fiscalYearStartMonth={timeRangeState.fiscalYearStartMonth}
      onMoveBackward={() => applyRange(getShiftedTimeRange('backward', timeRangeState.value))}
      onMoveForward={() => applyRange(getShiftedTimeRange('forward', timeRangeState.value))}
      onZoom={() => applyRange(getZoomedTimeRange(timeRangeState.value, 2))}
      onChangeTimeZone={timeRange.onTimeZoneChange}
      onChangeFiscalYearStartMonth={model.onChangeFiscalYearStartMonth}
      weekStart={timeRangeState.weekStart}
      quickRanges={model.state.quickRanges ?? model.state.defaultQuickRanges}
      // Resolve bounds on demand so relative limits like `now` stay current when validated.
      // The label keeps the configured expression (for example `now-3h`) in error messages.
      minDate={{ resolve: () => resolveLimit().from.toDate(), label: limit.from }}
      maxDate={{ resolve: () => resolveLimit().to.toDate(), label: limit.to }}
    />
  );
}
