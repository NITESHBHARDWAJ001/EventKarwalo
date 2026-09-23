import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ApiError } from '@/api/client';
import { BrandWordmark } from '@/components/Brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useChangePassword, useUpdateProfile } from '@/features/organizations/organizations.api';
import { useSession } from '@/stores/session.store';

function Card({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ProfileForm() {
  const me = useSession((s) => s.me)!;
  const update = useUpdateProfile();
  const [name, setName] = useState(me.user.name);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setMessage({ ok: false, text: 'Enter your name (at least 2 characters).' });
    update.mutate({ name: name.trim() }, {
      onSuccess: () => setMessage({ ok: true, text: 'Saved' }),
      onError: (err) => setMessage({ ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' }),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5"><Label htmlFor="ac-email">Email</Label><Input id="ac-email" value={me.user.email} disabled /></div>
      <div className="space-y-1.5"><Label htmlFor="ac-name">Name</Label><Input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={update.isPending || name.trim() === me.user.name}>{update.isPending ? 'Saving…' : 'Save'}</Button>
        {message && <span role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm text-success' : 'text-sm text-destructive'}>{message.text}</span>}
      </div>
    </form>
  );
}

function PasswordForm() {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 8) return setMessage({ ok: false, text: 'The new password needs at least 8 characters.' });
    change.mutate({ currentPassword: current, newPassword: next }, {
      onSuccess: () => { setCurrent(''); setNext(''); setMessage({ ok: true, text: 'Password changed. Your other devices were signed out.' }); },
      onError: (err) => setMessage({ ok: false, text: err instanceof ApiError ? err.message : 'Could not change the password.' }),
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5"><Label htmlFor="pw-cur">Current password</Label><Input id="pw-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="pw-new">New password</Label><Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={change.isPending || !current || !next}>{change.isPending ? 'Changing…' : 'Change password'}</Button>
        {message && <span role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm text-success' : 'text-sm text-destructive'}>{message.text}</span>}
      </div>
    </form>
  );
}

export function AccountPage() {
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const signOut = async () => { await logout(); qc.clear(); navigate('/login', { replace: true }); };
  return (
    <div className="mx-auto max-w-xl px-6 py-12">
      <BrandWordmark />
      <Link to="/select-org" state={{ switching: true }} className="mt-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back to workspaces</Link>
      <h1 className="mt-4 text-3xl font-semibold">Your account</h1>
      <div className="mt-8 space-y-6">
        <Card title="Profile" description="How your name appears to your teammates."><ProfileForm /></Card>
        <Card title="Password" description="Changing it signs you out everywhere else."><PasswordForm /></Card>
        <Card title="Sign out" description="Sign out of Event Karwalo on this device."><Button variant="destructive" onClick={() => void signOut()}>Sign out</Button></Card>
      </div>
    </div>
  );
}
