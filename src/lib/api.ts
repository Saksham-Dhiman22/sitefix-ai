import type {
  AccountMeResponse,
  AuditReport,
  DashboardStatsResponse,
  PublicConfigResponse,
  WebsiteRecord,
} from '../types/audit';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  accessToken?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed with status ${res.status}`;
    throw new ApiError(res.status, message);
  }

  return data as T;
}

export const api = {
  getPublicConfig(): Promise<PublicConfigResponse> {
    return requestJson<PublicConfigResponse>('/api/config/public');
  },

  runPublicPreviewAudit(url: string): Promise<AuditReport> {
    return requestJson<AuditReport>('/api/audit/preview', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
  },

  getAccountMe(token: string): Promise<AccountMeResponse> {
    return requestJson<AccountMeResponse>('/api/me', {}, token);
  },

  updateProfile(
    token: string,
    payload: { full_name: string; company_name: string; brand_name: string }
  ): Promise<{ profile: AccountMeResponse['profile'] }> {
    return requestJson('/api/me', { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },

  getDashboard(token: string): Promise<DashboardStatsResponse> {
    return requestJson<DashboardStatsResponse>('/api/dashboard', {}, token);
  },

  runAudit(
    token: string,
    payload: { url: string; save_website?: boolean; label?: string; client_name?: string }
  ): Promise<AuditReport> {
    return requestJson<AuditReport>(
      '/api/audits',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  },

  listAudits(
    token: string,
    filters?: { q?: string; minScore?: string; maxScore?: string; mode?: string }
  ): Promise<{ audits: AuditReport[] }> {
    const params = new URLSearchParams();
    if (filters?.q) params.set('q', filters.q);
    if (filters?.minScore) params.set('minScore', filters.minScore);
    if (filters?.maxScore) params.set('maxScore', filters.maxScore);
    if (filters?.mode) params.set('mode', filters.mode);
    const qs = params.toString();
    return requestJson<{ audits: AuditReport[] }>(`/api/audits${qs ? `?${qs}` : ''}`, {}, token);
  },

  getAudit(token: string, id: string): Promise<AuditReport> {
    return requestJson<AuditReport>(`/api/audits/${encodeURIComponent(id)}`, {}, token);
  },

  updateResolvedFindings(
    token: string,
    auditId: string,
    resolvedFindingIds: string[]
  ): Promise<AuditReport> {
    return requestJson<AuditReport>(
      `/api/audits/${encodeURIComponent(auditId)}/findings`,
      {
        method: 'PATCH',
        body: JSON.stringify({ resolved_finding_ids: resolvedFindingIds }),
      },
      token
    );
  },

  deleteAudit(token: string, auditId: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/audits/${encodeURIComponent(auditId)}`, { method: 'DELETE' }, token);
  },

  listWebsites(token: string): Promise<{ websites: WebsiteRecord[] }> {
    return requestJson<{ websites: WebsiteRecord[] }>('/api/websites', {}, token);
  },

  addWebsite(
    token: string,
    payload: { url: string; label?: string; client_name?: string }
  ): Promise<{ website: WebsiteRecord }> {
    return requestJson('/api/websites', { method: 'POST', body: JSON.stringify(payload) }, token);
  },

  reauditWebsite(token: string, websiteId: string): Promise<AuditReport> {
    return requestJson<AuditReport>(
      `/api/websites/${encodeURIComponent(websiteId)}/reaudit`,
      { method: 'POST' },
      token
    );
  },

  deleteWebsite(token: string, websiteId: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/websites/${encodeURIComponent(websiteId)}`, { method: 'DELETE' }, token);
  },

  createCheckoutSession(token: string, plan: 'pro' | 'agency'): Promise<{ checkoutUrl: string }> {
    return requestJson(
      '/api/billing/checkout',
      { method: 'POST', body: JSON.stringify({ plan }) },
      token
    );
  },

  createPortalSession(token: string): Promise<{ portalUrl: string }> {
    return requestJson('/api/billing/portal', { method: 'POST' }, token);
  },
};
