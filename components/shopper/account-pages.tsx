'use client';

// My account pages (customer website): shared layout with the left menu, Personal details,
// Saved addresses, Payment methods, Notifications (+ stock alerts) and Sign-in & security.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bell, BriefcaseBusiness, ChevronRight, CreditCard, House, KeyRound, LogOut, MapPin, ReceiptText, ShieldCheck, Smartphone, User,
} from 'lucide-react';
import type { Address } from '@/types';
import { PasswordForm } from '@/components/auth/password-form';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { Container, Sheet, useMe, useShop } from './shared';
import { PushToggle } from './push-toggle';
import { googleSignInEnabled } from '@/constants/flags';
import { customerInitials, customerSinceLabel, fmtPhonePH } from './account-helpers';

// ---------- shared styles ----------
const outlineBtn = 'h-12 px-5 rounded-lg border border-brand-ink bg-white text-brand-ink text-[15px] font-semibold hover:bg-[#f5f1ec] flex items-center justify-center gap-2 transition';

type NavKey = 'profile' | 'addresses' | 'payments' | 'notifications' | 'security' | 'orders';
const NAV: { key: NavKey; label: string; href: string; icon: typeof User }[] = [
  { key: 'profile', label: 'Personal details', href: '/account', icon: User },
  { key: 'addresses', label: 'Saved addresses', href: '/account/addresses', icon: MapPin },
  { key: 'payments', label: 'Payment methods', href: '/account/payments', icon: CreditCard },
  { key: 'notifications', label: 'Notifications', href: '/account/notifications', icon: Bell },
  { key: 'security', label: 'Login & security', href: '/account/security', icon: ShieldCheck },
  { key: 'orders', label: 'My orders', href: '/my-orders', icon: ReceiptText },
];

