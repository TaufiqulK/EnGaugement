import type { Platform } from '$lib/gauge/types';
import { fetchFacebook, fetchInstagram, fetchThreads, metaOAuth, threadsOAuth } from './meta';
import { fetchLinkedin, fetchPinterest, fetchTiktok, linkedinOAuth, pinterestOAuth, tiktokOAuth } from './logins';
import { fetchBluesky, fetchMastodon, fetchX, fetchYoutube } from './open';
import type { FetchAccount, OAuth, Provider } from './types';

export const OAUTH: Partial<Record<Provider, OAuth>> = { meta: metaOAuth, threads: threadsOAuth, tiktok: tiktokOAuth, linkedin: linkedinOAuth, pinterest: pinterestOAuth };
export const FETCH: Record<Platform, FetchAccount> = {
	instagram: fetchInstagram, facebook: fetchFacebook, threads: fetchThreads, tiktok: fetchTiktok, linkedin: fetchLinkedin,
	pinterest: fetchPinterest, youtube: fetchYoutube, x: fetchX, bluesky: fetchBluesky, mastodon: fetchMastodon
};
export const PROVIDER_OF: Partial<Record<Platform, Provider>> = {
	instagram: 'meta', facebook: 'meta', threads: 'threads', tiktok: 'tiktok', linkedin: 'linkedin', pinterest: 'pinterest', youtube: 'youtube', x: 'x'
};
/** Platforms where any public account can be added by name, including rivals. */
export const BY_HANDLE: Platform[] = ['instagram', 'youtube', 'x', 'bluesky', 'mastodon'];
