import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { BrandWordmark } from '@/components/Brand';
import { ApiError } from '@/api/client';
import { useSession } from '@/stores/session.store';
import { loginSchema, type LoginInput } from './auth.schemas';

const DEMO_ACCOUNTS = [
  { label: 'Org admin', email: 'admin@siet.edu' },
  { label: 'Event manager', email: 'manager@siet.edu' },
  { label: 'Volunteer', email: 'volunteer@siet.edu' },
  { label: 'Judge', email: 'judge@siet.edu' },
  { label: 'Speaker', email: 'speaker@siet.edu' },
  { label: 'Participant', email: 'participant@siet.edu' },
  { label: 'Super admin', email: 'superadmin@eventkarwalo.dev' },
  { label: 'Customer', email: 'asha@customers.dev' },
  { label: 'New customer', email: 'neha@customers.dev' },
  { label: 'Vendor', email: 'lens@vendors.dev' },
  { label: 'Vendor (caterer)', email: 'spice@vendors.dev' },
];

export function LoginPage() {
  const { status, login } = useSession();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  if (status === 'authed') {
    return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/select-org'} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await login(values);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    }
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ek-secondary p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <BrandWordmark />
        <svg className="absolute -right-24 top-1/2 w-[34rem] -translate-y-1/2 opacity-[0.14]" viewBox="0 0 400 400" fill="none" aria-hidden>
          {[60, 100, 140, 180].map((r) => <circle key={r} cx="200" cy="200" r={r} stroke="var(--ek-accent)" strokeWidth="2" strokeDasharray="4 10" />)}
          <circle cx="200" cy="200" r="22" fill="var(--ek-primary)" />
        </svg>
        <div className="relative max-w-md">
          <h1 className="text-5xl leading-[1.05] font-semibold">Plan. Organize.<br />Manage. Done.</h1>
          <p className="mt-5 text-lg text-white/70">One calm place to run every session, registration and check-in of your event.</p>
        </div>
        <p className="relative text-sm text-white/50">Trusted workflow for colleges, fests and conferences.</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <BrandWordmark className="mb-10 lg:hidden" />
          <h2 className="text-3xl font-semibold">Welcome back</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">Sign in to your workspace.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
              {errors.email && <p className="text-xs text-destructive">Enter a valid email address.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} />
              {errors.password && <p className="text-xs text-destructive">Password must be at least 8 characters.</p>}
            </div>
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-6 text-sm text-muted-foreground">
            New here? <Link to="/register" state={(location.state as { from?: string } | null)?.from ? { from: (location.state as { from: string }).from } : undefined} className="font-medium text-primary hover:underline">Create an account</Link>
          </p>

          {import.meta.env.DEV && (
            <div className="mt-10 border-t pt-5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Demo accounts (dev only)</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => { setValue('email', a.email); setValue('password', 'EventKarwalo@123'); }}
                    className="rounded-full border px-3 py-1 text-xs transition-colors hover:bg-muted"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
