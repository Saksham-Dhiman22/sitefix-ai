import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, PlusCircle } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const DashboardPage: React.FC = () => {
  const { accessToken } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', accessToken],
    queryFn: () => api.getDashboard(accessToken!),
    enabled: Boolean(accessToken),
  });

  const usagePct =
    data && data.usage.audits_limit > 0
      ? Math.min(100, Math.round((data.usage.audits_used / data.usage.audits_limit) * 100))
      : 0;

  return (
    <DashboardLayout
      title="Overview"
      breadcrumb="Workspace / Dashboard"
      action={
        <Link
          to="/app/new-audit"
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          <PlusCircle className="h-4 w-4" />
          <span>New Audit</span>
        </Link>
      }
    >
      {isLoading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error instanceof Error ? error.message : 'Unable to load dashboard metrics.'}
        </div>
      ) : data ? (
        <div className="space-y-8">
          {/* 4 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Total Audits</p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                {data.total_audits}
              </p>
              <p className="mt-1 text-xs text-slate-500">Saved in your workspace</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Average Audit Score</p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                {data.total_audits > 0 ? `${data.average_score}/100` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Across all audited URLs</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">Issues Detected</p>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                {data.issues_detected}
              </p>
              <p className="mt-1 text-xs text-emerald-700 font-medium tabular-nums">
                {data.resolved_issues} marked resolved
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-500">Monthly Usage</span>
                <span className="font-semibold text-blue-700 uppercase">{data.subscription.plan}</span>
              </div>
              <p className="mt-2 font-display text-3xl font-bold tabular-nums text-slate-900">
                {data.usage.audits_used}
                <span className="text-base font-normal text-slate-500">
                  /{data.usage.audits_limit}
                </span>
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-700"
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Score Trends Chart */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between mb-6">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">Score Trends</h2>
                <p className="text-xs text-slate-500">
                  Overall audit scores across your last {data.score_trends.length} saved audits
                </p>
              </div>
              <Link to="/app/history" className="text-xs font-semibold text-blue-700 hover:underline">
                View Full History →
              </Link>
            </div>

            {data.score_trends.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
                Run your first website audit to plot score trends over time.
              </div>
            ) : (
              <ScoreTrendChart points={data.score_trends} />
            )}
          </section>

          {/* Recent Audits Table */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">Recent Audits</h2>
              <Link to="/app/history" className="text-xs font-semibold text-blue-700 hover:underline">
                All Audits →
              </Link>
            </div>

            {data.recent_audits.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-900">No audits yet</p>
                <p className="text-xs text-slate-600">
                  Enter any public website URL to generate a 5-category audit report and roadmap.
                </p>
                <Link
                  to="/app/new-audit"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <span>Run First Audit</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                      <th className="py-2.5 pr-4">Website URL</th>
                      <th className="py-2.5 px-3 text-right">Overall</th>
                      <th className="py-2.5 px-3 text-right">SEO</th>
                      <th className="py-2.5 px-3 text-right">Perf</th>
                      <th className="py-2.5 px-3 text-right">UX</th>
                      <th className="py-2.5 px-3 text-right">A11y</th>
                      <th className="py-2.5 px-3 text-right">Conv</th>
                      <th className="py-2.5 px-3 text-right">Issues</th>
                      <th className="py-2.5 pl-3 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.recent_audits.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 pr-4 max-w-[260px]">
                          <Link
                            to={`/app/audits/${row.id}`}
                            className="block truncate font-medium text-blue-700 hover:underline"
                          >
                            {row.url}
                          </Link>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {row.overall_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.seo_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.performance_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.ux_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.accessibility_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.conversion_score}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.resolved_count}/{row.findings_count}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(row.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </DashboardLayout>
  );
};

function ScoreTrendChart({
  points,
}: {
  points: Array<{ date: string; label: string; overall_score: number; url: string }>;
}) {
  const width = 760;
  const height = 190;
  const padX = 36;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((pt, idx) => {
    const x = points.length === 1 ? padX + innerW / 2 : padX + (idx / (points.length - 1)) * innerW;
    const y = padY + ((100 - pt.overall_score) / 100) * innerH;
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height + 28}`} className="w-full min-w-[500px] h-auto" role="img" aria-label="Score trends line chart">
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padY + ((100 - tick) / 100) * innerH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text x={padX - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="JetBrains Mono, monospace">
                {tick}
              </text>
            </g>
          );
        })}

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePoints}
          />
        )}

        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#FFFFFF" stroke="#1D4ED8" strokeWidth="2.5" />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fill="#0F172A"
              fontFamily="JetBrains Mono, monospace"
            >
              {c.overall_score}
            </text>
            <text
              x={c.x}
              y={height + 14}
              textAnchor="middle"
              fontSize="10"
              fill="#64748B"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
