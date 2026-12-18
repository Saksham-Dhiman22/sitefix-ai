import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import type { AuditReport, DashboardStatsResponse, PublicConfigResponse } from './src/types/audit.ts';
import { analyzeHtmlDeterministically } from './server/analyzer.ts';
import { generateAuditAiAnalysis, isGeminiConfigured } from './server/aiAnalyzer.ts';
import { getPlanDefinition } from './server/plans.ts';
import { SlidingWindowRateLimiter } from './server/rateLimit.ts';
import { normalizeInputUrl, safeFetchWebsiteHtml, sanitizeUntrustedText } from './server/security.ts';
import {
  createCheckoutSessionForUser,
  createCustomerPortalSession,
  getStripeEnv,
  handleStripeWebhookEvent,
} from './server/stripeBilling.ts';
import {
  authenticateRequest,
  ensureUserAccountRecords,
  getCurrentPeriodMonth,
  getSupabaseAdmin,
  getSupabaseEnv,
  HttpError,
} from './server/supabase.ts';

const app = express();
app.set('trust proxy', 1);

const publicAuditLimiter = new SlidingWindowRateLimiter(15 * 60 * 1000, 6); // 6 preview audits per 15 min per IP
const authAuditLimiter = new SlidingWindowRateLimiter(60 * 1000, 10); // 10 audit requests per min per user

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function getRequestOrigin(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

// Stripe Webhook must receive raw body before express.json()
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res, next) => {
  try {
    const signature = req.headers['stripe-signature'];
    const sigValue = Array.isArray(signature) ? signature[0] : signature;
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
    const result = await handleStripeWebhookEvent(getSupabaseAdmin(), rawBody, sigValue);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', async (_req, res) => {
  const supa = getSupabaseEnv();
  const stripe = getStripeEnv();
  let supabaseTablesReady = false;
  if (supa.isServerConfigured) {
    const admin = getSupabaseAdmin();
    if (admin) {
      const checks = await Promise.all([
        admin.from('profiles').select('id', { count: 'exact', head: true }),
        admin.from('websites').select('id', { count: 'exact', head: true }),
        admin.from('audits').select('id', { count: 'exact', head: true }),
        admin.from('subscriptions').select('id', { count: 'exact', head: true }),
        admin.from('audit_usage').select('id', { count: 'exact', head: true }),
      ]);
      supabaseTablesReady = checks.every((c) => !c.error);
    }
  }
  res.json({
    ok: true,
    supabaseConfigured: supa.isServerConfigured,
    supabaseTablesReady,
    geminiConfigured: isGeminiConfigured(),
    stripeConfigured: stripe.isConfigured,
  });
});

// Public runtime configuration (never exposes secret keys)
app.get('/api/config/public', (_req, res) => {
  const supa = getSupabaseEnv();
  const stripe = getStripeEnv();
  const missingEnvDocs: string[] = [];

  if (!supa.url) missingEnvDocs.push('SUPABASE_URL');
  if (!supa.anonKey) missingEnvDocs.push('SUPABASE_ANON_KEY');
  if (!supa.serviceRoleKey) missingEnvDocs.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!isGeminiConfigured()) missingEnvDocs.push('GEMINI_API_KEY');
  if (!stripe.isConfigured) {
    missingEnvDocs.push('STRIPE_SECRET_KEY', 'STRIPE_PRO_PRICE_ID', 'STRIPE_AGENCY_PRICE_ID');
  }

  const payload: PublicConfigResponse = {
    supabaseUrl: supa.url,
    supabaseAnonKey: supa.anonKey,
    supabaseConfigured: supa.isServerConfigured,
    geminiConfigured: isGeminiConfigured(),
    stripeConfigured: stripe.isConfigured,
    missingEnvDocs,
  };

  res.json(payload);
});

