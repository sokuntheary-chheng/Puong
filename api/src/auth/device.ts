import { createHash } from 'node:crypto';

/**
 * "Chrome on Windows" from a user-agent string — and nothing finer.
 *
 * Coarse on purpose: a new browser or a new system is worth an email; a new
 * minor version is not, and a full user-agent string is close to a
 * fingerprint of the person, which is more than this feature needs.
 */
export function deviceLabel(userAgent: string | undefined): string {
  const ua = userAgent ?? '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'a browser';
  const system = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux|X11/.test(ua)
            ? 'Linux'
            : 'an unknown system';
  return `${browser} on ${system}`;
}

export function deviceFingerprint(userId: string, label: string): string {
  return createHash('sha256').update(`${userId}|${label}`).digest('hex');
}
