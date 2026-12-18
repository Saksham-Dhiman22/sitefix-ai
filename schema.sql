-- SiteFix AI — Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Run this SQL script in your Supabase project's SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  company_name text not null default '',
  brand_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Websites (tracked / client sites)
create table if not exists public.websites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  url text not null,
  normalized_domain text not null,
  label text not null default '',
  client_name text not null default '',
  last_score integer,
  last_audit_id uuid,
  last_audited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, normalized_domain)
);

-- 3. Audits
create table if not exists public.audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  website_id uuid references public.websites(id) on delete set null,
  url text not null,
  final_url text not null,
  overall_score integer not null check (overall_score >= 0 and overall_score <= 100),
  seo_score integer not null check (seo_score >= 0 and seo_score <= 100),
  performance_score integer not null check (performance_score >= 0 and performance_score <= 100),
  ux_score integer not null check (ux_score >= 0 and ux_score <= 100),
  accessibility_score integer not null check (accessibility_score >= 0 and accessibility_score <= 100),
  conversion_score integer not null check (conversion_score >= 0 and conversion_score <= 100),
  analysis_mode text not null check (analysis_mode in ('ai', 'deterministic')),
  ai_tier text not null check (ai_tier in ('limited', 'full')),
  extracted_data jsonb not null,
  findings jsonb not null,
  ai_summary jsonb not null,
  roadmap jsonb not null,
  resolved_finding_ids text[] not null default '{}',
  http_status integer,
  fetch_duration_ms integer,
  created_at timestamptz not null default now()
);

-- 4. Subscriptions (Server-managed via Stripe webhooks; read-only to authenticated user)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'agency')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Monthly Audit Usage (Server-managed quota tracking; read-only to authenticated user)
create table if not exists public.audit_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  period_month text not null, -- Format: YYYY-MM
  audits_used integer not null default 0 check (audits_used >= 0),
  audits_limit integer not null default 3 check (audits_limit >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, period_month)
);

-- Indexes
create index if not exists idx_websites_user_id on public.websites(user_id);
create index if not exists idx_audits_user_created on public.audits(user_id, created_at desc);
create index if not exists idx_audits_website_id on public.audits(website_id);
create index if not exists idx_subscriptions_stripe_customer on public.subscriptions(stripe_customer_id);
create index if not exists idx_audit_usage_user_period on public.audit_usage(user_id, period_month);

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_websites_updated_at on public.websites;
create trigger trg_websites_updated_at
  before update on public.websites
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_audit_usage_updated_at on public.audit_usage;
create trigger trg_audit_usage_updated_at
  before update on public.audit_usage
  for each row execute function public.set_updated_at();

-- Auto-provision profile + free subscription when a new user registers
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', '')
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable Row Level Security (RLS) on all tables
alter table public.profiles enable row level security;
alter table public.websites enable row level security;
alter table public.audits enable row level security;
alter table public.subscriptions enable row level security;
alter table public.audit_usage enable row level security;

-- Profiles RLS
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Websites RLS
create policy "Users can view own websites"
  on public.websites for select
  using (auth.uid() = user_id);

create policy "Users can insert own websites"
  on public.websites for insert
  with check (auth.uid() = user_id);

create policy "Users can update own websites"
  on public.websites for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own websites"
  on public.websites for delete
  using (auth.uid() = user_id);

-- Audits RLS
create policy "Users can view own audits"
  on public.audits for select
  using (auth.uid() = user_id);

create policy "Users can insert own audits"
  on public.audits for insert
  with check (auth.uid() = user_id);

create policy "Users can update own audits"
  on public.audits for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own audits"
  on public.audits for delete
  using (auth.uid() = user_id);

-- Subscriptions RLS (Read-only for authenticated users; mutations restricted to service_role)
create policy "Users can view own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);

-- Audit Usage RLS (Read-only for authenticated users; mutations restricted to service_role)
create policy "Users can view own audit usage"
  on public.audit_usage for select
  using (auth.uid() = user_id);