// Public rate-limited live audit preview (no DB persistence, limited AI tier)
app.post('/api/audit/preview', async (req, res, next) => {
  try {
    const ip = getClientIp(req);
    const rate = publicAuditLimiter.check(`preview:${ip}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      throw new HttpError(
        429,
        `Public preview rate limit reached. Try again in ${rate.retryAfterSeconds}s or sign in for workspace audits.`
      );
    }

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const fetchResult = await safeFetchWebsiteHtml(rawUrl);
    const deterministic = analyzeHtmlDeterministically(fetchResult);
    const aiSummary = await generateAuditAiAnalysis(deterministic, 'limited');

    const previewReport: AuditReport = {
      id: `preview-${Date.now()}`,
      url: fetchResult.requestedUrl,
      final_url: fetchResult.finalUrl,
      overall_score: deterministic.scores.overall,
      seo_score: deterministic.scores.seo,
      performance_score: deterministic.scores.performance,
      ux_score: deterministic.scores.ux,
      accessibility_score: deterministic.scores.accessibility,
      conversion_score: deterministic.scores.conversion,
      analysis_mode: aiSummary.analysis_mode,
      ai_tier: 'limited',
      extracted_data: deterministic.extracted,
      findings: deterministic.findings,
      ai_summary: aiSummary,
      roadmap: aiSummary.roadmap,
      resolved_finding_ids: [],
      http_status: fetchResult.status,
      fetch_duration_ms: fetchResult.durationMs,
      created_at: new Date().toISOString(),
    };

    res.json(previewReport);
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    const message = err instanceof Error ? err.message : 'Unable to audit this URL.';
    next(new HttpError(400, message));
  }
});

// Authenticated user account & quota details
app.get('/api/me', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const account = await ensureUserAccountRecords(ctx.adminClient, ctx.user);
    res.json({
      ...account,
      plan_details: getPlanDefinition(account.subscription.plan),
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/me', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    await ensureUserAccountRecords(ctx.adminClient, ctx.user);

    const fullName = sanitizeUntrustedText(String(req.body?.full_name || ''), 100);
    const companyName = sanitizeUntrustedText(String(req.body?.company_name || ''), 120);
    const brandName = sanitizeUntrustedText(String(req.body?.brand_name || ''), 120);

    const { data, error } = await ctx.userClient
      .from('profiles')
      .update({
        full_name: fullName,
        company_name: companyName,
        brand_name: brandName,
      })
      .eq('id', ctx.user.id)
      .select('*')
      .single();

    if (error) {
      throw new HttpError(400, `Could not update profile: ${error.message}`);
    }

    res.json({ profile: data });
  } catch (err) {
    next(err);
  }
});

// User Dashboard metrics
app.get('/api/dashboard', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const account = await ensureUserAccountRecords(ctx.adminClient, ctx.user);

    const { data: audits, error } = await ctx.userClient
      .from('audits')
      .select(
        'id, url, overall_score, seo_score, performance_score, ux_score, accessibility_score, conversion_score, findings, resolved_finding_ids, analysis_mode, created_at'
      )
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new HttpError(500, `Failed to load dashboard metrics: ${error.message}`);
    }

    const rows = audits || [];
    const totalAudits = rows.length;
    const averageScore =
      totalAudits > 0
        ? Math.round(rows.reduce((sum, r) => sum + Number(r.overall_score || 0), 0) / totalAudits)
        : 0;

    let issuesDetected = 0;
    let resolvedIssues = 0;
    for (const r of rows) {
      const fCount = Array.isArray(r.findings) ? r.findings.length : 0;
      const resCount = Array.isArray(r.resolved_finding_ids) ? r.resolved_finding_ids.length : 0;
      issuesDetected += fCount;
      resolvedIssues += Math.min(fCount, resCount);
    }

    const recentAudits = rows.slice(0, 6).map((r) => ({
      id: r.id,
      url: r.url,
      overall_score: r.overall_score,
      seo_score: r.seo_score,
      performance_score: r.performance_score,
      ux_score: r.ux_score,
      accessibility_score: r.accessibility_score,
      conversion_score: r.conversion_score,
      findings_count: Array.isArray(r.findings) ? r.findings.length : 0,
      resolved_count: Array.isArray(r.resolved_finding_ids) ? r.resolved_finding_ids.length : 0,
      analysis_mode: r.analysis_mode,
      created_at: r.created_at,
    }));

    const trendRows = rows.slice(0, 12).reverse();
    const scoreTrends = trendRows.map((r) => {
      let hostLabel = r.url;
      try {
        hostLabel = new URL(r.url).hostname.replace(/^www\./, '');
      } catch {
        // ignore
      }
      return {
        date: r.created_at,
        label: new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        overall_score: r.overall_score,
        url: hostLabel,
      };
    });

    const payload: DashboardStatsResponse = {
      total_audits: totalAudits,
      average_score: averageScore,
      issues_detected: issuesDetected,
      resolved_issues: resolvedIssues,
      usage: account.usage,
      subscription: account.subscription,
      recent_audits: recentAudits,
      score_trends: scoreTrends,
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

async function runAndPersistUserAudit(params: {
  userId: string;
  rawUrl: string;
  saveWebsite: boolean;
  label?: string;
  clientName?: string;
  websiteId?: string;
  userClient: Awaited<ReturnType<typeof authenticateRequest>>['userClient'];
  adminClient: Awaited<ReturnType<typeof authenticateRequest>>['adminClient'];
}) {
  const account = await ensureUserAccountRecords(params.adminClient, {
    id: params.userId,
    email: '',
  } as Parameters<typeof ensureUserAccountRecords>[1]);

  const planDef = getPlanDefinition(account.subscription.plan);
  const periodMonth = getCurrentPeriodMonth();

  // Enforce server-side monthly quota before crawling
  if (account.usage.audits_used >= planDef.auditsPerMonth) {
    throw new HttpError(
      403,
      `Monthly audit quota reached (${account.usage.audits_used}/${planDef.auditsPerMonth} on the ${planDef.name} plan). Upgrade your plan for higher limits.`
    );
  }

  // Fetch & analyze URL
  const fetchResult = await safeFetchWebsiteHtml(params.rawUrl);
  const deterministic = analyzeHtmlDeterministically(fetchResult);
  const aiSummary = await generateAuditAiAnalysis(deterministic, planDef.aiTier);

  // Atomically increment monthly quota using an optimistic check
  const { data: updatedUsageRows, error: quotaErr } = await params.adminClient
    .from('audit_usage')
    .update({ audits_used: account.usage.audits_used + 1 })
    .eq('user_id', params.userId)
    .eq('period_month', periodMonth)
    .lt('audits_used', planDef.auditsPerMonth)
    .select('audits_used');

  if (quotaErr || !updatedUsageRows || updatedUsageRows.length === 0) {
    throw new HttpError(
      403,
      `Monthly audit quota reached (${planDef.auditsPerMonth}/${planDef.auditsPerMonth}). Upgrade your plan to run additional audits.`
    );
  }

  const parsedFinal = new URL(fetchResult.finalUrl);
  const normalizedDomain = parsedFinal.hostname.replace(/^www\./i, '').toLowerCase();
  let resolvedWebsiteId = params.websiteId || null;

  // Check if user already tracks this domain or requested saving it
  if (!resolvedWebsiteId) {
    const { data: existingWebsite } = await params.userClient
      .from('websites')
      .select('id')
      .eq('user_id', params.userId)
      .eq('normalized_domain', normalizedDomain)
      .maybeSingle();

    if (existingWebsite) {
      resolvedWebsiteId = existingWebsite.id;
    } else if (params.saveWebsite) {
      const { count } = await params.userClient
        .from('websites')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', params.userId);

      if ((count || 0) < planDef.maxWebsites) {
        const { data: createdSite } = await params.userClient
          .from('websites')
          .insert({
            user_id: params.userId,
            url: fetchResult.finalUrl,
            normalized_domain: normalizedDomain,
            label: sanitizeUntrustedText(params.label || deterministic.extracted.title || normalizedDomain, 100),
            client_name: sanitizeUntrustedText(params.clientName || '', 100),
          })
          .select('id')
          .single();
        if (createdSite) resolvedWebsiteId = createdSite.id;
      }
    }
  }

  const { data: savedAudit, error: insertErr } = await params.userClient
    .from('audits')
    .insert({
      user_id: params.userId,
      website_id: resolvedWebsiteId,
      url: fetchResult.requestedUrl,
      final_url: fetchResult.finalUrl,
      overall_score: deterministic.scores.overall,
      seo_score: deterministic.scores.seo,
      performance_score: deterministic.scores.performance,
      ux_score: deterministic.scores.ux,
      accessibility_score: deterministic.scores.accessibility,
      conversion_score: deterministic.scores.conversion,
      analysis_mode: aiSummary.analysis_mode,
      ai_tier: planDef.aiTier,
      extracted_data: deterministic.extracted,
      findings: deterministic.findings,
      ai_summary: aiSummary,
      roadmap: aiSummary.roadmap,
      resolved_finding_ids: [],
      http_status: fetchResult.status,
      fetch_duration_ms: fetchResult.durationMs,
    })
    .select('*')
    .single();

  if (insertErr || !savedAudit) {
    throw new HttpError(500, `Failed to persist audit report: ${insertErr?.message || 'Unknown error'}`);
  }

  // Update tracked website snapshot
  if (resolvedWebsiteId) {
    await params.userClient
      .from('websites')
      .update({
        url: fetchResult.finalUrl,
        last_score: deterministic.scores.overall,
        last_audit_id: savedAudit.id,
        last_audited_at: savedAudit.created_at,
      })
      .eq('id', resolvedWebsiteId)
      .eq('user_id', params.userId);
  }

  return savedAudit as AuditReport;
}

// Create a new authenticated audit
app.post('/api/audits', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const rate = authAuditLimiter.check(`user:${ctx.user.id}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      throw new HttpError(429, `Too many audit requests. Please wait ${rate.retryAfterSeconds}s.`);
    }

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const saveWebsite = Boolean(req.body?.save_website);
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    const clientName = typeof req.body?.client_name === 'string' ? req.body.client_name : undefined;

    const audit = await runAndPersistUserAudit({
      userId: ctx.user.id,
      rawUrl,
      saveWebsite,
      label,
      clientName,
      userClient: ctx.userClient,
      adminClient: ctx.adminClient,
    });

    res.status(201).json(audit);
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    const message = err instanceof Error ? err.message : 'Audit failed.';
    next(new HttpError(400, message));
  }
});

