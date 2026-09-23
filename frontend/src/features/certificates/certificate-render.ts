import type { CertificateField, PlaceholderKey } from './certificates.api';

/** Font sizes in template fields are px at this reference canvas width; real renders scale from it. */
export const REFERENCE_WIDTH = 1000;

const FONT_STACKS: Record<CertificateField['fontFamily'], string> = {
  fraunces: '"Fraunces", Georgia, serif',
  inter: '"Inter", system-ui, sans-serif',
  sora: '"Sora", system-ui, sans-serif',
  'plex-serif': '"IBM Plex Serif", Georgia, serif',
  'dm-sans': '"DM Sans", system-ui, sans-serif',
};

export interface RenderContext { name: string; eventName: string; date: string; orgName: string }

const SAMPLE: Record<PlaceholderKey, string> = { name: 'Jordan Rivera', eventName: 'Sample Event', date: '1 January 2026', orgName: 'Your Organization' };

export function resolveFieldText(field: CertificateField, ctx: RenderContext | null): string {
  return field.kind === 'text' ? field.text : ctx ? ctx[field.placeholder] : SAMPLE[field.placeholder];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load the background image.'));
    img.src = url;
  });
}

/** Draws the background + every field onto a canvas at the background's native resolution. Shared by the editor preview and the issue flow. */
export async function renderCertificate(backgroundUrl: string, fields: CertificateField[], ctx: RenderContext | null): Promise<HTMLCanvasElement> {
  const img = await loadImage(backgroundUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas is not supported in this browser.');
  g.drawImage(img, 0, 0);

  const scale = canvas.width / REFERENCE_WIDTH;
  for (const field of fields) {
    const text = resolveFieldText(field, ctx);
    if (!text) continue;
    const fontPx = field.fontSize * scale;
    g.font = `${field.bold ? '700' : '500'} ${fontPx}px ${FONT_STACKS[field.fontFamily]}`;
    g.fillStyle = field.color;
    g.textAlign = field.align;
    g.textBaseline = 'middle';
    g.fillText(text, (field.x / 100) * canvas.width, (field.y / 100) * canvas.height);
  }
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not export the image.'))), 'image/png');
  });
}

/** Renders and uploads via the same signed-upload endpoint staff use for other images. */
export async function renderAndUpload(backgroundUrl: string, fields: CertificateField[], ctx: RenderContext, upload: (file: File) => Promise<string>): Promise<string> {
  const canvas = await renderCertificate(backgroundUrl, fields, ctx);
  const blob = await canvasToBlob(canvas);
  return upload(new File([blob], 'certificate.png', { type: 'image/png' }));
}
