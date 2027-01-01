import type { Platform } from '$lib/gauge/types';
import type { Postable } from '$lib/post/rules';
import { fetchFacebook, fetchInstagram, fetchThreads, metaOAuth, threadsOAuth } from './meta';
import { fetchLinkedin, fetchPinterest, fetchTiktok, linkedinOAuth, pinterestOAuth, tiktokOAuth, xOAuth } from './logins';
import { fetchBluesky, fetchMastodon, fetchX, fetchYoutube, mastodonOAuth } from './open';
import type { FetchAccount, OAuth, Provider } from './types';

export const OAUTH: Partial<Record<Provider, OAuth>> = { meta: metaOAuth, threads: threadsOAuth, tiktok: tiktokOAuth, linkedin: linkedinOAuth, pinterest: pinterestOAuth, xpost: xOAuth, mastodon: mastodonOAuth };
export const FETCH: Record<Platform, FetchAccount> = {
	instagram: fetchInstagram, facebook: fetchFacebook, threads: fetchThreads, tiktok: fetchTiktok, linkedin: fetchLinkedin,
	pinterest: fetchPinterest, youtube: fetchYoutube, x: fetchX, bluesky: fetchBluesky, mastodon: fetchMastodon
};
export const PROVIDER_OF: Partial<Record<Platform, Provider>> = {
	instagram: 'meta', facebook: 'meta', threads: 'threads', tiktok: 'tiktok', linkedin: 'linkedin', pinterest: 'pinterest', youtube: 'youtube', x: 'x'
};
/** Platforms where any public account can be added by name, including rivals. */
export const BY_HANDLE: Platform[] = ['instagram', 'youtube', 'x', 'bluesky', 'mastodon'];
/** Which login a platform needs before it can be posted to. */
export const POST_VIA: Record<Postable, Provider> = {
	instagram: 'meta', facebook: 'meta', threads: 'threads', linkedin: 'linkedin', pinterest: 'pinterest', x: 'xpost', bluesky: 'bluesky', mastodon: 'mastodon'
};
