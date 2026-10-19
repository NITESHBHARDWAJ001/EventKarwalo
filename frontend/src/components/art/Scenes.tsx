import { useId } from 'react';
import { cn } from '@/lib/utils';

/*
 * Small illustrated scenes for the explainer pages: one picture per idea (a form, a QR pass, a timetable...).
 * Drawn on a 240x160 canvas with the --ek-* tokens, so they follow light, dark and the chosen palette.
 */

export type SceneName =
  | 'setup' | 'form' | 'data' | 'tasks' | 'schedule' | 'page' | 'qr' | 'offline' | 'certificate' | 'analytics' | 'roles' | 'clone'
  | 'post' | 'quotes' | 'chat' | 'pay' | 'done' | 'faq' | 'join' | 'leads';

const SURFACE = 'var(--ek-surface)';
const MUTED = 'var(--ek-surface-muted)';
const LINE = 'var(--ek-border)';
const INK = '#14122e';

function Person({ x, y, c, s = 1 }: { x: number; y: number; c: string; s?: number }) {
  return (<g transform={`translate(${x} ${y}) scale(${s})`}><circle cx="0" cy="-9" r="8" fill={c} /><path d="M-13 14v-7a13 13 0 0 1 26 0v7z" fill={c} opacity=".88" /></g>);
}

