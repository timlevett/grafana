import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { selectors as e2eSelectors } from '@grafana/e2e-selectors';

import { TimeRangeLimitField } from './TimeRangeLimitField';

const selectors = e2eSelectors.pages.ShareDashboardModal.PublicDashboard;

describe('TimeRangeLimitField', () => {
  it('renders nothing when the time picker is disabled', () => {
    const { container } = render(<TimeRangeLimitField enabled={false} onChange={jest.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('emits the limit once both relative bounds are set and the field is blurred', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<TimeRangeLimitField enabled onChange={onChange} />);

    await user.click(screen.getByTestId(selectors.LimitTimeRangeSwitch));
    await user.type(screen.getByTestId(selectors.LimitTimeRangeFromInput), 'now-30d');
    await user.type(screen.getByTestId(selectors.LimitTimeRangeToInput), 'now');
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith({ from: 'now-30d', to: 'now' });
  });

  it('emits no limit when the switch is turned off', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<TimeRangeLimitField enabled value={{ from: 'now-30d', to: 'now' }} onChange={onChange} />);

    await user.click(screen.getByTestId(selectors.LimitTimeRangeSwitch));

    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
