import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { AuditReportView } from '../components/AuditReportView';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export const AuditReportPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { accessToken } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: account } = useQuery({
    queryKey: ['account-me', accessToken],
    queryFn: () => api.getAccountMe(accessToken!),
    enabled: Boolean(accessToken),
  });

  const { data: report, isLoading, error } = useQuery({
    queryKey: ['audit', id, accessToken],
    queryFn: () => api.getAudit(accessToken!, id!),
    enabled: Boolean(accessToken && id),
  });

  const resolveMutation = useMutation({
    mutationFn: (nextResolvedIds: string[]) =>
      api.updateResolvedFindings(accessToken!, id!, nextResolvedIds),
    onSuccess: (updated) => {
      queryClient.setQueryData(['audit', id, accessToken], updated);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['audits'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteAudit(accessToken!, id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['audits'] });
      navigate('/app/history');
    },
  });

  const handleToggleResolved = (findingId: string, nextResolved: boolean) => {
    if (!report) return;
    const current = new Set(report.resolved_finding_ids || []);
    if (nextResolved) current.add(findingId);
    else current.delete(findingId);
    resolveMutation.mutate(Array.from(current));
  };

  return (
    <DashboardLayout
      title={report ? report.final_url : 'Audit Report'}
      breadcrumb="Workspace / Audit Report"
      action={
        <div className="flex items-center gap-2">
          <Link
            to="/app/history"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>History</span>
          </Link>

          {report && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          )}

          {confirmDelete && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
                className="rounded-lg bg-red-700 px-3 py-2 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
              >
                {deleteMutation.isPending ? 'Deleting…' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      }
    >
      {isLoading ? (
        <div className="space-y-6">
          <div className="h-56 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
          <div className="h-72 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error instanceof Error ? error.message : 'Unable to load audit report.'}
        </div>
      ) : report ? (
        <AuditReportView
          report={report}
          plan={account?.subscription.plan ?? 'free'}
          brandName={account?.profile.brand_name}
          onToggleResolved={handleToggleResolved}
          updatingFinding={resolveMutation.isPending}
        />
      ) : null}
    </DashboardLayout>
  );
};
