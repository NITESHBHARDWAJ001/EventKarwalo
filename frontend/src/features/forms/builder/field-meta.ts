import {
  AlignLeft, AtSign, Calendar, CalendarClock, CheckSquare, ChevronDownSquare, Clock, Hash, Heading, Image as ImageIcon, Info,
  KeyRound, Link2, ListChecks, MapPin, Paperclip, Phone, PenLine, Star, Type, CircleDot, Calculator, type LucideIcon,
} from 'lucide-react';
import type { FieldType, FormDefinition, FormField } from '../engine/form-definition';

export interface FieldMeta {
  type: FieldType;
  label: string;
  icon: LucideIcon;
  group: 'Basic' | 'Choice' | 'Advanced' | 'Layout';
  defaultLabel: string;
}

export const FIELD_META: FieldMeta[] = [
  { type: 'text', label: 'Short text', icon: Type, group: 'Basic', defaultLabel: 'Short answer' },
  { type: 'textarea', label: 'Long text', icon: AlignLeft, group: 'Basic', defaultLabel: 'Long answer' },
  { type: 'number', label: 'Number', icon: Hash, group: 'Basic', defaultLabel: 'Number' },
  { type: 'email', label: 'Email', icon: AtSign, group: 'Basic', defaultLabel: 'Email' },
  { type: 'phone', label: 'Phone', icon: Phone, group: 'Basic', defaultLabel: 'Phone' },
  { type: 'url', label: 'Web link', icon: Link2, group: 'Basic', defaultLabel: 'Website' },
  { type: 'password', label: 'Password', icon: KeyRound, group: 'Basic', defaultLabel: 'Password' },
  { type: 'date', label: 'Date', icon: Calendar, group: 'Basic', defaultLabel: 'Date' },
  { type: 'time', label: 'Time', icon: Clock, group: 'Basic', defaultLabel: 'Time' },
  { type: 'datetime', label: 'Date & time', icon: CalendarClock, group: 'Basic', defaultLabel: 'Date and time' },
  { type: 'dropdown', label: 'Dropdown', icon: ChevronDownSquare, group: 'Choice', defaultLabel: 'Choose one' },
  { type: 'radio', label: 'Single choice', icon: CircleDot, group: 'Choice', defaultLabel: 'Pick one' },
  { type: 'multiselect', label: 'Multiple choice', icon: ListChecks, group: 'Choice', defaultLabel: 'Pick any' },
  { type: 'checkbox', label: 'Checkbox', icon: CheckSquare, group: 'Choice', defaultLabel: 'I agree' },
  { type: 'rating', label: 'Rating', icon: Star, group: 'Advanced', defaultLabel: 'Rate your experience' },
  { type: 'file', label: 'File upload', icon: Paperclip, group: 'Advanced', defaultLabel: 'Upload a file' },
  { type: 'image', label: 'Image upload', icon: ImageIcon, group: 'Advanced', defaultLabel: 'Upload an image' },
  { type: 'address', label: 'Address', icon: MapPin, group: 'Advanced', defaultLabel: 'Address' },
  { type: 'calculated', label: 'Calculation', icon: Calculator, group: 'Advanced', defaultLabel: 'Total' },
  { type: 'signature', label: 'Signature', icon: PenLine, group: 'Advanced', defaultLabel: 'Signature' },
  { type: 'section', label: 'Section heading', icon: Heading, group: 'Layout', defaultLabel: 'Section title' },
  { type: 'info', label: 'Information', icon: Info, group: 'Layout', defaultLabel: 'Information' },
];

export const META_BY_TYPE = Object.fromEntries(FIELD_META.map((m) => [m.type, m])) as Record<FieldType, FieldMeta>;

export const uid = () => `f_${Math.random().toString(36).slice(2, 10)}`;

export function keyFromLabel(label: string, taken: Set<string>): string {
  let base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
  if (!/^[a-z]/.test(base)) base = `q_${base}`.replace(/_$/, '');
  if (base === 'q') base = 'question';
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

export const slugValue = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'option';

export function newField(type: FieldType, def: FormDefinition, stepId: string): FormField {
  const meta = META_BY_TYPE[type];
  const taken = new Set(def.fields.map((f) => f.key));
  const field: FormField = {
    id: uid(), type, label: meta.defaultLabel, key: keyFromLabel(meta.defaultLabel, taken), required: false, stepId,
  };
  if (type === 'dropdown' || type === 'radio' || type === 'multiselect') {
    field.options = [{ label: 'Option 1', value: 'option_1' }, { label: 'Option 2', value: 'option_2' }];
  }
  if (type === 'calculated') { field.formula = '0'; field.decimals = 2; }
  if (type === 'info') field.content = 'Add helpful details for people filling in this form.';
  if (type === 'checkbox') field.required = true;
  return field;
}

/** Templates for the "new form" dialog. */
export interface FormTemplate { id: string; name: string; description: string; purpose: 'GENERAL' | 'REGISTRATION' | 'FEEDBACK'; build: () => FormDefinition }

export const q = (type: FieldType, label: string, over: Partial<FormField> = {}, taken = new Set<string>()): FormField => {
  const key = keyFromLabel(label, taken);
  taken.add(key);
  return { id: uid(), type, label, key, required: false, ...over };
};

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: 'registration', name: 'Registration', purpose: 'REGISTRATION', description: 'Name, email, phone and college — a solid starting point.',
    build: () => {
      const t = new Set<string>();
      return {
        steps: [{ id: 'step_1', title: 'Your details' }],
        fields: [
          q('text', 'Full name', { required: true }, t), q('email', 'Email', { required: true }, t),
          q('phone', 'Phone', { required: true }, t), q('text', 'College or organization', {}, t),
        ].map((f) => ({ ...f, stepId: 'step_1' })),
        submitLabel: 'Register', successMessage: 'You are registered!',
      };
    },
  },
  {
    id: 'feedback', name: 'Feedback', purpose: 'FEEDBACK', description: 'A rating and open comments after the event.',
    build: () => {
      const t = new Set<string>();
      return {
        steps: [{ id: 'step_1', title: 'How did we do?' }],
        fields: [q('rating', 'Overall experience', { required: true }, t), q('textarea', 'What could be better?', {}, t)].map((f) => ({ ...f, stepId: 'step_1' })),
        submitLabel: 'Send feedback', successMessage: 'Thanks for your feedback!',
      };
    },
  },
  { id: 'blank', name: 'Blank form', purpose: 'GENERAL', description: 'Start from nothing and add your own questions.', build: () => ({ steps: [{ id: 'step_1', title: 'Your details' }], fields: [] }) },
];
