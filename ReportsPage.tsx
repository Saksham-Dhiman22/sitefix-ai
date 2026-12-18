import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, ExternalLink } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { downloadAuditPdf } from '../lib/pdfGenerator';

export const ReportsPage: React.FC = () => {
  const { accessToken } = useAuth();

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['audits', accessToken],
    queryFn: () => api.listAudits(accessToken!),
    enabled: Boolean(accessToken),
  });

  const plan = account?.subscription.plan ?? 'free';
  const brandName = account?.profile.brand_name;
  const audits = data?.audits || [];

  return (
    <DashboardLayout title="PDF Reports Center" breadcrumb="Workspace / Reports">
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">
              Export Tier:{' '}
              {plan === 'agency'
                ? 'White-Label Branded PDF Reports'
                : plan === 'pro'
                ? 'Full Detailed PDF Reports'
                : 'Basic PDF Summary Export'}
            </p>
            <p className="text-xs text-slate-600">
              {plan === 'agency'
                ? brandName
                  ? `Custom PDF header active: "${brandName}". Configure anytime in Settings.`
                  : 'Set your agency brand name in Settings to customize PDF report headers.'
                : plan === 'pro'
                ? 'Includes full findings, SEO title/meta suggestions, CTA rewrites, and roadmap.'
                : 'Free plan exports a summary PDF with scores and top findings. Upgrade to Pro or Agency for full client reports.'}
            </p>
          </div>
          <Link
            to={plan === 'agency' ? '/app/settings' : '/pricing'}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {plan === 'agency' ? 'Brand Settings' : 'Compare PDF Tiers'}
          </Link>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
            Available Audit Reports ({audits.length})
          </h2>

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <p className="text-sm text-red-700">
              {error instanceof Error ? error.message : 'Unable to load reports.'}
            </p>
          ) : audits.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">No reports ready for export</p>
              <Link
                to="/app/new-audit"
                className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
              >
                Run First Audit
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-4">Website URL</th>
                    <th className="py-2.5 px-3 text-right">Overall</th>
                    <th className="py-2.5 px-3 text-right">Findings</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 pl-3 text-right">Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {audits.map((audit) => (
                    <tr key={audit.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 pr-4 max-w-[300px]">
                        <p className="font-medium text-slate-900 truncate">
                          {audit.final_url || audit.url}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {audit.extracted_data?.title || 'Untitled page'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {audit.overall_score}/100
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600">
                        {audit.findings?.length || 0}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(audit.created_at).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/app/audits/${audit.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <span>View</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => downloadAuditPdf({ audit, plan, brandName })}
                            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Download PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
};