// ====================== LAYOUT ======================
export function AccountLayout({ active, children }: { active: NavKey; children: React.ReactNode }) {
  const me = useMe();
  const pills = useRef<HTMLElement>(null);
  // Phone: bring the current page's pill into view in the sideways menu.
  useEffect(() => {
    const nav = pills.current;
    const on = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - 16;
  }, [active]);
  return (
    <Container className="max-w-[1280px] pt-4 md:pt-6 pb-4">
      <nav aria-label="Breadcrumb" className="text-sm text-gray-600 flex items-center gap-2">
        <Link href="/" className="hover:text-primary">Home</Link>
        <ChevronRight className="w-3.5 h-3.5 text-gray-400" aria-hidden />
        <span className="font-semibold text-brand-ink" aria-current="page">My account</span>
      </nav>

      <div className="flex items-center gap-4 md:gap-5 mt-5 md:mt-7">
        <span className="w-14 h-14 md:w-[70px] md:h-[70px] rounded-full bg-[#b5121b] text-white text-lg md:text-[22px] font-bold flex items-center justify-center shrink-0" aria-hidden>{customerInitials(me)}</span>
        <div className="min-w-0">
          <h1 className="text-2xl md:text-[32px] leading-tight font-semibold text-brand-ink truncate">{me.name}</h1>
          <p className="text-sm md:text-[15px] text-gray-600 mt-0.5">
            {fmtPhonePH(me.mobile)}<span className="hidden min-[400px]:inline"> · </span><br className="min-[400px]:hidden" />Customer since {customerSinceLabel(me)}
          </p>
        </div>
      </div>

      <div className="mt-6 md:mt-10 grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)] gap-4 lg:gap-5 items-start">
        {/* Phone: menu scrolls sideways */}
        <nav ref={pills} aria-label="My account" className="md:hidden -mx-4 px-4 flex gap-2 overflow-x-auto fm-noscroll">
          {NAV.map(({ key, label, href, icon: Icon }) => (
            <Link key={key} href={href} aria-current={key === active ? 'page' : undefined}
              className={cn('shrink-0 h-10 px-3.5 rounded-full border text-sm flex items-center gap-1.5 whitespace-nowrap',
                key === active ? 'bg-brand-ink border-brand-ink text-white font-semibold' : 'bg-[#fffdfb] border-[#eadfd6] text-brand-ink')}>
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        {/* Tablet / desktop: menu card */}
        <nav aria-label="My account" className="hidden md:block rounded-lg border border-[#eadfd6] bg-[#fffdfb] overflow-hidden md:sticky md:top-[132px]">
          {NAV.map(({ key, label, href, icon: Icon }) => {
            const on = key === active;
            return (
              <Link key={key} href={href} aria-current={on ? 'page' : undefined}
                className={cn('h-[57px] pl-5 pr-4 flex items-center gap-3.5 text-[15px] lg:text-base border-b border-[#eadfd6] last:border-b-0 border-l-[3px] transition',
                  on ? 'border-l-primary bg-[#f5f1ec] font-semibold text-brand-ink' : 'border-l-transparent text-brand-ink/85 hover:bg-[#f9f5f1]')}>
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.75} aria-hidden /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </Container>
  );
}

/** Right-hand content card: title + grey subtitle, divider, body. */
export function AccountCard({ title, sub, action, children, footer, bodyClass }: {
  title: string; sub?: string; action?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; bodyClass?: string;
}) {
  return (
    <section className="rounded-lg border border-[#eadfd6] bg-[#fffdfb] overflow-hidden">
      <header className="px-4 md:px-6 py-4 md:py-5 border-b border-[#eadfd6] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl md:text-[22px] font-semibold text-brand-ink">{title}</h2>
          {sub && <p className="text-sm text-gray-600 mt-0.5">{sub}</p>}
        </div>
        {action}
      </header>
      <div className={cn('p-4 md:p-6', bodyClass)}>{children}</div>
      {footer && <div className="px-4 md:px-6 py-4 border-t border-[#eadfd6] flex justify-end">{footer}</div>}
    </section>
  );
}

/** For parts of the account that are not saved in the database yet. */
function NotAvailable({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-muted p-4">
      <p className="text-sm font-semibold text-brand-ink">Not available yet</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

// ====================== PERSONAL DETAILS ======================
export function PersonalDetailsScreen() {
  const me = useMe();
  const rows = [
    ['Full name', me.name],
    ['Username', me.username ?? '—'],
    ['Email', me.email],
    ['Mobile number', fmtPhonePH(me.mobile)],
  ];
  return (
    <AccountLayout active="profile">
      <AccountCard title="Personal details" sub="Used for orders, receipts and delivery contact." bodyClass="space-y-5">
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
          {rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 text-base font-medium text-brand-ink break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <NotAvailable>You cannot change these details online for now.</NotAvailable>
      </AccountCard>
    </AccountLayout>
  );
}

// ====================== SAVED ADDRESSES ======================
const addressIcon = (label: Address['label']) => (label === 'Home' ? House : label === 'Office' || label === 'Work' ? BriefcaseBusiness : MapPin);

export function SavedAddressesScreen() {
  const { addresses } = useMe();
  return (
    <AccountLayout active="addresses">
      <AccountCard title="Saved addresses" sub="Where we deliver your orders." bodyClass="space-y-5">
        {addresses.length === 0 ? (
          <p className="text-[15px] text-muted-foreground">No saved addresses yet.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {addresses.map((a, i) => {
              const Icon = addressIcon(a.label);
              return (
                <article key={`${i}-${a.line}`} className="rounded-lg border border-border p-4 md:p-5 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-5 h-5 text-brand-ink shrink-0" strokeWidth={1.75} aria-hidden />
                    <h3 className="text-[17px] font-semibold text-brand-ink">{a.label}</h3>
                  </div>
                  <p className="text-[15px] text-brand-ink mt-2.5 break-words">{a.line}</p>
                  {a.landmark && <p className="text-[13px] text-muted-foreground mt-2 break-words">{a.landmark}</p>}
                </article>
              );
            })}
          </div>
        )}
        <NotAvailable>You cannot add or change addresses online for now.</NotAvailable>
      </AccountCard>
    </AccountLayout>
  );
}

// ====================== PAYMENT METHODS ======================
export function PaymentMethodsScreen() {
  return (
    <AccountLayout active="payments">
      <AccountCard title="Payment methods">
        <NotAvailable>Saving payment methods will open with online ordering.</NotAvailable>
      </AccountCard>
    </AccountLayout>
  );
}

// ====================== NOTIFICATIONS ======================
export function NotificationSettingsScreen() {
  return (
    <AccountLayout active="notifications">
      <AccountCard title="Notifications">
        <PushToggle />
      </AccountCard>
      <AccountCard title="More settings">
        <NotAvailable>Message settings and stock alerts will open with online ordering.</NotAvailable>
      </AccountCard>
    </AccountLayout>
  );
}

// ====================== SIGN-IN & SECURITY ======================
export function SecurityScreen() {
  const me = useMe();
  const { signOut, flash } = useShop();
  const [pw, setPw] = useState(false);
  const signOutEverywhere = async () => {
    const { error } = await authClient.revokeOtherSessions();
    if (error) { flash('Could not sign out your other devices. Please try again.', 'err'); return; }
    signOut();
    flash('Signed out of all devices', 'info');
  };
  const row = 'px-4 md:px-6 py-4 border-b border-[#eadfd6] last:border-b-0 flex flex-wrap items-center gap-x-4 gap-y-3';
  return (
    <AccountLayout active="security">
      <AccountCard title="Login & security" sub="How you log in to your account." bodyClass="p-0 md:p-0">
        <div className={row}>
          <Smartphone className="w-5 h-5 text-brand-ink shrink-0" strokeWidth={1.75} aria-hidden />
          <div className="flex-1 min-w-[160px]">
            <p className="text-[15px] font-semibold text-brand-ink">Mobile number</p>
            <p className="text-[13px] text-gray-600">{fmtPhonePH(me.mobile)} · for calls and texts about your orders</p>
          </div>
        </div>
        <div className={row}>
          <KeyRound className="w-5 h-5 text-brand-ink shrink-0" strokeWidth={1.75} aria-hidden />
          <div className="flex-1 min-w-[160px]">
            <p className="text-[15px] font-semibold text-brand-ink">Username and password</p>
            <p className="text-[13px] text-gray-600">{me.username ?? '—'}</p>
          </div>
          <button type="button" onClick={() => setPw(true)} className={cn(outlineBtn, 'h-10 px-4 text-sm')}>Change password</button>
        </div>
        {googleSignInEnabled && me.googleEmail && (
          <div className={row}>
            <User className="w-5 h-5 text-brand-ink shrink-0" strokeWidth={1.75} aria-hidden />
            <div className="flex-1 min-w-[160px]">
              <p className="text-[15px] font-semibold text-brand-ink">Google account</p>
              <p className="text-[13px] text-gray-600 break-all">{me.googleEmail}</p>
            </div>
          </div>
        )}
      </AccountCard>

      <AccountCard title="Sign out" sub="Lost a phone or used a shared computer? Sign out everywhere." bodyClass="flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={signOut} className={outlineBtn}><LogOut className="w-4 h-4" aria-hidden /> Sign out</button>
        <button type="button" onClick={signOutEverywhere} className="h-12 px-5 rounded-lg text-[15px] font-semibold text-primary-hover hover:bg-[#fdecec]">Sign out of all devices</button>
      </AccountCard>
      {pw && (
        <Sheet open onClose={() => setPw(false)} title="Change password">
          <PasswordForm onDone={() => setPw(false)} />
        </Sheet>
      )}
    </AccountLayout>
  );
}
