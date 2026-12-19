import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2, Shield } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const NewAuditPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [url, setUrl] = useState('');
  const [saveWebsite, setSaveWebsite] = useState(true);
  const [label, setLabel] = useState('');
  const [clientName, setClientName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  const quotaExceeded =
    account ? account.usage.audits_used >= account.usage.audits_limit : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);

    if (!url.trim()) {
      setError('Enter a valid public website URL.');
      return;
    }

    setSubmitting(true);
    try {
      const report = await api.runAudit(accessToken, {
        url: url.trim(),
        save_website: saveWebsite,
        label: label.trim() || undefined,
        client_name: clientName.trim() || undefined,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audits'] }),
        queryClient.invalidateQueries({ queryKey: ['websites'] }),
        queryClient.invalidateQueries({ queryKey: ['account-me'] }),
      ]);

      navigate(`/app/audits/${report.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete audit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="New Website Audit" breadcrumb="Workspace / New Audit">
      <div className="max-w-2xl space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Analyze a public website URL
            </h2>
            <p className="text-sm text-slate-600">
              Evaluates SEO, performance, user experience, accessibility, and conversion optimization from live HTML.
            </p>
          </div>

          {account && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <span className="text-slate-700">
                Active plan: <span className="font-semibold text-slate-900">{account.plan_details.name}</span> ({account.plan_details.aiTier} AI tier)
              </span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {account.usage.audits_used}/{account.usage.audits_limit} audits used this month
              </span>
            </div>
          )}

          {quotaExceeded && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              You have reached your monthly audit limit on the {account?.plan_details.name} plan. Visit{' '}
              <button
                type="button"
                onClick={() => navigate('/pricing')}
                className="font-semibold underline"
              >
                Plans &amp; Billing
              </button>{' '}
              to upgrade.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="new-audit-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Website URL
              </label>
              <input
                id="new-audit-url"
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <input
                id="save-website-toggle"
                type="checkbox"
                checked={saveWebsite}
                onChange={(e) => setSaveWebsite(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              <label htmlFor="save-website-toggle" className="text-sm text-slate-700">
                Save website to my Website Library for score tracking and one-click re-audits
              </label>
            </div>

            {saveWebsite && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="site-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Website Label (optional)
                  </label>
                  <input
                    id="site-label"
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Marketing Homepage"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="client-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Client Name (optional)
                  </label>
                  <input
                    id="client-name"
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Acme Corp"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || quotaExceeded}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Fetching HTML &amp; Generating Report…</span>
                </>
              ) : (
                <>
                  <span>Run Audit</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex items-start gap-3 text-xs text-slate-600">
          <Shield className="h-4 w-4 text-slate-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold text-slate-900">Crawl Security Policy:</span> Only public HTTP and HTTPS URLs are permitted. Localhost, private network ranges, metadata endpoints, oversized payloads (&gt;2.5 MB), and slow responses (&gt;12s) are automatically blocked.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
};
