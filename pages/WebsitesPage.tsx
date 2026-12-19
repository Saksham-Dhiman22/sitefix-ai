import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const WebsitesPage: React.FC = () => {
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [clientName, setClientName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [reauditError, setReauditError] = useState<string | null>(null);
  const [reauditingId, setReauditingId] = useState<string | null>(null);

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['websites', accessToken],
    queryFn: () => api.listWebsites(accessToken!),
    enabled: Boolean(accessToken),
  });

  const addMutation = useMutation({
    mutationFn: (payload: { url: string; label?: string; client_name?: string }) =>
      api.addWebsite(accessToken!, payload),
    onSuccess: () => {
      setUrl('');
      setLabel('');
      setClientName('');
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ['websites'] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save website.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (websiteId: string) => api.deleteWebsite(accessToken!, websiteId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['websites'] });
    },
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!url.trim()) {
      setFormError('Enter a public website URL.');
      return;
    }
    addMutation.mutate({
      url: url.trim(),
      label: label.trim() || undefined,
      client_name: clientName.trim() || undefined,
    });
  };

  const handleReaudit = async (websiteId: string) => {
    if (!accessToken) return;
    setReauditError(null);
    setReauditingId(websiteId);
    try {
      const report = await api.reauditWebsite(accessToken, websiteId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['websites'] }),
        queryClient.invalidateQueries({ queryKey: ['audits'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['account-me'] }),
      ]);
      navigate(`/app/audits/${report.id}`);
    } catch (err) {
      setReauditError(err instanceof Error ? err.message : 'Re-audit failed.');
    } finally {
      setReauditingId(null);
    }
  };

  const websites = data?.websites || [];
  const maxSites = account?.plan_details.maxWebsites ?? 3;

  return (
    <DashboardLayout title="Website Library" breadcrumb="Workspace / Websites">
      <div className="space-y-8">
        {/* Add Website Form */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Add Website to Library
              </h2>
              <p className="text-xs text-slate-500">
                Save owned or client websites to monitor scores and run one-click re-audits.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-600">
              {websites.length}/{maxSites} websites used
            </span>
          </div>

          <form onSubmit={handleAdd} className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2">
              <label htmlFor="lib-url" className="sr-only">Website URL</label>
              <input
                id="lib-url"
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://client-site.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="lib-label" className="sr-only">Label</label>
              <input
                id="lib-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Label (e.g. Main Landing)"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client name"
                aria-label="Client name"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {addMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Save</span>
              </button>
            </div>
          </form>

          {formError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {formError}
            </p>
          )}
        </section>

        {reauditError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-800">
            {reauditError}
          </div>
        )}

        {/* Tracked Websites Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Tracked &amp; Client Websites
          </h2>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <p className="text-sm text-red-700">
              {error instanceof Error ? error.message : 'Unable to load websites.'}
            </p>
          ) : websites.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">No saved websites yet</p>
              <p className="text-xs text-slate-500">
                Add a website above or enable "Save website" when running a new audit.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Website</th>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3 text-right">Last Score</th>
                    <th className="py-2.5 px-3">Last Audited</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {websites.map((site) => {
                    const isRunning = reauditingId === site.id;
                    return (
                      <tr key={site.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3.5 pr-4 max-w-[280px]">
                          <p className="font-medium text-slate-900 truncate">
                            {site.label || site.normalized_domain}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{site.url}</p>
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600">
                          {site.client_name || '—'}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {site.last_score !== null ? `${site.last_score}/100` : '—'}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {site.last_audited_at
                            ? new Date(site.last_audited_at).toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })
                            : 'Never'}
                        </td>
                        <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {site.last_audit_id && (
                              <Link
                                to={`/app/audits/${site.last_audit_id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <span>Report</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            )}
                            <button
                              type="button"
                              disabled={isRunning}
                              onClick={() => handleReaudit(site.id)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                            >
                              {isRunning ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3 w-3" />
                              )}
                              <span>{isRunning ? 'Auditing…' : 'Re-audit'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={deleteMutation.isPending}
                              onClick={() => deleteMutation.mutate(site.id)}
                              className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-red-700 hover:border-red-200"
                              aria-label={`Remove ${site.url}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};
