import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Eye, EyeOff } from 'lucide-react';
import { BrandWordmark } from '@/components/Brand';
import { Confetti, HeroScene } from '@/components/art/Art';
import { ThemeMenu } from '@/components/ThemeMenu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Sign-in and sign-up share one look: a dark stage panel with the pitch on the left, the form on the right. */
export function AuthShell({ title, points, children }: { title: ReactNode; points: string[]; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="ek-stage relative hidden overflow-hidden p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="ek-dots absolute inset-0 opacity-60" aria-hidden />
        <Link to="/" aria-label="Event Karwalo home" className="relative text-white"><BrandWordmark /></Link>
        <div className="relative max-w-md">
          <h1 className="font-display text-4xl leading-[1.1] font-bold">{title}</h1>
          <ul className="mt-6 space-y-3 text-white/80">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3"><span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-white/15"><Check className="size-3 text-ek-sun" /></span>{p}</li>
            ))}
          </ul>
        </div>
        <div className="relative -mx-6 -mb-6">
          <Confetti className="absolute inset-x-0 -top-10 h-40 w-full opacity-70" />
          <HeroScene className="relative mx-auto max-w-md opacity-95" />
        </div>
      </aside>
      <main className="relative flex items-center justify-center px-5 py-10 sm:px-6 sm:py-12">
        <ThemeMenu className="absolute top-4 right-4" />
        <div className="w-full max-w-md">
          <Link to="/" className="mb-8 block lg:hidden" aria-label="Event Karwalo home"><BrandWordmark /></Link>
          {children}
        </div>
      </main>
    </div>
  );
}

/** How good a password is, in words. Only the length is enforced by the server (8 or more). */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (pw.length < 8) return { score: 0, label: pw.length === 0 ? '' : 'Too short' };
  let score = 1;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) && score < 3) score++;
  return { score: score as 1 | 2 | 3, label: score === 1 ? 'Okay' : score === 2 ? 'Good' : 'Strong' };
}

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function PasswordInput({ className, ...props }, ref) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={show ? 'text' : 'password'} className={cn('pr-11', className)} {...props} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
});

export function StrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password);
  if (!password) return null;
  const colour = score === 0 ? 'bg-destructive' : score === 1 ? 'bg-warning' : 'bg-success';
  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <div className="flex flex-1 gap-1">{[1, 2, 3].map((i) => <span key={i} className={cn('h-1.5 flex-1 rounded-full', i <= score || (score === 0 && i === 1) ? colour : 'bg-muted')} />)}</div>
      <span className="w-14 text-right text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
