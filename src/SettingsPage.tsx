import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Loader2 } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const { accessToken, publicConfig } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  const { data: account, isLoading } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  useEffect(() => {
    if (account?.profile) {
      setFullName(account.profile.full_name || '');
      setCompanyName(account.profile.company_name || '');
      setBrandName(account.profile.brand_name || '');
    }
  }, [account]);

  const updateMutation = useMutation({
    mutationFn: () =>
      api.updateProfile(accessToken!, {
        full_name: fullName,
        company_name: companyName,
        brand_name: brandName,
      }),
    onSuccess: () => {
      setSavedNotice(true);
      queryClient.invalidateQueries({ queryKey: ['account-me'] });
      setTimeout(() => setSavedNotice(false), 2500);
    },
  });

  const handlePortal = async () => {
    if (!accessToken) return;
    setBillingError(null);
    setPortalLoading(true);
    try {
      const { portalUrl } = await api.createPortalSession(accessToken);
      window.location.href = portalUrl;
    } catch (err) {
      setBillingError(err instanceof Error ? err.message : 'Unable to open Stripe Customer Portal.');
    } finally {
      setPortalLoading(false);
    }
  };

  const billingSuccess = searchParams.get('billing') === 'success';

  return (
    <DashboardLayout title="Workspace Settings" breadcrumb="Workspace / Settings">
      <div className="max-w-3xl space-y-8">
        {billingSuccess && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>
              Checkout completed. Your subscription updates automatically as soon as Stripe confirms the webhook event.
            </span>
          </div>
        )}

        {/* Profile & Brand Settings */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Account &amp; White-Label PDF Branding
            </h2>
            <p className="text-xs text-slate-500">
              Update your profile details. Agency plan subscribers can customize the header brand name printed on exported PDFs.
            </p>
          </div>

          {isLoading ? (
            <div className="h-40 rounded-lg bg-slate-100 animate-pulse" />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="settings-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="settings-company" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Company Name
                  </label>
                  <input
                    id="settings-company"
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="settings-brand" className="block text-xs font-medium text-slate-700 mb-1.5">
                  PDF Report Brand Name (Active on Agency plan)
                </label>
                <input
                  id="settings-brand"
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="e.g. Northstar Digital Partners"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {updateMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
                {savedNotice && (
                  <span className="text-xs font-medium text-emerald-700">Profile saved.</span>
                )}
                {updateMutation.isError && (
                  <span className="text-xs font-medium text-red-700">
                    {updateMutation.error instanceof Error
                      ? updateMutation.error.message
                      : 'Failed to save profile.'}
                  </span>
                )}
              </div>
            </form>
          )}
        </section>

        {/* Subscription & Usage */}
        {account && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Subscription &amp; Monthly Quota
                </h2>
                <p className="text-xs text-slate-500">
                  Current plan: <span className="font-semibold text-slate-900">{account.plan_details.name}</span> · Status:{' '}
                  <span className="font-medium text-slate-800">{account.subscription.status}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {account.subscription.stripe_customer_id && (
                  <button
                    type="button"
                    disabled={portalLoading}
                    onClick={handlePortal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>{portalLoading ? 'Opening…' : 'Manage Billing'}</span>
                  </button>
                )}
                <Link
                  to="/pricing"
                  className="inline-flex items-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  View Plans
                </Link>
              </div>
            </div>

            {billingError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {billingError}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-slate-500">Audits Used ({account.usage.period_month})</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                  {account.usage.audits_used} / {account.usage.audits_limit}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Saved Website Limit</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                  {account.plan_details.maxWebsites} sites
                </p>
              </div>
              <div>
                <p className="text-slate-500">AI Analysis Tier</p>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 capitalize">
                  {account.plan_details.aiTier}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Environment Integration Summary */}
        {publicConfig && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Platform Configuration Summary
            </h2>
            <div className="divide-y divide-slate-200 text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="font-medium text-slate-700">Supabase Auth &amp; PostgreSQL</span>
                <span className={publicConfig.supabaseConfigured ? 'font-medium text-emerald-700' : 'font-medium text-amber-700'}>
                  {publicConfig.supabaseConfigured ? 'Connected' : 'Missing Environment Variables'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="font-medium text-slate-700">Server-Side Gemini AI Provider</span>
                <span className={publicConfig.geminiConfigured ? 'font-medium text-emerald-700' : 'font-medium text-slate-600'}>
                  {publicConfig.geminiConfigured ? 'Active (gemini-4-hydrogen)' : 'Deterministic Fallback Mode'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="font-medium text-slate-700">Stripe Subscription Billing</span>
                <span className={publicConfig.stripeConfigured ? 'font-medium text-emerald-700' : 'font-medium text-slate-600'}>
                  {publicConfig.stripeConfigured ? 'Configured' : 'Not Configured'}
                </span>
              </div>
            </div>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
};
