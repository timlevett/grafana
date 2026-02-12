import { RowsLayoutManager } from '../../../scene/layout-rows/RowsLayoutManager';
import { TabsLayoutManager } from '../../../scene/layout-tabs/TabsLayoutManager';
import { DashboardLayoutManager } from '../../../scene/types/DashboardLayoutManager';

export interface TabRowOption {
  title: string;
  type: 'tab' | 'row';
}

/**
 * Recursively walks a dashboard layout to find all tabs and rows.
 * Returns a flat list of { title, type } options for scoping variables.
 */
export function getTabsAndRows(body: DashboardLayoutManager): TabRowOption[] {
  const results: TabRowOption[] = [];
  collectTabsAndRows(body, results);
  return results;
}

function collectTabsAndRows(layout: DashboardLayoutManager, results: TabRowOption[]) {
  if (layout instanceof TabsLayoutManager) {
    for (const tab of layout.state.tabs) {
      if (tab.state.title) {
        results.push({ title: tab.state.title, type: 'tab' });
      }
      collectTabsAndRows(tab.state.layout, results);
    }
  } else if (layout instanceof RowsLayoutManager) {
    for (const row of layout.state.rows) {
      if (row.state.title) {
        results.push({ title: row.state.title, type: 'row' });
      }
      collectTabsAndRows(row.state.layout, results);
    }
  }
  // For GridLayout, AutoGridLayout, etc. - no tabs/rows to collect
}
