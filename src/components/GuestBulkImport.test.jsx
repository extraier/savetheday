import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GuestBulkImport } from './GuestBulkImport';

afterEach(() => cleanup());

const HUNDRED = ['姓名\t電話\t人數', ...Array.from({ length: 100 }, (_, i) => `示範${i}\t9${String(i).padStart(7, '0')}\t1`)].join('\n');

function setup(props = {}) {
  const onAddMany = vi.fn(async (rows) => rows.map((_, i) => `new-${i}`));
  const onRemoveMany = vi.fn(async () => true);
  render(<GuestBulkImport guests={[]} onAddMany={onAddMany} onRemoveMany={onRemoveMany} {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /批量匯入嘉賓/ }));
  return { onAddMany, onRemoveMany };
}
const paste = (value) => fireEvent.change(screen.getByLabelText('貼上嘉賓名單'), { target: { value } });

describe('GuestBulkImport', () => {
  it('previews 100 rows, adds nothing until confirmed, and undoes that batch only', async () => {
    const { onAddMany, onRemoveMany } = setup({ guests: [{ id: 'old', name: '示範0', phone: '90000000' }] });
    paste(HUNDRED);
    expect(screen.getByTestId('guest-import-preview').querySelectorAll('tbody tr')).toHaveLength(99);
    expect(screen.getByText(/1 行似乎已經喺名單/)).toBeInTheDocument();
    expect(onAddMany).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '加入 99 個嘉賓' }));
    expect(await screen.findByText('已加入 99 個嘉賓。')).toBeInTheDocument();
    expect(onAddMany.mock.calls[0][0].some((d) => d.name === '示範0')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '復原' }));
    await waitFor(() => expect(screen.queryByText('已加入 99 個嘉賓。')).toBeNull());
    expect(onRemoveMany).toHaveBeenCalledWith(Array.from({ length: 99 }, (_, i) => `new-${i}`));
  });

  it('adds a duplicate only when ticked', () => {
    setup({ guests: [{ id: 'old', name: '示範甲' }] });
    paste('示範甲');
    expect(screen.getByRole('button', { name: '加入 0 個嘉賓' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: '加入 1 個嘉賓' })).toBeEnabled();
  });

  it('reads a CSV file on the device', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    setup();
    const file = new File(['Name,Email\n示範乙,b@example.com'], 'guests.csv', { type: 'text/csv' });
    file.text ??= async () => 'Name,Email\n示範乙,b@example.com';
    fireEvent.change(screen.getByLabelText('揀 Excel 或 CSV 檔'), { target: { files: [file] } });
    expect(await screen.findByText('示範乙')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the preview when saving fails', async () => {
    setup({ onAddMany: async () => null });
    paste('示範甲');
    fireEvent.click(screen.getByRole('button', { name: '加入 1 個嘉賓' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '加入 1 個嘉賓' })).toBeEnabled());
  });
});
