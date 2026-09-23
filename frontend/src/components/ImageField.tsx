import { useId, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { UploadFn } from '@/features/forms/upload';

interface Props {
  label: string;
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  upload: UploadFn;
  /** Preview box shape */
  aspect?: 'wide' | 'square';
}

/** Upload-only image picker (no pasting URLs: images must come from our signed Cloudinary uploads). */
export function ImageField({ label, value, onChange, upload, aspect = 'wide' }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await upload(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex items-center gap-4">
        <div className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted/50 ${aspect === 'wide' ? 'h-20 w-36' : 'size-20'}`}>
          {value ? <img src={value} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6 text-muted-foreground" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <input id={id} type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" disabled={busy} render={<label htmlFor={id} />} nativeButton={false}>{busy ? 'Uploading…' : value ? 'Replace' : 'Upload'}</Button>
          {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}><X /> Remove</Button>}
        </div>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
