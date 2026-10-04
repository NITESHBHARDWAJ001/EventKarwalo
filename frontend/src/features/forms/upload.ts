import { api } from '@/api/client';

const ALLOWED = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf'];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Uploads a file and returns its URL. Different callers (staff, public registrants) plug in different signers. */
export type UploadFn = (file: File) => Promise<string>;

interface SignResponse {
  cloudName: string;
  apiKey: string;
  signature: string;
  timestamp: number;
  folder: string;
  allowed_formats: string;
}

function checkFile(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED.includes(ext)) throw new Error(`Allowed file types: ${ALLOWED.join(', ')}`);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('File must be 5 MB or smaller');
}

/** Straight to Cloudinary with a server-signed request; files never touch our API or database. */
async function sendToCloudinary(sig: SignResponse, file: File): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  body.append('api_key', sig.apiKey);
  body.append('timestamp', String(sig.timestamp));
  body.append('folder', sig.folder);
  body.append('allowed_formats', sig.allowed_formats);
  body.append('signature', sig.signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/auto/upload`, { method: 'POST', body });
  const json = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message: string } } | null;
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message ?? 'Upload failed');
  return json.secure_url;
}

/** For signed-in staff. */
export const staffUploader = (orgId: string, eventId?: string): UploadFn => async (file) => {
  checkFile(file);
  return sendToCloudinary(await api<SignResponse>(`/organizations/${orgId}/uploads/sign`, { method: 'POST', body: { eventId } }), file);
};

/** For public registrants: the signer only works while the event's registration form has an upload question. */
export const publicUploader = (slug: string): UploadFn => async (file) => {
  checkFile(file);
  return sendToCloudinary(await api<SignResponse>(`/public/events/${slug}/uploads/sign`, { method: 'POST', skipRefresh: true }), file);
};

/** For people filling in a shared form (/f/:code): works only while the form is open and has an upload question. */
export const sharedFormUploader = (code: string): UploadFn => async (file) => {
  checkFile(file);
  return sendToCloudinary(await api<SignResponse>(`/public/forms/${code}/uploads/sign`, { method: 'POST', skipRefresh: true }), file);
};

/** For any signed-in feature with its own signing endpoint (e.g. a vendor's profile photos). */
export async function uploadViaSigner(signPath: string, file: File): Promise<string> {
  checkFile(file);
  return sendToCloudinary(await api<SignResponse>(signPath, { method: 'POST' }), file);
}
