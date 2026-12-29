// Push notifications to the owner's phone through Expo's push service.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const TIMEOUT_MS = 5_000;
export const MAX_BODY_LENGTH = 120;

export interface OwnerPush {
  title: string;
  body: string;
  url: string;
}

/** Device tokens from `EXPO_PUSH_TOKENS` (comma-separated). */
export function getPushTokens(): string[] {
  return (process.env.EXPO_PUSH_TOKENS ?? '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
}

function truncate(text: string): string {
  // By code point, so an emoji is never cut in half.
  const chars = Array.from(text);
  if (chars.length <= MAX_BODY_LENGTH) return text;
  return `${chars.slice(0, MAX_BODY_LENGTH - 1).join('')}…`;
}

/** Best-effort: never throws, and does nothing when no token is configured. */
export async function sendOwnerPush({
  title,
  body,
  url,
}: OwnerPush): Promise<void> {
  const tokens = getPushTokens();
  if (tokens.length === 0) return;

  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: tokens.length === 1 ? tokens[0] : tokens,
        title,
        body: truncate(body),
        sound: 'default',
        priority: 'high',
        data: { url },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[owner push] Expo responded ${res.status}`);
      return;
    }

    // Expo answers 200 even when a ticket fails (e.g. DeviceNotRegistered).
    const json = (await res.json().catch(() => null)) as {
      data?: unknown;
    } | null;
    for (const ticket of [json?.data ?? []].flat()) {
      const { status, message } = ticket as {
        status?: string;
        message?: string;
      };
      if (status === 'error') {
        console.warn('[owner push] Expo rejected a notification:', message);
      }
    }
  } catch (err) {
    console.warn('[owner push] send failed:', err);
  }
}
