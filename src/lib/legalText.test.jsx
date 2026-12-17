import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LegalNotice } from '../screens/LegalNotice';
import { LEGAL_TEXT } from './legalText';

describe('legal text', () => {
  it('has the same structure in both languages', () => {
    const shape = (sections) =>
      sections.map((section) => section.map((b) => (Array.isArray(b) ? b.length : typeof b)));
    for (const { zh, en } of Object.values(LEGAL_TEXT)) expect(shape(en)).toEqual(shape(zh));
  });

  it('shows no prices, because the Android app opens these pages', () => {
    expect(JSON.stringify(LEGAL_TEXT)).not.toMatch(/\$\s?\d|HK\$|港幣/);
  });

  it('renders the merchant terms, and keeps the notice for pages with no text', async () => {
    const { unmount } = render(<LegalNotice page="vendor-terms" />);
    expect(await screen.findByText('6. 收費')).toBeTruthy();
    unmount();
    render(<LegalNotice page="terms" />);
    expect(screen.getByText(/尚未在應用程式內刊登/)).toBeTruthy();
  });
});
