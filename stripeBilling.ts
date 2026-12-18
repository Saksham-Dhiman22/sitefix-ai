import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlanId, SubscriptionStatus } from '../src/types/audit.ts';
import { getPlanDefinition } from './plans.ts';
import { getCurrentPeriodMonth, HttpError } from './supabase.ts';

export function getStripeEnv() {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const proPriceId = (process.env.STRIPE_PRO_PRICE_ID || '').trim();
  const agencyPriceId = (process.env.STRIPE_AGENCY_PRICE_ID || '').trim();

  return {
    secretKey,
    webhookSecret,
    proPriceId,
    agencyPriceId,
    isConfigured: Boolean(secretKey && proPriceId && agencyPriceId),
    isWebhookConfigured: Boolean(secretKey && webhookSecret),
  };
}

let cachedStripe: Stripe | null = null;
let cachedKey = '';

function getStripeClient(): Stripe {
  const env = getStripeEnv();
  if (!env.secretKey) {
    throw new HttpError(
      503,
      'Stripe billing is not configured on this server. Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRO_PRICE_ID, and STRIPE_AGENCY_PRICE_ID.'
    );
  }
  if (!cachedStripe || cachedKey !== env.secretKey) {
    cachedStripe = new Stripe(env.secretKey);
    cachedKey = env.secretKey;
  }
  return cachedStripe;
}

function resolveAppOrigin(fallbackOrigin: string): string {
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    return appUrl.replace(/\/+$/, '');
  }
  return fallbackOrigin.replace(/\/+$/, '');
}

function resolvePlanFromPriceId(priceId: string | undefined): PlanId {
  const env = getStripeEnv();
  if (priceId && priceId === env.agencyPriceId) return 'agency';
  if (priceId && priceId === env.proPriceId) return 'pro';
  return 'free';
}

function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trialing';
    case 'past_due':
      return 'past_due';
    case 'canceled':
    case 'unpaid':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'incomplete';
  }
}

