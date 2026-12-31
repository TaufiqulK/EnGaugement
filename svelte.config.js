import node from '@sveltejs/adapter-node';
import vercel from '@sveltejs/adapter-vercel';

/** @type {import('@sveltejs/kit').Config} */
export default {
	compilerOptions: {
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
		// `use:enhance` is how SvelteKit 2 enhances forms; its replacement arrives with SvelteKit 3.
		warningFilter: (w) => w.code !== 'action_deprecated'
	},
	kit: {
		csp: {
			directives: {
				'default-src': ['self'], 'script-src': ['self'], 'style-src': ['self', 'unsafe-inline'], 'img-src': ['self', 'data:'], 'font-src': ['self', 'data:'],
				'object-src': ['none'], 'base-uri': ['self'], 'frame-ancestors': ['none']
			}
		},
		adapter: process.env.VERCEL ? vercel({ runtime: 'nodejs22.x' }) : node()
	}
};
