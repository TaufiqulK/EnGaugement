# EnGaugement

**Know whether your social media is actually working.**

EnGaugement scores social media accounts and posts from 0 to 100 by comparing them with what is normal for an audience of that size, then says what to do next. A small brand that beats expectations scores higher than a giant that is coasting.

![Overview page showing account scores and recommended next steps](docs/overview.png)

**[Open the live demo](https://engaugement.vercel.app)**. It runs on made-up brands and is read only.

> **Status:** early version, in active development. A full product description will follow.

## What it does

- **One clear score per account and per post**, from Flatlining to Iconic, with a likely range so you know how sure it is.
- **Next steps, not just charts.** Every finding comes with the number behind it and one thing to do about it.
- **Early warning.** A new post that is taking off goes to the top of the list, while there is still time to act.
- **Up or down.** Each score shows its change since the previous period.
- **A plan for next week**, built from the account's own best times and formats.
- **Fair comparisons with rivals.** Audience size is taken out of the picture before two accounts are compared.
- **Traffic, formats, timing and habits**: monthly views, which formats earn their place, when posts do best.
- **A one-click report** to print or send as a PDF, and a CSV download of every scored post.
- **Sample brands included**, so you can explore before connecting anything.

## Getting started

Needs [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173. To run the production version, use `npm run build` and then `npm start`, which serves http://localhost:3000. Optional settings are listed in `.env.example`.

## Supported platforms

| Platform | Your accounts | Rivals | Needs |
| --- | --- | --- | --- |
| Instagram | Yes | Yes, professional accounts | Meta developer app |
| Facebook Pages | Yes | CSV | Meta developer app |
| YouTube | Yes | Yes | Free API key |
| TikTok | Yes | CSV | TikTok developer app, https address |
| LinkedIn Pages | Yes | CSV | Approved LinkedIn app |
| X | Yes | Yes | Bearer token, paid per read |
| Threads | Yes | CSV | Threads developer app |
| Pinterest | Yes | CSV | Pinterest developer app |
| Bluesky | Yes | Yes | Nothing |
| Mastodon | Yes | Yes | Nothing |

Any platform can also be imported from a CSV export. Step-by-step setup for each one is on the Accounts page in the app.

Only official APIs are used. The app never asks for a social media password.

## How scoring works

Each account is judged on six questions:

| Question | Weight |
| --- | --- |
| Do people react? | 32% |
| Do people see it? | 20% |
| Is it getting better? | 16% |
| Do people comment and share? | 14% |
| Are you posting enough? | 10% |
| Are good results repeatable? | 8% |

"Normal" starts from published industry benchmarks and moves toward your real rivals as you add them, with rivals closest in size counting most. The maths relies on medians, robust trend lines and rank tests, so one viral post cannot distort the result. Likely ranges come from resampling.

The benchmarks, their sources and the known limits are listed on the "How scoring works" page. The scoring engine is in `src/lib/gauge` and has no dependencies.

## Privacy and security

- Everything is stored in a local SQLite database in `data/`, which is never committed.
- API keys and login tokens are encrypted with AES-256-GCM.
- **The app has no user accounts yet.** It listens on your own computer only and refuses requests sent through any other address. Add sign-in before putting it on the public internet.
- The hosted demo keeps its sample data in memory and refuses every change.

## Development

Built with [SvelteKit](https://svelte.dev), TypeScript and SQLite. Charts are hand-written SVG, with no chart library.

```bash
npm test         # scoring, import, storage and connector tests
npm run check    # type checks
```

| Folder | Contents |
| --- | --- |
| `src/lib/gauge` | Scoring engine |
| `src/lib/server/connectors` | One connector per platform |
| `src/lib/charts`, `src/lib/ui` | Interface components |
| `src/routes` | Pages |

AI-assisted development tools were used in building this project. Product direction and design decisions are the author's.
