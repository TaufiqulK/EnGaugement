/**
 * The hosted copy is a read-only demo. It has no permanent disk and no sign-in, so it only
 * ever holds the sample brands, in memory, and refuses every change.
 */
export const DEMO = !!process.env.VERCEL || process.env.DEMO === '1';
export const DEMO_NOTE = 'This is a demo, so changes are switched off. Run EnGaugement on your own computer to use real accounts.';
