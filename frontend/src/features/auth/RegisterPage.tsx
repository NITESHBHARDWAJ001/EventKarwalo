import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@/api/client';
import { BrandWordmark } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSession } from '@/stores/session.store';
import { registerSchema, type RegisterInput } from './auth.schemas';

export function RegisterPage() {
  const { status, register: signUp } = useSession();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const from = (useLocation().state as { from?: string } | null)?.from;
  if (status === 'authed') return <Navigate to={from ?? '/select-org'} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await signUp(values);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    }
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ek-secondary p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Link to="/" aria-label="Event Karwalo home"><BrandWordmark /></Link>
        <div className="relative max-w-md">
          <h1 className="text-5xl leading-[1.05] font-semibold">Run your first event in minutes.</h1>
          <ul className="mt-6 space-y-2.5 text-lg text-white/70">
            <li>Create your organization</li>
            <li>Build a registration form</li>
            <li>Share your public event page</li>
          </ul>
        </div>
        <p className="relative text-sm text-white/50">Participants never need an account. This is for organizers and their team.</p>
      </aside>

      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-10 block lg:hidden"><BrandWordmark /></Link>
          <h2 className="text-3xl font-semibold">Create your account</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">You'll set up your organization next.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="name">Your name</Label>
              <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register('name')} />
              {errors.name && <p className="text-xs text-destructive">Enter your name (at least 2 characters).</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
              {errors.email && <p className="text-xs text-destructive">Enter a valid email address.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} />
              <p className={errors.password ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>At least 8 characters.</p>
            </div>
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating account…' : 'Create account'}</Button>
          </form>

          <p className="mt-6 text-sm text-muted-foreground">
            Already have an account? <Link to="/login" state={from ? { from } : undefined} className="font-medium text-primary hover:underline">Sign in</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
