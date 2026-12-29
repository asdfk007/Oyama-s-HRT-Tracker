import { readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { createClient } from '@libsql/client';
import onRequest from '../scripts/edgeone/handler.js';

vi.mock('@libsql/client/web', () => ({ createClient: () => createClient({ url: 'file::memory:' }) }));

it('serves a private account and encrypted backups through the Pages handler', async () => {
    const migrations = readdirSync('migrations')
        .filter(name => name.endsWith('.sql'))
        .sort()
        .map(name => ({ name, sql: readFileSync('migrations/' + name, 'utf8') }));
    vi.stubGlobal('TRACKER_MIGRATIONS', migrations);
    const env = {
        TURSO_DATABASE_URL: 'libsql://local.invalid',
        TURSO_AUTH_TOKEN: 'local',
        JWT_SECRET: randomBytes(40).toString('hex'),
        TRACKER_USERNAME: 'LocalTester',
    };
    const call = async (path: string, body?: unknown, token?: string) => {
        const headers = new Headers({ 'Content-Type': 'application/json' });
        if (token) headers.set('Authorization', 'Bearer ' + token);
        const request = new Request('https://example.org/api/' + path, {
            method: body ? 'POST' : 'GET',
            headers,
            body: JSON.stringify(body),
        });
        return onRequest({ request, env });
    };
    const credentials = { username: env.TRACKER_USERNAME, password: randomBytes(24).toString('hex') };
    const makers = (path: string, body: unknown) =>
        onRequest({
            request: {
                url: 'https://example.org/api/' + path,
                method: 'POST',
                headers: new Headers({ 'Content-Type': 'application/json' }),
                body,
            } as Request,
            env,
        });
    expect((await makers('register', Readable.from([Buffer.alloc(65536), Buffer.from('x')]))).status).toBe(413);
    expect((await makers('login', Buffer.from('{'))).status).toBe(400);
    expect((await makers('register', { ...credentials, username: 'OtherAccount' })).status).toBe(403);
    expect((await call('register', { ...credentials, username: 'AnotherTester' })).status).toBe(403);
    expect((await makers('register', Readable.from([JSON.stringify(credentials)]))).status).toBe(201);
    expect((await call('register', credentials)).status).toBe(409);
    const login = await makers('login', Buffer.from(JSON.stringify(credentials)));
    expect(login.status).toBe(200);
    const { token } = (await login.json()) as { token: string };
    expect((await call('content', undefined)).status).toBe(401);
    expect((await call('content', { data: { mock: true } }, token)).status).toBe(400);
    const data = { cloud: 1, iv: 'AAAAAAAAAAAAAAAA', data: Buffer.alloc(24).toString('base64') };
    const save = await call('content', { data }, token);
    expect(save.status).toBe(201);
    const { id } = (await save.json()) as { id: string };
    const restored = await call('content/' + id, undefined, token);
    expect(restored.status).toBe(200);
    const row = (await restored.json()) as { data: string };
    expect(JSON.parse(row.data)).toEqual(data);
    vi.unstubAllGlobals();
});
