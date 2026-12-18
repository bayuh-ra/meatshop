'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, ClipboardList, PlusCircle, CalendarCheck, Package, Tags, Warehouse, Truck, Factory, MapPinned, Bike,
  Users, TicketPercent, MessagesSquare, BarChart3, Building2, ShieldCheck, Settings, ScrollText, Smartphone, Navigation, Image as ImageIcon, Menu, X,
} from 'lucide-react';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { useStore } from '@/contexts/store';
import { can } from '@/lib/logic';
import { moduleForPath, moduleOn } from '@/lib/platform';

interface NavItem {
  label: string; href: string; icon: React.ReactNode; perm?: string; badge?: 'orders' | 'support'; newTab?: boolean;
  /** Other routes that keep this item highlighted (e.g. the Products page tabs). */
  also?: string[];
}
interface NavModule { key: string; label: string; href?: string; icon?: React.ReactNode; items?: NavItem[] }

const I = (C: React.ComponentType<{ className?: string; strokeWidth?: number }>) => <C className="w-5 h-5" strokeWidth={1.75} />;

// Same grouped flat-list sidebar as the CRM (section headers inside one
// continuous list), gated by the signed-in user's RBAC permissions.
export const navModules: NavModule[] = [
  { key: 'dashboard', label: 'Dashboard', href: '/internal/dashboard', icon: I(LayoutDashboard) },
  {
    key: 'orders', label: 'Order Desk',
    items: [
      { label: 'Orders', href: '/internal/orders', icon: I(ClipboardList), perm: 'orders.view', badge: 'orders' },
      { label: 'New Walk-in / Phone', href: '/internal/orders/new', icon: I(PlusCircle), perm: 'orders.create' },
      { label: 'End of Day', href: '/internal/orders/end-of-day', icon: I(CalendarCheck), perm: 'orders.view' },
    ],
  },
  {
    key: 'catalog', label: 'Catalog & Stock',
    items: [
      { label: 'Products', href: '/internal/catalog/products', icon: I(Package), perm: 'catalog.view', also: ['/internal/catalog/categories', '/internal/catalog/cuts', '/internal/catalog/import'] },
      { label: 'Price Lists', href: '/internal/catalog/pricing', icon: I(Tags), perm: 'pricing.view' },
      { label: 'Inventory', href: '/internal/inventory', icon: I(Warehouse), perm: 'inventory.view' },
      { label: 'Suppliers', href: '/internal/suppliers', icon: I(Factory), perm: 'inventory.view' },
      { label: 'Purchasing', href: '/internal/purchasing', icon: I(Truck), perm: 'inventory.view' },
    ],
  },
  {
    key: 'delivery', label: 'Delivery',
    items: [
      { label: 'Dispatch Map', href: '/internal/delivery/dispatch', icon: I(Navigation), perm: 'riders.view' },
      { label: 'Riders', href: '/internal/delivery/riders', icon: I(Bike), perm: 'riders.view' },
      { label: 'Delivery zones', href: '/internal/delivery/zones', icon: I(MapPinned), perm: 'settings.view' },
    ],
  },
  {
    key: 'customers', label: 'Customers',
    items: [
      { label: 'Customers', href: '/internal/customers', icon: I(Users), perm: 'customers.view' },
      { label: 'Promotions', href: '/internal/promotions', icon: I(TicketPercent), perm: 'promotions.view' },
      { label: 'Support Inbox', href: '/internal/support', icon: I(MessagesSquare), perm: 'support.view', badge: 'support' },
    ],
  },
  {
    key: 'reports', label: 'Reports',
    items: [{ label: 'Reports', href: '/internal/reports', icon: I(BarChart3), perm: 'reports.view' }],
  },
  {
    key: 'admin', label: 'Administration',
    items: [
      { label: 'Cities & Branches', href: '/internal/admin/branches', icon: I(Building2), perm: 'settings.view' },
      { label: 'Users & Roles', href: '/internal/admin/users', icon: I(ShieldCheck), perm: 'users.view', also: ['/internal/admin/roles', '/internal/admin/actions', '/internal/admin/permissions'] },
      { label: 'Settings', href: '/internal/admin/settings', icon: I(Settings), perm: 'settings.view' },
      { label: 'App Content', href: '/internal/admin/content', icon: I(ImageIcon), perm: 'promotions.view' },
      { label: 'Audit Log', href: '/internal/admin/audit', icon: I(ScrollText), perm: 'settings.view' },
    ],
  },
  {
    key: 'apps', label: 'Customer & Rider websites',
    items: [
      { label: 'Customer website', href: '/', icon: I(Smartphone), newTab: true },
      { label: 'Rider website', href: '/rider', icon: I(Bike), newTab: true },
    ],
  },
];

const EXPANDED_WIDTH = 240;
const COLLAPSED_WIDTH = 68;

/** Visible nav modules + badge counts + active-link logic, shared by the desktop rail and the phone drawer. */
function useNav() {
  const pathname = usePathname() ?? '';
  const s = useStore();

  const pendingOrders = s.orders.filter((o) => o.branchId === s.session.branchId && o.status === 'awaiting_confirmation').length;
  const unreadSupport = s.conversations.reduce((n, c) => n + c.unreadStaff, 0);
  const badgeFor = (b?: NavItem['badge']) => (b === 'orders' ? pendingOrders : b === 'support' ? unreadSupport : 0);

  const visible = navModules
    .map((m) => ({ ...m, items: m.items?.filter((i) => (!i.perm || can(s, i.perm)) && moduleOn(s, moduleForPath(i.href))) }))
    .filter((m) => !m.items || m.items.length > 0);

  const allHrefs = navModules.flatMap((m) => m.items?.map((i) => i.href) ?? []);
  const isActiveHref = (href: string, also: string[] = []) => {
    if (pathname === href || also.some((a) => pathname === a || pathname.startsWith(a + '/'))) return true;
    if (!pathname.startsWith(href + '/')) return false;
    // Prefer the most specific match (e.g. /orders/new over /orders)
    return !allHrefs.some((h) => h !== href && h.startsWith(href) && (pathname === h || pathname.startsWith(h + '/')));
  };
  return { pathname, visible, badgeFor, isActiveHref };
}

