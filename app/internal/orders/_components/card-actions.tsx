'use client';

import { Bike, Check, CircleCheck, Handshake, Package, Truck, X } from 'lucide-react';
import type { OrderAction, OrderActionKey } from '@/lib/orders/actions';
import { cn } from '@/lib/utils';

const ICONS: Record<OrderActionKey, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  confirm: Check, ready: Package, assign: Bike, out_for_delivery: Truck, delivered: CircleCheck, collected: Handshake, failed: X, cancel: X,
};
const RED = 'bg-[#d6202a] hover:bg-primary text-white';
const DARK = 'bg-brand-ink hover:bg-[#3d3432] text-white';
const PLAIN = 'border border-[#e3d6cc] bg-white text-[#1d1716] hover:bg-background';
const STYLE: Record<OrderActionKey, string> = {
  confirm: RED, ready: PLAIN, assign: DARK, out_for_delivery: DARK, delivered: PLAIN, collected: DARK, failed: PLAIN, cancel: PLAIN,
};

/** The buttons of one board card. `blocked` holds back "Mark ready" until the pack check is ticked. */
export function CardActions({ number, actions, placed, pending, blocked, onAct }: {
  number: string;
  actions: OrderAction[];
  /** A new order: cancelling it reads as rejecting it. */
  placed: boolean;
  pending: boolean;
  blocked: boolean;
  onAct: (key: OrderActionKey) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {actions.map((a) => {
        const Icon = ICONS[a.key];
        const held = blocked && a.key === 'ready';
        const label = held ? 'Pack first, then mark ready' : a.key === 'cancel' && placed ? 'Reject' : a.label;
        return (
          <button
            key={a.key}
            type="button"
            onClick={() => onAct(a.key)}
            disabled={held || a.disabled || pending}
            title={a.disabled ? 'Assign a rider first' : undefined}
            aria-label={`${label} ${number}`}
            className={cn('flex-1 min-w-[45%] h-11 px-2 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50', STYLE[a.key])}
          >
            <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />{label}
          </button>
        );
      })}
    </div>
  );
}
