import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const PublicNavbar: React.FC = () => {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Single clean wordmark */}
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          SiteFix AI
        </Link>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Main navigation">
          <a href="/#capabilities" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="/#methodology" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
            Methodology
          </a>
          <Link to="/pricing" className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
            Pricing
          </Link>
          <Link
            to={user ? '/app' : '/login'}
            className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Workspace' : 'Sign in'}
          </Link>
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className="hidden md:flex items-center shrink-0">
          <Link
            to={user ? '/app/new-audit' : '/register'}
            className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Run New Audit' : 'Start Free Audit'}
          </Link>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-3">
          <a
            href="/#capabilities"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-slate-700"
          >
            Capabilities
          </a>
          <a
            href="/#methodology"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-slate-700"
          >
            Methodology
          </a>
          <Link
            to="/pricing"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-slate-700"
          >
            Pricing
          </Link>
          <Link
            to={user ? '/app' : '/login'}
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-slate-700"
          >
            {user ? 'Workspace' : 'Sign in'}
          </Link>
          <Link
            to={user ? '/app/new-audit' : '/register'}
            onClick={() => setMobileOpen(false)}
            className="mt-2 block w-full rounded-lg bg-blue-700 px-4 py-2.5 text-center text-sm font-medium text-white"
          >
            {user ? 'Run New Audit' : 'Start Free Audit'}
          </Link>
        </div>
      )}
    </header>
  );
};
