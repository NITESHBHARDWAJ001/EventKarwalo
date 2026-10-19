# Public event page & registration

The microsite lives at `/e/:slug` (e.g. `/e/siet-tech-fest-2026`), with **no login and no dashboard shell**.

## What is shown

Sections: hero, about, updates, schedule, "what's on" (sub-events), speakers, venue, registration, sponsors, FAQs, contact.
A section appears only if it is switched on **and** has content, so an event never shows an empty "Sponsors" heading.
Organizers control all of it from the event's **Public page** tab (branding, headline, sections, registration rules,
venue, contact, FAQs, sponsors) and can **Preview** the exact public payload even while the event is a draft.

## Visibility rules

- Only events in `PUBLISHED`, `LIVE` or `COMPLETED` status have a public page. Draft/archived events return **404**
  (existence is not revealed). The `public_page_enabled` module must also be on.
- Announcements appear only if marked **public**, published, not expired.
- Registration is offered only while: the module is on, a registration form is published, the event isn't completed,
  "accepting registrations" is on, the closing date hasn't passed, and the capacity limit isn't reached.

## Security model (this API is unauthenticated)

`/api/v1/public/*` is rate-limited and returns a **whitelisted** payload (`buildPublicEvent`). It never contains user
ids/emails, submissions, tasks, drafts, non-public announcements, or internal ids. `api-smoke-public.mjs` asserts this.

- **Config injection:** every link in the page config must be `https://`; images must be our own Cloudinary uploads
  (so no `javascript:`/`data:` URLs, no hot-linked trackers). Corrupt stored config degrades to `{}` instead of a 500.
- **Registration abuse:** rate limit (10/hour/IP in production), a hidden honeypot field (bots get a normal-looking
  response, nothing is stored), server-side validation with the same engine as staff entry, duplicate-email check
  (case-insensitive) that does **not** reveal the existing reference.
- **Status lookup:** each submission gets a random 12-character reference (`K7QM-2XFD-9RTB`, Crockford base32, 60 bits).
  `GET /public/registrations/:ref` returns only *status, event and dates*, never the registrant's answers.
- **Uploads:** public registrants get a signed Cloudinary upload only while the live registration form has a file/image
  question, into a server-chosen folder.
- Public GETs are cached for 30 s (`Cache-Control`), so organizer edits can take up to 30 s to appear.

## Endpoints

| | |
| --- | --- |
| `GET  /public/events/:slug` | the page payload |
| `POST /public/events/:slug/register` | `{ data, website? }` → `{ reference, status }` |
| `GET  /public/registrations/:ref` | `{ reference, status, submittedAt, event }` |
| `POST /public/events/:slug/uploads/sign` | signed upload |
| `GET/PUT /organizations/:o/events/:e/public-page` | staff: read/save config |
| `PUT/DELETE …/public-page/theme` | staff: event branding override / reset |
| `GET  …/public-page/preview` | staff: public payload for a draft |

## Layout, section order, templates and themes

The page is a stack of **sections** (blocks). Organizers control, from *Public page* in the event:

- **Order**: `publicConfig.order` lists section keys; anything not listed follows in the default order, so a page saved before
  this existed (no `order`) renders exactly as before. Each key may appear once (validated), and hidden or empty sections are
  skipped whatever their position. `GET /public/events/:slug` returns the resolved full `order`.
- **Layout**: `layout: 'top' | 'sidebar'`. `top` is the sticky header with section links. `sidebar` is a fixed left menu on
  desktop (with a highlight that follows the reader) and a slide-down menu on phones. Default `top`.
- **Headline style**: `hero.style: 'banner' | 'centered'`.
- **Templates** (Conference, Hackathon, College fest, Workshop, Meetup) are a *one-click starting point* held in the browser
  (`features/public-page/presets.ts`): they set layout, order, headline style, button text, which sections are on, and a
  theme preset. They never overwrite FAQs, sponsors, contact or venue text, and nothing is saved until Save is pressed.
