import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/routes/router';
import { useSession } from '@/stores/session.store';
import { ApiError } from '@/api/client';

const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: 'always' },
    // Offline is normal here (scanners at venues). Don't let TanStack pause requests just because navigator.onLine is false:
    // our own connectivity layer and the offline cache decide what happens.
    queries: {
      networkMode: 'always',
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

export function App() {
  const bootstrap = useSession((s) => s.bootstrap);
  useEffect(() => { void bootstrap(); }, [bootstrap]);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
