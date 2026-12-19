import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  PlusCircle,
  History,
  Globe,
  FileText,
  Settings,
  CreditCard,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

interface DashboardLayoutProps {
  title: string;
  breadcrumb: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/new-audit', label: 'New Audit', icon: PlusCircle },
  { to: '/app/history', label: 'Audit History', icon: History },
  { to: '/app/websites', label: 'Websites', icon: Globe },
  { to: '/app/reports', label: 'Reports', icon: FileText },
  { to: '/pricing', label: 'Plans & Billing', icon: CreditCard },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  title,
  breadcrumb,
  action,
  children,
}) => {
  const { user, accessToken, signOut } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
    staleTime: 30_000,
  });

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const used = account?.usage.audits_used ?? 0;
  const limit = account?.usage.audits_limit ?? 3;
  const usagePct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-50 border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <Link to="/" className="font-display text-lg font-bold tracking-tight text-slate-900">
            SiteFix AI
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-4 border-t border-slate-200 pt-4">
        {account && (
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-900">{account.plan_details.name} Plan</span>
              <span className="font-mono tabular-nums text-slate-600">
                {used}/{limit} audits
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  usagePct >= 90 ? 'bg-amber-600' : 'bg-blue-700'
                }`}
                style={{ width: `${usagePct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Monthly quota · {account.usage.period_month}
            </p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-900">
              {account?.profile.full_name || user?.email || 'Account'}
            </p>
            <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full bg-slate-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm px-6 py-4">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                aria-label="Open navigation sidebar"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 truncate">{breadcrumb}</p>
                <h1 className="font-display text-lg font-semibold text-slate-900 truncate">{title}</h1>
              </div>
            </div>
            {action && <div className="shrink-0">{action}</div>}
          </div>
        </header>

        <main className="flex-1 px-6 py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
};
