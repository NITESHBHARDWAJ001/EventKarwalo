import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { QuoteRules } from './quote-draft';

export * from './quote-draft';

export const useQuoteRules = () => useQuery({ queryKey: ['quote-rules'], queryFn: () => api<QuoteRules>('/requirements/quote-rules'), staleTime: 60_000 });
