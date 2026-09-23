const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });

export function formatDateRange(start: string | null, end: string | null): string | null {
  if (!start) return null;
  const s = new Date(start);
  if (!end) return dateFmt.format(s);
  const e = new Date(end);
  return s.toDateString() === e.toDateString() ? dateFmt.format(s) : `${dateFmt.format(s)} – ${dateFmt.format(e)}`;
}

export function formatDateTime(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

/** ISO string → value for <input type="datetime-local"> in the user's timezone. */
export function toLocalInput(v: string | null): string {
  if (!v) return '';
  const d = new Date(v);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO string (or null when empty). */
export function fromLocalInput(v: string | undefined): string | null {
  return v ? new Date(v).toISOString() : null;
}
