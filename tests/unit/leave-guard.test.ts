import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirmLeave, setLeaveMessage } from '../../lib/leave-guard';

describe('confirmLeave', () => {
  afterEach(() => { setLeaveMessage(null); vi.unstubAllGlobals(); });
  it('does not ask when nothing would be lost', () => {
    const confirm = vi.fn();
    vi.stubGlobal('window', { confirm });
    expect(confirmLeave()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });
  it('asks, and follows the answer', () => {
    vi.stubGlobal('window', { confirm: vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true) });
    setLeaveMessage('Lose it?');
    expect([confirmLeave(), confirmLeave()]).toEqual([false, true]);
  });
});
