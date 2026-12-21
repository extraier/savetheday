import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock('../hooks/useUserProfile', () => ({ useUserProfile: () => ({ tier: 'free', loading: false }) }));

import { UserMenu } from './UserMenu';

const user = { uid: 'u1', email: 'a@example.com' };

function openAt(left, right) {
  render(<UserMenu user={user} onOpenProfile={() => {}} onUpgrade={() => {}} />);
  const trigger = screen.getByTestId('user-menu-trigger');
  trigger.parentElement.getBoundingClientRect = () => ({ left, right, top: 0, bottom: 32, width: right - left, height: 32 });
  fireEvent.click(trigger);
  return screen.getByTestId('user-menu-panel');
}

describe('UserMenu panel alignment', () => {
  it('opens to the right of an avatar near the left edge of a phone', () => {
    window.innerWidth = 390;
    expect(openAt(60, 105).className).toContain('left-0');
  });

  it('stays right-aligned when the avatar is on the right', () => {
    window.innerWidth = 390;
    expect(openAt(330, 380).className).toContain('right-0');
  });
});
