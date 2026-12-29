import { build } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';

// Bundle SQL server-side. No database access or runtime secrets are needed at build time.
const migrations = readdirSync('migrations')
    .filter(name => /^\d+_.*\.sql$/.test(name))
    .sort()
    .map(name => ({ name, sql: readFileSync('migrations/' + name, 'utf8') }));

await build({
    entryPoints: ['scripts/edgeone/handler.js'],
    outfile: 'node-functions/api/[[default]].js',
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    define: { TRACKER_MIGRATIONS: JSON.stringify(migrations) },
    banner: {
        js: "import { createRequire as makeRequire } from 'node:module'; const require = makeRequire(import.meta.url);",
    },
});
