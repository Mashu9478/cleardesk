import { neon } from '@neondatabase/serverless';

type Sql = ReturnType<typeof neon>;
let _sql: Sql | null = null;

function client(): Sql {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    _sql = neon(url);
  }
  return _sql;
}

/**
 * Run a parameterised query. Use $1, $2 ... placeholders.
 *   const rows = await q<Lead>('SELECT * FROM leads WHERE id = $1', [id]);
 */
export async function q<T = Record<string, any>>(text: string, params: unknown[] = []): Promise<T[]> {
  const rows = await client().query(text, params as any[]);
  return rows as unknown as T[];
}

/** First row or null. */
export async function q1<T = Record<string, any>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

/** Run several statements atomically (non-interactive transaction). */
export async function tx(statements: { text: string; params?: unknown[] }[]) {
  const sql = client();
  return sql.transaction(statements.map((s) => sql.query(s.text, (s.params ?? []) as any[])));
}