// List user's audit history
app.get('/api/audits', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const minScore = req.query.minScore ? Number(req.query.minScore) : null;
    const maxScore = req.query.maxScore ? Number(req.query.maxScore) : null;
    const mode = typeof req.query.mode === 'string' ? req.query.mode : '';

    let query = ctx.userClient
      .from('audits')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (minScore !== null && !Number.isNaN(minScore)) {
      query = query.gte('overall_score', minScore);
    }
    if (maxScore !== null && !Number.isNaN(maxScore)) {
      query = query.lte('overall_score', maxScore);
    }
    if (mode === 'ai' || mode === 'deterministic') {
      query = query.eq('analysis_mode', mode);
    }

    const { data, error } = await query;
    if (error) {
      throw new HttpError(500, `Failed to fetch audit history: ${error.message}`);
    }

    let results = (data || []) as AuditReport[];
    if (q) {
      results = results.filter(
        (item) =>
          item.url.toLowerCase().includes(q) ||
          item.final_url.toLowerCase().includes(q) ||
          (item.extracted_data?.title || '').toLowerCase().includes(q)
      );
    }

    res.json({ audits: results });
  } catch (err) {
    next(err);
  }
});

// Get single saved audit report (ownership verified)
app.get('/api/audits/:id', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const { data, error } = await ctx.userClient
      .from('audits')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .maybeSingle();

    if (error) {
      throw new HttpError(400, `Failed to retrieve audit: ${error.message}`);
    }
    if (!data) {
      throw new HttpError(404, 'Audit report not found.');
    }

    res.json(data);
  } catch (err) {
    next(err);
  }
});

