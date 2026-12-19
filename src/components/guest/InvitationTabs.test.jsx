import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PersonalGuestPortal } from '../../screens/PersonalGuestPortal';
import { eventWindow, googleCalendarUrl, weddingIcs } from '../../lib/invitationCalendar';
import { chineseDateLabel, daysUntil } from './InvitationTabs';

afterEach(() => cleanup());

const guest = { guestId: 'G1', id: 'g1', name: '示範嘉賓', tableNumber: '8', qOwner: 'o', qEvent: 'e', rsvpStatus: 'pending', invitedCount: 2 };
const base = {
  guest,
  eventName: '示範婚宴',
  eventDate: '2027-03-14',
  eventTime: '18:30',
  eventVenue: '示範酒店',
  eventAddress: '香港某道1號',
  rsvpConfig: { enabled: true, allowPartySize: true, maxPartySize: 10, mealOptions: [], allowNote: false },
  onRequestRedPacket: () => {},
  onUpload: () => {},
  entryUrl: 'https://example.invalid/?o=o&e=e&g=G1',
};

describe('add to calendar', () => {
  it('turns Hong Kong time into UTC and lasts four hours', () => {
    const w = eventWindow('2027-03-14', '18:30');
    expect(w.start.toISOString()).toBe('2027-03-14T10:30:00.000Z');
    expect(w.end.toISOString()).toBe('2027-03-14T14:30:00.000Z');
    expect(eventWindow('2027-02-31', '18:30')).toBeNull();
  });

  it('writes a valid .ics with escaped text and CRLF lines', () => {
    const ics = weddingIcs({ title: '大文, 美美; 婚宴', dateStr: '2027-03-14', timeStr: '18:30', venue: '示範酒店', address: '某道1號', uid: 'e1', now: new Date('2027-01-01T00:00:00Z') });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics).toContain('DTSTART:20270314T103000Z\r\n');
    expect(ics).toContain('DTEND:20270314T143000Z\r\n');
    expect(ics).toContain('SUMMARY:大文\\, 美美\\; 婚宴\r\n');
    expect(ics).toContain('LOCATION:示範酒店\\, 某道1號\r\n');
    expect(ics).toContain('UID:e1@savetheday.io');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('makes an all-day event when there is no time, and nothing without a date', () => {
    expect(weddingIcs({ dateStr: '2027-03-14' })).toContain('DTSTART;VALUE=DATE:20270314\r\nDTEND;VALUE=DATE:20270315');
    expect(weddingIcs({ dateStr: '' })).toBe('');
    const url = new URL(googleCalendarUrl({ title: '婚宴', dateStr: '2027-03-14', timeStr: '18:30', venue: '示範酒店' }));
    expect(url.searchParams.get('dates')).toBe('20270314T103000Z/20270314T143000Z');
    expect(url.searchParams.get('location')).toBe('示範酒店');
  });

  it('labels dates and counts days in Hong Kong time', () => {
    expect(chineseDateLabel('2027-03-14')).toBe('2027年3月14日（星期日）');
    expect(daysUntil('2027-03-14', Date.parse('2027-03-13T17:00:00Z'))).toBe(0);
    expect(daysUntil('2027-03-14', Date.parse('2027-03-13T15:00:00Z'))).toBe(1);
  });
});

describe('themed invitation', () => {
  it('keeps the original page when no theme is chosen', () => {
    render(<PersonalGuestPortal {...base} />);
    expect(screen.queryByTestId('invitation-cover-screen')).toBeNull();
    expect(screen.getByText('您的專屬座位')).toBeInTheDocument();
  });

  it('opens on a cover, then shows the guest only their own table', () => {
    render(<PersonalGuestPortal {...base} invitationTemplate="hongbao" />);
    expect(screen.getByTestId('invitation-cover-screen')).toHaveTextContent('誠邀 示範嘉賓');
    expect(screen.getByText('2027年3月14日（星期日）')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    expect(screen.getByText('第 8 枱')).toBeInTheDocument();
    expect(screen.getByTestId('guest-rsvp-card')).toBeInTheDocument();
    expect(screen.queryByText('預覽模式：嘉賓會見到呢個樣，回覆同留言唔會送出')).toBeNull();
  });

  it('moves between tabs and keeps every guest function', () => {
    const onSaveGuestMessage = vi.fn();
    render(<PersonalGuestPortal {...base} invitationTemplate="ivory" onSaveGuestMessage={onSaveGuestMessage} />);
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    fireEvent.click(screen.getByRole('button', { name: '日程' }));
    expect(screen.getByRole('button', { name: /加入行事曆/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Google 日曆/ })).toHaveAttribute('href', expect.stringContaining('calendar.google.com'));
    fireEvent.click(screen.getByRole('button', { name: '祝福' }));
    expect(screen.getByTestId('guest-message-card')).toBeInTheDocument();
    expect(screen.getByText(/電子人情/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '相片' }));
    expect(screen.getByText('現場相片分享')).toBeInTheDocument();
  });

  it('plays the opening doors once, then removes them', () => {
    vi.useFakeTimers();
    try {
      render(<PersonalGuestPortal {...base} invitationTemplate="hongbao" />);
      fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
      expect(screen.getByTestId('invitation-doors')).toBeInTheDocument();
      expect(screen.getByText('第 8 枱')).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(screen.queryByTestId('invitation-doors')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks the couple preview and blocks sending', () => {
    render(<PersonalGuestPortal {...base} invitationTemplate="garden" rsvpPreview onExitPreview={() => {}} />);
    expect(screen.getByText('預覽模式：嘉賓會見到呢個樣，回覆同留言唔會送出')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    expect(screen.getByRole('button', { name: '送出回覆' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '祝福' }));
    expect(screen.queryByTestId('guest-message-card')).toBeNull();
  });
});

describe('couple photos, story and music', () => {
  const content = {
    coverUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/c.jpg?alt=media&token=t',
    story: { title: '我們的故事', text: '喺圖書館識。', photos: ['https://firebasestorage.googleapis.com/v0/b/x/o/1.jpg', 'https://firebasestorage.googleapis.com/v0/b/x/o/2.jpg'] },
    music: { url: 'https://firebasestorage.googleapis.com/v0/b/x/o/m.mp3', title: '示範歌' },
  };

  it('puts the couple photo on the cover', () => {
    render(<PersonalGuestPortal {...base} invitationTemplate="hongbao" invitationContent={content} />);
    expect(screen.getByAltText('新人相')).toHaveAttribute('src', content.coverUrl);
  });

  it('shows the story and album, and opens a photo large', () => {
    render(<PersonalGuestPortal {...base} invitationTemplate="ivory" invitationContent={content} />);
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    fireEvent.click(screen.getByRole('button', { name: '相片' }));
    expect(screen.getByTestId('invitation-story')).toHaveTextContent('喺圖書館識。');
    fireEvent.click(screen.getByRole('button', { name: '睇大第 2 張相' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('相簿第 2 張，共 2 張');
    fireEvent.click(screen.getByRole('button', { name: '下一張' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName('相簿第 1 張，共 2 張');
    fireEvent.click(screen.getByRole('button', { name: '閂相' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps music off and undownloaded until the guest taps', () => {
    const { container } = render(<PersonalGuestPortal {...base} invitationTemplate="garden" invitationContent={content} startOpen />);
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    const audio = container.ownerDocument.querySelector('audio');
    expect(audio).toHaveAttribute('preload', 'none');
    expect(audio.autoplay).toBe(false);
    expect(screen.getByRole('button', { name: '播放音樂：示範歌' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('hides the story block when there is nothing to show', () => {
    render(<PersonalGuestPortal {...base} invitationTemplate="ivory" invitationContent={{ coverUrl: null, story: { title: '', text: '', photos: [] }, music: null }} />);
    fireEvent.click(screen.getByRole('button', { name: '查看邀請函' }));
    fireEvent.click(screen.getByRole('button', { name: '相片' }));
    expect(screen.queryByTestId('invitation-story')).toBeNull();
    expect(screen.queryByRole('button', { name: /播放音樂/ })).toBeNull();
  });
});
