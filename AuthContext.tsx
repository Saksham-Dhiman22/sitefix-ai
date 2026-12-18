import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { PublicConfigResponse } from '../types/audit';
import { api } from '../lib/api';

interface AuthContextValue {
  supabase: SupabaseClient | null;
  publicConfig: PublicConfigResponse | null;
  configLoading: boolean;
  session: Session | null;
  user: User | null;
  accessToken: string | null;
  authLoading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [publicConfig, setPublicConfig] = useState<PublicConfigResponse | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    async function init() {
      try {
        const cfg = await api.getPublicConfig();
        if (!active) return;
        setPublicConfig(cfg);

        const url = cfg.supabaseUrl || import.meta.env.VITE_SUPABASE_URL || null;
        const anonKey = cfg.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || null;

        if (url && anonKey && cfg.supabaseConfigured) {
          const client = createClient(url, anonKey, {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
            },
          });
          setSupabase(client);

          const { data } = await client.auth.getSession();
          if (active) {
            setSession(data.session ?? null);
            setAuthLoading(false);
          }

          const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
            if (active) {
              setSession(nextSession ?? null);
              setAuthLoading(false);
            }
          });
          unsubscribe = () => listener.subscription.unsubscribe();
        } else {
          setAuthLoading(false);
        }
      } catch {
        if (active) {
          setConfigLoading(false);
          setAuthLoading(false);
        }
      } finally {
        if (active) {
          setConfigLoading(false);
        }
      }
    }

    init();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      supabase,
      publicConfig,
      configLoading,
      session,
      user: session?.user ?? null,
      accessToken: session?.access_token ?? null,
      authLoading,
      signOut: async () => {
        if (supabase) {
          await supabase.auth.signOut();
        }
        setSession(null);
      },
    }),
    [supabase, publicConfig, configLoading, session, authLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
