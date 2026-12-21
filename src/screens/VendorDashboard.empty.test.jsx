import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { VendorDashboard } from './VendorDashboard';
import { setUiLang } from '../lib/uiLang';

vi.mock('../lib/firebase', () => ({
  db: {},
  appId: 'test-app',
  auth: {},
  functions: {},
  storage: {},
}));

const props = {
  user: { uid: 'vendor-1' },
  vendor: { uid: 'vendor-1', name: 'E2E Test Studio (do not use)' },
  jobRequests: [],
  loading: false,
  assignedTasks: [],
  assignedRundown: [],
  assignedResources: [],
};

describe('VendorDashboard empty assignment state', () => {
  afterEach(() => { act(() => setUiLang('zh')); });

  it('shows English text when the language is English', () => {
    act(() => setUiLang('en'));
    render(<VendorDashboard {...props} />);
    expect(screen.getByText('No assigned work yet')).toBeTruthy();
    expect(screen.getByText('No help requests yet')).toBeTruthy();
    expect(screen.queryByText('暫時未有指派工作')).toBeNull();
  });

  it('renders the assigned-work panel without a missing icon', () => {
    render(
      <VendorDashboard
        user={{ uid: 'vendor-1' }}
        vendor={{ uid: 'vendor-1', name: 'E2E Test Studio (do not use)' }}
        jobRequests={[]}
        loading={false}
        assignedTasks={[]}
        assignedRundown={[]}
        assignedResources={[]}
      />,
    );
    expect(screen.getByText('暫時未有指派工作')).toBeTruthy();
  });
});
