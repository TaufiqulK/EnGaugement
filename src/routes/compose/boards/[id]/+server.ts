import { json } from '@sveltejs/kit';
import { pinterestBoards } from '$lib/server/connectors/publish';
import { accountRow } from '$lib/server/db';
import { FriendlyError } from '$lib/server/http';
import { sessionOf } from '$lib/server/sync';
import type { RequestHandler } from './$types';

/** The Pinterest boards a pin can go on. */
export const GET: RequestHandler = async ({ params }) => {
	if (params.id === 'try-pinterest') return json({ boards: [{ id: '1', name: 'New season' }, { id: '2', name: 'In the workshop' }] });
	const a = accountRow(params.id);
	if (a?.platform !== 'pinterest' || !a.connection_id) return json({ problem: 'Connect this Pinterest account first.' }, { status: 404 });
	try {
		return json({ boards: await pinterestBoards(await sessionOf(a.connection_id)) });
	} catch (e) {
		if (!(e instanceof FriendlyError)) console.error('boards:', e);
		return json({ problem: e instanceof FriendlyError ? e.message : 'Could not read the boards.' }, { status: 502 });
	}
};
