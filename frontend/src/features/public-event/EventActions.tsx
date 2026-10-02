import { useState } from 'react';
import { CalendarPlus, Check, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { publicUrl } from '@/utils/public-url';
import { downloadIcs } from './ics';

const ghost = 'h-12 border-white/40 bg-white/10 px-5 text-base text-white hover:bg-white/20 hover:text-white';

/** Add-to-calendar and share, for the public event hero. */
export function EventActions({ slug, name, startsAt, endsAt, location, description, preview }: {
  slug: string; name: string; startsAt: string | null; endsAt: string | null; location: string | null; description: string | null; preview?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const url = publicUrl(`/e/${slug}`);

  const share = async () => {
    try {
      if (navigator.share) return void (await navigator.share({ title: name, url }));
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the person closed the share sheet */ }
  };

  return (
    <>
      {startsAt && (
        <Button size="lg" variant="outline" className={ghost} onClick={() => downloadIcs({ slug, name, startsAt, endsAt, location, description, url })}>
          <CalendarPlus /> Add to calendar
        </Button>
      )}
      {!preview && (
        <Button size="lg" variant="outline" className={ghost} onClick={() => void share()} aria-live="polite">
          {copied ? <><Check /> Link copied</> : <><Share2 /> Share</>}
        </Button>
      )}
    </>
  );
}
