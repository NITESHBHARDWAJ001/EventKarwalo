import {
  Award, BarChart3, CalendarClock, CalendarDays, Copy, Database, FileText, Globe, KeyRound,
  ListChecks, QrCode, WifiOff, type LucideIcon,
} from 'lucide-react';

export interface Feature { icon: LucideIcon; title: string; body: string; details: string[] }

export const FEATURES: Feature[] = [
  { icon: CalendarDays, title: 'Guided event setup', body: 'Events, sub-events, sessions and rounds in one tree. Turn on only the modules each event needs.',
    details: ['Sub-events nest as deep as you need (a hackathon with rounds, a fest with tracks)', 'Per-event modules: switch off what you do not use, and its screens and API disappear', 'Draft, published, live, completed and archived states'] },
  { icon: FileText, title: 'Form builder', body: 'Drag-and-drop forms with steps, conditional logic and file uploads. Use them for registration, feedback or anything else.',
    details: ['Multi-step forms with show/hide rules', 'Text, choice, rating, date, file upload and more', 'Versioned: publishing never breaks earlier responses'] },
  { icon: Database, title: 'Data collections', body: 'Teams, sponsors, rooms, inventory: your own tables with filters, bulk edit and CSV export.',
    details: ['Define your own fields', 'Search, filter, sort and bulk-edit rows', 'Export any collection to CSV'] },
  { icon: ListChecks, title: 'Tasks & assignments', body: 'Assign work to staff, volunteers, speakers and judges. People see only what is assigned to them.',
    details: ['Priorities, due dates and statuses', 'Volunteers see and update only their own tasks', 'Assignments link people to tasks, sessions and sub-events'] },
  { icon: CalendarClock, title: 'Schedule with conflicts', body: 'One timetable by time, room and person. Double-booked rooms and people are flagged instantly.',
    details: ['Sessions by time, room and speaker', 'Conflict warnings for rooms and people', 'A public schedule that follows the same data'] },
  { icon: Globe, title: 'Public event page', body: 'A branded microsite with schedule, speakers, venue, FAQs and registration. No account needed to visit.',
    details: ['Your colours, fonts and cover image', 'Sections appear only when they have content', 'Registration with a private reference code to check status'] },
  { icon: QrCode, title: 'QR passes & check-in', body: 'Approved registrants get an unguessable QR pass. Scan at the door or at each session.',
    details: ['Passes are issued on approval and revoked instantly if approval is withdrawn', 'The QR holds no personal data', 'Per-session attendance as well as entrance'] },
  { icon: WifiOff, title: 'Works offline', body: 'Scanning keeps working with no signal. Check-ins queue on the device and sync when it reconnects.',
    details: ['Roster cached on the device', 'Automatic sync with retry', 'Duplicate and revoked scans are flagged for a human'] },
  { icon: Award, title: 'Verifiable certificates', body: 'Design a template, issue in bulk, and anyone can verify a certificate from its code.',
    details: ['Position names, dates and text on your own design', 'Bulk issue to approved participants', 'Public verification page; revoke any time'] },
  { icon: BarChart3, title: 'Feedback & analytics', body: 'Registrations over time, attendance by session, task progress and rating breakdowns.',
    details: ['Feedback forms on the public page', 'Average and distribution per rating question', 'Live dashboard for event day'] },
  { icon: KeyRound, title: 'Roles & permissions', body: 'Built-in roles or your own, with several roles per person, each optionally limited to one event.',
    details: ['Custom roles from a permission catalog', 'Permissions checked on the server, always', 'An activity log of who changed what'] },
  { icon: Copy, title: 'Clone an event', body: 'Next year starts from this year: structure, forms, tasks and public page copied as drafts.',
    details: ['Copies structure, forms, collections, tasks and page', 'Never copies registrations or attendance', 'Start from a proven setup every edition'] },
];

