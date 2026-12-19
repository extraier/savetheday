import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PersonalGuestPortal } from '../../screens/PersonalGuestPortal';

afterEach(() => cleanup());

const guest = { guestId: 'G1', name: '示範嘉賓', tableNumber: '3', invitedCount: 2, rsvpStatus: 'pending' };
const config = {
  enabled: true, allowPartySize: true, maxPartySize: 10, allowNote: true,
  mealOptions: ['中餐', '素食'], deadlineAt: Date.now() + 5 * 86_400_000,
};
const show = (props) => render(<PersonalGuestPortal guest={guest} rsvpConfig={config} {...props} />);
const send = () => screen.getByRole('button', { name: '送出回覆' });

describe('RSVP with the ceremony asked separately', () => {
  it('needs both answers, sends the ceremony one and shows both', async () => {
    const onSubmitRsvp = vi.fn().mockResolvedValue({ ok: true, partySize: 2, ceremony: 'attending' });
    show({ rsvpConfig: { ...config, askCeremony: true }, onSubmitRsvp });
    expect(screen.getByText('您會出席證婚／儀式嗎？')).toBeInTheDocument();
    const [ceremonyYes, banquetYes] = screen.getAllByLabelText('會出席');
    fireEvent.click(banquetYes);
    expect(send()).toBeDisabled();
    fireEvent.click(ceremonyYes);
    fireEvent.click(screen.getByLabelText('中餐'));
    fireEvent.click(send());
    expect(await screen.findByText('婚宴：您會出席，共 2 位')).toBeInTheDocument();
    expect(screen.getByText('證婚／儀式：會出席')).toBeInTheDocument();
    expect(onSubmitRsvp).toHaveBeenCalledWith({ status: 'attending', partySize: 2, mealChoice: '中餐', note: '', ceremony: 'attending' });
  });

  it('does not ask about the ceremony unless the couple turned it on', () => {
    show({ onSubmitRsvp: vi.fn() });
    expect(screen.queryByText('您會出席證婚／儀式嗎？')).toBeNull();
    expect(screen.getByText('您會出席嗎？')).toBeInTheDocument();
  });
});

describe('RSVP in the guest portal', () => {
  it('sends a reply for two, then shows it and lets the guest change it', async () => {
    const onSubmitRsvp = vi.fn().mockResolvedValue({ ok: true, partySize: 2 });
    show({ onSubmitRsvp });
    expect(send()).toBeDisabled();
    fireEvent.click(screen.getByLabelText('會出席'));
    expect(screen.getByTestId('rsvp-party-size')).toHaveTextContent('2');
    expect(screen.getByRole('button', { name: '增加一位' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('素食'));
    fireEvent.click(send());
    expect(await screen.findByText('您會出席，共 2 位')).toBeInTheDocument();
    expect(onSubmitRsvp).toHaveBeenCalledWith({ status: 'attending', partySize: 2, mealChoice: '素食', note: '' });
    fireEvent.click(screen.getByRole('button', { name: '更改回覆' }));
    fireEvent.click(screen.getByLabelText('未能出席'));
    expect(screen.queryByTestId('rsvp-party-size')).toBeNull();
  });

  it('shows the earlier reply on a later visit', () => {
    show({ guest: { ...guest, rsvpStatus: 'declined', rsvpPartySize: 0 }, onSubmitRsvp: vi.fn() });
    expect(screen.getByText('您未能出席')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '更改回覆' }));
    fireEvent.click(screen.getByLabelText('會出席'));
    expect(screen.getByTestId('rsvp-party-size')).toHaveTextContent('2');
  });

  it('has no form after the deadline, including a numeric one', () => {
    show({ rsvpConfig: { ...config, deadlineAt: Date.now() - 1000 }, onSubmitRsvp: vi.fn() });
    expect(screen.getByText(/截止。/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '送出回覆' })).toBeNull();
  });

  it('explains a reply the server refuses as late', async () => {
    const onSubmitRsvp = vi.fn().mockRejectedValue(
      Object.assign(new Error('RSVP deadline passed'), { code: 'functions/deadline-exceeded' }),
    );
    show({ onSubmitRsvp });
    fireEvent.click(screen.getByLabelText('未能出席'));
    fireEvent.click(send());
    expect(await screen.findByRole('alert')).toHaveTextContent('回覆期限已過');
  });

  it('cannot send from the couple preview', () => {
    const onSubmitRsvp = vi.fn();
    show({ rsvpPreview: true, onSubmitRsvp });
    fireEvent.click(screen.getByLabelText('會出席'));
    expect(send()).toBeDisabled();
    fireEvent.submit(send().closest('form'));
    expect(onSubmitRsvp).not.toHaveBeenCalled();
  });

  it('stays hidden while RSVP is off', () => {
    show({ rsvpConfig: { ...config, enabled: false } });
    expect(screen.queryByTestId('guest-rsvp-card')).toBeNull();
  });
});
