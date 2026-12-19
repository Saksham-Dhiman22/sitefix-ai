import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, PlusCircle, Search, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const AuditHistoryPage: React.FC = () => {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [scoreBand, setScoreBand] = useState<'all' | 'strong' | 'medium' | 'critical'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'ai' | 'deterministic'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['audits', accessToken],
    queryFn: () => api.listAudits(accessToken!),
    enabled: Boolean(accessToken),
  });

  const deleteMutation = useMutation({
    mutationFn: (auditId: string) => api.deleteAudit(accessToken!, auditId),
    onSuccess: () => {
      setConfirmDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['audits'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const filtered = useMemo(() => {
    const list = data?.audits || [];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      if (q) {
        const matchesUrl = item.url.toLowerCase().includes(q) || item.final_url.toLowerCase().includes(q);
        const matchesTitle = (item.extracted_data?.title || '').toLowerCase().includes(q);
        if (!matchesUrl && !matchesTitle) return false;
      }
      if (scoreBand === 'strong' && item.overall_score < 80) return false;
      if (scoreBand === 'medium' && (item.overall_score < 55 || item.overall_score >= 80)) return false;
      if (scoreBand === 'critical' && item.overall_score >= 55) return false;
      if (modeFilter !== 'all' && item.analysis_mode !== modeFilter) return false;
      return true;
    });
  }, [data, search, scoreBand, modeFilter]);

  return (
    <DashboardLayout
      title="Audit History"
      breadcrumb="Workspace / Audit History"
      action={
        <Link
          to="/app/new-audit"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <PlusCircle className="h-4 w-4" />
          <span>New Audit</span>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Search & Filter Toolbar */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by URL or page title…"
              aria-label="Search audit history"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scoreBand}
              onChange={(e) => setScoreBand(e.target.value as typeof scoreBand)}
              aria-label="Filter by score range"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Scores</option>
              <option value="strong">Strong (80–100)</option>
              <option value="medium">Needs Work (55–79)</option>
              <option value="critical">Critical (0–54)</option>
            </select>

            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)}
              aria-label="Filter by analysis mode"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Modes</option>
              <option value="ai">AI Assisted</option>
              <option value="deterministic">Deterministic</option>
            </select>
          </div>
        </div>

        {/* Results Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <p className="text-sm text-red-700">
              {error instanceof Error ? error.message : 'Unable to load audit history.'}
            </p>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                {data?.audits.length === 0 ? 'No saved audits yet' : 'No audits match your filters'}
              </p>
              <p className="text-xs text-slate-500">
                {data?.audits.length === 0
                  ? 'Run your first website audit to save reports here.'
                  : 'Try clearing your search query or score filters.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Website</th>
                    <th className="py-2.5 px-3 text-right">Score</th>
                    <th className="py-2.5 px-3 text-right">Resolved</th>
                    <th className="py-2.5 px-3">Mode</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((item) => {
                    const resolvedCount = item.resolved_finding_ids?.length || 0;
                    const totalFindings = item.findings?.length || 0;
                    const isDeleting = confirmDeleteId === item.id;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3.5 pr-4 max-w-[300px]">
                          <Link
                            to={`/app/audits/${item.id}`}
                            className="block truncate font-medium text-blue-700 hover:underline"
                          >
                            {item.final_url || item.url}
                          </Link>
                          <p className="truncate text-xs text-slate-500">
                            {item.extracted_data?.title || 'Untitled page'}
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {item.overall_score}/100
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {resolvedCount}/{totalFindings}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {item.analysis_mode === 'ai' ? 'AI Assisted' : 'Deterministic'}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(item.created_at).toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(item.id)}
                                className="rounded bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <Link
                                to={`/app/audits/${item.id}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <span>Open</span>
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-red-700 hover:border-red-200"
                                aria-label={`Delete audit for ${item.url}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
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
