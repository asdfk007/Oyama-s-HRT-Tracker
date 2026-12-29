/* global TRACKER_MIGRATIONS */
import { createClient } from '@libsql/client/web';
import worker from '../../src/server/worker';
import { validateUsername } from '../../src/server/validation';
import { avatars, database, initialize } from './database.js';

let ready;

// Makers may supply a Node stream or an already buffered body. The shared
// Worker expects a Fetch stream and enforces a different byte cap per route.
function webRequest(request) {
    let body = request.body;
    if (body == null || typeof body.getReader === 'function') return request;
    if (typeof body[Symbol.asyncIterator] === 'function') {
        const source = body;
        body = (async function* () {
            for await (const chunk of source) {
                yield typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
            }
        })();
    } else if (
        typeof body === 'object' &&
        !ArrayBuffer.isView(body) &&
        !(body instanceof ArrayBuffer) &&
        !(body instanceof Blob)
    ) {
        body = JSON.stringify(body);
    }
    return new Request(request.url, { method: request.method, headers: request.headers, body, duplex: 'half' });
}

async function connect(config) {
    const client = createClient({
        url: config.TURSO_DATABASE_URL.replace(/^libsql:/, 'https:'),
        authToken: config.TURSO_AUTH_TOKEN,
    });
    await initialize(client, [
        ...TRACKER_MIGRATIONS,
        {
            name: 'edgeone_avatars_v1',
            sql: 'CREATE TABLE IF NOT EXISTS tracker_avatars (key TEXT PRIMARY KEY, body BLOB NOT NULL, mime TEXT NOT NULL);',
        },
    ]);
    return {
        DB: database(client),
        AVATAR_BUCKET: avatars(client),
        JWT_SECRET: config.JWT_SECRET,
        REGISTRATION_USERNAME: config.TRACKER_USERNAME.trim(),
        ENFORCE_ENCRYPTED_BACKUPS: '1',
        MAX_STORED_CONTENT_BYTES: '536870912',
        TRUSTED_IP_SOURCE: 'none',
    };
}

export default async function handleTrackerApi({ request, env = {} }) {
    const config = { ...process.env, ...env };
    const unavailable = () =>
        Response.json(
            { code: 'SERVICE_UNAVAILABLE' },
            {
                status: 503,
                headers: { 'Cache-Control': 'no-store' },
            },
        );
    if (
        !config.TURSO_DATABASE_URL ||
        !config.TURSO_AUTH_TOKEN ||
        !config.JWT_SECRET ||
        !validateUsername(config.TRACKER_USERNAME?.trim() || '')
    )
        return unavailable();

    // Reuse bindings for the lifetime of this instance, including the rate-limit buckets.
    ready ??= connect(config).catch(error => {
        ready = undefined;
        throw error;
    });
    const pending = [];
    try {
        const bindings = await ready;
        const response = await worker.fetch(webRequest(request), bindings, {
            waitUntil(task) {
                pending.push(task);
            },
        });
        await Promise.allSettled(pending);
        return response;
    } catch (error) {
        console.error('Tracker API unavailable', error.code ?? error.name);
        return unavailable();
    }
}
