import { v2 as cloudinary } from 'cloudinary';
import { HttpError } from '../../common/utils/http-error';
import { env } from '../../config/env';

export const ALLOWED_FORMATS = 'jpg,jpeg,png,webp,gif,pdf';

/**
 * A short-lived signed-upload payload. The API secret never leaves the server, and the folder is chosen
 * server-side, so a client can only upload where we let it.
 */
export function signUpload(folder: string) {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
  if (!cloudName || !apiKey || !apiSecret) throw new HttpError(503, 'File uploads are not configured', 'UPLOADS_DISABLED');
  const params = { timestamp: Math.round(Date.now() / 1000), folder, allowed_formats: ALLOWED_FORMATS };
  return { cloudName, apiKey, signature: cloudinary.utils.api_sign_request(params, apiSecret), ...params };
}
