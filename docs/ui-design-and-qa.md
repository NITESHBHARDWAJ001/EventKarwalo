# UI design system and QA sweep

## Look and feel

- **Brand colour stays** `--ek-primary` (orange). The theme engine, organization themes and tests depend on it, so it is not changed.
- **The "stage" palette** is for public pages, illustrations and dashboard banners only (tokens in `src/index.css`): `--ek-ink` (deep indigo), `--ek-violet`, `--ek-pink`, `--ek-sun`, `--ek-mint`, `--ek-sky`. Tailwind names: `bg-ek-ink`, `from-ek-violet`, and so on.
- **Display font** is Sora (`font-display`) for public headlines and dashboard titles; Fraunces stays for app headings.
- **Helpers** (`src/index.css`): `ek-stage` (dark hero with coloured light), `ek-dots`, `ek-glass`, `ek-gradient-text`, `ek-card-lift`, `ek-float`, `ek-rise`. All motion switches off under `prefers-reduced-motion`.

## SVG art (`src/components/art/Art.tsx`)

`CategoryGlyph` (14 service categories on gradient tiles, unknown slugs get a sparkle), `HeroScene`, `Confetti`, `WaveDivider`, `Scene` (empty-state pictures: requests, bookings, messages, saved, search, people, money, generic), `DotRing`. They draw with the `--ek-*` tokens and need no image files. `EmptyState` takes `art="requests"` etc.

## Light, dark and accent colours

- Every visitor can choose **Light, Dark or System** and one of four accent palettes (**Sunset** = the brand, **Ocean**, **Forest**, **Berry**) from the sun/moon button (public header, dashboard top bar, sign-in pages). It is saved in the browser (`localStorage` key `ek-appearance`, store `src/stores/appearance.store.ts`) and applied before the first paint (script in `index.html`).
- The personal choice wins over an organization's colours and mode inside the app and on public pages. **Branded pages keep the organizer's look**: event pages, public forms and the participant portal are pinned to the organizer's mode with `modeClass()` (`ek-light` or `dark`). Choosing Sunset changes nothing, so an organization's brand colours still show in its workspace.
- To add a palette, add it to `PALETTES` in the store and to the small map in the `index.html` script.
- **Readable colours:** `.text-primary`, `.bg-primary` and the status text colours are deepened slightly in `src/index.css` (and lightened in dark mode) so small text meets 4.5:1 contrast. Keep using the Tailwind classes, not raw hex, so this keeps working.

## Dashboards

- Every dashboard (organization, vendor, customer, "My events") uses `AppTopBar` (`src/components/AppTopBar.tsx`): the notification bell and the account menu live in the top bar, never in the sidebar. On a phone the bar carries the brand.
- Shared blocks in `src/components/dashboard.tsx`: `WelcomeBanner`, `StatTile`, `QuickActions`, `Panel`.

- The **sidebar** (`src/components/Sidebar.tsx`) is dark with coloured icon tiles in every mode. Event pages open with a stage banner and pill tabs; event cards get a colourful cover picked from the event name.
- Inside a dashboard (`.ek-app`) every `h1` gets the display font and a gradient accent bar, pages fade in, and cards get a soft coloured edge; the page canvas has coloured light behind it (`ek-canvas`).

## Illustrated explainer pages

`src/components/art/Scenes.tsx` has 20 small scenes (`setup, form, data, tasks, schedule, page, qr, offline, certificate, analytics, roles, clone` for organizers; `post, quotes, chat, pay, done, leads, join` for vendors and customers; `faq`). The Features, How it works, About, FAQ, vendor how-it-works and vendor join pages use them with shared parts in `features/marketing/ExplainerParts.tsx` (zig-zag rows, filter chips, closing call to action). Features has category chips, FAQ has search, the legal pages have a sticky contents list.

## Registration

`/register` asks "What brings you here?" first (organize events / hire vendors / offer services / register for an event) and says plainly that registering for an event needs no account. The choice decides where the person lands after signing up (`/select-org`, `/home`, `/vendors/join`). Deep links: `/register?as=organize|hire|vendor`. Passwords have a show/hide toggle and a strength hint; only length (8+) is enforced by the server.

## QA sweep

A scripted pass to catch horizontal overflow, broken images, empty pages and error screens on every route. Run it in the browser console (or the preview browser) while signed in as each role, at 375 and 1280 wide (reload after changing the width):

```js
window.__qa = async (routes, wait = 1500) => {
  const out = [];
  for (const r of routes) {
    history.pushState({}, '', r); dispatchEvent(new PopStateEvent('popstate'));
    await new Promise((res) => setTimeout(res, wait));
    const de = document.documentElement, vw = de.clientWidth;
    const wide = [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > vw + 2 && getComputedStyle(e).position !== 'fixed' && !e.closest('[aria-hidden=true]') && !e.closest('.overflow-x-auto,.overflow-hidden,.overflow-x-clip,.overflow-auto'); }).slice(0, 3).map((e) => e.tagName + '.' + String(e.className).slice(0, 50));
    const imgs = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.src).map((i) => i.src.slice(-40));
    const bad = /Something went wrong|isn't available to you|couldn't load|Not found/i.test(document.body.innerText);
    out.push({ r, over: de.scrollWidth > vw + 1, wide, imgs, bad, len: document.body.innerText.length });
  }
  return out.filter((x) => x.over || x.wide.length || x.imgs.length || x.bad || x.len < 150);
};
```

Run it in batches of about 12 routes (a single call times out after about 45 seconds). An empty result means clean.

Routes by role:

- **Public:** `/`, `/features`, `/how-it-works`, `/events`, `/organizations`, `/vendors`, `/vendors/how-it-works`, `/vendors/join`, `/vendors/<slug>`, `/about`, `/faq`, `/privacy`, `/terms`, `/login`, `/register`, `/register?as=hire`, `/register?as=attend`
- **Super admin** (`superadmin@eventkarwalo.dev`): `/o/<org>/dashboard|events|members|roles|activity|settings|marketplace|platform` (with `?tab=` variants) and every event tab under `/o/<org>/events/<id>/`
- **Customer** (`asha@customers.dev`): `/home`, `/requests`, `/requests/new`, `/bookings`, `/messages`, `/vendors/saved`, `/notifications`, `/account`, `/me`
- **Vendor** (`lens@vendors.dev`): `/vendor`, `/vendor/leads|bookings|messages|reviews|profile|photos|packages|areas|earnings|availability|preview|notifications`

Last run (2026-10-19): all clean at 375 and 1280, except `/me` on a phone, fixed by moving its header onto the top bar.

**Contrast check:** run the same way in light and dark (toggle the `dark` class on `<html>`); it walks the text on each page and flags anything under 4.5:1 (3:1 for large text). Last run: clean in both modes on the public pages and the organizer pages after the colour fixes above.