export async function createCheckoutSessionForUser(params: {
  userId: string;
  email: string;
  plan: 'pro' | 'agency';
  stripeCustomerId?: string | null;
  requestOrigin: string;
}): Promise<{ checkoutUrl: string }> {
  const env = getStripeEnv();
  if (!env.isConfigured) {
    throw new HttpError(
      503,
      'Stripe checkout is not configured yet. Configure STRIPE_SECRET_KEY, STRIPE_PRO_PRICE_ID, and STRIPE_AGENCY_PRICE_ID on the server.'
    );
  }

  const stripe = getStripeClient();
  const priceId = params.plan === 'agency' ? env.agencyPriceId : env.proPriceId;
  const origin = resolveAppOrigin(params.requestOrigin);

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${origin}/app/settings?billing=success`,
    cancel_url: `${origin}/pricing?billing=canceled`,
    client_reference_id: params.userId,
    customer: params.stripeCustomerId || undefined,
    customer_email: params.stripeCustomerId ? undefined : params.email || undefined,
    metadata: {
      user_id: params.userId,
      plan: params.plan,
    },
    subscription_data: {
      metadata: {
        user_id: params.userId,
        plan: params.plan,
      },
    },
  });

  if (!session.url) {
    throw new HttpError(500, 'Stripe did not return a checkout URL.');
  }

  return { checkoutUrl: session.url };
}

export async function createCustomerPortalSession(params: {
  stripeCustomerId: string;
  requestOrigin: string;
}): Promise<{ portalUrl: string }> {
  const stripe = getStripeClient();
  const origin = resolveAppOrigin(params.requestOrigin);

  const session = await stripe.billingPortal.sessions.create({
    customer: params.stripeCustomerId,
    return_url: `${origin}/app/settings`,
  });

  return { portalUrl: session.url };
}

async function syncSubscriptionToDb(
  adminClient: SupabaseClient,
  args: {
    userId: string;
    plan: PlanId;
    status: SubscriptionStatus;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    periodStartIso: string | null;
    periodEndIso: string | null;
    cancelAtPeriodEnd: boolean;
  }
): Promise<void> {
  const { error: subErr } = await adminClient.from('subscriptions').upsert(
    {
      user_id: args.userId,
      plan: args.plan,
      status: args.status,
      stripe_customer_id: args.stripeCustomerId,
      stripe_subscription_id: args.stripeSubscriptionId,
      current_period_start: args.periodStartIso,
      current_period_end: args.periodEndIso,
      cancel_at_period_end: args.cancelAtPeriodEnd,
    },
    { onConflict: 'user_id' }
  );

  if (subErr) {
    throw new Error(`Failed to update subscription: ${subErr.message}`);
  }

  // Also update current month's quota limit immediately
  const effectivePlan: PlanId =
    args.status === 'active' || args.status === 'trialing' ? args.plan : 'free';
  const planDef = getPlanDefinition(effectivePlan);
  const periodMonth = getCurrentPeriodMonth();

  await adminClient
    .from('audit_usage')
    .update({ audits_limit: planDef.auditsPerMonth })
    .eq('user_id', args.userId)
    .eq('period_month', periodMonth);
}

export async function handleStripeWebhookEvent(
  adminClient: SupabaseClient | null,
  rawBody: Buffer,
  signature: string | undefined
): Promise<{ received: true; eventType: string }> {
  const env = getStripeEnv();
  if (!env.isWebhookConfigured || !signature) {
    throw new HttpError(400, 'Stripe webhook configuration or signature missing.');
  }
  if (!adminClient) {
    throw new HttpError(503, 'Supabase admin client not configured.');
  }

  const stripe = getStripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.webhookSecret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid signature';
    throw new HttpError(400, `Webhook signature verification failed: ${msg}`);
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      const customerId = typeof session.customer === 'string' ? session.customer : null;
      const subscriptionId = typeof session.subscription === 'string' ? session.subscription : null;

      if (userId && subscriptionId) {
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        const firstItem = sub.items.data[0];
        const priceId = firstItem?.price?.id;
        const plan = resolvePlanFromPriceId(priceId);
        const periodStart = firstItem?.current_period_start
          ? new Date(firstItem.current_period_start * 1000).toISOString()
          : null;
        const periodEnd = firstItem?.current_period_end
          ? new Date(firstItem.current_period_end * 1000).toISOString()
          : null;

        await syncSubscriptionToDb(adminClient, {
          userId,
          plan,
          status: mapStripeStatus(sub.status),
          stripeCustomerId: customerId,
          stripeSubscriptionId: sub.id,
          periodStartIso: periodStart,
          periodEndIso: periodEnd,
          cancelAtPeriodEnd: sub.cancel_at_period_end,
        });
      }
      break;
    }

    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      const customerId = typeof sub.customer === 'string' ? sub.customer : null;
      let userId = sub.metadata?.user_id || null;

      if (!userId && customerId) {
        const { data: existing } = await adminClient
          .from('subscriptions')
          .select('user_id')
          .eq('stripe_customer_id', customerId)
          .maybeSingle();
        userId = (existing?.user_id as string) || null;
      }

      if (userId) {
        const firstItem = sub.items.data[0];
        const priceId = firstItem?.price?.id;
        const isDeleted = event.type === 'customer.subscription.deleted' || sub.status === 'canceled';
        const plan: PlanId = isDeleted ? 'free' : resolvePlanFromPriceId(priceId);
        const periodStart = firstItem?.current_period_start
          ? new Date(firstItem.current_period_start * 1000).toISOString()
          : null;
        const periodEnd = firstItem?.current_period_end
          ? new Date(firstItem.current_period_end * 1000).toISOString()
          : null;

        await syncSubscriptionToDb(adminClient, {
          userId,
          plan,
          status: isDeleted ? 'canceled' : mapStripeStatus(sub.status),
          stripeCustomerId: customerId,
          stripeSubscriptionId: sub.id,
          periodStartIso: periodStart,
          periodEndIso: periodEnd,
          cancelAtPeriodEnd: sub.cancel_at_period_end,
        });
      }
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = typeof invoice.customer === 'string' ? invoice.customer : null;
      if (customerId) {
        await adminClient
          .from('subscriptions')
          .update({ status: 'past_due' })
          .eq('stripe_customer_id', customerId);
      }
      break;
    }

    default:
      break;
  }

  return { received: true, eventType: event.type };
}