// Toggle resolved findings on an audit (ownership verified)
app.patch('/api/audits/:id/findings', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const rawIds: unknown = req.body?.resolved_finding_ids;
    const resolvedIds: string[] | null = Array.isArray(rawIds)
      ? rawIds.filter((x): x is string => typeof x === 'string')
      : null;

    if (!resolvedIds) {
      throw new HttpError(400, 'resolved_finding_ids array is required.');
    }

    const { data: existing, error: fetchErr } = await ctx.userClient
      .from('audits')
      .select('id, findings')
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new HttpError(404, 'Audit report not found.');
    }

    const validIds = new Set<string>(
      (Array.isArray(existing.findings) ? existing.findings : []).map((f: { id: string }) => f.id)
    );
    const sanitizedResolved = Array.from(new Set<string>(resolvedIds)).filter((id) => validIds.has(id));

    const { data: updated, error: updateErr } = await ctx.userClient
      .from('audits')
      .update({ resolved_finding_ids: sanitizedResolved })
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .select('*')
      .single();

    if (updateErr) {
      throw new HttpError(400, `Failed to update resolved findings: ${updateErr.message}`);
    }

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// Delete an audit (ownership verified)
app.delete('/api/audits/:id', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const { data, error } = await ctx.userClient
      .from('audits')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .select('id');

    if (error) {
      throw new HttpError(400, `Failed to delete audit: ${error.message}`);
    }
    if (!data || data.length === 0) {
      throw new HttpError(404, 'Audit not found.');
    }

    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Websites Library
app.get('/api/websites', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const { data, error } = await ctx.userClient
      .from('websites')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      throw new HttpError(500, `Failed to load websites: ${error.message}`);
    }
    res.json({ websites: data || [] });
  } catch (err) {
    next(err);
  }
});