export const STEPS = [
  { n: '1', title: 'Create the event', body: 'Name it, add dates and a venue, sketch the sub-events. Pick the modules you need and leave the rest off.',
    more: 'Create your account, then your organization. Add an event and its sessions or rounds. Invite teammates and give them roles: a manager for the whole event, a volunteer for just the tasks they own.' },
  { n: '2', title: 'Open registration', body: 'Build a form, publish the event page and share the link. Review and approve registrations as they arrive.',
    more: 'Design the registration form, choose what appears on the public page, and publish. Participants register without an account and get a reference code. Approve, reject or mark registrations in review.' },
  { n: '3', title: 'Run the day', body: 'Volunteers scan QR passes, even offline. Managers watch a live dashboard of check-ins, sessions and open tasks.',
    more: 'Approved registrants receive a QR pass. Volunteers scan at the door or at each session. With no signal, scans queue on the phone and sync automatically. The live dashboard shows what is happening right now.' },
  { n: '4', title: 'Follow up', body: 'Collect feedback, issue certificates, read the analytics, then clone the event for the next edition.',
    more: 'Open the feedback form, issue verifiable certificates in bulk, and review the numbers. Then clone the event, so next time you start from what worked.' },
];

export const ROLES = [
  { who: 'Organizer', what: 'Sets up the event, builds forms, publishes the page, sees the full picture.' },
  { who: 'Event manager', what: 'Approves registrations, runs tasks and the schedule for the events they own.' },
  { who: 'Volunteer', what: 'Sees only their own tasks and the scanner. Nothing else to get lost in.' },
  { who: 'Judge & speaker', what: 'Sees only the sessions and sub-events they are assigned to.' },
  { who: 'Participant', what: 'Registers, checks status with a reference code, carries a QR pass, downloads a certificate.' },
];

export const FAQ = [
  { q: 'Who is it for?', a: 'Colleges running fests and hackathons, companies running conferences, NGOs and communities. Anyone who runs events with a team.' },
  { q: 'Do participants need an account?', a: 'No. They register on the public page and follow their status with a reference code.' },
  { q: 'What happens with no internet at the venue?', a: 'The check-in screen keeps working from a cached roster. Scans queue on the device and upload on their own when the connection returns. Refused scans are flagged for a human, never dropped.' },
  { q: 'Can we control who sees what?', a: 'Yes. Roles and permissions are enforced on the server, not just hidden in the interface. Organizations can create their own roles and give one person several.' },
  { q: 'Is our data separate from other organizations?', a: 'Yes. Every request is checked against the organization and event in the URL, so one organization can never reach another’s data.' },
  { q: 'Can I reuse an event?', a: 'Clone it. Structure, forms, tasks and the public page are copied as drafts. Registrations and attendance are not.' },
  { q: 'How do I get started?', a: 'Create an account, then create your organization. You become its admin and can add your team and your first event straight away.' },
  { q: 'How do certificates work?', a: 'You design a template with your own background, issue certificates to approved participants, and each one gets a code anyone can check on our verification page. You can revoke a certificate at any time.' },
  { q: 'Is there a mobile app?', a: 'Yes, an Android app wraps the same product, including QR scanning and offline check-in.' },
  { q: 'Can participants see each other’s data?', a: 'No. Registrants see only their own status. Public pages show only what the organizer chose to publish.' },
  { q: 'Can I export my data?', a: 'Collections and responses export to CSV.' },
  { q: 'What does it cost?', a: 'Pricing is not published yet. Create an account to explore everything.' },
];

export const PRINCIPLES = [
  { title: 'Configurable, not rigid', body: 'Event types are not hard-coded. You choose the modules, the forms and the roles that fit how you run things.' },
  { title: 'Calm by default', body: 'Each person sees only what they need. A volunteer gets a scanner and a task list, not a wall of dashboards.' },
  { title: 'Reliable on event day', body: 'Venue Wi-Fi fails. Check-in is built to keep working offline and sync safely afterwards.' },
  { title: 'Private by design', body: 'Permissions live on the server, organizations are isolated, and public pages show only what you publish.' },
];
