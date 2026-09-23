import type { Prisma, PrismaClient } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { makePublicRef } from '../src/modules/submissions/submissions.service';

/** Demo feedback form + certificate template/issued certificates for SIET Tech Fest 2026. */

const F = (o: Record<string, unknown>) => ({ id: o.key, required: false, ...o });

export const FEEDBACK_DEFINITION = {
  steps: [{ id: 'step_1', title: 'How was the fest?' }],
  fields: [
    F({ key: 'overall', label: 'Overall experience', type: 'rating', required: true, stepId: 'step_1', validation: { max: 5 } }),
    F({ key: 'organisation', label: 'How well was it organised?', type: 'rating', required: true, stepId: 'step_1', validation: { max: 5 } }),
    F({ key: 'comments', label: 'Anything you would like us to improve?', type: 'textarea', stepId: 'step_1', placeholder: 'Optional' }),
  ],
  submitLabel: 'Send feedback',
  successMessage: 'Thanks for letting us know!',
};

/** A simple cream-and-gold certificate background, generated as SVG and uploaded so we have a real Cloudinary URL to work with. */
const BACKGROUND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1131" viewBox="0 0 1600 1131">
  <rect width="1600" height="1131" fill="#FAF8F5"/>
  <rect x="40" y="40" width="1520" height="1051" fill="none" stroke="#C9A227" stroke-width="6"/>
  <rect x="60" y="60" width="1480" height="1011" fill="none" stroke="#C9A227" stroke-width="1.5"/>
  <text x="800" y="200" font-family="Georgia, serif" font-size="26" letter-spacing="8" fill="#8a6d1f" text-anchor="middle">CERTIFICATE OF PARTICIPATION</text>
  <path d="M700 240 L900 240" stroke="#C9A227" stroke-width="2"/>
</svg>`;

async function uploadBackground(): Promise<string> {
  // uploader.upload needs the SDK configured (unlike the signed-upload utility, which takes the secret directly).
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
  const res = await cloudinary.uploader.upload(`data:image/svg+xml;base64,${Buffer.from(BACKGROUND_SVG).toString('base64')}`, {
    folder: 'event-karwalo/seed', public_id: 'certificate-bg-siet-2026', overwrite: true, resource_type: 'image',
  });
  return res.secure_url;
}

export async function seedCertificatesAndFeedback(prisma: PrismaClient, orgId: string, eventId: string, actorId: string) {
  // ---- feedback form + a handful of responses
  let form = await prisma.form.findFirst({ where: { eventId, name: 'Event Feedback' } });
  if (!form) {
    form = await prisma.form.create({
      data: {
        orgId, eventId, name: 'Event Feedback', purpose: 'FEEDBACK', status: 'PUBLISHED', version: 1, publishedAt: new Date(),
        description: 'A couple of quick questions after the fest.',
        definition: FEEDBACK_DEFINITION as Prisma.InputJsonValue, publishedDefinition: FEEDBACK_DEFINITION as Prisma.InputJsonValue,
        createdById: actorId,
      },
    });
    const responses: [number, number, string][] = [
      [5, 5, 'Loved the hackathon problem statements this year!'],
      [4, 5, 'Registration desk was a bit slow in the morning.'],
      [5, 4, ''],
      [3, 3, 'Wi-Fi in the Innovation Lab kept dropping.'],
      [5, 5, 'Best cultural night yet.'],
      [4, 4, 'More seating near the food stalls would help.'],
    ];
    await prisma.formSubmission.createMany({
      data: responses.map(([overall, organisation, comments], i) => ({
        formId: form!.id, eventId, orgId, formVersion: 1, status: 'SUBMITTED' as const,
        submittedAt: new Date(Date.now() - (responses.length - i) * 3_600_000 * 3),
        metadata: { source: 'public-feedback' } as Prisma.InputJsonValue,
        data: { overall, organisation, ...(comments ? { comments } : {}) } as Prisma.InputJsonValue,
      })),
    });
  }

  // ---- certificate template + a couple of issued certificates for checked-in participants
  const hasTemplate = await prisma.certificateTemplate.findFirst({ where: { eventId, name: 'Participation Certificate' } });
  if (!hasTemplate) {
    let backgroundUrl: string;
    try {
      backgroundUrl = await uploadBackground();
    } catch (e) {
      console.warn('  (skipping certificate template: Cloudinary upload failed —', (e as Error).message, ')');
      return;
    }

    const template = await prisma.certificateTemplate.create({
      data: {
        orgId, eventId, name: 'Participation Certificate', backgroundUrl, orientation: 'landscape', createdById: actorId,
        fields: [
          { id: 'name', kind: 'placeholder', placeholder: 'name', x: 50, y: 46, fontSize: 44, fontFamily: 'fraunces', color: '#1c1a17', align: 'center', bold: true },
          { id: 'body', kind: 'text', text: 'has participated in', x: 50, y: 56, fontSize: 18, fontFamily: 'inter', color: '#6d675e', align: 'center', bold: false },
          { id: 'event', kind: 'placeholder', placeholder: 'eventName', x: 50, y: 63, fontSize: 26, fontFamily: 'sora', color: '#1c1a17', align: 'center', bold: true },
          { id: 'date', kind: 'placeholder', placeholder: 'date', x: 50, y: 78, fontSize: 14, fontFamily: 'inter', color: '#6d675e', align: 'center', bold: false },
        ] as Prisma.InputJsonValue,
      },
    });

    const registrationForm = await prisma.form.findFirst({ where: { eventId, purpose: 'REGISTRATION' } });
    if (registrationForm) {
      const approved = await prisma.formSubmission.findMany({ where: { formId: registrationForm.id, status: 'APPROVED' }, take: 3, orderBy: { submittedAt: 'asc' } });
      const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { name: true } });
      for (const sub of approved) {
        const name = (sub.data as Record<string, unknown>).full_name;
        if (typeof name !== 'string') continue;
        await prisma.certificate.create({
          data: {
            orgId, eventId, templateId: template.id, subjectType: 'SUBMISSION', subjectId: sub.id,
            recipientName: name, eventName: event.name, verifyCode: makePublicRef(),
            imageUrl: template.backgroundUrl, issuedAt: new Date(), issuedById: actorId,
          },
        });
      }
    }
  }
}