app.post('/api/websites', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const account = await ensureUserAccountRecords(ctx.adminClient, ctx.user);
    const planDef = getPlanDefinition(account.subscription.plan);

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const parsed = normalizeInputUrl(rawUrl);
    const normalizedDomain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const label = sanitizeUntrustedText(String(req.body?.label || normalizedDomain), 100);
    const clientName = sanitizeUntrustedText(String(req.body?.client_name || ''), 100);

    const { data: existing } = await ctx.userClient
      .from('websites')
      .select('id')
      .eq('user_id', ctx.user.id)
      .eq('normalized_domain', normalizedDomain)
      .maybeSingle();

    if (!existing) {
      const { count } = await ctx.userClient
        .from('websites')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.user.id);

      if ((count || 0) >= planDef.maxWebsites) {
        throw new HttpError(
          403,
          `Your ${planDef.name} plan supports up to ${planDef.maxWebsites} saved websites. Upgrade your plan to add more.`
        );
      }
    }

    const { data, error } = await ctx.userClient
      .from('websites')
      .upsert(
        {
          user_id: ctx.user.id,
          url: parsed.toString(),
          normalized_domain: normalizedDomain,
          label,
          client_name: clientName,
        },
        { onConflict: 'user_id,normalized_domain' }
      )
      .select('*')
      .single();

    if (error) {
      throw new HttpError(400, `Failed to save website: ${error.message}`);
    }

    res.status(201).json({ website: data });
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    const message = err instanceof Error ? err.message : 'Invalid website URL.';
    next(new HttpError(400, message));
  }
});

app.post('/api/websites/:id/reaudit', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const rate = authAuditLimiter.check(`user:${ctx.user.id}`);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      throw new HttpError(429, `Too many audit requests. Please wait ${rate.retryAfterSeconds}s.`);
    }

    const { data: site, error } = await ctx.userClient
      .from('websites')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .maybeSingle();

    if (error || !site) {
      throw new HttpError(404, 'Saved website not found.');
    }

    const audit = await runAndPersistUserAudit({
      userId: ctx.user.id,
      rawUrl: site.url,
      saveWebsite: true,
      websiteId: site.id,
      userClient: ctx.userClient,
      adminClient: ctx.adminClient,
    });

    res.status(201).json(audit);
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    const message = err instanceof Error ? err.message : 'Re-audit failed.';
    next(new HttpError(400, message));
  }
});

app.delete('/api/websites/:id', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const { data, error } = await ctx.userClient
      .from('websites')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', ctx.user.id)
      .select('id');

    if (error) {
      throw new HttpError(400, `Failed to remove website: ${error.message}`);
    }
    if (!data || data.length === 0) {
      throw new HttpError(404, 'Website not found.');
    }

    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Stripe Billing Checkout & Customer Portal
app.post('/api/billing/checkout', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const account = await ensureUserAccountRecords(ctx.adminClient, ctx.user);
    const requestedPlan = req.body?.plan;
    if (requestedPlan !== 'pro' && requestedPlan !== 'agency') {
      throw new HttpError(400, 'Select either the Pro or Agency plan to start checkout.');
    }

    const result = await createCheckoutSessionForUser({
      userId: ctx.user.id,
      email: ctx.user.email || account.profile.email,
      plan: requestedPlan,
      stripeCustomerId: account.subscription.stripe_customer_id,
      requestOrigin: getRequestOrigin(req),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/billing/portal', async (req, res, next) => {
  try {
    const ctx = await authenticateRequest(req);
    const account = await ensureUserAccountRecords(ctx.adminClient, ctx.user);
    if (!account.subscription.stripe_customer_id) {
      throw new HttpError(400, 'No active Stripe customer billing profile found for this account.');
    }

    const result = await createCustomerPortalSession({
      stripeCustomerId: account.subscription.stripe_customer_id,
      requestOrigin: getRequestOrigin(req),
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

// API 404 handler
app.all('/api/{*splat}', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error.';
  res.status(500).json({ error: message });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SiteFix AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SiteFix AI server:', err);
  process.exit(1);
});
