import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const save = vi.fn(async ({ content }) => content);
const upload = vi.fn(async () => 'https://firebasestorage.googleapis.com/v0/b/x/o/new.jpg?alt=media&token=t');
vi.mock('../lib/invitationMedia', async (orig) => ({
  ...(await orig()),
  saveInvitationContent: (args) => save(args),
  uploadInvitationMedia: (args) => upload(args),
  photoToBase64: async () => 'AAAA',
}));

const { InvitationContentEditor } = await import('./InvitationContentEditor');

afterEach(() => { cleanup(); save.mockClear(); upload.mockClear(); });

const experience = { theme: { templateId: 'hongbao', coverUrl: null }, story: { title: '', text: '', photos: [] }, music: null };

describe('InvitationContentEditor', () => {
  it('saves only when something changed, with the edited story', async () => {
    const onToast = vi.fn();
    render(<InvitationContentEditor ownerUid="o1" eventId="e1" experience={experience} onToast={onToast} />);
    const button = screen.getByRole('button', { name: '儲存喜帖內容' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/內容/), { target: { value: '喺圖書館識。' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({ ownerUid: 'o1', eventId: 'e1', content: { story: { text: '喺圖書館識。' } } });
    await waitFor(() => expect(onToast).toHaveBeenCalled());
  });

  it('uploads a picked cover photo and shows it before saving', async () => {
    const { container } = render(<InvitationContentEditor ownerUid="o1" eventId="e1" experience={experience} />);
    const input = container.querySelector('input[type=file][accept="image/*"]:not([multiple])');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(screen.getByAltText('封面相')).toBeInTheDocument());
    expect(upload).toHaveBeenCalledWith({ ownerUid: 'o1', eventId: 'e1', base64: 'AAAA' });
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText('有未儲存嘅改動')).toBeInTheDocument();
  });

  it('tells the couple that guests with the link can see the media', () => {
    render(<InvitationContentEditor ownerUid="o1" eventId="e1" experience={experience} />);
    expect(screen.getByText('相片同音樂會放喺喜帖度，有喜帖連結嘅人都睇到、聽到。')).toBeInTheDocument();
  });
});
