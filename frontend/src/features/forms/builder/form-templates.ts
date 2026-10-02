import type { FormDefinition, FormField } from '../engine/form-definition';
import { FORM_TEMPLATES, q, type FormTemplate } from './field-meta';

/** Options helper: labels become values. */
const opts = (...labels: string[]) => labels.map((label) => ({ label, value: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') }));

/** Builds a one-step definition from a list of question factories sharing one key registry. */
function oneStep(title: string, make: (t: Set<string>) => FormField[], extra: Partial<FormDefinition> = {}): FormDefinition {
  const t = new Set<string>();
  return { steps: [{ id: 'step_1', title }], fields: make(t).map((f) => ({ ...f, stepId: 'step_1' })), ...extra };
}

const who = (t: Set<string>) => [
  q('text', 'Full name', { required: true }, t), q('email', 'Email', { required: true }, t), q('phone', 'Phone', { required: true }, t),
];

export interface FormTemplateEntry extends FormTemplate { group: 'Registration' | 'Applications' | 'After the event' | 'Other' }

/**
 * Ready-made forms for the "New form" dialog and the event-type starters. Applications set `participantType`, so the
 * person who applies gets the matching portal (volunteer tasks, performer slots, ...) once approved.
 */
const MORE: FormTemplateEntry[] = [
  {
    id: 'hackathon', group: 'Registration', name: 'Hackathon team registration', purpose: 'REGISTRATION',
    description: 'Team name, size, members, college and skills.',
    build: () => oneStep('Your team', (t) => [
      ...who(t), q('text', 'College or organization', { required: true }, t),
      q('text', 'Team name', { required: true }, t),
      q('dropdown', 'Team size', { required: true, options: opts('1 (solo)', '2', '3', '4') }, t),
      q('textarea', 'Names and emails of teammates', { helpText: 'One per line. Leave blank if you are solo.' }, t),
      q('multiselect', 'Skills your team has', { options: opts('Frontend', 'Backend', 'Mobile', 'AI / ML', 'Design', 'Hardware') }, t),
      q('url', 'GitHub or portfolio link', {}, t),
      q('checkbox', 'I agree to the event rules and code of conduct', { required: true }, t),
    ], { submitLabel: 'Register my team', successMessage: 'Your team is registered. Keep your reference code.' }),
  },
  {
    id: 'workshop', group: 'Registration', name: 'Workshop registration', purpose: 'REGISTRATION',
    description: 'Who is joining, their experience and what they want to learn.',
    build: () => oneStep('About you', (t) => [
      ...who(t), q('text', 'College or organization', {}, t),
      q('radio', 'Your experience level', { required: true, options: opts('Beginner', 'Intermediate', 'Advanced') }, t),
      q('textarea', 'What do you hope to learn?', {}, t),
      q('checkbox', 'I will bring my own laptop', {}, t),
    ], { submitLabel: 'Reserve my seat', successMessage: 'Your seat request is in.' }),
  },
  {
    id: 'volunteer', group: 'Applications', name: 'Volunteer application', purpose: 'GENERAL',
    description: 'Availability and preferred roles. Approved applicants get a volunteer portal.',
    build: () => oneStep('Apply to volunteer', (t) => [
      ...who(t), q('text', 'College or organization', {}, t),
      q('multiselect', 'Where would you like to help?', { required: true, options: opts('Registration desk', 'Stage and hospitality', 'Logistics', 'Photography', 'Social media', 'Tech support', 'Crowd management') }, t),
      q('multiselect', 'Days you are available', { required: true, options: opts('Day 1', 'Day 2', 'Day 3', 'Set-up day before') }, t),
      q('dropdown', 'T-shirt size', { options: opts('S', 'M', 'L', 'XL', 'XXL') }, t),
      q('textarea', 'Anything we should know? (experience, limits)', {}, t),
    ], { participantType: 'VOLUNTEER', submitLabel: 'Apply', successMessage: 'Thanks for volunteering! We will review your application.' }),
  },
  {
    id: 'performer', group: 'Applications', name: 'Performer application', purpose: 'GENERAL',
    description: 'Act details, duration and tech needs. Approved performers get a performer portal.',
    build: () => oneStep('Your performance', (t) => [
      ...who(t), q('text', 'Group or stage name', {}, t),
      q('dropdown', 'Type of act', { required: true, options: opts('Music', 'Dance', 'Drama', 'Stand-up', 'Poetry', 'Other') }, t),
      q('number', 'Group size', { required: true, validation: { min: 1, max: 100 } }, t),
      q('number', 'Duration (minutes)', { required: true, validation: { min: 1, max: 120 } }, t),
      q('url', 'Link to a sample (YouTube, Drive, ...)', {}, t),
      q('textarea', 'Sound, light and stage needs', {}, t),
    ], { participantType: 'PERFORMER', submitLabel: 'Apply to perform', successMessage: 'Thanks! The team will review your application.' }),
  },
  {
    id: 'speaker', group: 'Applications', name: 'Speaker proposal', purpose: 'GENERAL',
    description: 'Talk title, abstract and bio. Approved speakers get a speaker portal.',
    build: () => oneStep('Your talk', (t) => [
      ...who(t), q('text', 'Organization and role', {}, t),
      q('text', 'Talk title', { required: true }, t),
      q('textarea', 'Abstract', { required: true, validation: { maxLength: 1500 } }, t),
      q('dropdown', 'Session length', { required: true, options: opts('15 minutes', '30 minutes', '45 minutes', '60 minutes') }, t),
      q('textarea', 'Short bio', { required: true, validation: { maxLength: 600 } }, t),
      q('url', 'Website or LinkedIn', {}, t),
    ], { participantType: 'SPEAKER', submitLabel: 'Submit proposal', successMessage: 'Proposal received. We will be in touch.' }),
  },
  {
    id: 'judge', group: 'Applications', name: 'Judge / mentor interest', purpose: 'GENERAL',
    description: 'Expertise and availability for judges and mentors.',
    build: () => oneStep('Judge or mentor', (t) => [
      ...who(t), q('text', 'Organization and role', { required: true }, t),
      q('multiselect', 'Areas of expertise', { required: true, options: opts('Software', 'Hardware', 'Design', 'Business', 'Data / AI', 'Research') }, t),
      q('multiselect', 'Days you are available', { options: opts('Day 1', 'Day 2', 'Day 3') }, t),
    ], { participantType: 'JUDGE', submitLabel: 'Send', successMessage: 'Thank you! We will get back to you.' }),
  },
  {
    id: 'feedback-detailed', group: 'After the event', name: 'Detailed feedback', purpose: 'FEEDBACK',
    description: 'Ratings for content, organisation and venue, plus comments.',
    build: () => oneStep('How did we do?', (t) => [
      q('rating', 'Overall experience', { required: true }, t), q('rating', 'Content and sessions', {}, t),
      q('rating', 'Organisation and volunteers', {}, t), q('rating', 'Venue and food', {}, t),
      q('radio', 'Would you come again?', { options: opts('Definitely', 'Maybe', 'No') }, t),
      q('textarea', 'What did you like most?', {}, t), q('textarea', 'What could be better?', {}, t),
    ], { submitLabel: 'Send feedback', successMessage: 'Thanks for your feedback!' }),
  },
  {
    id: 'enquiry', group: 'Other', name: 'Contact / enquiry', purpose: 'GENERAL',
    description: 'A simple "get in touch" form you can share with a link.',
    build: () => oneStep('Get in touch', (t) => [
      q('text', 'Your name', { required: true }, t), q('email', 'Email', { required: true }, t), q('textarea', 'Your message', { required: true }, t),
    ], { submitLabel: 'Send', successMessage: 'Thanks, we will reply soon.' }),
  },
];

const base = FORM_TEMPLATES.map((t): FormTemplateEntry => ({ ...t, group: t.id === 'blank' ? 'Other' : t.purpose === 'FEEDBACK' ? 'After the event' : 'Registration' }));

/** Order: registration, applications, feedback, then blank/other last. */
export const ALL_FORM_TEMPLATES: FormTemplateEntry[] = [
  ...base.filter((t) => t.id === 'registration'),
  ...MORE.filter((t) => t.group === 'Registration'),
  ...MORE.filter((t) => t.group === 'Applications'),
  ...base.filter((t) => t.id === 'feedback'),
  ...MORE.filter((t) => t.group === 'After the event'),
  ...MORE.filter((t) => t.group === 'Other'),
  ...base.filter((t) => t.id === 'blank'),
];

export const templateById = (id: string) => ALL_FORM_TEMPLATES.find((t) => t.id === id);
