export type PlanId = 'free' | 'pro' | 'agency';
export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type CategoryKey = 'seo' | 'performance' | 'ux' | 'accessibility' | 'conversion';
export type AnalysisMode = 'ai' | 'deterministic';
export type AiTier = 'limited' | 'full';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  targetAudience: string;
  priceMonthly: number;
  auditsPerMonth: number;
  maxWebsites: number;
  aiTier: AiTier;
  pdfLevel: 'basic' | 'full' | 'branded';
  historyRetention: string;
  features: string[];
}

export interface Finding {
  id: string;
  category: CategoryKey;
  severity: Severity;
  title: string;
  evidence: string;
  explanation: string;
  recommended_fix: string;
  impact_points: number;
}

export interface RoadmapItem {
  phase: 'Quick Wins (Days 1–7)' | 'Core Optimization (Weeks 2–4)' | 'Strategic Growth (Month 2+)';
  priority: number;
  title: string;
  category: CategoryKey;
  effort: 'Low' | 'Medium' | 'High';
  expected_impact: string;
  action_steps: string[];
}

export interface ExtractedPageData {
  url: string;
  finalUrl: string;
  httpStatus: number;
  fetchDurationMs: number;
  htmlSizeBytes: number;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  canonicalUrl: string;
  robotsMeta: string;
  xRobotsTag: string;
  viewportMeta: string;
  htmlLang: string;
  openGraph: {
    hasOgTitle: boolean;
    hasOgDescription: boolean;
    hasOgImage: boolean;
  };
  headings: {
    h1Count: number;
    h1Texts: string[];
    h2Count: number;
    h3Count: number;
    h4ToH6Count: number;
    skippedLevels: boolean;
    outline: Array<{ level: number; text: string }>;
  };
  images: {
    total: number;
    missingAlt: number;
    emptyAlt: number;
    missingDimensions: number;
    lazyLoaded: number;
    sampleMissingAltSrcs: string[];
  };
  links: {
    total: number;
    internal: number;
    external: number;
    emptyTextCount: number;
    genericAnchorCount: number;
    insecureBlankTargets: number;
  };
  ctas: {
    count: number;
    aboveFoldCandidates: string[];
    allLabels: string[];
  };
  forms: {
    totalForms: number;
    totalInputs: number;
    unlabeledInputs: number;
    formsWithoutSubmit: number;
  };
  trustSignals: {
    usesHttps: boolean;
    hasPrivacyLink: boolean;
    hasTermsLink: boolean;
    hasContactInfo: boolean;
    hasSocialProofKeywords: boolean;
    detectedEmails: string[];
    detectedPhones: number;
  };
  structuredData: {
    jsonLdCount: number;
    schemaTypes: string[];
    invalidJsonLdCount: number;
  };
  contentStructure: {
    wordCount: number;
    textToHtmlRatio: number;
    hasMainLandmark: boolean;
    hasHeaderLandmark: boolean;
    hasNavLandmark: boolean;
    hasFooterLandmark: boolean;
    bodyExcerpt: string;
  };
  performanceIndicators: {
    stylesheetCount: number;
    scriptCount: number;
    renderBlockingHeadScripts: number;
    inlineScriptBytes: number;
    inlineStyleTags: number;
  };
  mobileUsability: {
    hasViewportMeta: boolean;
    disablesZoom: boolean;
    hasFixedWidthHints: boolean;
    smallTextRiskCount: number;
  };
}

export interface AiAnalysisResult {
  analysis_mode: AnalysisMode;
  ai_tier: AiTier;
  model_used: string;
  disclaimer: string;
  executive_summary: string;
  priority_issues: Array<{
    title: string;
    severity: Severity;
    rationale: string;
  }>;
  actionable_recommendations: string[];
  seo_title_suggestions: string[];
  meta_description_suggestions: string[];
  headline_cta_improvements: Array<{
    area: string;
    current_observation: string;
    suggested_improvement: string;
  }>;
  roadmap: RoadmapItem[];
}

export interface AuditReport {
  id: string;
  user_id?: string;
  website_id?: string | null;
  url: string;
  final_url: string;
  overall_score: number;
  seo_score: number;
  performance_score: number;
  ux_score: number;
  accessibility_score: number;
  conversion_score: number;
  analysis_mode: AnalysisMode;
  ai_tier: AiTier;
  extracted_data: ExtractedPageData;
  findings: Finding[];
  ai_summary: AiAnalysisResult;
  roadmap: RoadmapItem[];
  resolved_finding_ids: string[];
  http_status: number;
  fetch_duration_ms: number;
  created_at: string;
}

export interface WebsiteRecord {
  id: string;
  user_id: string;
  url: string;
  normalized_domain: string;
  label: string;
  client_name: string;
  last_score: number | null;
  last_audit_id: string | null;
  last_audited_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  company_name: string;
  brand_name: string;
  created_at: string;
}

export interface SubscriptionInfo {
  plan: PlanId;
  status: SubscriptionStatus;
  stripe_customer_id?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end: boolean;
}

export interface AuditUsageInfo {
  period_month: string;
  audits_used: number;
  audits_limit: number;
}

export interface AccountMeResponse {
  profile: UserProfile;
  subscription: SubscriptionInfo;
  usage: AuditUsageInfo;
  plan_details: PlanDefinition;
}

export interface DashboardStatsResponse {
  total_audits: number;
  average_score: number;
  issues_detected: number;
  resolved_issues: number;
  usage: AuditUsageInfo;
  subscription: SubscriptionInfo;
  recent_audits: Array<{
    id: string;
    url: string;
    overall_score: number;
    seo_score: number;
    performance_score: number;
    ux_score: number;
    accessibility_score: number;
    conversion_score: number;
    findings_count: number;
    resolved_count: number;
    analysis_mode: AnalysisMode;
    created_at: string;
  }>;
  score_trends: Array<{
    date: string;
    label: string;
    overall_score: number;
    url: string;
  }>;
}

export interface PublicConfigResponse {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  stripeConfigured: boolean;
  missingEnvDocs: string[];
}
