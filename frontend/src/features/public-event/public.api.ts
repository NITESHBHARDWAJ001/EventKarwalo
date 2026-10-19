import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { withOfflineCache } from '@/utils/offline-cache';
import type { ThemeConfig } from '@/theme/theme.schema';
import type { FormDefinition } from '@/features/forms/engine/form-definition';
import type { Align, BlockType, Spacing, Tone, Width } from './blocks/block-meta';

export type SectionKey = 'about' | 'announcements' | 'schedule' | 'subEvents' | 'speakers' | 'venue' | 'registration' | 'forms' | 'feedback' | 'sponsors' | 'faqs' | 'contact';
export type Kind = 'SUB_EVENT' | 'SESSION' | 'ACTIVITY' | 'ROUND';

export type PublicRegistration =
  | { available: true; form: { name: string; description: string | null; definition: FormDefinition }; closesAt: string | null; note: string | null; spotsLeft: number | null }
  | { available: false; reason: 'closed' | 'full' | 'no_form'; closesAt: string | null; note: string | null; spotsLeft: number | null };

export type PublicFeedback =
  | { available: true; form: { name: string; description: string | null; definition: FormDefinition }; note: string | null }
  | { available: false; reason: 'no_form'; note: string | null };

/** One block of the page, as the server sends it: defaults filled in, empty and hidden ones already removed. */
export interface PublicBlock {
  id: string; type: BlockType; variant: string; anchor: string;
  eyebrow: string | null; title: string | null; intro: string | null;
  /** `auto` means the organizer never chose: the page alternates plain and soft backgrounds. */
  style: { tone: Tone | 'auto'; spacing: Spacing; width: Width; align: Align };
  data: unknown;
}

export interface PublicEvent {
  event: {
    name: string; slug: string; category: string | null; description: string | null;
    startsAt: string | null; endsAt: string | null; location: string | null; coverImageUrl: string | null; status: string;
    organizer: { name: string; logoUrl: string | null };
  };
  theme: ThemeConfig;
  sections: Record<SectionKey, boolean>;
  layout: 'top' | 'sidebar';
  order: SectionKey[];
  blocks: PublicBlock[];
  /** Only in staff previews: which event sections have anything to show. */
  presence?: Record<'schedule' | 'speakers' | 'subEvents' | 'sponsors' | 'faqs' | 'contact' | 'forms' | 'feedback' | 'announcements', boolean>;
  hero: { headline?: string; subheadline?: string; ctaLabel?: string; style?: 'banner' | 'centered' | 'split' | 'minimal' };
  venue: { mapUrl?: string; directions?: string };
  contact: { email?: string; phone?: string; website?: string; social?: Partial<Record<'instagram' | 'x' | 'linkedin' | 'youtube' | 'facebook', string>> };
  faqs: { question: string; answer: string }[];
  sponsors: { name: string; tier?: string; logoUrl?: string; url?: string }[];
  announcements: { id: string; title: string; content: string; priority: 'NORMAL' | 'IMPORTANT' | 'URGENT'; publishedAt: string }[];
  schedule: { id: string; name: string; kind: Kind; startsAt: string; endsAt: string; location: string | null; speakers: string[] }[];
  speakers: { name: string; sessions: { name: string; startsAt: string | null }[] }[];
  structure: { id: string; name: string; kind: Kind; description: string | null; location: string | null; startsAt: string | null; children: { id: string; name: string; kind: Kind; startsAt: string | null }[] }[];
  registration: PublicRegistration | null;
  feedback: PublicFeedback | null;
  /** Open, shareable forms (opened at /f/:code). */
  forms: { name: string; description: string | null; code: string }[];
  preview: boolean;
}

export type RegistrationStatus = 'received' | 'in_review' | 'approved' | 'not_approved' | 'closed';

export interface RegistrationLookup {
  reference: string;
  status: RegistrationStatus;
  submittedAt: string;
  event: { name: string; slug: string; startsAt: string | null; location: string | null };
  /** Present once approved (and QR passes are on): the registrant's own pass. */
  pass?: { token: string };
  /** Present once a certificate has been issued and has its image attached. */
  certificate?: { verifyCode: string; imageUrl: string };
}

export const usePublicEvent = (slug: string) =>
  useQuery({
    queryKey: ['public-event', slug],
    queryFn: () => api<PublicEvent>(`/public/events/${slug}`, { skipRefresh: true }),
    staleTime: 30_000,
    retry: false,
  });

export const useRegistrationStatus = (ref: string) =>
  useQuery({
    queryKey: ['public-registration', ref],
    // Cached on the registrant's own device so their entry pass still opens at a venue with no signal.
    queryFn: () => withOfflineCache(`reg:${ref}`, () => api<RegistrationLookup>(`/public/registrations/${encodeURIComponent(ref)}`, { skipRefresh: true })),
    retry: false,
  });

export const registerForEvent = (slug: string, data: Record<string, unknown>, website: string) =>
  api<{ reference: string; status: RegistrationStatus }>(`/public/events/${slug}/register`, { method: 'POST', body: { data, website }, skipRefresh: true });

export const submitFeedback = (slug: string, data: Record<string, unknown>, website: string) =>
  api<{ status: 'received' }>(`/public/events/${slug}/feedback`, { method: 'POST', body: { data, website }, skipRefresh: true });

export interface CertificateVerification {
  valid: boolean;
  recipientName?: string;
  eventName?: string;
  templateName?: string;
  imageUrl?: string;
  issuedAt?: string;
}

export const useVerifyCertificate = (code: string) =>
  useQuery({
    queryKey: ['verify-certificate', code],
    queryFn: () => api<CertificateVerification>(`/public/certificates/${encodeURIComponent(code)}`, { skipRefresh: true }),
    retry: false, enabled: Boolean(code),
  });
