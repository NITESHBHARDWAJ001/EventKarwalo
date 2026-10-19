import type { ReactNode } from 'react';

/**
 * A small, safe formatter for organizer text. It never produces HTML: it builds React elements from a fixed set of
 * patterns, so nothing the organizer types can add a script, an image or a style.
 *
 *   ## Heading        - bullet        1. numbered        > quote        blank line = new paragraph
 *   **bold**   *italic*   [link text](https://example.com)   (only https links become links)
 */
const INLINE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https:\/\/[^\s)]+\))/g;

function inline(text: string, keyBase: string): ReactNode[] {
  return text.split(INLINE).filter((p) => p !== '').map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-primary underline underline-offset-4 hover:no-underline">{link[1]}</a>;
    return part;
  });
}

export function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  let n = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === '') { i++; continue; }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      const cls = level === 1 ? 'mt-8 text-2xl font-semibold first:mt-0' : level === 2 ? 'mt-6 text-xl font-semibold first:mt-0' : 'mt-5 text-lg font-semibold first:mt-0';
      out.push(<h3 key={n} className={cls}>{inline(heading[2]!, `h${n}`)}</h3>); n++; i++; continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) { items.push(lines[i]!.replace(/^\s*[-*]\s+/, '')); i++; }
      out.push(<ul key={n} className="mt-3 list-disc space-y-1.5 pl-6 first:mt-0">{items.map((t, j) => <li key={j}>{inline(t, `u${n}-${j}`)}</li>)}</ul>); n++; continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!)) { items.push(lines[i]!.replace(/^\s*\d+[.)]\s+/, '')); i++; }
      out.push(<ol key={n} className="mt-3 list-decimal space-y-1.5 pl-6 first:mt-0">{items.map((t, j) => <li key={j}>{inline(t, `o${n}-${j}`)}</li>)}</ol>); n++; continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i]!)) { quote.push(lines[i]!.replace(/^>\s?/, '')); i++; }
      out.push(<blockquote key={n} className="mt-4 border-l-4 border-primary/60 pl-4 italic opacity-90 first:mt-0">{inline(quote.join(' '), `q${n}`)}</blockquote>); n++; continue;
    }
    // A paragraph runs until a blank line or the start of another kind of block; single line breaks inside it are kept.
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== '' && !/^(#{1,3}\s|\s*[-*]\s|\s*\d+[.)]\s|>)/.test(lines[i]!)) { para.push(lines[i]!); i++; }
    out.push(<p key={n} className="mt-3 leading-relaxed first:mt-0">{para.flatMap((l, j) => (j === 0 ? inline(l, `p${n}-${j}`) : [<br key={`b${n}-${j}`} />, ...inline(l, `p${n}-${j}`)]))}</p>); n++;
  }
  return <div className="text-base">{out}</div>;
}