- **Theme presets**: 16 looks (light and dark) that just fill the existing controlled theme tokens (colours, fonts, corners,
  mode). No custom CSS or HTML is accepted anywhere, so a page can't be turned into something else.

## Theming

Branding is stored as controlled design tokens (never CSS) in `ThemeConfig` at level `EVENT`, and the backend resolves
platform → organization → event. The frontend applies it to the page's wrapper element only
(`themeStyle()`), so it never affects the admin UI.

## Not built yet

- QR passes and email/SMS confirmations (Phase 7 and notifications). The confirmation screen promises neither.
- Link-preview cards (Open Graph) for social sharing: this is a single-page app, so that needs server-side rendering.


## Page builder: blocks, designs and a visual editor

The public page is an ordered list of **blocks**. Pages saved before blocks existed render exactly as they always did (the server derives their blocks from the old section order and switches), so nothing needs migrating.

**Where:** the event's *Public page* tab links to the full-screen builder at `/o/:org/events/:eventId/builder`.

### Block types

| Kind | Types | Notes |
| --- | --- | --- |
| Event sections (show the event's own data) | about, announcements, schedule, subEvents, speakers, venue, registration, forms, feedback, sponsors, faqs, contact | Each can be on the page once. They hide themselves when they have nothing to show. |
| Your own content | richText, gallery, video, countdown, stats | As many as you like, up to 40 blocks per page. They hide until filled in. |

Every block has: a **design** (variant), an optional small label, title and intro, and four **look** choices from fixed lists: background (automatic, plain, soft grey, brand colour, dark, accent tint), spacing, width and alignment. "Automatic" keeps the old alternating backgrounds.

Designs: about 2, updates 2, schedule 3 (cards, timeline, compact), what's on 2, speakers 3, forms 2, sponsors 3 (by tier, logo strip, grid), FAQs 2, contact 2, text 2, photos 3 (grid, carousel, large), video 2, countdown 3 (large, compact, banner), key numbers 3. The top of the page has 4 designs (banner, centred, split, minimal).

### Safety rules (enforced by the backend on every save)

- No raw HTML or CSS anywhere. Text is plain text, or a tiny formatter that builds React elements from `##`, `-`, `1.`, `>`, `**bold**`, `*italic*` and `[text](https://...)`; only `https` links become links.
- Photos must be Cloudinary uploads. Videos must be a YouTube or Vimeo link: only the provider and id are stored and sent to the page, which builds the embed address itself, in a sandboxed iframe (look-alike hosts are rejected).
- Styling comes from fixed lists. Lengths are capped (text 6,000 characters, 12 photos, 8 numbers). Unknown fields are stripped. A corrupt stored page falls back to the default blocks instead of breaking the public page.

### The editor

- **Left:** the outline. Drag a block (or use the keyboard: Space, arrow keys, Space) to reorder; show or hide, duplicate, remove, and add blocks. Sections with nothing to show are flagged.
- **Middle:** the live page in an iframe drawn at the real desktop (1280 px, scaled to fit), tablet (820 px) or phone (390 px) width, so the responsive layout is the real one. Click anything on it to select it. The editor and canvas talk by same-origin messages.
- **Right:** settings for the selected block (design, heading, content, look, visibility), the top of the page (design, text, cover) or the whole page (templates, navigation layout, colours, fonts, corners, light/dark, logo).
- Undo and redo (Ctrl/Cmd+Z, Shift+Z), Ctrl/Cmd+S saves, and unsaved changes warn before leaving.
- **Draft preview:** `POST /organizations/:o/events/:e/public-page/preview` renders unsaved changes exactly as they would look, without storing anything; the server builds the page, so there is one source of truth.
- **Templates** (Conference, Hackathon, College fest, Workshop, Meetup) arrange blocks, designs, tones, layout and colours in one go and can be undone. Sections a template does not use are kept but hidden; the organizer's own filled-in content blocks stay at the end.

Tests: `backend/test/public-blocks.test.ts`, `backend/test/api-smoke-blocks.mjs`, `frontend/src/features/public-event/blocks/blocks.test.ts`.
