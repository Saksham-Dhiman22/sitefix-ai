import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Info,
  ShieldAlert,
} from 'lucide-react';
import type { AuditReport, CategoryKey, PlanId, Severity } from '../types/audit';
import { ScoreRing } from './ScoreRing';
import { downloadAuditPdf } from '../lib/pdfGenerator';

interface AuditReportViewProps {
  report: AuditReport;
  plan?: PlanId;
  brandName?: string;
  isPreview?: boolean;
  onToggleResolved?: (findingId: string, nextResolved: boolean) => void;
  updatingFinding?: boolean;
}

const CATEGORY_LABELS: Record<CategoryKey, string> = {
  seo: 'SEO',
  performance: 'Performance',
  ux: 'User Experience',
  accessibility: 'Accessibility',
  conversion: 'Conversion',
};

const SEVERITY_STYLES: Record<Severity, { label: string; text: string; icon: React.ReactNode }> = {
  critical: {
    label: 'Critical',
    text: 'text-red-700',
    icon: <ShieldAlert className="h-4 w-4 text-red-700 shrink-0" />,
  },
  high: {
    label: 'High',
    text: 'text-amber-700',
    icon: <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />,
  },
  medium: {
    label: 'Medium',
    text: 'text-blue-700',
    icon: <Info className="h-4 w-4 text-blue-700 shrink-0" />,
  },
  low: {
    label: 'Low',
    text: 'text-slate-600',
    icon: <Info className="h-4 w-4 text-slate-500 shrink-0" />,
  },
};

