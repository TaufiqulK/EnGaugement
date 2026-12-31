import type { Platform } from '$lib/gauge/types';
import type { Credentials, NewPost } from '../db';

export type Provider = 'meta' | 'threads' | 'tiktok' | 'linkedin' | 'pinterest' | 'youtube' | 'x';

export interface Profile { remoteId: string; handle: string; name: string; url: string | null; followers: number }
export interface Fetched { profile: Profile; posts: NewPost[] }

/** What a login gives us. Stored encrypted. */
export interface Session { accessToken: string; refreshToken?: string; expiresAt?: number; pages?: Record<string, string>; igUserId?: string }

export interface OAuth {
	platforms: Platform[];
	scopes: string[];
	authorizeUrl(c: Credentials, redirect: string, state: string): string;
	exchange(c: Credentials, code: string, redirect: string): Promise<Session>;
	refresh?(c: Credentials, s: Session): Promise<Session>;
	/** Accounts this login manages. May add to the session (e.g. page tokens). */
	discover(s: Session): Promise<{ platform: Platform; profile: Profile }[]>;
}
export interface Target { remoteId: string | null; handle: string; isMine: boolean }
export type FetchAccount = (t: Target, auth: { session?: Session; credentials?: Credentials }) => Promise<Fetched>;

/** Enough for the yearly view without hammering anybody's API. */
export const MAX_POSTS = 200;
export const oldest = () => Date.now() - 396 * 864e5;
export const noCounts = { views: null, reach: null, likes: null, comments: null, shares: null, saves: null, clicks: null };
