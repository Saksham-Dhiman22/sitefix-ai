import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { Request } from 'express';
import type { AuditUsageInfo, PlanId, SubscriptionInfo, UserProfile } from '../src/types/audit.ts';
import { getPlanDefinition } from './plans.ts';

export function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    url: url || null,
    anonKey: anonKey || null,
    serviceRoleKey: serviceRoleKey || null,
    isPublicConfigured: Boolean(url && anonKey),
    isServerConfigured: Boolean(url && anonKey && serviceRoleKey),
  };
}

let cachedAdmin: SupabaseClient | null = null;
let cachedAdminKey = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const env = getSupabaseEnv();
  if (!env.url || !env.serviceRoleKey) return null;
  const cacheKey = `${env.url}::${env.serviceRoleKey}`;
  if (!cachedAdmin || cachedAdminKey !== cacheKey) {
    cachedAdmin = createClient(env.url, env.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedAdminKey = cacheKey;
  }
  return cachedAdmin;
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient | null {
  const env = getSupabaseEnv();
  if (!env.url || !env.anonKey) return null;
  return createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export interface AuthenticatedContext {
  user: User;
  accessToken: string;
  userClient: SupabaseClient;
  adminClient: SupabaseClient;
}

export async function authenticateRequest(req: Request): Promise<AuthenticatedContext> {
  const adminClient = getSupabaseAdmin();
  if (!adminClient) {
    throw new HttpError(503, 'Supabase server credentials are not configured.');
  }

  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const accessToken = match?.[1]?.trim();
  if (!accessToken) {
    throw new HttpError(401, 'Authentication required. Please sign in.');
  }

  const { data, error } = await adminClient.auth.getUser(accessToken);
  if (error || !data.user) {
    throw new HttpError(401, 'Invalid or expired session. Please sign in again.');
  }

  const userClient = createUserSupabaseClient(accessToken);
  if (!userClient) {
    throw new HttpError(503, 'Supabase public credentials are not configured.');
  }

  return {
    user: data.user,
    accessToken,
    userClient,
    adminClient,
  };
}

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function getCurrentPeriodMonth(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function ensureUserAccountRecords(
  adminClient: SupabaseClient,
  user: User
): Promise<{
  profile: UserProfile;
  subscription: SubscriptionInfo;
  usage: AuditUsageInfo;
}> {
  const email = user.email || '';
  const fullNameFromMeta =
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '';

  // Ensure profile exists
  const { data: existingProfile } = await adminClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  let profile = existingProfile as UserProfile | null;
  if (!profile) {
    const { data: insertedProfile, error: profileErr } = await adminClient
      .from('profiles')
      .upsert(
        {
          id: user.id,
          email,
          full_name: fullNameFromMeta,
          company_name: '',
          brand_name: '',
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (profileErr) {
      throw new HttpError(500, `Failed to initialize user profile: ${profileErr.message}`);
    }
    profile = insertedProfile as UserProfile;
  }

  // Ensure subscription exists (server-authoritative, default 'free')
  const { data: existingSub } = await adminClient
    .from('subscriptions')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  let subscription = existingSub as (SubscriptionInfo & { user_id: string }) | null;
  if (!subscription) {
    const { data: insertedSub, error: subErr } = await adminClient
      .from('subscriptions')
      .upsert(
        {
          user_id: user.id,
          plan: 'free',
          status: 'active',
          cancel_at_period_end: false,
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (subErr) {
      throw new HttpError(500, `Failed to initialize subscription record: ${subErr.message}`);
    }
    subscription = insertedSub as SubscriptionInfo & { user_id: string };
  }

  // Determine effective plan (only active or trialing subscriptions grant paid entitlements)
  const effectivePlan: PlanId =
    subscription.status === 'active' || subscription.status === 'trialing'
      ? (subscription.plan as PlanId)
      : 'free';

  const planDef = getPlanDefinition(effectivePlan);
  const periodMonth = getCurrentPeriodMonth();

  // Ensure monthly usage record exists and sync audits_limit with current plan
  const { data: existingUsage } = await adminClient
    .from('audit_usage')
    .select('*')
    .eq('user_id', user.id)
    .eq('period_month', periodMonth)
    .maybeSingle();

  let usage = existingUsage as AuditUsageInfo | null;
  if (!usage) {
    const { data: insertedUsage, error: usageErr } = await adminClient
      .from('audit_usage')
      .insert({
        user_id: user.id,
        period_month: periodMonth,
        audits_used: 0,
        audits_limit: planDef.auditsPerMonth,
      })
      .select('*')
      .single();

    if (usageErr) {
      throw new HttpError(500, `Failed to initialize monthly audit usage: ${usageErr.message}`);
    }
    usage = insertedUsage as AuditUsageInfo;
  } else if (usage.audits_limit !== planDef.auditsPerMonth) {
    const { data: updatedUsage } = await adminClient
      .from('audit_usage')
      .update({ audits_limit: planDef.auditsPerMonth })
      .eq('user_id', user.id)
      .eq('period_month', periodMonth)
      .select('*')
      .single();
    if (updatedUsage) usage = updatedUsage as AuditUsageInfo;
  }

  return {
    profile,
    subscription: {
      plan: effectivePlan,
      status: subscription.status,
      stripe_customer_id: subscription.stripe_customer_id,
      current_period_end: subscription.current_period_end,
      cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
    },
    usage: {
      period_month: usage.period_month,
      audits_used: usage.audits_used,
      audits_limit: usage.audits_limit,
    },
  };
}