export const AuditReportView: React.FC<AuditReportViewProps> = ({
  report,
  plan = 'free',
  brandName,
  isPreview = false,
  onToggleResolved,
  updatingFinding = false,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryKey>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const resolvedSet = useMemo(() => new Set(report.resolved_finding_ids || []), [report.resolved_finding_ids]);

  const filteredFindings = useMemo(() => {
    return report.findings.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      return true;
    });
  }, [report.findings, categoryFilter, severityFilter]);

  const severityCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of report.findings) {
      counts[f.severity] += 1;
    }
    return counts;
  }, [report.findings]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPdf = () => {
    downloadAuditPdf({ audit: report, plan, brandName });
  };

  const ext = report.extracted_data;

  return (
    <div className="space-y-8">
      {/* Header Metadata & Score Overview */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{report.analysis_mode === 'ai' ? `AI Analysis (${report.ai_summary.model_used})` : 'Deterministic HTML Analysis'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">HTTP {report.http_status}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{report.fetch_duration_ms} ms fetch</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {new Date(report.created_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900 break-all">
              {report.final_url || report.url}
            </h2>
            {ext.title && <p className="text-sm text-slate-600">{ext.title}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href={report.final_url || report.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <span>Visit Site</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {plan === 'agency'
                  ? 'Download Branded PDF'
                  : plan === 'pro'
                  ? 'Download Full PDF'
                  : 'Download PDF Summary'}
              </span>
            </button>
          </div>
        </div>

        {/* Score Rings Grid */}
        <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-6 items-center">
          <div className="col-span-2 sm:col-span-3 lg:col-span-1 flex justify-center lg:border-r lg:border-slate-200 lg:pr-6">
            <ScoreRing score={report.overall_score} label="Overall Score" size="lg" />
          </div>
          <ScoreRing score={report.seo_score} label="SEO" />
          <ScoreRing score={report.performance_score} label="Performance" />
          <ScoreRing score={report.ux_score} label="User Experience" />
          <ScoreRing score={report.accessibility_score} label="Accessibility" />
          <ScoreRing score={report.conversion_score} label="Conversion" />
        </div>

        {/* Issue Counts Summary Strip */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-5">
          <div>
            <p className="text-xs text-slate-500">Total Findings</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-slate-900">
              {report.findings.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Critical</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-red-700">
              {severityCounts.critical}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">High</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-amber-700">
              {severityCounts.high}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Medium / Low</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-slate-700">
              {severityCounts.medium + severityCounts.low}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Resolved</p>
            <p className="font-mono text-lg font-semibold tabular-nums text-emerald-700">
              {resolvedSet.size}/{report.findings.length}
            </p>
          </div>
        </div>
      </section>

      {/* Executive Summary & Recommendations */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Executive Summary
          </h3>
          <span className="text-xs font-medium text-slate-500">
            {report.analysis_mode === 'ai'
              ? `Generated with ${report.ai_summary.model_used} (${report.ai_tier} tier)`
              : 'Deterministic HTML Engine (No AI key configured)'}
          </span>
        </div>

        <p className="text-sm leading-relaxed text-slate-700">{report.ai_summary.executive_summary}</p>

        {report.ai_summary.disclaimer && (
          <p className="rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-600 border border-slate-200">
            {report.ai_summary.disclaimer}
          </p>
        )}

        {report.ai_summary.actionable_recommendations.length > 0 && (
          <div className="border-t border-slate-200 pt-5">
            <h4 className="text-sm font-semibold text-slate-900 mb-3">Top Actionable Recommendations</h4>
            <ul className="space-y-2">
              {report.ai_summary.actionable_recommendations.map((rec, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <span className="font-mono text-xs font-semibold text-blue-700 mt-0.5 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Detailed Findings with Filters */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Diagnostic Findings ({filteredFindings.length})
            </h3>
            <p className="text-xs text-slate-500">
              Every finding lists direct HTML evidence extracted from the page and a concrete fix.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['all', 'seo', 'performance', 'ux', 'accessibility', 'conversion'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat === 'all' ? 'All Categories' : CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {/* Severity Select */}
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | Severity)}
              aria-label="Filter by severity"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        {filteredFindings.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
            No findings match the selected category and severity filters.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {filteredFindings.map((finding) => {
              const sev = SEVERITY_STYLES[finding.severity];
              const isResolved = resolvedSet.has(finding.id);

              return (
                <div
                  key={finding.id}
                  className={`py-5 first:pt-5 last:pb-1 transition-opacity ${
                    isResolved ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1 font-semibold ${sev.text}`}>
                          {sev.icon}
                          {sev.label}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-medium text-slate-600">
                          {CATEGORY_LABELS[finding.category]}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          -{finding.impact_points} pts
                        </span>
                        {isResolved && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Resolved
                            </span>
                          </>
                        )}
                      </div>
                      <h4 className={`text-sm font-semibold text-slate-900 ${isResolved ? 'line-through' : ''}`}>
                        {finding.title}
                      </h4>
                    </div>

                    {!isPreview && onToggleResolved && (
                      <button
                        type="button"
                        disabled={updatingFinding}
                        onClick={() => onToggleResolved(finding.id, !isResolved)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                          isResolved
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isResolved ? 'Mark Open' : 'Mark Resolved'}</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                    <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/80">
                      <p className="font-semibold text-slate-700 mb-1">Evidence</p>
                      <p className="font-mono text-[11px] leading-relaxed text-slate-600 break-words">
                        {finding.evidence}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3 border border-slate-200/80">
                      <p className="font-semibold text-slate-700 mb-1">Why It Matters</p>
                      <p className="leading-relaxed text-slate-600">{finding.explanation}</p>
                    </div>
                    <div className="rounded-lg bg-blue-50/60 p-3 border border-blue-200/70">
                      <p className="font-semibold text-blue-900 mb-1">Recommended Fix</p>
                      <p className="leading-relaxed text-slate-700">{finding.recommended_fix}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SEO Title & Meta Suggestions + Headline & CTA Copy */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            SEO Title & Meta Description Suggestions
          </h3>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-600">Suggested Page Titles</p>
            {report.ai_summary.seo_title_suggestions.map((titleText, i) => (
              <div
                key={i}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{titleText}</p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                    {titleText.length} characters
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(titleText)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 shrink-0"
                >
                  <Copy className="h-3 w-3" />
                  <span>{copiedText === titleText ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-3 pt-2">
            <p className="text-xs font-semibold text-slate-600">Suggested Meta Descriptions</p>
            {report.ai_summary.meta_description_suggestions.map((metaText, i) => (
              <div
                key={i}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="min-w-0">
                  <p className="text-xs leading-relaxed text-slate-700">{metaText}</p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                    {metaText.length} characters
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(metaText)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 shrink-0"
                >
                  <Copy className="h-3 w-3" />
                  <span>{copiedText === metaText ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Headline & CTA Improvements
          </h3>

          <div className="divide-y divide-slate-200">
            {report.ai_summary.headline_cta_improvements.map((item, i) => (
              <div key={i} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                <p className="text-xs font-semibold text-blue-700">{item.area}</p>
                <p className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Observed:</span> {item.current_observation}
                </p>
                <p className="text-sm text-slate-900">
                  <span className="font-medium">Recommendation:</span> {item.suggested_improvement}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Prioritized Improvement Roadmap */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Prioritized Improvement Roadmap
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pr-4">Priority</th>
                <th className="py-2.5 pr-4">Phase</th>
                <th className="py-2.5 pr-4">Initiative</th>
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 pr-4">Effort</th>
                <th className="py-2.5">Action Steps</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {report.roadmap.map((item, idx) => (
                <tr key={idx} className="align-top">
                  <td className="py-3 pr-4 font-mono text-xs font-semibold tabular-nums text-slate-900">
                    #{item.priority || idx + 1}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-600 whitespace-nowrap">{item.phase}</td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500">{item.expected_impact}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {CATEGORY_LABELS[item.category] || item.category}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-700 whitespace-nowrap">{item.effort}</td>
                  <td className="py-3 text-xs text-slate-600">
                    <ul className="list-disc pl-4 space-y-1">
                      {item.action_steps.map((step, sIdx) => (
                        <li key={sIdx}>{step}</li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Extracted Technical & On-Page Signal Inspector */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Extracted Page Signals
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
            <p className="font-semibold text-slate-900">HTML & Meta</p>
            <p className="text-slate-600">Title length: <span className="font-mono tabular-nums">{ext.titleLength}</span> chars</p>
            <p className="text-slate-600">Meta description: <span className="font-mono tabular-nums">{ext.metaDescriptionLength}</span> chars</p>
            <p className="text-slate-600">Canonical: {ext.canonicalUrl ? 'Present' : 'Missing'}</p>
            <p className="text-slate-600">HTML lang: {ext.htmlLang || 'Missing'}</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
            <p className="font-semibold text-slate-900">Headings & Content</p>
            <p className="text-slate-600">H1 count: <span className="font-mono tabular-nums">{ext.headings.h1Count}</span></p>
            <p className="text-slate-600">H2 / H3 count: <span className="font-mono tabular-nums">{ext.headings.h2Count} / {ext.headings.h3Count}</span></p>
            <p className="text-slate-600">Word count: <span className="font-mono tabular-nums">{ext.contentStructure.wordCount}</span></p>
            <p className="text-slate-600">Structured data: <span className="font-mono tabular-nums">{ext.structuredData.jsonLdCount}</span> JSON-LD</p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
            <p className="font-semibold text-slate-900">Media & Links</p>
            <p className="text-slate-600">Images: <span className="font-mono tabular-nums">{ext.images.total}</span> ({ext.images.missingAlt} missing alt)</p>
            <p className="text-slate-600">Links: <span className="font-mono tabular-nums">{ext.links.internal}</span> internal / <span className="font-mono tabular-nums">{ext.links.external}</span> external</p>
            <p className="text-slate-600">Blocking head scripts: <span className="font-mono tabular-nums">{ext.performanceIndicators.renderBlockingHeadScripts}</span></p>
            <p className="text-slate-600">HTML payload: <span className="font-mono tabular-nums">{(ext.htmlSizeBytes / 1024).toFixed(1)} KB</span></p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3.5 space-y-1">
            <p className="font-semibold text-slate-900">Conversion & Mobile</p>
            <p className="text-slate-600">CTA candidates: <span className="font-mono tabular-nums">{ext.ctas.count}</span></p>
            <p className="text-slate-600">Forms / unlabeled: <span className="font-mono tabular-nums">{ext.forms.totalForms} / {ext.forms.unlabeledInputs}</span></p>
            <p className="text-slate-600">HTTPS & Contact: {ext.trustSignals.usesHttps ? 'HTTPS' : 'HTTP'} · {ext.trustSignals.hasContactInfo ? 'Contact found' : 'No contact'}</p>
            <p className="text-slate-600">Viewport meta: {ext.mobileUsability.hasViewportMeta ? 'Configured' : 'Missing'}</p>
          </div>
        </div>
      </section>

      {/* Honest Limitations Disclaimer */}
      <footer className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <span className="font-semibold text-slate-800">Audit Scope & Limitations:</span> SiteFix AI evaluates live public HTML structure, metadata, accessibility attributes, and on-page conversion signals fetched directly from the target URL. It does not fabricate Google search rankings, traffic volume, revenue, or post-hydration JavaScript metrics.
      </footer>
    </div>
  );
};
