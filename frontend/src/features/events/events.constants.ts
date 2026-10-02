import type { EventStatus, SubEventKind } from '@/api/types';
import type { FeatureFlagKey } from '@/config/feature-flags';

export const STATUS_META: Record<EventStatus, { label: string; tone: string; next?: { to: EventStatus; label: string } }> = {
  DRAFT: { label: 'Draft', tone: 'bg-muted text-muted-foreground', next: { to: 'PUBLISHED', label: 'Publish event' } },
  PUBLISHED: { label: 'Published', tone: 'bg-info/15 text-info', next: { to: 'LIVE', label: 'Go live' } },
  LIVE: { label: 'Live', tone: 'bg-success/15 text-success', next: { to: 'COMPLETED', label: 'Mark completed' } },
  COMPLETED: { label: 'Completed', tone: 'bg-secondary text-secondary-foreground', next: { to: 'ARCHIVED', label: 'Archive' } },
  ARCHIVED: { label: 'Archived', tone: 'bg-muted text-muted-foreground' },
};

export const KIND_LABEL: Record<SubEventKind, string> = {
  SUB_EVENT: 'Sub-event',
  SESSION: 'Session',
  ACTIVITY: 'Activity',
  ROUND: 'Round',
};

/**
 * Starting points for the creation flow. These only pre-fill suggestions — event types are not
 * hardcoded anywhere in the system, and organizers can always start from scratch.
 */
export interface Starter {
  id: string;
  label: string;
  hint: string;
  category: string | null;
  structure: { name: string; kind: SubEventKind }[];
  /** Ready-made forms (ids from form-templates) offered pre-ticked, and the public page template to apply. */
  forms?: string[];
  page?: string;
}

export const STARTERS: Starter[] = [
  { id: 'hackathon', forms: ['hackathon', 'volunteer', 'judge', 'feedback-detailed'], page: 'hackathon', label: 'Hackathon', hint: 'Teams build in a fixed window and get judged', category: 'Hackathon',
    structure: [{ name: 'Registration', kind: 'ROUND' }, { name: 'Screening', kind: 'ROUND' }, { name: 'Final round', kind: 'ROUND' }, { name: 'Judging', kind: 'ROUND' }] },
  { id: 'fest', forms: ['registration', 'volunteer', 'performer', 'feedback'], page: 'fest', label: 'College fest', hint: 'Many competitions and shows under one banner', category: 'Fest',
    structure: [{ name: 'Coding contest', kind: 'SUB_EVENT' }, { name: 'Robotics', kind: 'SUB_EVENT' }, { name: 'Cultural night', kind: 'SUB_EVENT' }] },
  { id: 'conference', forms: ['registration', 'speaker', 'volunteer', 'feedback-detailed'], page: 'conference', label: 'Conference', hint: 'Talks, panels and networking', category: 'Conference',
    structure: [{ name: 'Opening keynote', kind: 'SESSION' }, { name: 'Panel discussion', kind: 'SESSION' }, { name: 'Networking break', kind: 'ACTIVITY' }] },
  { id: 'workshop', forms: ['workshop', 'feedback'], page: 'workshop', label: 'Workshop', hint: 'Hands-on learning with a small group', category: 'Workshop',
    structure: [{ name: 'Introduction', kind: 'SESSION' }, { name: 'Hands-on lab', kind: 'SESSION' }, { name: 'Q&A', kind: 'SESSION' }] },
  { id: 'competition', forms: ['registration', 'judge', 'feedback'], page: 'fest', label: 'Competition', hint: 'Rounds that narrow to a winner', category: 'Competition',
    structure: [{ name: 'Preliminary round', kind: 'ROUND' }, { name: 'Final round', kind: 'ROUND' }] },
  { id: 'cultural', forms: ['registration', 'performer', 'volunteer', 'feedback'], page: 'fest', label: 'Cultural event', hint: 'Performances and showcases', category: 'Cultural',
    structure: [{ name: 'Opening ceremony', kind: 'ACTIVITY' }, { name: 'Performances', kind: 'ACTIVITY' }] },
  { id: 'corporate', forms: ['registration', 'feedback'], page: 'conference', label: 'Corporate event', hint: 'Offsites, launches and town halls', category: 'Corporate',
    structure: [{ name: 'Welcome & agenda', kind: 'SESSION' }] },
  { id: 'community', forms: ['registration', 'volunteer', 'feedback'], page: 'community', label: 'Community event', hint: 'Meetups, drives and gatherings', category: 'Community', structure: [] },
  { id: 'scratch', label: 'Start from scratch', hint: 'Something else — build it your way', category: null, structure: [] },
];

export interface ModuleMeta {
  flag: FeatureFlagKey;
  label: string;
  description: string;
}

/** Modules an organizer can switch per event (product spec §18). */
export const EVENT_MODULES: ModuleMeta[] = [
  { flag: 'public_page_enabled', label: 'Public event page', description: 'A shareable microsite for your event.' },
  { flag: 'registration_enabled', label: 'Registration', description: 'Let people sign up from the public page.' },
  { flag: 'forms_enabled', label: 'Forms', description: 'Build custom forms and collect responses.' },
  { flag: 'schedule_enabled', label: 'Schedule', description: 'Timeline of sessions, rooms and speakers.' },
  { flag: 'announcements_enabled', label: 'Announcements', description: 'Broadcast updates to chosen audiences.' },
  { flag: 'teams_enabled', label: 'Teams', description: 'Group participants into teams.' },
  { flag: 'tasks_enabled', label: 'Tasks', description: 'Assign work to staff and volunteers.' },
  { flag: 'qr_enabled', label: 'QR passes', description: 'Secure QR codes for entry and sessions.' },
  { flag: 'attendance_enabled', label: 'Attendance', description: 'Check people in, online or offline.' },
  { flag: 'judging_enabled', label: 'Judging', description: 'Score entries across rounds.' },
  { flag: 'certificates_enabled', label: 'Certificates', description: 'Issue verifiable certificates.' },
  { flag: 'feedback_enabled', label: 'Feedback', description: 'Collect ratings after the event.' },
];
