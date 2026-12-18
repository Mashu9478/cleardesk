import type { Settings } from '../settings';

/**
 * Public base URL of the app (no trailing slash), used in unsubscribe links, the crawler
 * User-Agent and the admin links in hand-over emails.
 */
export function siteUrl(s?: Pick<Settings, 'site_url'> | null): string {
  const fromSettings = s?.site_url?.trim();
  if (fromSettings) return fromSettings.replace(/\/+$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return 'http://localhost:3000';
}

export const unsubscribeUrl = (s: Pick<Settings, 'site_url'>, token: string | null | undefined) =>
  token ? `${siteUrl(s)}/u/${token}` : null;
