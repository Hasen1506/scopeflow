import pg from 'pg';

pg.types.setTypeParser(20, value => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error('Database integer exceeds safe range');
  return number;
});

function poolSize() {
  const value = Number(process.env.PG_POOL_MAX || 15);
  return Number.isInteger(value) && value >= 2 && value <= 100 ? value : 15;
}

/**
 * Where the database is. Cloud Run (AI Studio) hands over SQL_HOST and its companions, a private socket or address;
 * everywhere else it is one DATABASE_URL. Only this differs: pool, schema, guards and migrations are the same.
 */
function destination(url) {
  const env = process.env;
  if (!url && env.SQL_HOST && env.SQL_USER && env.SQL_DB_NAME) {
    return { host: env.SQL_HOST, user: env.SQL_USER, password: env.SQL_PASSWORD, database: env.SQL_DB_NAME };
  }
  if (!url) throw new Error('DATABASE_URL is required');
  const at = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(at.protocol)) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(at.hostname);
  // Apply transport settings explicitly: URI sslmode=require must not disable certificate verification.
  for (const name of ['sslmode', 'channel_binding', 'sslrootcert']) at.searchParams.delete(name);
  return { connectionString: at.href, ssl: local ? false : { rejectUnauthorized: true }, enableChannelBinding: true };
}

export function createPool(url = process.env.DATABASE_URL) {
  // SF-05: 5 slots starved every tenant behind one slow transaction.
  const pool = new pg.Pool({ ...destination(url), max: poolSize(), connectionTimeoutMillis: 15000, idleTimeoutMillis: 20000 });
  pool.on('error', () => console.error('An idle PostgreSQL connection was closed; new requests will reconnect.'));
  return pool;
}

// LED-01: both ways of connecting (DATABASE_URL, or the SQL_* variables Cloud Run provides) use the same
// `scopeflow` schema. SQL_* used to rewrite every statement to `public`, which lost the triggers that
// protect signed records. A database filled that way is moved by `npm run db:adopt-public`.
function executor(connection, pool) {
  async function unsafe(text, values = []) {
    const result = await connection.query(text, values);
    if (Array.isArray(result)) return result.map(item => Object.assign(item.rows, { count: item.rowCount ?? 0 }));
    return Object.assign(result.rows, { count: result.rowCount ?? 0 });
  }
  const sql = (parts, ...values) => unsafe(parts.reduce((query, part, i) => query + (i ? '$' + i : '') + part, ''), values);
  sql.unsafe = unsafe;
  sql.end = () => pool.end();
  sql.begin = async (callback, mode) => {
    const connection = await pool.connect();
    try {
      await connection.query(mode === 'ISOLATION LEVEL REPEATABLE READ READ ONLY' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
      const result = await callback(executor(connection, pool));
      await connection.query('COMMIT');
      return result;
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally { connection.release(); }
  };
  return sql;
}
export function createConnection(url = process.env.DATABASE_URL) {
  const pool = createPool(url);
  return executor(pool, pool);
}
const key = Symbol.for('scopeflow.postgres');
export function getPool() {
  globalThis[key] ??= createPool();
  return globalThis[key];
}
export function getConnection() { return executor(getPool(), getPool()); }
