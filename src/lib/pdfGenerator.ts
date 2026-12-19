import { jsPDF } from 'jspdf';
import type { AuditReport, PlanId } from '../types/audit';

interface PdfOptions {
  audit: AuditReport;
  plan: PlanId;
  brandName?: string;
}

export function downloadAuditPdf({ audit, plan, brandName }: PdfOptions): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const isBranded = plan === 'agency' && Boolean(brandName?.trim());
  const headerBrand = isBranded ? brandName!.trim() : 'SiteFix AI';
  const isFullReport = plan === 'pro' || plan === 'agency';

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 8;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;
  };

  const addWrappedText = (
    text: string,
    opts?: { fontSize?: number; bold?: boolean; color?: [number, number, number]; indent?: number; lineHeight?: number }
  ) => {
    const fontSize = opts?.fontSize ?? 10;
    const indent = opts?.indent ?? 0;
    const lineHeight = opts?.lineHeight ?? fontSize * 1.45;
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const [r, g, b] = opts?.color ?? [51, 65, 85];
    doc.setTextColor(r, g, b);

    const lines = doc.splitTextToSize(text, contentWidth - indent) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
  };

  // Top Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 86, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(headerBrand, margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(
    isBranded
      ? 'Website Audit & Conversion Optimization Report (Prepared via SiteFix AI)'
      : 'Website Audit & Conversion Optimization Report',
    margin,
    54
  );

  const auditDateStr = new Date(audit.created_at).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  doc.text(`Audit Date: ${auditDateStr}`, pageWidth - margin, 36, { align: 'right' });
  doc.text(`Mode: ${audit.analysis_mode === 'ai' ? 'AI Assisted' : 'Deterministic'}`, pageWidth - margin, 54, {
    align: 'right',
  });

  y = 112;

  // Target URL & Overall Score Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 74, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('AUDITED WEBSITE URL', margin + 14, y + 20);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  const urlLines = doc.splitTextToSize(audit.final_url || audit.url, contentWidth - 150) as string[];
  doc.text(urlLines.slice(0, 2), margin + 14, y + 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`HTTP ${audit.http_status}  ·  ${audit.fetch_duration_ms} ms response`, margin + 14, y + 62);

  // Overall score right block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(37, 99, 235);
  doc.text(`${audit.overall_score}`, pageWidth - margin - 18, y + 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('OVERALL / 100', pageWidth - margin - 18, y + 54, { align: 'right' });

  y += 94;

  // Category Score Grid
  addSectionTitle('Category Scores');
  const categories = [
    { label: 'SEO', score: audit.seo_score },
    { label: 'Performance', score: audit.performance_score },
    { label: 'User Experience', score: audit.ux_score },
    { label: 'Accessibility', score: audit.accessibility_score },
    { label: 'Conversion', score: audit.conversion_score },
  ];

  const colW = (contentWidth - 24) / 5;
  ensureSpace(64);
  categories.forEach((cat, i) => {
    const x = margin + i * (colW + 6);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, colW, 52, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(`${cat.score}/100`, x + colW / 2, y + 24, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(cat.label, x + colW / 2, y + 41, { align: 'center' });
  });
  y += 72;

  // Executive Summary
  addSectionTitle('Executive Summary');
  addWrappedText(audit.ai_summary.executive_summary || 'No summary available.', { fontSize: 10 });
  y += 10;

  // Priority Findings
  const findingsToPrint = isFullReport ? audit.findings : audit.findings.slice(0, 4);
  addSectionTitle(
    isFullReport
      ? `Priority Findings (${audit.findings.length} Total)`
      : `Top Priority Findings (Showing ${findingsToPrint.length} of ${audit.findings.length})`
  );

  if (findingsToPrint.length === 0) {
    addWrappedText('No issues detected across the evaluated HTML checks.', { fontSize: 10 });
  } else {
    findingsToPrint.forEach((f, idx) => {
      ensureSpace(65);
      addWrappedText(
        `${idx + 1}. [${f.severity.toUpperCase()} · ${f.category.toUpperCase()}] ${f.title}`,
        { fontSize: 10.5, bold: true, color: [15, 23, 42] }
      );
      addWrappedText(`Evidence: ${f.evidence}`, { fontSize: 9.5, indent: 12, color: [71, 85, 105] });
      addWrappedText(`Impact: ${f.explanation}`, { fontSize: 9.5, indent: 12 });
      addWrappedText(`Recommended Fix: ${f.recommended_fix}`, {
        fontSize: 9.5,
        bold: true,
        indent: 12,
        color: [29, 78, 216],
      });
      y += 8;
    });
  }

  // Actionable Recommendations & SEO Suggestions (Full on Pro/Agency, 1 item on Free)
  if (audit.ai_summary.actionable_recommendations.length > 0) {
    addSectionTitle('Actionable Recommendations');
    const recs = isFullReport
      ? audit.ai_summary.actionable_recommendations
      : audit.ai_summary.actionable_recommendations.slice(0, 3);
    recs.forEach((rec, i) => {
      addWrappedText(`${i + 1}. ${rec}`, { fontSize: 10 });
      y += 2;
    });
    y += 8;
  }

  if (isFullReport) {
    addSectionTitle('SEO Title & Meta Description Suggestions');
    if (audit.ai_summary.seo_title_suggestions.length > 0) {
      addWrappedText('Suggested Title Tags:', { fontSize: 10, bold: true, color: [15, 23, 42] });
      audit.ai_summary.seo_title_suggestions.forEach((t) => {
        addWrappedText(`- ${t}`, { fontSize: 9.5, indent: 10 });
      });
      y += 4;
    }
    if (audit.ai_summary.meta_description_suggestions.length > 0) {
      addWrappedText('Suggested Meta Descriptions:', { fontSize: 10, bold: true, color: [15, 23, 42] });
      audit.ai_summary.meta_description_suggestions.forEach((m) => {
        addWrappedText(`- ${m}`, { fontSize: 9.5, indent: 10 });
      });
      y += 8;
    }

    if (audit.ai_summary.headline_cta_improvements.length > 0) {
      addSectionTitle('Headline & CTA Improvements');
      audit.ai_summary.headline_cta_improvements.forEach((item) => {
        ensureSpace(44);
        addWrappedText(`${item.area}`, { fontSize: 10, bold: true, color: [15, 23, 42] });
        addWrappedText(`Observation: ${item.current_observation}`, { fontSize: 9.5, indent: 10 });
        addWrappedText(`Suggestion: ${item.suggested_improvement}`, {
          fontSize: 9.5,
          indent: 10,
          color: [29, 78, 216],
        });
        y += 6;
      });
    }
  }

  // Prioritized Roadmap
  if (audit.roadmap.length > 0) {
    const roadmapItems = isFullReport ? audit.roadmap : audit.roadmap.slice(0, 3);
    addSectionTitle('Prioritized Improvement Roadmap');
    roadmapItems.forEach((item) => {
      ensureSpace(42);
      addWrappedText(`${item.priority}. [${item.phase}] ${item.title} (${item.effort} effort)`, {
        fontSize: 10,
        bold: true,
        color: [15, 23, 42],
      });
      addWrappedText(`Expected impact: ${item.expected_impact}`, { fontSize: 9.5, indent: 12 });
      item.action_steps.forEach((step) => {
        addWrappedText(`• ${step}`, { fontSize: 9.5, indent: 18 });
      });
      y += 6;
    });
  }

  // Disclaimer
  ensureSpace(64);
  y += 8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 54, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('AUDIT LIMITATIONS DISCLAIMER', margin + 12, y + 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const disclaimerText =
    'This report evaluates publicly accessible initial HTML structure, metadata, accessibility attributes, and on-page conversion elements retrieved at audit time. It does not measure live Google search rankings, analytics traffic, revenue, or client-side JavaScript execution after hydration.';
  const dLines = doc.splitTextToSize(disclaimerText, contentWidth - 24) as string[];
  doc.text(dLines, margin + 12, y + 29);

  const safeHost = (() => {
    try {
      return new URL(audit.final_url || audit.url).hostname.replace(/[^a-z0-9.-]/gi, '-');
    } catch {
      return 'website';
    }
  })();

  doc.save(`sitefix-audit-${safeHost}.pdf`);
}