function Brand({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <Link href="/internal/dashboard" title="Jovanne’s Meat Shop" onClick={onNavigate} className="flex items-center gap-2 min-w-0">
      <Image src="/images/jovannes-icon.png" alt="Jovanne’s Meat Shop" width={512} height={512} className="h-9 w-9 rounded-lg shrink-0" />
      {!collapsed && (
        <span className="flex flex-col leading-none min-w-0">
          <span className="text-primary font-bold uppercase tracking-wide text-base truncate" style={{ fontFamily: 'var(--font-oswald)' }}>Jovanne’s</span>
          <span className="text-brand-ink text-sm -mt-0.5 truncate" style={{ fontFamily: 'var(--font-lobster)' }}>Meat Shop</span>
        </span>
      )}
    </Link>
  );
}

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { pathname, visible, badgeFor, isActiveHref } = useNav();
  return (
    <nav className="flex-1 overflow-y-auto overflow-x-hidden py-3 px-2">
      {visible.map((m, idx) => {
        if (m.href && !m.items) {
          const active = pathname === m.href;
          return (
            <Link key={m.key} href={m.href} aria-current={active ? 'page' : undefined} title={collapsed ? m.label : undefined} onClick={onNavigate}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm mb-1 transition-colors ${active ? 'bg-primary-soft text-primary-hover font-semibold' : 'text-brand-ink hover:bg-muted'}`}>
              <span className={`relative shrink-0 ${active ? 'text-primary-hover' : 'text-muted-foreground'}`}>{m.icon}</span>
              {!collapsed && <span className="flex-1 truncate">{m.label}</span>}
            </Link>
          );
        }
        return (
          <div key={m.key} className={idx > 0 ? 'mt-4' : ''}>
            {!collapsed ? (
              <p className="px-3 mb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground whitespace-nowrap">{m.label}</p>
            ) : (
              idx > 0 && <div className="my-2 mx-3 border-t border-border" />
            )}
            <ul className="space-y-0.5">
              {m.items?.map((item) => {
                const active = isActiveHref(item.href, item.also);
                const badge = badgeFor(item.badge);
                return (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={active ? 'page' : undefined} title={collapsed ? item.label : undefined} onClick={onNavigate} target={item.newTab ? '_blank' : undefined}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${active ? 'bg-primary-soft text-primary-hover font-semibold' : 'text-brand-ink hover:bg-muted'}`}>
                      <span className={`relative shrink-0 ${active ? 'text-primary-hover' : 'text-muted-foreground'}`}>
                        {item.icon}
                        {badge > 0 && collapsed && <span className="absolute -top-1 -right-1 w-2 h-2 bg-[#dc2626] rounded-full ring-2 ring-card" />}
                      </span>
                      {!collapsed && <span className="flex-1 truncate whitespace-nowrap">{item.label}</span>}
                      {!collapsed && badge > 0 && (
                        <Badge variant="destructive" className="text-[10px] font-bold px-1.5 py-0.5 min-w-[18px] justify-center leading-none">{badge > 99 ? '99+' : badge}</Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

/** Desktop / tablet icon rail (md and up). Expands on hover. Hidden on phones, where MobileNav is used. */
export function Sidebar() {
  const [hovered, setHovered] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collapsed = !hovered;
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);
  const handleEnter = (e: React.PointerEvent) => {
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    if (e.pointerType !== 'touch' && window.matchMedia('(min-width: 768px)').matches) setHovered(true);
  };
  const handleLeave = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setHovered(false), 120);
  };

  return (
    <aside
      onPointerEnter={handleEnter}
      onPointerLeave={handleLeave}
      style={{ width: collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH }}
      className={`fixed inset-y-0 left-0 z-30 border-r border-border bg-card hidden md:flex flex-col shrink-0 transition-[width,box-shadow] duration-200 ${collapsed ? '' : 'shadow-xl'}`}
    >
      <div className="h-16 flex items-center justify-between px-3 shrink-0 border-b border-border">
        <Brand collapsed={collapsed} />
      </div>
      <NavList collapsed={collapsed} />
    </aside>
  );
}

/** Phone drawer: hamburger button (below md) that opens the same nav in a left-side Sheet. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button className="md:hidden -ml-1 w-9 h-9 flex items-center justify-center rounded-lg text-[#525569] hover:bg-black/5 shrink-0" aria-label="Open menu">
          <Menu className="w-5 h-5" strokeWidth={1.75} />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="bg-card border-r border-border w-[260px] max-w-[85vw]">
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <SheetDescription className="sr-only">Jovanne’s Meat Shop navigation</SheetDescription>
        <div className="h-16 flex items-center justify-between px-3 shrink-0 border-b border-border">
          <Brand collapsed={false} onNavigate={() => setOpen(false)} />
          <SheetClose className="w-9 h-9 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="Close menu">
            <X className="w-5 h-5" strokeWidth={1.75} />
          </SheetClose>
        </div>
        <NavList collapsed={false} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

export const SIDEBAR_EXPANDED_WIDTH = EXPANDED_WIDTH;
export const SIDEBAR_COLLAPSED_WIDTH = COLLAPSED_WIDTH;
