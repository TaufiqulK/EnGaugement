// Production start. Listens on this computer only unless HOST says otherwise: the app has no
// sign-in of its own, so it should not be reachable by strangers.
process.env.HOST ??= 'localhost';
process.env.PORT ??= '3000';
process.env.ORIGIN ??= `http://localhost:${process.env.PORT}`;
process.env.BODY_SIZE_LIMIT ??= '12M';
await import('../build/index.js');
