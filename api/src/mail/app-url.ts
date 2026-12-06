import type { ConfigService } from '@nestjs/config';

/**
 * The origin emailed links point at: the *browser app*, not the API.
 *
 * `APP_URL` if set; otherwise the first `CORS_ORIGIN` (which is the app's
 * address by construction); otherwise the compose default.
 */
export function appUrl(config: ConfigService): string {
  const configured =
    config.get<string>('APP_URL') ??
    config.get<string>('CORS_ORIGIN')?.split(',')[0] ??
    'http://localhost:8080';
  return configured.trim().replace(/\/+$/, '');
}
