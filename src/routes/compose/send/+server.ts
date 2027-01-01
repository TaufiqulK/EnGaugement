import { json } from '@sveltejs/kit';
import { MAX_PHOTOS } from '$lib/post/rules';
import type { Photo } from '$lib/server/connectors/publish';
import { FriendlyError } from '$lib/server/http';
import { DEMO, DEMO_NOTE } from '$lib/server/mode';
import { deliver } from '$lib/server/outbox';
import { syncAccount } from '$lib/server/sync';
import type { RequestHandler } from './$types';

const size = (v: unknown) => Math.min(20_000, Math.max(1, Math.round(Number(v)) || 1));

/** Publishes to one account. The page calls this once per account, so each succeeds or fails on its own. */
export const POST: RequestHandler = async ({ request }) => {
	const no = (problem: string, status = 400) => json({ status: 'failed', url: null, problem }, { status });
	if (DEMO) return no(DEMO_NOTE, 403);
	try {
		const d = await request.formData(), text = (k: string) => String(d.get(k) ?? '').trim();
		if (!/^[0-9a-f-]{36}$/.test(text('batch'))) return no('Reload the page and try again.');
		const files = d.getAll('photo'), about = JSON.parse(text('about') || '[]') as { alt?: string; width?: number; height?: number }[];
		if (files.length > MAX_PHOTOS) return no(`Choose ${MAX_PHOTOS} photos at most.`);
		const photos: Photo[] = [];
		for (const [i, f] of files.entries()) {
			if (!(f instanceof File) || f.size > 8_000_000) return no('One of the photos is too large.');
			const start = new Uint8Array(await f.slice(0, 3).arrayBuffer());
			if (start[0] !== 0xff || start[1] !== 0xd8 || start[2] !== 0xff) return no('One of the files is not a photo.');
			photos.push({ data: new Blob([await f.arrayBuffer()], { type: 'image/jpeg' }), alt: String(about[i]?.alt ?? '').trim().slice(0, 1000), width: size(about[i]?.width), height: size(about[i]?.height) });
		}
		const account = text('account');
		const result = await deliver(text('batch'), account, { text: text('text'), photos, board: text('board'), title: text('title'), link: text('link') }, text('again') === 'yes');
		// Pick the new post up once the platform has had a moment. X charges for reading, so it is left alone.
		if (result.status === 'sent' && !account.startsWith('x-')) setTimeout(() => void syncAccount(account), 60_000).unref();
		return json(result);
	} catch (e) {
		if (!(e instanceof FriendlyError)) console.error('posting:', e);
		return no(e instanceof FriendlyError ? e.message : 'Something unexpected went wrong. The details are in the terminal.');
	}
};
