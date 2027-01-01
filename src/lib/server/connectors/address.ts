import { createServer, type Server } from 'node:http';
import type { Provider } from './types';

const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/;
/** Where a platform sends people back to. X refuses "localhost" but accepts the same computer by number. */
export function returnAddress(provider: Provider, url: URL, host: string) {
	const local = LOCAL.exec(host), origin = provider === 'xpost' && local ? `http://127.0.0.1${local[1] ? `:${local[1]}` : ''}` : url.origin;
	return `${origin}/connect/${provider}/callback`;
}

let door: Server | undefined;
/**
 * The app listens on localhost, which is often a different address from 127.0.0.1. While an X
 * login is under way, this passes its one reply on to localhost, then closes.
 */
export function openDoor(host: string, minutes = 10): Promise<void> {
	const local = LOCAL.exec(host);
	if (!local) return Promise.resolve();
	const port = Number(local[1] ?? 80);
	door?.close();
	return new Promise((done) => {
		const server = (door = createServer((req, res) => {
			if (!req.url?.startsWith('/connect/xpost/callback?')) return void res.writeHead(404).end();
			res.writeHead(302, { location: `http://localhost:${port}${req.url}`, connection: 'close' }).end();
			server.close();
		}));
		// Already in use means the app itself answers there, and the callback route passes it on.
		server.once('error', () => done());
		server.listen(port, '127.0.0.1', done);
		setTimeout(() => server.close(), minutes * 60_000).unref();
		server.unref();
	});
}
