import type { Prisma, PrismaClient } from '@prisma/client';

/** Realistic demo content for SIET Tech Fest 2026: a registration form, responses, and a Participants collection. */

const opt = (...labels: string[]) => labels.map((l) => ({ label: l, value: l.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') }));
const F = (o: Record<string, unknown>) => ({ id: o.key, required: false, ...o });

export const REGISTRATION_DEFINITION = {
  steps: [
    { id: 'about', title: 'About you', description: 'Tell us who you are.' },
    { id: 'participation', title: 'Participation', description: 'How would you like to take part?' },
    { id: 'confirm', title: 'Confirm' },
  ],
  fields: [
    F({ key: 'full_name', label: 'Full name', type: 'text', required: true, stepId: 'about', validation: { minLength: 3 } }),
    F({ key: 'email', label: 'Email', type: 'email', required: true, stepId: 'about', helpText: 'Used to keep registrations unique. Each email can register once.' }),
    F({ key: 'phone', label: 'Phone', type: 'phone', required: true, stepId: 'about' }),
    F({ key: 'college', label: 'College', type: 'text', required: true, stepId: 'about' }),
    F({ key: 'branch', label: 'Branch', type: 'dropdown', stepId: 'about', options: opt('CSE', 'ECE', 'Mechanical', 'Civil', 'Electrical', 'IT') }),
    F({ key: 'year', label: 'Year of study', type: 'radio', required: true, stepId: 'about', options: opt('1st', '2nd', '3rd', '4th') }),
    F({ key: 'participation_type', label: 'I want to join as', type: 'radio', required: true, stepId: 'participation', options: [{ label: 'Participant', value: 'participant' }, { label: 'Volunteer', value: 'volunteer' }] }),
    F({ key: 'interests', label: 'Events you are interested in', type: 'multiselect', stepId: 'participation', options: opt('Hackathon', 'Coding Contest', 'Robotics', 'Cultural Night'),
        visibleWhen: { combinator: 'all', rules: [{ field: 'participation_type', op: 'eq', value: 'participant' }] } }),
    F({ key: 'availability', label: 'Availability', type: 'multiselect', required: true, stepId: 'participation', options: opt('12 Nov', '13 Nov'),
        visibleWhen: { combinator: 'all', rules: [{ field: 'participation_type', op: 'eq', value: 'volunteer' }] } }),
    F({ key: 'preferred_team', label: 'Preferred team', type: 'dropdown', stepId: 'participation', options: opt('Registration desk', 'Logistics', 'Hospitality', 'Tech support'),
        visibleWhen: { combinator: 'all', rules: [{ field: 'participation_type', op: 'eq', value: 'volunteer' }] } }),
    F({ key: 'experience', label: 'Previous volunteering experience', type: 'textarea', stepId: 'participation', placeholder: 'Optional',
        visibleWhen: { combinator: 'all', rules: [{ field: 'participation_type', op: 'eq', value: 'volunteer' }] } }),
    F({ key: 'tshirt', label: 'T-shirt size', type: 'dropdown', stepId: 'confirm', options: opt('S', 'M', 'L', 'XL') }),
    F({ key: 'consent', label: 'I agree to the event code of conduct', type: 'checkbox', required: true, stepId: 'confirm' }),
  ],
  submitLabel: 'Register',
  successMessage: 'You are registered!',
};

const PEOPLE: [string, string, string, string, string][] = [
  ['Aarav Singh', 'CSE', '3rd', 'SIET', 'participant'], ['Diya Sharma', 'ECE', '2nd', 'SIET', 'participant'],
  ['Kabir Malhotra', 'IT', '4th', 'IIT Delhi', 'participant'], ['Ananya Iyer', 'CSE', '1st', 'SIET', 'participant'],
  ['Vihaan Gupta', 'Mechanical', '3rd', 'DTU', 'participant'], ['Ishita Reddy', 'CSE', '2nd', 'NSUT', 'participant'],
  ['Rohan Mehta', 'Electrical', '4th', 'SIET', 'participant'], ['Sara Khan', 'IT', '3rd', 'Jamia Millia', 'participant'],
  ['Arjun Nair', 'CSE', '2nd', 'SIET', 'participant'], ['Meera Joshi', 'Civil', '3rd', 'SIET', 'participant'],
  ['Yash Verma', 'ECE', '1st', 'IIIT Delhi', 'participant'], ['Tanya Bansal', 'CSE', '4th', 'SIET', 'participant'],
  ['Neel Patel', 'IT', '2nd', 'NIT Kurukshetra', 'participant'], ['Zoya Ahmed', 'CSE', '3rd', 'SIET', 'participant'],
  ['Priya Nair', 'ECE', '3rd', 'SIET', 'volunteer'], ['Aditya Rao', 'Mechanical', '2nd', 'SIET', 'volunteer'],
  ['Sneha Kulkarni', 'CSE', '4th', 'SIET', 'volunteer'], ['Harsh Vardhan', 'Civil', '3rd', 'SIET', 'volunteer'],
  ['Riya Chopra', 'IT', '2nd', 'SIET', 'volunteer'], ['Dev Malik', 'Electrical', '3rd', 'SIET', 'volunteer'],
];
const STATUSES = ['APPROVED', 'APPROVED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SUBMITTED', 'REJECTED', 'APPROVED', 'SUBMITTED', 'APPROVED'] as const;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, '.')}@example.com`;

export async function seedFormsAndData(prisma: PrismaClient, orgId: string, eventId: string, actorId: string) {
  // ---- registration form + submissions
  let form = await prisma.form.findFirst({ where: { eventId, name: 'Participant Registration' } });
  if (!form) {
    form = await prisma.form.create({
      data: {
        orgId, eventId, name: 'Participant Registration', purpose: 'REGISTRATION', status: 'PUBLISHED', version: 1, publishedAt: new Date(),
        description: 'Sign up as a participant or volunteer for SIET Tech Fest 2026.',
        definition: REGISTRATION_DEFINITION as Prisma.InputJsonValue, publishedDefinition: REGISTRATION_DEFINITION as Prisma.InputJsonValue,
        createdById: actorId,
      },
    });
    await prisma.formSubmission.createMany({
      data: PEOPLE.map(([name, branch, year, college, type], i) => ({
        formId: form!.id, eventId, orgId, formVersion: 1, status: STATUSES[i % STATUSES.length]!,
        submittedAt: new Date(Date.now() - (PEOPLE.length - i) * 3_600_000 * 5),
        metadata: { source: 'public' } as Prisma.InputJsonValue,
        data: {
          full_name: name, email: emailOf(name), phone: `+91 98${String(10000000 + i * 137913).slice(0, 8)}`,
          college, branch: slug(branch), year: slug(year), participation_type: type, tshirt: ['s', 'm', 'l', 'xl'][i % 4], consent: true,
          ...(type === 'participant'
            ? { interests: [['hackathon', 'coding_contest'], ['robotics'], ['cultural_night', 'hackathon'], ['coding_contest']][i % 4] }
            : { availability: i % 2 ? ['12_nov', '13_nov'] : ['13_nov'], preferred_team: ['registration_desk', 'logistics', 'hospitality', 'tech_support'][i % 4] }),
        } as Prisma.InputJsonValue,
      })),
    });
  }

  // ---- Participants collection
  const has = await prisma.collection.findFirst({ where: { eventId, key: 'participants' } });
  if (!has) {
    const fields = [
      F({ key: 'name', label: 'Name', type: 'text', required: true }),
      F({ key: 'email', label: 'Email', type: 'email' }),
      F({ key: 'college', label: 'College', type: 'text' }),
      F({ key: 'branch', label: 'Branch', type: 'dropdown', options: opt('CSE', 'ECE', 'Mechanical', 'Civil', 'Electrical', 'IT') }),
      F({ key: 'year', label: 'Year', type: 'number', validation: { min: 1, max: 5 } }),
      F({ key: 'status', label: 'Status', type: 'dropdown', options: opt('Registered', 'Confirmed', 'Checked in', 'Withdrawn') }),
      F({ key: 'team', label: 'Team', type: 'text' }),
    ];
    const c = await prisma.collection.create({
      data: { orgId, eventId, name: 'Participants', key: 'participants', description: 'Everyone taking part in the fest.', fields: fields as Prisma.InputJsonValue },
    });
    const teams = ['Byte Bandits', 'Circuit Breakers', 'Null Pointers', 'Stack Overflow', ''];
    await prisma.dataRecord.createMany({
      data: PEOPLE.filter((p) => p[4] === 'participant').map(([name, branch, year, college], i) => ({
        collectionId: c.id, orgId, eventId, createdById: actorId,
        data: {
          name, email: emailOf(name), college, branch: slug(branch), year: Number(year[0]),
          status: ['registered', 'confirmed', 'confirmed', 'checked_in', 'registered', 'withdrawn'][i % 6], ...(teams[i % 5] ? { team: teams[i % 5] } : {}),
        } as Prisma.InputJsonValue,
      })),
    });
  }
}
