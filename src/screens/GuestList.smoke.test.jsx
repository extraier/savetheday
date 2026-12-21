// Smoke test: render <GuestList> exactly as App.jsx does at line 860
// and confirm it produces DOM content. Catches runtime errors that the
// linter misses (e.g. undefined methods on real Firebase objects,
// brittle destructuring, etc.).
//
// 2026-07-23 — The GuestList now renders the same data twice: once
// as a card stack (mobile, md:hidden) and once as a table
// (desktop, hidden md:block). JSDOM doesn't respect Tailwind's
// responsive breakpoints so both layouts appear in the DOM
// during tests, so the assertions must use getAllByText.
import { afterEach, describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { setUiLang } from '../lib/uiLang';
import { GuestList } from './GuestList';

const baseProps = {
  guests: [
    {
      id: 'g1', guestId: 'ABC001', name: '陳大文',
      group: '新郎朋友', tableNumber: 'T1',
      hasGifted: true, giftAmount: 1000,
      hasAttended: false, isHouseholdParent: false,
    },
    {
      id: 'g2', guestId: 'ABC002', name: '李小花',
      group: '新娘朋友', tableNumber: 'T2',
      hasGifted: false, giftAmount: 0,
      hasAttended: true, isHouseholdParent: true,
      householdId: 'ABC002',
    },
  ],
  userRole: 'owner',
  helperPerms: null,
  newGuestForm: { name: '', group: '' },
  onNewGuestFormChange: () => {},
  onAddGuest: () => {},
  familyForm: { name: '', memberCount: 0 },
  onFamilyFormChange: () => {},
  onAddFamily: () => {},
  onPreviewAsGuest: () => {},
  onShowQr: () => {},
  onCheckIn: () => {},
  onOpenInvitationEditor: () => {},
  onEditGuest: () => {},
};

describe('GuestList smoke — App.jsx line 860 render', () => {
  it('renders title and guests for owner', () => {
    render(<GuestList {...baseProps} />);
    expect(screen.getByText(/嘉賓名單與座位表/)).toBeTruthy();
    // Responsive dual-render means names appear in both the card
    // stack and the table — assert presence with getAllByText.
    expect(screen.getAllByText('陳大文').length).toBeGreaterThan(0);
    expect(screen.getAllByText('李小花').length).toBeGreaterThan(0);
  });

  it('searches by name, phone or email, including family members', () => {
    const guests = [
      ...baseProps.guests,
      { id: 'g3', guestId: 'ABC003', name: '張三', phone: '+852 9876 5432', email: 'zhang@example.com', group: '同事' },
      { id: 'g4', guestId: 'ABC004', name: '李小狗', householdId: 'ABC002', group: '新娘朋友' },
    ];
    render(<GuestList {...baseProps} guests={guests} />);
    const box = screen.getByRole('textbox', { name: '搜尋嘉賓' });
    fireEvent.change(box, { target: { value: '9876 5432' } });
    expect(screen.getAllByText('張三').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('陳大文')).toHaveLength(0);
    fireEvent.change(box, { target: { value: 'ZHANG@' } });
    expect(screen.getAllByText('張三').length).toBeGreaterThan(0);
    fireEvent.change(box, { target: { value: '小狗' } });
    expect(screen.getAllByText('李小花').length).toBeGreaterThan(0);
    fireEvent.change(box, { target: { value: '冇呢個人' } });
    expect(screen.getAllByText('搵唔到符合嘅嘉賓').length).toBeGreaterThan(0);
  });

  it('offers the export to the couple only', () => {
    const { unmount } = render(<GuestList {...baseProps} />);
    expect(screen.getByRole('button', { name: '匯出名單' })).toBeTruthy();
    unmount();
    render(<GuestList {...baseProps} userRole="helper" helperPerms={{ canViewGuestList: true }} />);
    expect(screen.queryByRole('button', { name: '匯出名單' })).toBeNull();
  });

  it('names the add-guest dropdowns', () => {
    render(<GuestList {...baseProps} />);
    expect(screen.getByRole('combobox', { name: '組別' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '人數' })).toBeTruthy();
  });

  it('renders empty state for guests=[]', () => {
    render(<GuestList {...baseProps} guests={[]} />);
    // Empty state also shows in both layouts — use getAllByText.
    expect(screen.getAllByText(/尚未加入任何嘉賓/).length).toBeGreaterThan(0);
  });

  it('hides the gift amount from a helper without canViewGiftAmount', () => {
    render(
      <GuestList
        {...baseProps}
        helperPerms={{ canViewGuestList: true, canViewGiftAmount: false }}
      />,
    );
    expect(screen.queryByText(/🧧 1000/)).toBeNull();
    expect(screen.getAllByText('陳大文').length).toBeGreaterThan(0);
  });

  it('renders identically for owner userRole', () => {
    const { container: a } = render(<GuestList {...baseProps} />);
    // Count both table rows AND cards (since both render in JSDOM)
    const tableRows = a.querySelectorAll('tbody tr').length;
    const cards = a.querySelectorAll('[aria-label*="展開"], [aria-label*="收埋"]').length;
    expect(tableRows + cards).toBeGreaterThan(0);
  });
});

describe('GuestList RSVP', () => {
  const guests = [
    { id: 'r1', guestId: 'R1', name: '甲示範', group: '同事', headCount: 2, rsvpStatus: 'attending', rsvpPartySize: 2, rsvpMealChoice: '素食' },
    { id: 'r2', guestId: 'R2', name: '乙示範', group: '同事', headCount: 1 },
  ];
  it('shows counts and filters to guests who have not replied', () => {
    const { container } = render(<GuestList {...baseProps} guests={guests} rsvpConfig={{ enabled: true }} />);
    const view = within(container);
    expect(view.getByText(/出席人數 2 位/)).toBeTruthy();
    expect(view.getAllByText('出席 2 位').length).toBeGreaterThan(0);
    expect(view.getAllByText('素食').length).toBeGreaterThan(0);
    fireEvent.click(view.getByRole('button', { name: '未回覆 1' }));
    expect(view.queryByText('甲示範')).toBeNull();
    expect(view.getAllByText('乙示範').length).toBeGreaterThan(0);
  });
  it('offers to open RSVP, and shows no reply chips, while it is off', () => {
    const { container } = render(
      <GuestList {...baseProps} guests={[guests[1]]} onOpenRsvpSettings={() => {}} />,
    );
    expect(within(container).getByRole('button', { name: '開放 RSVP' })).toBeTruthy();
    expect(within(container).queryByText('未回覆')).toBeNull();
  });

  it('shows English labels but keeps the stored group values in Chinese', () => {
    act(() => setUiLang('en'));
    render(<GuestList {...baseProps} />);
    expect(screen.getAllByText('Add guest').length).toBeGreaterThan(0);
    const option = screen.getAllByRole('option', { name: "Groom's family" })[0];
    expect(option.value).toBe('男家親戚');
  });
});

afterEach(() => act(() => setUiLang('zh')));
