import type { Config } from './config.js';

/** Player identity returned by Nakama after authenticating a Google ID token. */
export interface NakamaGoogleAccount {
  userId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  created?: boolean;
}

export type NakamaGoogleAuth = (googleIdToken: string) => Promise<NakamaGoogleAccount>;

export const nakamaConfigured = (cfg: Config) => !!cfg.nakamaUrl && !!cfg.nakamaServerKey;

const safeHttpsUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > 512) return undefined;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : undefined;
  } catch {
    return undefined;
  }
};

/** Reads the uid and usn claims from a Nakama session JWT returned directly by our Nakama server. */
function decodeNakamaJwt(token: string): { uid?: string; usn?: string } {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return {};
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { uid?: string; usn?: string };
  } catch {
    return {};
  }
}

/**
 * Authenticates a Google ID token through Nakama's native Google sign-in endpoint
 * (`POST /v2/account/authenticate/google?create=true`) and fetches the linked Nakama account profile.
 */
export function makeNakamaGoogleAuth(cfg: Config): NakamaGoogleAuth {
  const baseUrl = cfg.nakamaUrl.replace(/\/+$/, '');
  const basicAuth = 'Basic ' + Buffer.from(`${cfg.nakamaServerKey}:`).toString('base64');

  return async (googleIdToken: string): Promise<NakamaGoogleAccount> => {
    const res = await fetch(`${baseUrl}/v2/account/authenticate/google?create=true`, {
      method: 'POST',
      headers: {
        authorization: basicAuth,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ token: googleIdToken }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new Error(`Nakama refused Google authentication (${res.status})`);
    }

    const session = (await res.json()) as { token?: string; created?: boolean };
    if (!session.token) {
      throw new Error('Nakama returned no session token');
    }

    const claims = decodeNakamaJwt(session.token);
    const userId = claims.uid;
    if (!userId) {
      throw new Error('Nakama session token had no user id');
    }

    let username = claims.usn ?? '';
    let displayName: string | undefined;
    let avatarUrl: string | undefined;

    // Fetch the player's Nakama account profile (display_name, username, avatar_url) best-effort.
    try {
      const acctRes = await fetch(`${baseUrl}/v2/account`, {
        method: 'GET',
        headers: { authorization: `Bearer ${session.token}` },
        signal: AbortSignal.timeout(6_000),
      });
      if (acctRes.ok) {
        const acct = (await acctRes.json()) as {
          user?: { username?: string; display_name?: string; avatar_url?: string };
        };
        if (acct.user?.username) username = acct.user.username;
        if (acct.user?.display_name) displayName = acct.user.display_name;
        avatarUrl = safeHttpsUrl(acct.user?.avatar_url);
      }
    } catch {
      // Non-fatal: Nakama session claims already gave us userId and username.
    }

    return { userId, username, displayName, avatarUrl, created: session.created };
  };
}
