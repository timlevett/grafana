import { PropsWithChildren, useMemo } from 'react';

import { VariableType, VariableHide } from '@grafana/data';
import { selectors } from '@grafana/e2e-selectors';
import { t } from '@grafana/i18n';
import { Combobox, Field } from '@grafana/ui';

import { DashboardScene } from '../../../scene/DashboardScene';

import { getTabsAndRows, TabRowOption } from './getTabsAndRows';

interface Props {
  onChange: (option: VariableHide) => void;
  display: VariableHide;
  type: VariableType;
  minWidth?: number;
  dashboard?: DashboardScene;
  variableName?: string;
  scopeRef?: string;
  onScopeChange?: (ref: string | undefined) => void;
}

export function VariableDisplaySelect({
  onChange,
  display,
  type,
  minWidth = 52,
  dashboard,
  variableName,
  scopeRef,
  onScopeChange,
}: PropsWithChildren<Props>) {
  const tabRowOptions = useMemo<TabRowOption[]>(() => {
    if (!dashboard) {
      return [];
    }
    return getTabsAndRows(dashboard.state.body);
  }, [dashboard]);

  const hasTabsOrRows = tabRowOptions.length > 0;

  const OPTIONS = useMemo(() => {
    const opts = [
      {
        value: VariableHide.dontHide,
        label: t('dashboard-scene.variable-display-select.options.above-dashboard.label', 'Above dashboard'),
      },
      {
        value: VariableHide.hideLabel,
        label: t('dashboard-scene.variable-display-select.options.hidden-label.label', 'Above dashboard, label hidden'),
        description: t(
          'dashboard-scene.variable-display-select.options.hidden-label.description',
          'Above the dashboard, but without showing the name of variable'
        ),
      },
      {
        value: VariableHide.inControlsMenu,
        label: t('dashboard-scene.variable-display-select.options.controls-menu.label', 'Controls menu'),
        description: t(
          'dashboard-scene.variable-display-select.options.controls-menu.description',
          'Visible when the controls menu is open'
        ),
      },
      {
        value: VariableHide.hideVariable,
        label: t('dashboard-scene.variable-display-select.options.hidden.label', 'Hidden'),
        description: t(
          'dashboard-scene.variable-display-select.options.hidden.description',
          'Only visible in edit mode'
        ),
      },
    ];

    if (hasTabsOrRows) {
      opts.splice(3, 0, {
        value: VariableHide.inTabRow,
        label: t('dashboard-scene.variable-display-select.options.in-tab-row.label', 'In a tab/row'),
        description: t(
          'dashboard-scene.variable-display-select.options.in-tab-row.description',
          'Displayed below a specific tab or row header'
        ),
      });
    }

    return opts;
  }, [hasTabsOrRows]);

  const value = useMemo(() => OPTIONS.find((o) => o.value === display)?.value ?? OPTIONS[0].value, [display, OPTIONS]);

  const scopeOptions = useMemo(
    () =>
      tabRowOptions.map((opt) => ({
        value: opt.title,
        label: `${opt.title} (${opt.type})`,
      })),
    [tabRowOptions]
  );

  // Constant variables don't support display options
  if (type === 'constant') {
    return null;
  }

  return (
    <>
      {/* eslint-disable-next-line no-restricted-syntax */}
      <Field label={t('dashboard-scene.variable-display-select.label', 'Display')}>
        <Combobox
          data-testid={selectors.pages.Dashboard.Settings.Variables.Edit.General.generalDisplaySelect}
          options={OPTIONS}
          onChange={(option) => option && onChange(option.value)}
          value={value}
          width="auto"
          minWidth={minWidth}
        />
      </Field>
      {display === VariableHide.inTabRow && hasTabsOrRows && (
        // eslint-disable-next-line no-restricted-syntax
        <Field label={t('dashboard-scene.variable-display-select.scope-label', 'Tab/Row')}>
          <Combobox
            options={scopeOptions}
            onChange={(option) => onScopeChange?.(option?.value)}
            value={scopeRef}
            width="auto"
            minWidth={minWidth}
            placeholder={t('dashboard-scene.variable-display-select.scope-placeholder', 'Select a tab or row')}
          />
        </Field>
      )}
    </>
  );
}
