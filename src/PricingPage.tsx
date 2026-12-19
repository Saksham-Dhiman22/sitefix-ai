import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import { PublicNavbar } from '../components/PublicNavbar';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { PLAN_LIST } from '../lib/plans';

export const PricingPage: React.FC = () => {
  const { user, accessToken, publicConfig } = useAuth();
  const navigate = useNavigate();
  const [loadingPlan, setLoadingPlan] = useState<'pro' | 'agency' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  const currentPlan = account?.subscription.plan ?? null;

  const handleCheckout = async (planId: 'free' | 'pro' | 'agency') => {
    setErrorMsg(null);
    if (planId === 'free') {
      navigate(user ? '/app' : '/register');
      return;
    }

    if (!user || !accessToken) {
      navigate('/register');
      return;
    }

    setLoadingPlan(planId);
    try {
      const { checkoutUrl } = await api.createCheckoutSession(accessToken, planId);
      window.location.href = checkoutUrl;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start checkout.');
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicNavbar />

      <main className="mx-auto max-w-6xl px-6 py-16 space-y-12">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold text-blue-700">Plans &amp; Entitlements</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Predictable pricing for solo audits and agency client retainers.
          </h1>
          <p className="text-base text-slate-600">
            All subscription plans and monthly audit quotas are verified server-side via Stripe webhooks and Supabase PostgreSQL.
          </p>
        </div>

        {!publicConfig?.stripeConfigured && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Stripe Configuration Notice:</span> Paid plan checkout requires server-side <code className="font-mono">STRIPE_SECRET_KEY</code>, <code className="font-mono">STRIPE_WEBHOOK_SECRET</code>, <code className="font-mono">STRIPE_PRO_PRICE_ID</code>, and <code className="font-mono">STRIPE_AGENCY_PRICE_ID</code>. Free tier accounts operate immediately once Supabase is configured.
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => {
            const isCurrent = currentPlan === plan.id;
            return (
              <div
                key={plan.id}
                className={`rounded-xl border p-7 flex flex-col justify-between ${
                  plan.id === 'pro' ? 'border-blue-700 bg-white' : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold text-slate-900">{plan.name}</h2>
                    {isCurrent && (
                      <span className="text-xs font-semibold text-blue-700">Current Plan</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{plan.targetAudience}</p>

                  <p className="mt-6 font-display text-4xl font-bold tabular-nums text-slate-900">
                    ${plan.priceMonthly}
                    <span className="text-sm font-normal text-slate-500">/month</span>
                  </p>

                  <ul className="mt-6 space-y-3 text-sm text-slate-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8">
                  {isCurrent ? (
                    <Link
                      to="/app/settings"
                      className="block w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-center text-sm font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Manage in Settings
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingPlan === plan.id}
                      onClick={() => handleCheckout(plan.id)}
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                        plan.id === 'pro'
                          ? 'bg-blue-700 text-white hover:bg-blue-800'
                          : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {loadingPlan === plan.id && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>
                        {plan.priceMonthly === 0
                          ? user
                            ? 'Open Workspace'
                            : 'Start Free'
                          : `Upgrade to ${plan.name}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Concrete Plan Comparison Matrix */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-slate-900 mb-4">
            Plan Limits &amp; Capabilities Matrix
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-4">Capability</th>
                  <th className="py-3 px-4">Free</th>
                  <th className="py-3 px-4">Pro ($19/mo)</th>
                  <th className="py-3 pl-4">Agency ($49/mo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900">Monthly audit quota</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">3 / month</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">30 / month</td>
                  <td className="py-3 pl-4 font-mono tabular-nums text-slate-700">100 / month</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900">Saved client websites</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">Up to 3</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700">Up to 15</td>
                  <td className="py-3 pl-4 font-mono tabular-nums text-slate-700">Up to 100</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900">AI analysis depth</td>
                  <td className="py-3 px-4 text-slate-700">Limited (Top 3 issues)</td>
                  <td className="py-3 px-4 text-slate-700">Full (SEO, CTAs, Roadmap)</td>
                  <td className="py-3 pl-4 text-slate-700">Full (SEO, CTAs, Roadmap)</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900">PDF report export</td>
                  <td className="py-3 px-4 text-slate-700">Basic summary PDF</td>
                  <td className="py-3 px-4 text-slate-700">Full detailed PDF</td>
                  <td className="py-3 pl-4 text-slate-700">White-label branded PDF</td>
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-medium text-slate-900">Audit history &amp; issue tracking</td>
                  <td className="py-3 px-4 text-slate-700">Included</td>
                  <td className="py-3 px-4 text-slate-700">Complete history</td>
                  <td className="py-3 pl-4 text-slate-700">Complete history + usage</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
};