function Body({ name, g }: { name: SceneName; g: (k: 'a' | 'v' | 's' | 'm') => string }) {
  switch (name) {
    case 'setup': return (<>
      <rect x="84" y="16" width="72" height="30" rx="9" fill={g('a')} /><rect x="96" y="26" width="34" height="5" rx="2.5" fill="#fff" opacity=".9" /><rect x="96" y="35" width="22" height="4" rx="2" fill="#fff" opacity=".6" />
      <path d="M120 46v14M60 60h120M60 60v12M120 60v12M180 60v12" stroke={LINE} strokeWidth="2" fill="none" />
      {[[34, 'v'], [94, 'm'], [154, 's']].map(([x, k]) => (<g key={x as number}><rect x={x as number} y="72" width="52" height="24" rx="8" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x={(x as number) + 8} y="80" width="24" height="5" rx="2.5" fill={g(k as 'v')} /><rect x={(x as number) + 8} y="88" width="34" height="3" rx="1.5" fill={LINE} /></g>))}
      <path d="M60 96v12M180 96v12M60 108h-22M60 108h22" stroke={LINE} strokeWidth="2" fill="none" />
      {[16, 52, 160].map((x) => <rect key={x} x={x} y="108" width="40" height="18" rx="6" fill={MUTED} stroke={LINE} strokeWidth="2" />)}
      <circle cx="205" cy="30" r="8" fill="#ffb020" /></>);
    case 'form': return (<>
      <rect x="46" y="14" width="124" height="134" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="58" y="26" width="56" height="9" rx="4.5" fill={g('a')} />
      {[46, 74, 102].map((y, i) => (<g key={y}><rect x="58" y={y} width="42" height="4" rx="2" fill={LINE} /><rect x="58" y={y + 9} width="100" height="15" rx="5" fill={MUTED} />{i === 1 && <circle cx="146" cy={y + 16.500} r="6" fill={g('m')} />}</g>))}
      {[0, 1, 2].map((i) => <circle key={i} cx={96 + i * 14} cy="136" r="3.500" fill={i === 0 ? g('a') : LINE} />)}
      <path d="M170 82c16 0 14-14 28-14" stroke={g('v')} strokeWidth="2.500" fill="none" strokeLinecap="round" /><rect x="176" y="52" width="48" height="24" rx="9" fill={g('v')} /><text x="200" y="68" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">if yes</text></>);
    case 'data': return (<>
      <rect x="22" y="22" width="196" height="116" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><path d="M22 34a12 12 0 0 1 12-12h172a12 12 0 0 1 12 12v8H22z" fill={g('v')} />
      {[0, 1, 2, 3].map((r) => (<g key={r}><rect x="30" y={52 + r * 21} width="44" height="8" rx="4" fill={r % 2 ? LINE : MUTED} /><rect x="86" y={52 + r * 21} width="56" height="8" rx="4" fill={MUTED} /><rect x="154" y={50 + r * 21} width="52" height="12" rx="6" fill={['#14b88a', '#ffb020', '#ff4f8b', '#38bdf8'][r]} opacity=".85" /></g>))}
      <rect x="170" y="124" width="40" height="20" rx="8" fill={g('s')} /><text x="190" y="138" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">CSV</text></>);
    case 'tasks': return (<>
      <rect x="30" y="16" width="180" height="128" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" />
      {[0, 1, 2, 3].map((i) => (<g key={i}>
        <circle cx="52" cy={42 + i * 28} r="9" fill={i < 2 ? g('m') : 'none'} stroke={i < 2 ? 'none' : LINE} strokeWidth="2.500" />{i < 2 && <path d={`m47 ${42 + i * 28} 4 4 7-8`} stroke="#fff" strokeWidth="2.500" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
        <rect x="70" y={37 + i * 28} width={[84, 70, 92, 60][i]} height="6" rx="3" fill={i < 2 ? LINE : MUTED} /><rect x="70" y={47 + i * 28} width="40" height="4" rx="2" fill={LINE} />
        <circle cx="190" cy={42 + i * 28} r="8" fill={['#6c4bff', '#ff4f8b', '#ffb020', '#38bdf8'][i]} /></g>))}</>);
    case 'schedule': return (<>
      <rect x="18" y="16" width="204" height="128" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" />
      {[0, 1, 2].map((c) => <rect key={c} x={52 + c * 56} y="26" width="44" height="8" rx="4" fill={LINE} />)}
      {[0, 1, 2, 3].map((r) => <g key={r}><rect x="28" y={50 + r * 22} width="14" height="4" rx="2" fill={LINE} /><path d={`M48 ${54 + r * 22}h166`} stroke={LINE} strokeDasharray="3 4" /></g>)}
      <rect x="52" y="48" width="44" height="30" rx="7" fill={g('v')} /><rect x="108" y="70" width="44" height="40" rx="7" fill={g('m')} /><rect x="164" y="48" width="44" height="20" rx="7" fill={g('s')} />
      <rect x="104" y="92" width="52" height="34" rx="8" fill={g('a')} stroke="#ef4444" strokeWidth="2.500" /><path d="M196 104l14 24h-28z" fill="#ffb020" /><path d="M196 112v8M196 123v.5" stroke={INK} strokeWidth="2.500" strokeLinecap="round" /></>);
    case 'page': return (<>
      <rect x="20" y="16" width="200" height="128" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><path d="M20 28a12 12 0 0 1 12-12h176a12 12 0 0 1 12 12v8H20z" fill={MUTED} />
      {['#ff5f57', '#febc2e', '#28c840'].map((c, i) => <circle key={c} cx={34 + i * 12} cy="26" r="3.500" fill={c} />)}
      <rect x="32" y="46" width="176" height="46" rx="10" fill={g('v')} /><rect x="44" y="58" width="80" height="8" rx="4" fill="#fff" /><rect x="44" y="72" width="54" height="5" rx="2.500" fill="#fff" opacity=".7" /><rect x="154" y="62" width="42" height="16" rx="8" fill={g('a')} />
      {[0, 1, 2].map((i) => <rect key={i} x={32 + i * 60} y="102" width="52" height="28" rx="8" fill={MUTED} stroke={LINE} />)}</>);
    case 'qr': return (<>
      <rect x="26" y="20" width="96" height="122" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><path d="M26 32a12 12 0 0 1 12-12h72a12 12 0 0 1 12 12v8H26z" fill={g('a')} />
      <g transform="translate(46 52)" shapeRendering="crispEdges">{Array.from({ length: 64 }, (_, i) => { const x = i % 8, y = Math.floor(i / 8); const c = (x < 3 && y < 3) || (x > 4 && y < 3) || (x < 3 && y > 4); return (c || (x * 5 + y * 11 + x * y) % 3 === 0) ? <rect key={i} x={x * 7} y={y * 7} width="7" height="7" fill={INK} /> : null; })}</g>
      <rect x="46" y="116" width="56" height="5" rx="2.500" fill={LINE} />
      <rect x="140" y="26" width="64" height="112" rx="13" fill={INK} /><rect x="146" y="38" width="52" height="88" rx="8" fill={g('m')} /><circle cx="172" cy="82" r="14" fill="#fff" /><path d="m165 82 5 5 9-10" stroke="#14b88a" strokeWidth="3.500" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="116" y="78" width="38" height="3" rx="1.500" fill="#ffb020" /></>);
    case 'offline': return (<>
      <rect x="86" y="12" width="68" height="136" rx="14" fill={INK} /><rect x="92" y="24" width="56" height="112" rx="9" fill={SURFACE} />
      {[0, 1, 2, 3].map((i) => <g key={i}><circle cx="104" cy={42 + i * 22} r="6" fill={['#14b88a', '#14b88a', '#ffb020', '#ffb020'][i]} /><rect x="116" y={38 + i * 22} width="26" height="5" rx="2.500" fill={MUTED} /><rect x="116" y={46 + i * 22} width="16" height="3" rx="1.500" fill={LINE} /></g>)}
      <g transform="translate(176 34)"><path d="M-22 6a31 31 0 0 1 44 0M-14 14a19 19 0 0 1 28 0" stroke="#ffb020" strokeWidth="4" fill="none" strokeLinecap="round" /><circle cx="0" cy="24" r="3.500" fill="#ffb020" /><path d="m-26 -4 52 36" stroke="#ef4444" strokeWidth="4" strokeLinecap="round" /></g>
      <g transform="translate(184 114)"><circle r="20" fill={g('v')} /><path d="M-9 -3a10 10 0 0 1 17-5M9 3a10 10 0 0 1-17 5" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M9 -11v5h-5M-9 11v-5h5" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
      <rect x="40" y="62" width="36" height="22" rx="11" fill={g('a')} /><text x="58" y="77" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">3</text><text x="58" y="100" textAnchor="middle" fontSize="8" fill="var(--ek-text-muted)" fontFamily="Inter, sans-serif">queued</text></>);
    case 'certificate': return (<>
      <rect x="22" y="22" width="156" height="108" rx="10" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="30" y="30" width="140" height="92" rx="6" fill="none" stroke={g('s')} strokeWidth="2" strokeDasharray="5 4" />
      <rect x="62" y="42" width="76" height="9" rx="4.500" fill={g('a')} /><rect x="52" y="62" width="96" height="6" rx="3" fill={MUTED} /><rect x="72" y="76" width="56" height="4" rx="2" fill={LINE} /><rect x="46" y="98" width="46" height="4" rx="2" fill={LINE} />
      <g transform="translate(146 106)"><path d="M-10 12l-6 22 16-8 16 8-6-22z" fill="#ff4f8b" /><circle r="19" fill={g('s')} /><path d="m0 -9 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#fff" /></g>
      <circle cx="206" cy="44" r="17" fill={g('m')} /><path d="m198 44 6 6 10-12" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>);
    case 'analytics': return (<>
      <rect x="20" y="16" width="200" height="128" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={36 + i * 24} y={116 - [30, 52, 40, 72, 60][i]} width="16" height={[30, 52, 40, 72, 60][i]} rx="5" fill={g(i % 2 ? 'v' : 'a')} />)}
      <path d="M40 90C66 70 84 80 108 58S150 50 160 38" stroke="#14b88a" strokeWidth="3.500" fill="none" strokeLinecap="round" />{[[40, 90], [108, 58], [160, 38]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4.500" fill={SURFACE} stroke="#14b88a" strokeWidth="3" />)}
      <g transform="translate(190 80)"><circle r="20" fill="none" stroke={MUTED} strokeWidth="9" /><circle r="20" fill="none" stroke={g('s')} strokeWidth="9" strokeDasharray="78 126" transform="rotate(-90)" strokeLinecap="round" /></g><rect x="172" y="112" width="36" height="5" rx="2.500" fill={LINE} /></>);
    case 'roles': return (<>
      <path d="M120 30l32 11v24c0 20-13 31-32 40-19-9-32-20-32-40V41z" fill={g('v')} /><path d="m106 72 10 10 20-22" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Person x={40} y={118} c="#ff4f8b" s={1.1} /><Person x={200} y={118} c="#ffb020" s={1.1} /><Person x={120} y={140} c="#14b88a" s={0.9} />
      <path d="M52 98 90 76M188 98 150 76" stroke={LINE} strokeWidth="2.500" strokeDasharray="4 4" /><circle cx="56" cy="70" r="12" fill={g('s')} /><circle cx="184" cy="62" r="12" fill={g('m')} />
      <path d="M52 70h8M56 66v8" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /><path d="M179 62l4 4 7-8" stroke="#fff" strokeWidth="2.500" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>);
    case 'clone': return (<>
      <rect x="40" y="26" width="92" height="104" rx="12" fill={MUTED} stroke={LINE} strokeWidth="2" transform="rotate(-6 86 78)" />
      <rect x="92" y="34" width="100" height="112" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="104" y="48" width="56" height="9" rx="4.500" fill={g('a')} />{[70, 90, 110].map((y) => <rect key={y} x="104" y={y} width="76" height="10" rx="5" fill={MUTED} />)}
      <circle cx="84" cy="58" r="20" fill={g('v')} /><rect x="76" y="50" width="12" height="14" rx="3" fill="none" stroke="#fff" strokeWidth="2.500" /><rect x="80" y="54" width="12" height="14" rx="3" fill={g('v')} stroke="#fff" strokeWidth="2.500" />
      <path d="m196 30 3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#ffb020" /></>);
    case 'post': return (<>
      <rect x="48" y="14" width="144" height="134" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="90" y="8" width="60" height="16" rx="7" fill={g('a')} />
      <rect x="62" y="38" width="100" height="9" rx="4.500" fill={g('v')} /><rect x="62" y="54" width="116" height="5" rx="2.500" fill={LINE} /><rect x="62" y="64" width="90" height="5" rx="2.500" fill={LINE} />
      {[['Pune', 62], ['₹30k', 104], ['Nov 28', 148]].map(([t, x]) => (<g key={t as string}><rect x={x as number} y="82" width={t === 'Nov 28' ? 34 : 36} height="18" rx="9" fill={MUTED} stroke={LINE} /><text x={(x as number) + 18} y="94" textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--ek-text)" fontFamily="Inter, sans-serif">{t as string}</text></g>))}
      <rect x="62" y="112" width="116" height="24" rx="12" fill={g('a')} /><text x="120" y="128" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">Post request</text></>);
    case 'quotes': return (<>
      {[['₹32k', 'Night Owl', 22, 0.6], ['₹24k', 'Groove DJs', 56, 1], ['₹29k', 'Beat Box', 94, 0.6]].map(([p, n, y, o]) => (<g key={n as string} opacity={o as number === 1 ? 1 : 0.9}>
        <rect x="26" y={y as number} width="188" height="30" rx="10" fill={SURFACE} stroke={o === 1 ? '#14b88a' : LINE} strokeWidth={o === 1 ? 3 : 2} /><circle cx="46" cy={(y as number) + 15} r="9" fill={['#6c4bff', '#ff4f8b', '#ffb020'][['Night Owl', 'Groove DJs', 'Beat Box'].indexOf(n as string)]} />
        <rect x="62" y={(y as number) + 8} width="58" height="5" rx="2.500" fill={MUTED} /><rect x="62" y={(y as number) + 17} width="40" height="4" rx="2" fill={LINE} /><text x="198" y={(y as number) + 20} textAnchor="end" fontSize="14" fontWeight="800" fill={o === 1 ? '#14b88a' : 'var(--ek-text)'} fontFamily="Sora, sans-serif">{p as string}</text></g>))}
      <rect x="160" y="42" width="52" height="16" rx="8" fill="#14b88a" /><text x="186" y="54" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff" fontFamily="Sora, sans-serif">Lowest</text>
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`m${62 + i * 11} 142 2.500 5 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z`} fill="#ffb020" />)}</>);
    case 'chat': return (<>
      <path d="M26 24h104a12 12 0 0 1 12 12v30a12 12 0 0 1-12 12H66l-20 16V78H38a12 12 0 0 1-12-12V36a12 12 0 0 1 12-12z" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="40" y="40" width="68" height="6" rx="3" fill={MUTED} /><rect x="40" y="54" width="44" height="6" rx="3" fill={LINE} />
      <path d="M110 84h96a12 12 0 0 1 12 12v24a12 12 0 0 1-12 12h-10v14l-18-14h-68a12 12 0 0 1-12-12V96a12 12 0 0 1 12-12z" fill={g('a')} /><rect x="124" y="98" width="70" height="6" rx="3" fill="#fff" opacity=".9" /><rect x="124" y="110" width="46" height="6" rx="3" fill="#fff" opacity=".6" />
      <circle cx="200" cy="32" r="17" fill={g('m')} /><rect x="192" y="32" width="16" height="12" rx="3" fill="#fff" /><path d="M195 32v-4a5 5 0 0 1 10 0v4" stroke="#fff" strokeWidth="3" fill="none" /></>);
    case 'pay': return (<>
      <path d="M120 14l50 18v36c0 30-20 48-50 62-30-14-50-32-50-62V32z" fill={g('v')} /><circle cx="120" cy="70" r="26" fill="#ffb020" /><circle cx="120" cy="70" r="20" fill="none" stroke="#fff" strokeWidth="2.500" opacity=".7" /><text x="120" y="80" textAnchor="middle" fontSize="26" fontWeight="800" fill="#fff" fontFamily="Sora, sans-serif">₹</text>
      <g transform="translate(176 118)"><rect x="-16" y="-4" width="32" height="26" rx="6" fill={g('m')} /><path d="M-8 -4v-6a8 8 0 0 1 16 0v6" stroke={g('m')} strokeWidth="4" fill="none" /><circle cy="9" r="3.500" fill="#fff" /></g>
      <path d="M34 120h38" stroke={LINE} strokeWidth="3" strokeDasharray="5 5" strokeLinecap="round" /><rect x="22" y="108" width="24" height="24" rx="7" fill={SURFACE} stroke={LINE} strokeWidth="2" /></>);
    case 'done': return (<>
      <circle cx="120" cy="70" r="46" fill={g('m')} /><path d="m98 70 15 15 30-34" stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`m${76 + i * 20} 138 3.500 7 7.500 1-5.500 5.300 1.300 7.500-6.800-3.600-6.800 3.600 1.300-7.500-5.500-5.300 7.500-1z`} fill="#ffb020" />)}
      <circle cx="44" cy="40" r="6" fill="#ff4f8b" /><circle cx="204" cy="52" r="5" fill="#6c4bff" /><rect x="190" y="104" width="14" height="6" rx="3" fill="#38bdf8" transform="rotate(30 197 107)" /><rect x="30" y="96" width="14" height="6" rx="3" fill="#ffb020" transform="rotate(-25 37 99)" /></>);
    case 'faq': return (<>
      <path d="M40 26h112a14 14 0 0 1 14 14v38a14 14 0 0 1-14 14H80l-24 18V92H40a14 14 0 0 1-14-14V40a14 14 0 0 1 14-14z" fill={g('v')} /><text x="96" y="76" textAnchor="middle" fontSize="48" fontWeight="800" fill="#fff" fontFamily="Sora, sans-serif">?</text>
      <path d="M164 90h46a12 12 0 0 1 12 12v22a12 12 0 0 1-12 12h-8v14l-16-14h-22a12 12 0 0 1-12-12v-22a12 12 0 0 1 12-12z" fill={SURFACE} stroke={LINE} strokeWidth="2" /><path d="m178 112 7 7 14-16" stroke="#14b88a" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="198" cy="34" r="12" fill="#ffb020" /><path d="M198 26v-3M198 45v3M189 34h-3M210 34h3" stroke="#ffb020" strokeWidth="3" strokeLinecap="round" /></>);
    case 'join': return (<>
      <rect x="36" y="22" width="108" height="118" rx="12" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x="36" y="22" width="108" height="46" rx="12" fill={g('s')} /><circle cx="64" cy="68" r="18" fill={SURFACE} stroke={LINE} strokeWidth="3" /><circle cx="64" cy="64" r="6" fill="#6c4bff" /><path d="M52 80a12 12 0 0 1 24 0z" fill="#6c4bff" />
      <rect x="52" y="94" width="74" height="7" rx="3.500" fill={MUTED} />{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`m${54 + i * 13} 112 2.800 5.500 6 .9-4.400 4.200 1 6-5.400-2.800-5.400 2.800 1-6-4.400-4.200 6-.9z`} fill="#ffb020" />)}
      <g transform="translate(180 60)"><rect x="-26" y="-22" width="52" height="44" rx="12" fill={g('a')} /><path d="M-10 0h20M0 -10v20" stroke="#fff" strokeWidth="5" strokeLinecap="round" /></g><circle cx="196" cy="118" r="10" fill="#14b88a" /><path d="m191 118 4 4 7-8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>);
    case 'leads': return (<>
      <path d="M120 14c18 0 32 14 32 32 0 24-32 52-32 52S88 70 88 46c0-18 14-32 32-32z" fill={g('a')} /><circle cx="120" cy="46" r="12" fill="#fff" />
      {[[40, 116, 'v'], [120, 128, 'm'], [200, 116, 's']].map(([x, y, k]) => (<g key={x as number}><rect x={(x as number) - 30} y={(y as number) - 16} width="60" height="30" rx="9" fill={SURFACE} stroke={LINE} strokeWidth="2" /><rect x={(x as number) - 20} y={(y as number) - 8} width="30" height="5" rx="2.500" fill={g(k as 'v')} /><rect x={(x as number) - 20} y={(y as number) + 1} width="40" height="4" rx="2" fill={LINE} /></g>))}
      <path d="M120 100v14M120 112 52 104M120 112l66-8" stroke={LINE} strokeWidth="2" strokeDasharray="3 4" fill="none" /></>);
    default: return null;
  }
}

