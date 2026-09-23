import type { FieldType, FormField } from '@/features/forms/engine/form-definition';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const opts = (...labels: string[]) => labels.map((label) => ({ label, value: slug(label) }));

const f = (type: FieldType, label: string, extra: Partial<FormField> = {}): FormField => ({
  id: slug(label), key: slug(label), type, label, required: false, ...extra,
});

export interface CollectionTemplate {
  id: string;
  name: string;
  description: string;
  fields: FormField[];
}

/** Starting points only — every collection's fields are fully editable and nothing is hardcoded server-side. */
export const COLLECTION_TEMPLATES: CollectionTemplate[] = [
  {
    id: 'participants', name: 'Participants', description: 'People taking part in your event.',
    fields: [
      f('text', 'Name', { required: true }), f('email', 'Email'), f('phone', 'Phone'), f('text', 'College'),
      f('number', 'Year', { validation: { min: 1, max: 5 } }),
      f('dropdown', 'Status', { options: opts('Registered', 'Confirmed', 'Checked in', 'Withdrawn') }), f('text', 'Team'),
    ],
  },
  {
    id: 'volunteers', name: 'Volunteers', description: 'Helpers and their assignments.',
    fields: [
      f('text', 'Name', { required: true }), f('email', 'Email'), f('phone', 'Phone'),
      f('dropdown', 'Team', { options: opts('Registration desk', 'Logistics', 'Hospitality', 'Tech support') }),
      f('multiselect', 'Availability', { options: opts('Day 1', 'Day 2') }),
      f('dropdown', 'Status', { options: opts('Active', 'On leave', 'Inactive') }),
    ],
  },
  {
    id: 'sponsors', name: 'Sponsors', description: 'Companies backing your event.',
    fields: [
      f('text', 'Company', { required: true }), f('text', 'Contact person'), f('email', 'Email'),
      f('dropdown', 'Tier', { options: opts('Title', 'Gold', 'Silver', 'Bronze') }), f('number', 'Amount', { validation: { min: 0 } }),
      f('dropdown', 'Status', { options: opts('Prospect', 'Confirmed', 'Paid') }),
    ],
  },
  {
    id: 'speakers', name: 'Speakers', description: 'Speakers and their topics.',
    fields: [
      f('text', 'Name', { required: true }), f('email', 'Email'), f('text', 'Topic'), f('textarea', 'Bio'),
      f('dropdown', 'Status', { options: opts('Invited', 'Confirmed', 'Declined') }),
    ],
  },
  {
    id: 'guests', name: 'Guests', description: 'Invited guests and dignitaries.',
    fields: [f('text', 'Name', { required: true }), f('email', 'Email'), f('text', 'Organization'), f('dropdown', 'Status', { options: opts('Invited', 'Confirmed', 'Attended') })],
  },
  {
    id: 'judges', name: 'Judges', description: 'Panel of judges.',
    fields: [f('text', 'Name', { required: true }), f('email', 'Email'), f('text', 'Expertise'), f('dropdown', 'Status', { options: opts('Invited', 'Confirmed') })],
  },
  { id: 'custom', name: 'Custom collection', description: 'Start with a name column and add your own.', fields: [f('text', 'Name', { required: true })] },
];
