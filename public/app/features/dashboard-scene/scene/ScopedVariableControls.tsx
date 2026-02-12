import { css } from '@emotion/css';

import { GrafanaTheme2, VariableHide } from '@grafana/data';
import { config } from '@grafana/runtime';
import { sceneGraph } from '@grafana/scenes';
import { useStyles2 } from '@grafana/ui';

import { DashboardScene } from './DashboardScene';
import { VariableValueSelectWrapper } from './VariableControls';

interface ScopedVariableControlsProps {
  scopeTitle: string;
  dashboard: DashboardScene;
}

export function ScopedVariableControls({ scopeTitle, dashboard }: ScopedVariableControlsProps) {
  const { variableDisplayScopes, isEditing } = dashboard.useState();
  const { variables } = sceneGraph.getVariables(dashboard)?.useState() ?? { variables: [] };
  const styles = useStyles2(getStyles);
  const isEditingNewLayouts = isEditing && config.featureToggles.dashboardNewLayouts;

  if (!variableDisplayScopes) {
    return null;
  }

  const scopedVariables = variables.filter(
    (v) => v.state.hide === VariableHide.inTabRow && variableDisplayScopes[v.state.name] === scopeTitle
  );

  if (scopedVariables.length === 0) {
    return null;
  }

  return (
    <div className={styles.container}>
      {scopedVariables.map((variable) => (
        <VariableValueSelectWrapper
          key={variable.state.key}
          variable={variable}
          isEditingNewLayouts={isEditingNewLayouts}
        />
      ))}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  container: css({
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(0.5),
    padding: theme.spacing(1, 0),
  }),
});
