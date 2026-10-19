import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthShell, PasswordInput } from './AuthShell';
import { Label } from '@/components/ui/label';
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

  const from = (location.state as { from?: string } | null)?.from;
  return (
    <AuthShell
      title={<>Welcome back. <span className="ek-gradient-text">Let's get to work.</span></>}
      points={['Your events, requests, quotes and chats in one place', 'Pick up exactly where you left off', 'Chat, quotes and payments stay protected on the platform']}
    >
      <h2 className="font-display text-3xl font-bold">Sign in</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">Use the email and password you signed up with.</p>

      <form onSubmit={onSubmit} className="mt-7 space-y-5" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" autoFocus aria-invalid={!!errors.email} {...register('email')} />
          {errors.email && <p className="text-xs text-destructive">Enter a valid email address.</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register('password')} />
          {errors.password && <p className="text-xs text-destructive">Password must be at least 8 characters.</p>}
        </div>
        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" className="h-11 w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
      </form>

      <p className="mt-6 text-sm text-muted-foreground">
        New here? <Link to="/register" state={from ? { from } : undefined} className="font-medium text-primary hover:underline">Create an account</Link>
      </p>
      <p className="mt-2 rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">Registering for an event? You do not need an account. <Link to="/events" className="font-medium text-primary hover:underline">Find the event</Link> and use its Register button.</p>

      {import.meta.env.DEV && (
        <div className="mt-8 border-t pt-5">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Demo accounts (dev only)</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button key={a.email} type="button" onClick={() => { setValue('email', a.email); setValue('password', 'EventKarwalo@123'); }} className="rounded-full border px-3 py-1 text-xs transition-colors hover:bg-muted">{a.label}</button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
}