/** One scene on a soft tinted tile. Decorative: the text next to it says the same thing. */
export function SceneArt({ name, className, tint = 'a' }: { name: SceneName; className?: string; tint?: 'a' | 'v' | 's' | 'm' }) {
  const id = useId();
  const g = (k: 'a' | 'v' | 's' | 'm') => `url(#${id}${k})`;
  const stops: Record<'a' | 'v' | 's' | 'm', [string, string]> = { a: ['#ff7a45', '#ff4f8b'], v: ['#6c4bff', '#38bdf8'], s: ['#ffb020', '#ff7a45'], m: ['#14b88a', '#38bdf8'] };
  return (
    <svg viewBox="0 0 240 160" className={cn('h-auto w-full', className)} aria-hidden>
      <defs>
        {(Object.keys(stops) as ('a' | 'v' | 's' | 'm')[]).map((k) => <linearGradient key={k} id={`${id}${k}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={stops[k][0]} /><stop offset="1" stopColor={stops[k][1]} /></linearGradient>)}
        <linearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={stops[tint][0]} stopOpacity=".16" /><stop offset="1" stopColor={stops[tint][1]} stopOpacity=".07" /></linearGradient>
      </defs>
      <rect width="240" height="160" rx="20" fill={`url(#${id}bg)`} />
      <circle cx="214" cy="22" r="26" fill={g(tint)} opacity=".12" /><circle cx="20" cy="146" r="22" fill={g(tint)} opacity=".1" />
      <Body name={name} g={g} />
    </svg>
  );
}
