import { type KeyboardEvent, useEffect, useState } from 'react';

import { dateTime } from '@grafana/data';
import { selectors as e2eSelectors } from '@grafana/e2e-selectors';
import { Trans, t } from '@grafana/i18n';
import { DateTimePicker, Field, Icon, Input, Label, RadioButtonGroup, Stack, Switch, Tooltip } from '@grafana/ui';

import { type PublicDashboardTimeRangeLimit } from '../SharePublicDashboardUtils';

const selectors = e2eSelectors.pages.ShareDashboardModal.PublicDashboard;

type Mode = 'relative' | 'absolute';

const isAbsoluteValue = (value?: string): boolean => !!value && /^\d+$/.test(value);

interface Props {
  // Whether the public dashboard time picker is enabled. The limit has no effect otherwise.
  enabled: boolean;
  disabled?: boolean;
  value?: PublicDashboardTimeRangeLimit;
  onChange: (value?: PublicDashboardTimeRangeLimit) => void;
}

/**
 * Lets a public dashboard owner restrict which time ranges viewers can select.
 * Both bounds accept relative Grafana time strings (for example now-30d) or
 * exact dates. Clearing the switch removes the limit.
 */
export const TimeRangeLimitField = ({ enabled, disabled, value, onChange }: Props) => {
  const [isLimited, setIsLimited] = useState<boolean>(!!value);
  const [mode, setMode] = useState<Mode>(
    isAbsoluteValue(value?.from) || isAbsoluteValue(value?.to) ? 'absolute' : 'relative'
  );
  const [from, setFrom] = useState<string>(value?.from ?? '');
  const [to, setTo] = useState<string>(value?.to ?? '');

  useEffect(() => {
    if (value) {
      setIsLimited(true);
      setFrom(value.from);
      setTo(value.to);
      setMode(isAbsoluteValue(value.from) || isAbsoluteValue(value.to) ? 'absolute' : 'relative');
    }
  }, [value]);

  if (!enabled) {
    return null;
  }

  const emit = (next: Partial<PublicDashboardTimeRangeLimit>) => {
    const nextFrom = next.from ?? from;
    const nextTo = next.to ?? to;
    if (!nextFrom || !nextTo) {
      onChange(undefined);
      return;
    }
    onChange({ from: nextFrom, to: nextTo });
  };

  // Commit on blur or Enter so that typing does not trigger a save on every keystroke.
  const commit = () => emit({});

  const onCommitKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  const onToggle = (checked: boolean) => {
    setIsLimited(checked);
    if (!checked) {
      setFrom('');
      setTo('');
      onChange(undefined);
    }
  };

  const onModeChange = (nextMode: Mode) => {
    setMode(nextMode);
    setFrom('');
    setTo('');
    onChange(undefined);
  };

  return (
    <Stack direction="column" gap={1}>
      <Stack direction="row" gap={0.5} alignItems="center">
        <Switch
          value={isLimited}
          disabled={disabled}
          onChange={(e) => onToggle(e.currentTarget.checked)}
          data-testid={selectors.LimitTimeRangeSwitch}
        />
        <Label
          description={t(
            'public-dashboard.settings-configuration.time-range-limit-label-desc',
            'Restrict the time range viewers can select'
          )}
        >
          <Trans i18nKey="public-dashboard.settings-configuration.time-range-limit-label">Limit time range</Trans>
        </Label>
        <Tooltip
          content={t(
            'public-dashboard.settings-configuration.time-range-limit-tooltip',
            'Viewers cannot query data outside of the configured range. Relative values like now-30d are recalculated each time the dashboard loads.'
          )}
          placement="right"
        >
          <Icon
            name="info-circle"
            size="md"
            aria-label={t(
              'public-dashboard.settings-configuration.time-range-limit-info-aria',
              'Time range limit info'
            )}
          />
        </Tooltip>
      </Stack>

      {isLimited && (
        <Stack direction="column" gap={1}>
          <RadioButtonGroup
            options={[
              {
                label: t('public-dashboard.settings-configuration.time-range-limit-relative', 'Relative'),
                value: 'relative',
              },
              {
                label: t('public-dashboard.settings-configuration.time-range-limit-absolute', 'Absolute'),
                value: 'absolute',
              },
            ]}
            value={mode}
            disabled={disabled}
            onChange={(next) => onModeChange(next === 'absolute' ? 'absolute' : 'relative')}
          />
          {mode === 'relative' ? (
            <Stack direction="row" gap={1}>
              <Field label={t('public-dashboard.settings-configuration.time-range-limit-from', 'From')} noMargin>
                <Input
                  value={from}
                  disabled={disabled}
                  placeholder={t(
                    'public-dashboard.settings-configuration.time-range-limit-from-placeholder',
                    'now-30d'
                  )}
                  data-testid={selectors.LimitTimeRangeFromInput}
                  onChange={(e) => setFrom(e.currentTarget.value)}
                  onBlur={commit}
                  onKeyDown={onCommitKeyDown}
                />
              </Field>
              <Field label={t('public-dashboard.settings-configuration.time-range-limit-to', 'To')} noMargin>
                <Input
                  value={to}
                  disabled={disabled}
                  placeholder={t('public-dashboard.settings-configuration.time-range-limit-to-placeholder', 'now')}
                  data-testid={selectors.LimitTimeRangeToInput}
                  onChange={(e) => setTo(e.currentTarget.value)}
                  onBlur={commit}
                  onKeyDown={onCommitKeyDown}
                />
              </Field>
            </Stack>
          ) : (
            <Stack direction="row" gap={1}>
              <Field label={t('public-dashboard.settings-configuration.time-range-limit-from', 'From')} noMargin>
                <DateTimePicker
                  date={from ? dateTime(Number(from)) : undefined}
                  onChange={(date) => {
                    const next = date !== undefined ? String(dateTime(date).valueOf()) : '';
                    setFrom(next);
                    emit({ from: next });
                  }}
                />
              </Field>
              <Field label={t('public-dashboard.settings-configuration.time-range-limit-to', 'To')} noMargin>
                <DateTimePicker
                  date={to ? dateTime(Number(to)) : undefined}
                  onChange={(date) => {
                    const next = date !== undefined ? String(dateTime(date).valueOf()) : '';
                    setTo(next);
                    emit({ to: next });
                  }}
                />
              </Field>
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  );
};
