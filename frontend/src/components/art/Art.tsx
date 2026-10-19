import { useId } from 'react';
import { cn } from '@/lib/utils';

/*
 * Hand-drawn SVG art for Event Karwalo: a hero scene, category glyphs, empty-state scenes and small decorations.
 * Everything draws with the palette tokens (--ek-*), so it follows the theme and needs no image files.
 */

// ------------------------------------------------------------------ category glyphs

const WHITE = '#fff';
const SOFT = 'rgb(255 255 255 / 0.55)';

/** One white duotone glyph per service category, drawn on a 32x32 grid. */
const GLYPHS: Record<string, React.ReactNode> = {
  photography: (<><path d="M11 8.5 12.6 6h6.8L21 8.5z" fill={SOFT} /><rect x="3.5" y="8.5" width="25" height="17" rx="4" fill={WHITE} /><circle cx="16" cy="17" r="5.6" fill="none" stroke={SOFT} strokeWidth="2" /><circle cx="16" cy="17" r="2.4" fill={SOFT} /><circle cx="24.5" cy="12.5" r="1.2" fill={SOFT} /></>),
  videography: (<><rect x="3" y="9" width="18" height="14" rx="3.5" fill={WHITE} /><path d="m22.5 14.3 6-3.6v10.6l-6-3.6z" fill={SOFT} /><circle cx="8" cy="13" r="1.4" fill={SOFT} /></>),
  catering: (<><path d="M4.5 21a11.5 11.5 0 0 1 23 0z" fill={WHITE} /><rect x="2.5" y="21" width="27" height="3.2" rx="1.6" fill={SOFT} /><circle cx="16" cy="8" r="2" fill={SOFT} /><path d="M10 16a6.5 6.5 0 0 1 4-4" fill="none" stroke={SOFT} strokeWidth="1.8" strokeLinecap="round" /></>),
  dj: (<><path d="M6 19v-3a10 10 0 0 1 20 0v3" fill="none" stroke={WHITE} strokeWidth="2.6" strokeLinecap="round" /><rect x="3.5" y="17.5" width="6.5" height="10" rx="3" fill={WHITE} /><rect x="22" y="17.5" width="6.5" height="10" rx="3" fill={WHITE} /><rect x="5.5" y="20" width="2.5" height="5" rx="1.2" fill={SOFT} /><rect x="24" y="20" width="2.5" height="5" rx="1.2" fill={SOFT} /></>),
  decor: (<>{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="16" cy="9.5" rx="4" ry="6" fill={a % 144 === 0 ? WHITE : SOFT} transform={`rotate(${a} 16 15)`} />)}<circle cx="16" cy="15" r="3.4" fill={WHITE} /><path d="M16 21v8M16 26c2-.2 4-1.2 5-3.5" fill="none" stroke={SOFT} strokeWidth="2" strokeLinecap="round" /></>),
  venue: (<><path d="M3 12 16 4l13 8z" fill={SOFT} /><rect x="5.5" y="12.5" width="21" height="14" rx="1.5" fill={WHITE} /><path d="M12.5 26.5v-6a3.5 3.5 0 0 1 7 0v6z" fill={SOFT} /><rect x="3" y="26.5" width="26" height="2.5" rx="1.2" fill={WHITE} /></>),
  makeup: (<><rect x="12" y="15" width="8" height="12" rx="2" fill={WHITE} /><path d="M13 15v-4.5l3-5.5 3 5.5V15z" fill={SOFT} /><rect x="12" y="19" width="8" height="2" fill={SOFT} /><path d="m25.5 5 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill={WHITE} /><path d="m6 8 .6 1.4 1.4.6-1.4.6L6 12l-.6-1.4L4 10l1.4-.6z" fill={SOFT} /></>),
  anchor: (<><rect x="11.5" y="3.5" width="9" height="15" rx="4.5" fill={WHITE} /><path d="M7.5 14a8.5 8.5 0 0 0 17 0" fill="none" stroke={WHITE} strokeWidth="2.4" strokeLinecap="round" /><path d="M16 22.5v4M11 28h10" stroke={SOFT} strokeWidth="2.4" strokeLinecap="round" /><path d="M13 8h6M13 11h6" stroke={SOFT} strokeWidth="1.6" strokeLinecap="round" /></>),
  'sound-light': (<><rect x="6.5" y="3" width="19" height="26" rx="4.5" fill={WHITE} /><circle cx="16" cy="19.5" r="6" fill={SOFT} /><circle cx="16" cy="19.5" r="2.4" fill={WHITE} /><circle cx="16" cy="9" r="2.4" fill={SOFT} /></>),
  tent: (<><path d="M2.5 27 16 6l13.5 21z" fill={WHITE} /><path d="M16 27 11.5 27 16 15l4.5 12z" fill={SOFT} /><path d="M16 6V2.5M16 2.5l5 1.6-5 1.6" fill="none" stroke={SOFT} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></>),
  security: (<><path d="M16 3 27 7v8c0 7-4.8 11.2-11 14C9.800 26.200 5 22 5 15V7z" fill={WHITE} /><path d="m11 15.500 3.600 3.600L21.500 12" fill="none" stroke={SOFT} strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" /></>),
  transport: (<><rect x="3.5" y="6" width="25" height="18" rx="4.5" fill={WHITE} /><rect x="7" y="9.500" width="18" height="6" rx="1.500" fill={SOFT} /><circle cx="10" cy="20" r="1.500" fill={SOFT} /><circle cx="22" cy="20" r="1.500" fill={SOFT} /><rect x="7" y="24" width="4" height="4" rx="1.500" fill={SOFT} /><rect x="21" y="24" width="4" height="4" rx="1.500" fill={SOFT} /></>),
  printing: (<><path d="M11 4 4.500 9.500l3.500 4 3-2V28h10V11.500l3 2 3.500-4L21 4c-1 3.500-9 3.500-10 0z" fill={WHITE} /><path d="M12.500 17h7M12.500 21h7" stroke={SOFT} strokeWidth="2" strokeLinecap="round" /></>),
  entertainment: (<><path d="M3.500 28.500 9 10.500l12.500 12z" fill={WHITE} /><path d="m9 10.500-1.500 5 8.500 8.500 5.500-2z" fill={SOFT} /><circle cx="19" cy="7" r="1.800" fill={WHITE} /><circle cx="26" cy="12" r="1.500" fill={SOFT} /><circle cx="25" cy="21" r="1.800" fill={WHITE} /><path d="m14 5 1.200 2.500M23 4l-1 3" stroke={SOFT} strokeWidth="1.800" strokeLinecap="round" /></>),
};
const FALLBACK = (<><path d="m16 3 3.600 8.400L28 15l-8.400 3.600L16 27l-3.600-8.400L4 15l8.400-3.600z" fill={WHITE} /><circle cx="16" cy="15" r="2.600" fill={SOFT} /></>);

const TILE: Record<string, [string, string]> = {
  photography: ['#ff7a45', '#ff4f8b'], videography: ['#6c4bff', '#38bdf8'], catering: ['#ffb020', '#ff7a45'], dj: ['#6c4bff', '#ff4f8b'],
  decor: ['#ff4f8b', '#ffb020'], venue: ['#14b88a', '#38bdf8'], makeup: ['#ff4f8b', '#9b7bff'], anchor: ['#38bdf8', '#6c4bff'],
  'sound-light': ['#1f1b4d', '#6c4bff'], tent: ['#ffb020', '#14b88a'], security: ['#14122e', '#38bdf8'], transport: ['#14b88a', '#6c4bff'],
  printing: ['#ff7a45', '#ffb020'], entertainment: ['#ff4f8b', '#ff7a45'],
};

/** A rounded gradient tile with the category's glyph. `slug` is the category slug; unknown ones get a sparkle. */
export function CategoryGlyph({ slug, className }: { slug?: string | null; className?: string }) {
  const id = useId();
  const [a, b] = TILE[slug ?? ''] ?? ['#ff7a45', '#6c4bff'];
  return (
    <svg viewBox="0 0 32 32" className={cn('size-10 shrink-0', className)} aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <g transform="translate(4 4) scale(0.75)">{GLYPHS[slug ?? ''] ?? FALLBACK}</g>
    </svg>
  );
}

// ------------------------------------------------------------------ decoration

const CONFETTI: { x: number; y: number; r: number; k: 'c' | 'r' | 't'; c: string }[] = [
  { x: 40, y: 60, r: 20, k: 'r', c: '#ffb020' }, { x: 120, y: 30, r: 0, k: 'c', c: '#ff4f8b' }, { x: 210, y: 80, r: 40, k: 't', c: '#38bdf8' },
  { x: 300, y: 24, r: 15, k: 'r', c: '#14b88a' }, { x: 380, y: 70, r: 0, k: 'c', c: '#ffb020' }, { x: 460, y: 36, r: 60, k: 't', c: '#ff7a45' },
  { x: 500, y: 120, r: 30, k: 'r', c: '#9b7bff' }, { x: 20, y: 150, r: 0, k: 'c', c: '#38bdf8' }, { x: 70, y: 230, r: 50, k: 't', c: '#ff4f8b' },
  { x: 480, y: 220, r: 10, k: 'r', c: '#ffb020' }, { x: 430, y: 300, r: 0, k: 'c', c: '#14b88a' }, { x: 36, y: 320, r: 35, k: 'r', c: '#ff7a45' },
];

export function Confetti({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 360" className={cn('pointer-events-none', className)} aria-hidden>
      {CONFETTI.map((p, i) => p.k === 'c' ? <circle key={i} cx={p.x} cy={p.y} r="5" fill={p.c} /> : p.k === 'r'
        ? <rect key={i} x={p.x} y={p.y} width="14" height="6" rx="2" fill={p.c} transform={`rotate(${p.r} ${p.x} ${p.y})`} />
        : <path key={i} d={`M${p.x} ${p.y}l9 15h-18z`} fill={p.c} transform={`rotate(${p.r} ${p.x} ${p.y})`} />)}
    </svg>
  );
}

/** A soft wavy edge to sit between two sections. `fill` is any CSS colour. */
export function WaveDivider({ fill = 'var(--ek-background)', flip, className }: { fill?: string; flip?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className={cn('block h-10 w-full sm:h-16', flip && 'rotate-180', className)} aria-hidden>
      <path d="M0 40c120 40 240 40 360 16S600 0 720 8s240 56 360 56 240-24 360-48V80H0z" fill={fill} />
    </svg>
  );
}

// ------------------------------------------------------------------ hero scene

/** The landing hero: a stage with three beams of light, a crowd with raised hands, confetti and a floating ticket. */
export function HeroScene({ className }: { className?: string }) {
  const id = useId();
  const crowd = Array.from({ length: 17 }, (_, i) => ({ x: 28 + i * 29 + (i % 2) * 6, y: 352 + ((i * 7) % 5) * 7, s: 0.85 + ((i * 3) % 4) * 0.1, up: i % 3 === 0 }));
  return (
    <svg viewBox="0 0 520 440" className={cn('w-full', className)} role="img" aria-label="A stage with spotlights and a cheering crowd">
      <defs>
        <radialGradient id={`${id}g`} cx="50%" cy="38%" r="60%"><stop offset="0" stopColor="#ff7a45" stopOpacity=".55" /><stop offset=".55" stopColor="#6c4bff" stopOpacity=".32" /><stop offset="1" stopColor="#6c4bff" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ff7a45" /><stop offset=".5" stopColor="#ff4f8b" /><stop offset="1" stopColor="#9b7bff" /></linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb020" /><stop offset="1" stopColor="#ff4f8b" /></linearGradient>
      </defs>
      <circle cx="260" cy="190" r="200" fill={`url(#${id}g)`} />
      {/* beams */}
      <g style={{ mixBlendMode: 'screen' }}>
        <path d="M130 70 40 330h150z" fill={`url(#${id}b)`} opacity=".5" />
        <path d="M260 60 190 330h140z" fill={`url(#${id}b)`} opacity=".7" />
        <path d="M390 70l90 260H330z" fill={`url(#${id}b)`} opacity=".5" />
      </g>
      {/* truss and lights */}
      <rect x="70" y="52" width="380" height="9" rx="4.500" fill="#2b2663" />
      {[130, 260, 390].map((x, i) => (<g key={x}><rect x={x - 11} y="58" width="22" height="16" rx="4" fill="#3a3380" /><circle cx={x} cy="80" r="9" fill={['#ffb020', '#ff4f8b', '#38bdf8'][i]} /><circle cx={x} cy="80" r="17" fill={['#ffb020', '#ff4f8b', '#38bdf8'][i]} opacity=".25" /></g>))}
      {/* stage */}
      <path d="M52 330h416l22 26H30z" fill="#241f5a" />
      <path d="M52 330h416" stroke={`url(#${id}s)`} strokeWidth="4" strokeLinecap="round" />
      <rect x="30" y="356" width="460" height="10" rx="3" fill="#1a1646" />
      {/* performer */}
      <g transform="translate(260 262)">
        <circle cx="0" cy="-10" r="13" fill="#ffd9b8" /><path d="M-13 -12c2-12 24-12 26 0-8-5-18-5-26 0z" fill="#14122e" />
        <path d="M-17 68v-52c0-9 8-16 17-16s17 7 17 16v52z" fill={`url(#${id}t)`} />
        <path d="M17 14l22-24" stroke="#ffd9b8" strokeWidth="7" strokeLinecap="round" />
        <rect x="35" y="-24" width="7" height="16" rx="3.500" fill="#fff" transform="rotate(25 38 -16)" />
        <path d="M-17 18-34-6" stroke="#ffd9b8" strokeWidth="7" strokeLinecap="round" />
      </g>
      {/* crowd */}
      {crowd.map((p, i) => (
        <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`} opacity={0.95}>
          <circle cx="0" cy="0" r="10" fill={['#3b3382', '#4a3fa0', '#2d2766'][i % 3]} />
          <path d="M-12 40v-18c0-7 5-12 12-12s12 5 12 12v18z" fill={['#3b3382', '#4a3fa0', '#2d2766'][i % 3]} />
          {p.up && <path d="M10 18 22-8" stroke={['#3b3382', '#4a3fa0', '#2d2766'][i % 3]} strokeWidth="5" strokeLinecap="round" />}
        </g>
      ))}
      {/* confetti */}
      <g transform="translate(0 20)" opacity=".95">{CONFETTI.map((p, i) => p.k === 'c' ? <circle key={i} cx={p.x} cy={p.y} r="4.500" fill={p.c} /> : p.k === 'r' ? <rect key={i} x={p.x} y={p.y} width="13" height="5.500" rx="2" fill={p.c} transform={`rotate(${p.r} ${p.x} ${p.y})`} /> : <path key={i} d={`M${p.x} ${p.y}l8 14h-16z`} fill={p.c} transform={`rotate(${p.r} ${p.x} ${p.y})`} />)}</g>
    </svg>
  );
}

// ------------------------------------------------------------------ empty-state scenes

export type SceneKind = 'generic' | 'requests' | 'bookings' | 'messages' | 'saved' | 'search' | 'people' | 'money';

/** Small friendly scenes for "nothing here yet", all in the brand palette. */
export function Scene({ kind = 'generic', className }: { kind?: SceneKind; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 160 120" className={cn('h-28 w-auto', className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff7a45" /><stop offset="1" stopColor="#ff4f8b" /></linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6c4bff" /><stop offset="1" stopColor="#38bdf8" /></linearGradient>
      </defs>
      <ellipse cx="80" cy="108" rx="52" ry="6" fill="var(--ek-surface-muted)" />
      <circle cx="132" cy="22" r="5" fill="#ffb020" /><circle cx="22" cy="40" r="3.500" fill="#38bdf8" /><rect x="18" y="82" width="9" height="4" rx="2" fill="#14b88a" transform="rotate(-25 22 84)" />
      {kind === 'requests' && (<><rect x="38" y="14" width="84" height="88" rx="10" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" /><rect x="64" y="8" width="32" height="14" rx="5" fill={`url(#${id}a)`} />{[36, 54, 72].map((y, i) => (<g key={y}><circle cx="54" cy={y + 4} r="5" fill={i === 0 ? '#14b88a' : 'var(--ek-surface-muted)'} /><rect x="66" y={y} width={i === 1 ? 38 : 46} height="6" rx="3" fill="var(--ek-surface-muted)" /><rect x="66" y={y + 9} width="26" height="4" rx="2" fill="var(--ek-border)" /></g>))}<rect x="46" y="88" width="68" height="8" rx="4" fill={`url(#${id}v)`} opacity=".25" /></>)}
      {kind === 'bookings' && (<><rect x="30" y="22" width="100" height="78" rx="12" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" /><path d="M30 44h100v-10a12 12 0 0 0-12-12H42a12 12 0 0 0-12 12z" fill={`url(#${id}v)`} /><rect x="48" y="14" width="6" height="16" rx="3" fill="#14122e" /><rect x="106" y="14" width="6" height="16" rx="3" fill="#14122e" />{Array.from({ length: 12 }, (_, i) => <rect key={i} x={42 + (i % 4) * 22} y={54 + Math.floor(i / 4) * 14} width="14" height="9" rx="3" fill={i === 5 ? 'url(#' + id + 'a)' : 'var(--ek-surface-muted)'} />)}</>)}
      {kind === 'messages' && (<><path d="M26 28h70a10 10 0 0 1 10 10v26a10 10 0 0 1-10 10H60l-16 14V74H26a10 10 0 0 1-10-10V38a10 10 0 0 1 10-10z" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" /><rect x="28" y="42" width="52" height="6" rx="3" fill="var(--ek-surface-muted)" /><rect x="28" y="54" width="34" height="6" rx="3" fill="var(--ek-border)" /><path d="M72 58h56a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-8v12l-14-12H72a10 10 0 0 1-10-10V68a10 10 0 0 1 10-10z" fill={`url(#${id}a)`} /><circle cx="84" cy="78" r="3" fill="#fff" /><circle cx="96" cy="78" r="3" fill="#fff" /><circle cx="108" cy="78" r="3" fill="#fff" /></>)}
      {kind === 'saved' && (<><path d="M80 98C40 72 28 54 28 40c0-11 8-19 19-19 14 0 23 12 33 22 10-10 19-22 33-22 11 0 19 8 19 19 0 14-12 32-52 58z" fill={`url(#${id}a)`} /><path d="m118 20 2.500 6 6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500z" fill="#ffb020" /></>)}
      {kind === 'search' && (<><circle cx="72" cy="52" r="30" fill="var(--ek-surface)" stroke={`url(#${id}v)`} strokeWidth="8" /><path d="m94 74 24 24" stroke={`url(#${id}a)`} strokeWidth="10" strokeLinecap="round" /><path d="M58 46c2-6 8-9 14-8" stroke="var(--ek-border)" strokeWidth="4" strokeLinecap="round" fill="none" /></>)}
      {kind === 'people' && (<>{[[56, '#6c4bff'], [104, '#ff4f8b'], [80, '#ff7a45']].map(([x, c], i) => (<g key={i} transform={`translate(${x} ${i === 2 ? 40 : 52})`}><circle cx="0" cy="0" r="13" fill={c as string} /><path d="M-21 46v-10a21 21 0 0 1 42 0v10z" fill={c as string} opacity=".85" /></g>))}</>)}
      {kind === 'money' && (<><rect x="26" y="34" width="108" height="62" rx="10" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" /><circle cx="80" cy="65" r="20" fill={`url(#${id}a)`} /><text x="80" y="73" textAnchor="middle" fontSize="22" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">₹</text><rect x="34" y="42" width="16" height="5" rx="2.500" fill="var(--ek-border)" /><rect x="110" y="84" width="16" height="5" rx="2.500" fill="var(--ek-border)" /></>)}
      {kind === 'generic' && (<><rect x="38" y="30" width="84" height="64" rx="10" fill="var(--ek-surface)" stroke="var(--ek-border)" strokeWidth="2" /><path d="M38 48h84" stroke="var(--ek-border)" strokeWidth="2" /><rect x="52" y="20" width="7" height="18" rx="3.500" fill={`url(#${id}a)`} /><rect x="101" y="20" width="7" height="18" rx="3.500" fill={`url(#${id}a)`} /><path d="M80 60v22M69 71h22" stroke={`url(#${id}v)`} strokeWidth="4" strokeLinecap="round" /></>)}
    </svg>
  );
}

/** A ring of small dots, used as a quiet background pattern. */
export function DotRing({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" className={className} aria-hidden>
      {[60, 100, 140, 180].map((r) => <circle key={r} cx="200" cy="200" r={r} stroke="currentColor" strokeWidth="2" strokeDasharray="4 10" />)}
      <circle cx="200" cy="200" r="22" fill="var(--ek-primary)" />
    </svg>
  );
}
