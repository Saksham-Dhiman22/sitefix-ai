import type { PlanDefinition, PlanId } from '../src/types/audit.ts';

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    targetAudience: 'For individuals evaluating single pages',
    priceMonthly: 0,
    auditsPerMonth: 3,
    maxWebsites: 3,
    aiTier: 'limited',
    pdfLevel: 'basic',
    historyRetention: 'Recent audits',
    features: [
      '3 audits per month',
      'Basic 5-category audit report',
      'Limited AI summary (top 3 issues)',
      'Basic PDF summary export',
      'Up to 3 saved websites',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    targetAudience: 'For growth marketers & site owners',
    priceMonthly: 19,
    auditsPerMonth: 30,
    maxWebsites: 15,
    aiTier: 'full',
    pdfLevel: 'full',
    historyRetention: 'Complete audit history',
    features: [
      '30 audits per month',
      'Full AI executive analysis & copywriting',
      'Full PDF reports with SEO & CTA suggestions',
      'Complete audit history & issue resolution tracking',
      'Up to 15 tracked websites',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    targetAudience: 'For agencies & conversion consultants',
    priceMonthly: 49,
    auditsPerMonth: 100,
    maxWebsites: 100,
    aiTier: 'full',
    pdfLevel: 'branded',
    historyRetention: 'Complete history & usage reporting',
    features: [
      '100 audits per month',
      'Full AI analysis, copywriting & roadmap',
      'White-label branded PDF client reports',
      'Up to 100 client websites with re-audit workflow',
      'Monthly usage & client tracking',
    ],
  },
};

export function getPlanDefinition(plan: string | null | undefined): PlanDefinition {
  if (plan === 'pro') return PLAN_CATALOG.pro;
  if (plan === 'agency') return PLAN_CATALOG.agency;
  return PLAN_CATALOG.free;
}
