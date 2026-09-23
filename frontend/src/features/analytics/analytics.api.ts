import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';

export interface Analytics {
  registrations: { total: number; approved: number; rejected: number; pending: number; archived: number; trend: { date: string; count: number }[] };
  forms: { id: string; name: string; purpose: string; status: string; submissions: number }[];
  attendance: { approved: number; checkedIn: number; rate: number | null; bySession: { id: string; name: string; checkedIn: number }[] };
  tasks: { total: number; todo: number; inProgress: number; blocked: number; completed: number; completionRate: number | null };
  feedback: { formId: string; formName: string; responses: number; questions: { key: string; label: string; average: number; max: number; distribution: number[] }[] }[];
}

export const useAnalytics = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: ['analytics', o, e], queryFn: () => api<Analytics>(`/organizations/${o}/events/${e}/analytics`), enabled, staleTime: 30_000 });
