import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmLeave, setLeaveAsker, setLeaveMessage } from '../../lib/leave-guard';

describe('confirmLeave', () => {
  afterEach(() => { setLeaveMessage(null); setLeaveAsker(null); vi.unstubAllGlobals(); });

  it('does not ask when nothing would be lost', async () => {
    const confirm = vi.fn();
    vi.stubGlobal('window', { confirm });
    await expect(confirmLeave()).resolves.toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks with the app dialog when one is registered, and follows the answer', async () => {
    const ask = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    setLeaveAsker(ask);
    setLeaveMessage('Lose it?');
    await expect(confirmLeave()).resolves.toBe(false);
    await expect(confirmLeave()).resolves.toBe(true);
    expect(ask).toHaveBeenCalledWith('Lose it?');
  });

  it('falls back to the browser box before a dialog is registered', async () => {
    vi.stubGlobal('window', { confirm: vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true) });
    setLeaveMessage('Lose it?');
    await expect(confirmLeave()).resolves.toBe(false);
    await expect(confirmLeave()).resolves.toBe(true);
  });
});
