// Map the subset of D1 used by the tracker to libSQL's HTTP client.
function result({ rows, rowsAffected }) {
    return { results: rows.map(row => ({ ...row })), meta: { changes: rowsAffected }, success: true };
}

export function database(client) {
    function prepare(sql, args = []) {
        const statement = { sql, args };
        const execute = async () => result(await client.execute(statement));
        return {
            statement,
            bind: (...values) => prepare(sql, values),
            run: execute,
            all: execute,
            async first() {
                return (await execute()).results[0] ?? null;
            },
        };
    }
    return {
        prepare,
        async batch(statements) {
            if (!statements.length) return [];
            return (
                await client.batch(
                    statements.map(s => s.statement),
                    'write',
                )
            ).map(result);
        },
    };
}

export async function initialize(client, migrations) {
    await client.execute('CREATE TABLE IF NOT EXISTS tracker_migrations (name TEXT PRIMARY KEY)');
    const { rows } = await client.execute('SELECT name FROM tracker_migrations');
    const applied = new Set(rows.map(row => row.name));
    const pending = migrations.filter(m => !applied.has(m.name));
    if (!pending.length) return;
    // Keep whole SQL scripts intact, including trigger bodies. A concurrent
    // initializer cannot apply a migration twice because the marker is unique.
    const statements = pending.map(
        ({ name, sql }) =>
            "INSERT INTO tracker_migrations(name) VALUES ('" + name.replaceAll("'", "''") + "');\n" + sql,
    );
    await client.executeMultiple('BEGIN IMMEDIATE;\n' + statements.join('\n') + '\nCOMMIT;');
}

export function avatars(client) {
    return {
        async put(key, bytes, options) {
            await client.execute({
                sql: 'INSERT OR REPLACE INTO tracker_avatars (key, body, mime) VALUES (?, ?, ?)',
                args: [key, bytes, options.httpMetadata.contentType],
            });
        },
        async get(key) {
            const { rows } = await client.execute({
                sql: 'SELECT body, mime FROM tracker_avatars WHERE key=?',
                args: [key],
            });
            if (!rows.length) return null;
            const { body, mime } = rows[0];
            return { body, writeHttpMetadata: headers => headers.set('Content-Type', mime) };
        },
        async delete(key) {
            await client.execute({ sql: 'DELETE FROM tracker_avatars WHERE key=?', args: [key] });
        },
    };
}
