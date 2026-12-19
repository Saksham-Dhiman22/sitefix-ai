import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Loader2, ShieldCheck } from 'lucide-react';
import { PublicNavbar } from '../components/PublicNavbar';
import { AuditReportView } from '../components/AuditReportView';
import { api } from '../lib/api';
import { PLAN_LIST } from '../lib/plans';
import { useAuth } from '../context/AuthContext';
import type { AuditReport } from '../types/audit';

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewReport, setPreviewReport] = useState<AuditReport | null>(null);

  const handlePreviewAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!urlInput.trim()) {
      setErrorMsg('Enter a public https:// website URL to audit.');
      return;
    }

    setLoading(true);
    try {
      const report = await api.runPublicPreviewAudit(urlInput);
      setPreviewReport(report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to audit this URL.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicNavbar />

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-slate-50/60">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs font-semibold tracking-wide text-blue-700">
                Website Audit &amp; Conversion Intelligence
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.1, textWrap: 'balance' }}
              >
                Turn any public URL into an evidence-backed optimization roadmap.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-slate-600">
                SiteFix AI inspects live HTML structure, metadata, accessibility attributes, performance bottlenecks, and conversion friction—then pairs concrete DOM evidence with prioritized AI recommendations and client-ready PDF reports.
              </p>

              {/* Live Public Audit Preview Form */}
              <form onSubmit={handlePreviewAudit} className="max-w-xl space-y-3">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <label htmlFor="landing-audit-url" className="sr-only">
                    Website URL to audit
                  </label>
                  <input
                    id="landing-audit-url"
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Auditing Page…</span>
                      </>
                    ) : (
                      <>
                        <span>Run Live Audit</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
                {errorMsg && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {errorMsg}
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Public HTTP/HTTPS URLs only · Private networks blocked · Zero fabricated traffic or ranking estimates.
                </p>
              </form>
            </div>

            {/* Right Architectural Summary Card */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-xs text-slate-500">Audit Engine Scope</p>
                    <p className="font-display text-base font-semibold text-slate-900">
                      Five-Pillar Diagnostic Rubric
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-blue-700" />
                </div>

                <div className="divide-y divide-slate-200 text-sm">
                  {[
                    { name: 'SEO Architecture', detail: 'Titles, meta, H1–H6, canonicals, robots, JSON-LD' },
                    { name: 'Performance Signals', detail: 'TTFB, blocking head scripts, payload & CLS sizing' },
                    { name: 'User Experience', detail: 'Viewport config, semantic landmarks, layout cues' },
                    { name: 'Accessibility (WCAG)', detail: 'Alt text, form labels, html lang, zoom rules' },
                    { name: 'Conversion Readiness', detail: 'Above-the-fold CTAs, HTTPS, trust & contact info' },
                  ].map((item) => (
                    <div key={item.name} className="py-3 first:pt-0 last:pb-0 flex items-baseline justify-between gap-4">
                      <span className="font-medium text-slate-900 whitespace-nowrap">{item.name}</span>
                      <span className="text-xs text-slate-500 text-right">{item.detail}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-200 text-xs">
                  <span className="text-slate-600">Save reports &amp; track client sites</span>
                  <Link
                    to={user ? '/app' : '/register'}
                    className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
                  >
                    {user ? 'Go to Workspace →' : 'Create Free Account →'}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Preview Result (when visitor runs an audit on the landing page) */}
      {previewReport && (
        <section className="border-b border-slate-200 bg-white py-12">
          <div className="mx-auto max-w-7xl px-6 space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-blue-700">Live Public Preview Result</p>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Audit Snapshot for {previewReport.final_url}
                </h2>
              </div>
              <Link
                to={user ? '/app/new-audit' : '/register'}
                className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {user ? 'Save in Workspace' : 'Sign up to Save & Track History'}
              </Link>
            </div>

            <AuditReportView report={previewReport} plan="free" isPreview />
          </div>
        </section>
      )}

      {/* Capabilities Section */}
      <section id="capabilities" className="mx-auto max-w-7xl px-6 py-20">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold text-blue-700">Core Capabilities</p>
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900" style={{ textWrap: 'balance' }}>
            Built for marketers, founders, and agencies who ship fixes—not vanity metrics.
          </h2>
          <p className="text-base text-slate-600">
            Every audit separates deterministic HTML evidence from AI-generated recommendations so teams know exactly what was observed on the page.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-8 space-y-4">
            <p className="text-xs font-semibold text-slate-500">01. Evidence-Backed Diagnostics</p>
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Pinpoint SEO, UX, Accessibility, and Conversion Gaps
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Instead of vague grades, SiteFix AI inspects actual title lengths, canonical tags, heading hierarchy jumps, unlabeled form inputs, missing image alt attributes, render-blocking scripts, and CTA visibility—attaching exact evidence and a step-by-step fix to every finding.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 space-y-4">
            <p className="text-xs font-semibold text-slate-500">02. AI Copywriting &amp; Roadmap</p>
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Actionable Title, Meta &amp; CTA Rewrites
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Receive tailored SEO title suggestions, meta descriptions, headline improvements, and a phased Quick Wins roadmap—with prompt-injection safeguards on all scraped HTML.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 space-y-4">
            <p className="text-xs font-semibold text-slate-500">03. Client Website Library</p>
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Track Scores &amp; Re-Audit Over Time
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Save client domains, monitor score trends across audits, mark resolved findings, and re-audit pages in one click to verify shipped improvements.
            </p>
          </div>

          <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-8 space-y-4">
            <p className="text-xs font-semibold text-slate-500">04. Branded PDF Deliverables</p>
            <h3 className="font-display text-xl font-semibold text-slate-900">
              Export Client-Ready PDF Reports in Seconds
            </h3>
            <p className="text-sm leading-relaxed text-slate-600">
              Generate clean multi-page PDF reports with overall and category score breakdowns, executive summaries, prioritized findings, SEO suggestions, improvement roadmaps, and transparent audit scope disclaimers—with custom agency header branding on the Agency plan.
            </p>
          </div>
        </div>
      </section>

      {/* Methodology Section */}
      <section id="methodology" className="border-y border-slate-200 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold text-blue-700">How It Works</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              Three transparent stages from URL to shipped optimization.
            </h2>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {[
              {
                step: '01. Safe Crawl & Extraction',
                body: 'Our backend validates HTTP/HTTPS URLs, blocks private and metadata IPs, checks every redirect hop, enforces size and timeout caps, and parses raw HTML signals.',
              },
              {
                step: '02. Weighted Scoring & AI Synthesis',
                body: 'Deterministic checks compute 0–100 scores across five categories. Server-side Gemini AI synthesizes sanitized signals into prioritized recommendations.',
              },
              {
                step: '03. Resolution Tracking & PDF Export',
                body: 'Persist reports to your PostgreSQL workspace, check off findings as your team deploys fixes, re-audit tracked URLs, and share branded PDFs.',
              },
            ].map((item) => (
              <div key={item.step} className="space-y-2 border-t border-slate-300 pt-5">
                <h3 className="font-display text-base font-semibold text-slate-900">{item.step}</h3>
                <p className="text-sm leading-relaxed text-slate-600">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="mx-auto max-w-7xl px-6 py-20">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-blue-700">Transparent Pricing</p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              Start free, scale when managing client websites.
            </h2>
          </div>
          <Link to="/pricing" className="text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap">
            View full plan comparison →
          </Link>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {PLAN_LIST.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border p-6 flex flex-col justify-between ${
                plan.id === 'pro' ? 'border-blue-700 bg-white' : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between">
                  <h3 className="font-display text-lg font-bold text-slate-900">{plan.name}</h3>
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {plan.auditsPerMonth} audits/mo
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{plan.targetAudience}</p>
                <p className="mt-5 font-display text-3xl font-bold tabular-nums text-slate-900">
                  ${plan.priceMonthly}
                  <span className="text-sm font-normal text-slate-500">/month</span>
                </p>

                <ul className="mt-6 space-y-2.5 text-sm text-slate-700">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to={user ? '/pricing' : '/register'}
                className={`mt-8 block w-full rounded-lg px-4 py-2.5 text-center text-sm font-medium transition-colors ${
                  plan.id === 'pro'
                    ? 'bg-blue-700 text-white hover:bg-blue-800'
                    : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
                }`}
              >
                {plan.priceMonthly === 0 ? 'Get Started Free' : `Choose ${plan.name}`}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="font-display font-bold text-slate-900">SiteFix AI</span>
            <span>Website Audit &amp; Conversion Optimization Platform</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/pricing" className="hover:text-slate-900">Pricing</Link>
            <Link to="/login" className="hover:text-slate-900">Sign in</Link>
            <Link to="/register" className="hover:text-slate-900">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
