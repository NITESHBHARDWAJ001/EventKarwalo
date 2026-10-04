import { env } from '../../config/env';

/**
 * The only place that sends email. To use another service, add a provider here and a value to EMAIL_PROVIDER.
 * Sending can fail or be unconfigured; callers treat email as best effort (the in-app notification is the record).
 */
export interface EmailMessage { to: string; subject: string; text: string; html: string }
export interface EmailProvider { name: string; send(m: EmailMessage): Promise<void> }

const logProvider: EmailProvider = {
  name: 'log',
  async send(m) { console.log(`[email] to=${m.to} subject="${m.subject}"\n${m.text}\n`); },
};

const resendProvider: EmailProvider = {
  name: 'resend',
  async send(m) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    });
    if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  },
};

export function getEmailProvider(): EmailProvider | null {
  const name = env.EMAIL_PROVIDER ?? (env.NODE_ENV === 'production' ? 'none' : 'log');
  if (name === 'log') return logProvider;
  if (name === 'resend') return env.RESEND_API_KEY && env.EMAIL_FROM ? resendProvider : null;
  return null;
}

export const appUrl = () => (env.APP_URL ?? env.CORS_ORIGIN.split(',')[0] ?? 'http://localhost:5173').replace(/\/$/, '');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A plain, readable email: a heading, a line of detail and one button back into the app. */
export function renderEmail(n: { title: string; body?: string | null; url?: string | null }, recipientName: string): Pick<EmailMessage, 'subject' | 'text' | 'html'> {
  const link = n.url ? `${appUrl()}${n.url}` : appUrl();
  const text = `Hi ${recipientName},\n\n${n.title}${n.body ? `\n${n.body}` : ''}\n\nOpen it: ${link}\n\nEvent Karwalo\nYou can turn these emails off in your notification settings: ${appUrl()}/notifications`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;color:#1c1a17">
<p>Hi ${esc(recipientName)},</p>
<h2 style="font-size:18px;margin:16px 0 4px">${esc(n.title)}</h2>
${n.body ? `<p style="color:#6d675e;margin:0 0 16px">${esc(n.body)}</p>` : ''}
<p><a href="${esc(link)}" style="background:#e4572e;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">Open on Event Karwalo</a></p>
<p style="font-size:12px;color:#6d675e;margin-top:24px">You can turn these emails off in your <a href="${esc(appUrl())}/notifications">notification settings</a>.</p></div>`;
  return { subject: n.title, text, html };
}
