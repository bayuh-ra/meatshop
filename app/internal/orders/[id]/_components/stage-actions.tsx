'use client';

import type { OrderAction, OrderActionKey } from '@/lib/orders/actions';
import { DarkButton, LightButton, RedButton } from '@/app/internal/orders/[id]/_components/parts';

/** Lifecycle buttons of the order page. `blocked` holds back "Mark ready" until the pack check is ticked. */
export function StageActions({ actions, placed, blocked, pending, onAct }: {
  actions: OrderAction[];
  /** A new order: cancelling it reads as rejecting it, and sits on the dark banner. */
  placed: boolean;
  blocked: boolean;
  pending: boolean;
  onAct: (key: OrderActionKey) => void;
}) {
  // The first move forward that can be pressed is the red one.
  const primary = actions.find((a) => !a.disabled && a.key !== 'cancel' && a.key !== 'failed')?.key;
  return (
    <>
      {actions.map((a) => {
        const held = blocked && a.key === 'ready';
        const label = held ? 'Pack first, then mark ready' : a.key === 'cancel' ? (placed ? 'Reject' : 'Cancel order') : a.label;
        const props = {
          disabled: held || a.disabled || pending,
          title: a.disabled ? 'Assign a rider first' : undefined,
          onClick: () => onAct(a.key),
        };
        if (a.key === 'cancel' && !placed) return <LightButton key={a.key} tone="danger" className="sm:h-11 rounded-xl" {...props}>{label}</LightButton>;
        const Button = a.key === primary ? RedButton : DarkButton;
        return <Button key={a.key} {...props}>{label}</Button>;
      })}
    </>
  );
}
