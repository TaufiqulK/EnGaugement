import type { Platform } from '$lib/gauge/types';
import type { Limits } from '$lib/post/rules';
import type { Credentials, NewPost } from '../db';

export type Provider = 'meta' | 'threads' | 'tiktok' | 'linkedin' | 'pinterest' | 'youtube' | 'x' | 'xpost' | 'bluesky' | 'mastodon';

export interface Profile { remoteId: string; handle: string; name: string; url: string | null; followers: number }
export interface Fetched { profile: Profile; posts: NewPost[] }

/** What a login gives us. Stored encrypted. */
export interface Session { accessToken: string; refreshToken?: string; expiresAt?: number; pages?: Record<string, string>; igUserId?: string;
	/** Which Page each Instagram account belongs to. */
	igPages?: Record<string, string>;
	/** Permissions the platform says it granted, when it says so. */
	scope?: string;
	/** Platforms this login may publish to. Empty for logins that only read numbers. */
	postTo?: Platform[];
	/** Mastodon only: the server, and what it allows in a post. */
	host?: string; limits?: Limits;
}

/** One login attempt. `post` asks for permission to publish as well as to read. */
export interface Ask { state: string; verifier: string; post: boolean }

export interface OAuth {
	platforms: Platform[];
	scopes: string[];
	/** Asked for only when the person wants to post. The first one is what makes posting possible. */
	posting?: string[];
	authorizeUrl(c: Credentials, redirect: string, ask: Ask): string;
	exchange(c: Credentials, code: string, redirect: string, verifier: string): Promise<Session>;
	/** The platforms this login can really publish to. Without it, the granted scopes decide. */
	canPost?(s: Session): Promise<Platform[]>;
	refresh?(c: Credentials, s: Session): Promise<Session>;
	/** Accounts this login manages. May add to the session (e.g. page tokens). */
	discover(s: Session): Promise<{ platform: Platform; profile: Profile }[]>;
}
export interface Target { remoteId: string | null; handle: string; isMine: boolean }
export type FetchAccount = (t: Target, auth: { session?: Session; credentials?: Credentials }) => Promise<Fetched>;

export const scopesFor = (auth: OAuth, post: boolean) => [...auth.scopes, ...(post ? auth.posting ?? [] : [])];

/** Enough for the yearly view without hammering anybody's API. */
export const MAX_POSTS = 200;
export const oldest = () => Date.now() - 396 * 864e5;
export const noCounts = { views: null, reach: null, likes: null, comments: null, shares: null, saves: null, clicks: null };
