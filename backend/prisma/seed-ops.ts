import type { PrismaClient } from '@prisma/client';
import { generateForApproved } from '../src/modules/qr/passes.service';

/** Demo operations data for SIET Tech Fest 2026: schedule, tasks, assignments, announcements. */

const ist = (day: number, h: number, m = 0) =>
  new Date(`2026-11-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
type Status = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED';

export async function seedOperations(prisma: PrismaClient, orgId: string, eventId: string, actorId: string) {
  const userId = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
  const [manager, volunteer, judge, speaker, admin] = await Promise.all([
    userId('manager@siet.edu'), userId('volunteer@siet.edu'), userId('judge@siet.edu'), userId('speaker@siet.edu'), userId('admin@siet.edu'),
  ]);

  // ---- schedule: give existing items times and rooms, add a keynote and a closing ceremony
  const slots: Record<string, [Date, Date, string]> = {
    Registration: [ist(12, 9), ist(12, 10), 'Main Lobby'],
    Screening: [ist(12, 10, 30), ist(12, 13), 'Innovation Lab'],
    'Final Round': [ist(13, 10), ist(13, 14), 'Innovation Lab'],
    Judging: [ist(13, 14), ist(13, 16), 'Seminar Hall'],
    'Coding Contest': [ist(12, 14), ist(12, 17), 'Computer Lab 2'],
    Robotics: [ist(12, 11), ist(12, 15), 'Workshop Hall'],
    'Cultural Night': [ist(12, 18), ist(12, 21), 'Open-air Theatre'],
  };
  for (const [name, [startsAt, endsAt, location]] of Object.entries(slots)) {
    await prisma.subEvent.updateMany({ where: { eventId, name }, data: { startsAt, endsAt, location } });
  }
  const ensure = async (name: string, startsAt: Date, endsAt: Date, location: string, position: number) =>
    (await prisma.subEvent.findFirst({ where: { eventId, name } })) ??
    prisma.subEvent.create({ data: { eventId, name, kind: 'SESSION', startsAt, endsAt, location, position } });

  const keynote = await ensure('Opening Keynote', ist(12, 9, 30), ist(12, 10, 30), 'Main Auditorium', 10);
  await ensure('Closing Ceremony', ist(13, 16, 30), ist(13, 17, 30), 'Main Auditorium', 11);

  const subId = async (name: string) => (await prisma.subEvent.findFirstOrThrow({ where: { eventId, name } })).id;
  const assign = async (assigneeId: string, targetType: 'TASK' | 'SUB_EVENT', targetId: string, role = '') => {
    const exists = await prisma.assignment.findFirst({ where: { eventId, assigneeType: 'USER', assigneeId, targetType, targetId, role } });
    if (!exists) await prisma.assignment.create({ data: { orgId, eventId, assigneeType: 'USER', assigneeId, targetType, targetId, role, createdById: actorId } });
  };
  await assign(speaker, 'SUB_EVENT', keynote.id, 'speaker');
  await assign(judge, 'SUB_EVENT', await subId('Final Round'), 'judge');
  await assign(judge, 'SUB_EVENT', await subId('Judging'), 'judge');
  await assign(volunteer, 'SUB_EVENT', await subId('Registration'), 'volunteer');

  // ---- tasks
  if ((await prisma.task.count({ where: { eventId } })) === 0) {
    const tasks: [string, string, Priority, Status, number, string | null, string[]][] = [
      ['Print participant badges', 'Lanyards and badges for 600 people, sorted by college.', 'HIGH', 'IN_PROGRESS', 8, null, [volunteer]],
      ['Book AV crew for Main Auditorium', 'Sound, projector and two wireless mics for the keynote and closing.', 'URGENT', 'TODO', 5, null, [manager]],
      ['Set up the registration desk', 'Tables, signage, laptops and a QR scanner station.', 'MEDIUM', 'TODO', 11, 'Registration', [volunteer]],
      ['Arrange lunch for judges', 'Vegetarian and vegan options. Waiting on the canteen quote.', 'MEDIUM', 'BLOCKED', 9, null, [manager]],
      ['Finalise hackathon problem statements', 'Three tracks, reviewed by faculty.', 'HIGH', 'COMPLETED', 3, 'Hackathon', [manager]],
      ['Test Wi-Fi in the Innovation Lab', 'Needs to hold 150 concurrent devices.', 'HIGH', 'TODO', 10, 'Screening', [volunteer]],
      ['Confirm the chief guest', "Follow up with the principal's office.", 'URGENT', 'IN_PROGRESS', 4, null, [admin]],
      ['Order trophies and certificates', 'Winner, runner-up and participation designs are approved.', 'LOW', 'TODO', 20, null, []],
      ['Prepare the volunteer briefing deck', 'Roles, shifts and escalation contacts.', 'MEDIUM', 'COMPLETED', 6, null, [manager]],
      ['Set up the first-aid and medical desk', 'Kit, a nurse on call and a clear route to the gate.', 'HIGH', 'TODO', 11, null, [volunteer]],
    ];
    for (const [title, description, priority, status, dueDaysBefore, subName, people] of tasks) {
      const task = await prisma.task.create({
        data: {
          orgId, eventId, title, description, priority, status, createdById: manager,
          dueAt: new Date(ist(12, 9).getTime() - dueDaysBefore * 86_400_000),
          completedAt: status === 'COMPLETED' ? daysAgo(2) : null,
          subEventId: subName ? await subId(subName) : null,
        },
      });
      for (const p of people) await assign(p, 'TASK', task.id);
    }
  }

  // ---- public page (only when still untouched, so re-seeding never overwrites an organizer's edits)
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  if (Object.keys((ev.publicConfig ?? {}) as object).length === 0) {
    await prisma.event.update({
      where: { id: eventId },
      data: {
        status: ev.status === 'DRAFT' ? 'PUBLISHED' : ev.status,
        publicConfig: {
          hero: { headline: 'Build. Compete. Celebrate.', subheadline: 'Two days of hackathons, contests, robotics and a cultural night at SIET.', ctaLabel: 'Register now' },
          venue: { mapUrl: 'https://maps.google.com/?q=SIET+Campus', directions: 'Enter through Gate 2 on College Road. Visitor parking is behind the Main Auditorium, and volunteers will guide you to the registration desk.' },
          contact: { email: 'techfest@siet.edu', phone: '+91 98765 43210', website: 'https://siet.edu', social: { instagram: 'https://instagram.com/siet_techfest', linkedin: 'https://linkedin.com/company/siet' } },
          faqs: [
            { question: 'Who can participate?', answer: 'Any student with a valid college ID. Teams can have up to four members, and you can join more than one event.' },
            { question: 'Is there a registration fee?', answer: 'No. Registration is free, but seats are limited, so register early.' },
            { question: 'What should I bring?', answer: 'Your college ID, a laptop and charger for the hackathon and coding contest, and a water bottle.' },
            { question: 'Will food be provided?', answer: 'Lunch and snacks are included for registered participants on both days. Vegetarian and vegan options are available.' },
            { question: 'How will I know if my registration is approved?', answer: 'Keep the reference code shown after you register. You can check its status on this page at any time.' },
          ],
          sponsors: [
            { name: 'Northwind Labs', tier: 'Title sponsor' },
            { name: 'Aster Cloud', tier: 'Gold' },
            { name: 'Kestrel Robotics', tier: 'Gold' },
            { name: 'Paper & Pixel', tier: 'Silver' },
          ],
          registration: { open: true, limit: 600, closesAt: '2026-11-08T18:00:00+05:30', note: 'Registration closes on 8 November at 6 pm.' },
        } as object,
      },
    });
  }
  // Event-level brand override (platform default is coral; this event is blue) — shows the config hierarchy.
  if (!(await prisma.themeConfig.findFirst({ where: { level: 'EVENT', ownerId: eventId } }))) {
    await prisma.themeConfig.create({
      data: { level: 'EVENT', ownerId: eventId, tokens: { primary: '#2F5BEA', secondary: '#0B1B3B', accent: '#F5B301', fontHeading: 'sora', radius: 'round' } },
    });
  }

  // ---- announcements
  if ((await prisma.announcement.count({ where: { eventId } })) === 0) {
    type Audience = 'EVERYONE' | 'VOLUNTEERS' | 'JUDGES' | 'PARTICIPANTS';
    const items: [string, string, 'NORMAL' | 'IMPORTANT', Audience, boolean, Date | null][] = [
      ['Registrations are open!', 'Sign up for SIET Tech Fest 2026: hackathon, coding contest, robotics and a cultural night. Seats are limited.', 'NORMAL', 'EVERYONE', true, daysAgo(3)],
      ['Volunteer briefing on 11 November', 'All volunteers: meet at the Main Lobby at 4 pm. Bring your ID card. Shifts will be shared then.', 'IMPORTANT', 'VOLUNTEERS', false, daysAgo(1)],
      ['Judging panel schedule', 'Judges: the final round starts at 10 am on 13 November in the Innovation Lab. Lunch is at 1 pm.', 'IMPORTANT', 'JUDGES', false, daysAgo(1)],
      ['Bring your laptop and charger', 'Participants in the hackathon and coding contest should bring their own laptop, charger and extension board.', 'NORMAL', 'PARTICIPANTS', false, daysAgo(2)],
      ['Cultural night line-up', 'Full line-up will be announced soon.', 'NORMAL', 'EVERYONE', false, null],
    ];
    for (const [title, content, priority, audience, isPublic, publishedAt] of items) {
      await prisma.announcement.create({ data: { orgId, eventId, title, content, priority, audience, isPublic, publishedAt, createdById: manager } });
    }
  }

  // ---- QR passes for everyone already approved, plus a few entrance check-ins for the live dashboard
  await generateForApproved(actorId, orgId, eventId);
  if ((await prisma.attendance.count({ where: { eventId } })) === 0) {
    const some = await prisma.qrPass.findMany({ where: { eventId, status: 'ACTIVE' }, orderBy: { createdAt: 'asc' }, take: 4 });
    for (const [i, p] of some.entries()) {
      await prisma.attendance.create({
        data: { orgId, eventId, passId: p.id, scope: 'EVENT', checkedInAt: new Date(Date.now() - (i + 1) * 420_000), checkedInById: volunteer, operationId: `seed-${p.id}`, deviceId: 'seed' },
      });
    }
  }
}
