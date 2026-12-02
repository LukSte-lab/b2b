/** Async SQL used by D1 on Workers and by better-sqlite3 in Node tests. */

export type SqlRow = Record<string, unknown>;

export interface SqlStatement {
  get(...args: unknown[]): Promise<unknown>;
  all(...args: unknown[]): Promise<unknown[]>;
  run(...args: unknown[]): Promise<{ changes: number }>;
}

export interface Sql {
  prepare(sql: string): SqlStatement;
  exec(sql: string): Promise<void>;
  /** Real BEGIN/COMMIT on better-sqlite3. Sequential on D1, which has no interactive transactions. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

export interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1Like {
  prepare(sql: string): D1Prepared;
  exec(sql: string): Promise<unknown>;
}

export function isNamedParams(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && !ArrayBuffer.isView(value);
}

/** Turn `@name` objects into positional `?` binds. D1 only accepts positional parameters. */
export function expand(sql: string, args: unknown[]): { sql: string; params: unknown[] } {
  if (args.length === 1 && isNamedParams(args[0])) {
    const named = args[0];
    const params: unknown[] = [];
    const next = sql.replace(/@([A-Za-z_][A-Za-z0-9_]*)/g, (_match, name: string) => {
      if (!Object.prototype.hasOwnProperty.call(named, name)) {
        throw new Error(`Missing SQL parameter @${name}`);
      }
      params.push(normalizeBind(named[name]));
      return "?";
    });
    return { sql: next, params };
  }
  return { sql, params: args.map((value) => normalizeBind(value)) };
}

export function normalizeBind(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) return new Uint8Array(value);
  return value;
}

export function normalizeRow<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const record = row as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (value instanceof ArrayBuffer) record[key] = Buffer.from(value);
    else if (value instanceof Uint8Array && !Buffer.isBuffer(value)) record[key] = Buffer.from(value);
  }
  return row;
}

export function fromD1(d1: D1Like): Sql {
  return {
    prepare(sql: string): SqlStatement {
      return {
        async get(...args: unknown[]) {
          const bound = expand(sql, args);
          const statement = bound.params.length ? d1.prepare(bound.sql).bind(...bound.params) : d1.prepare(bound.sql);
          const row = await statement.first();
          return row == null ? undefined : normalizeRow(row);
        },
        async all(...args: unknown[]) {
          const bound = expand(sql, args);
          const statement = bound.params.length ? d1.prepare(bound.sql).bind(...bound.params) : d1.prepare(bound.sql);
          const result = await statement.all();
          return (result.results ?? []).map((row) => normalizeRow(row));
        },
        async run(...args: unknown[]) {
          const bound = expand(sql, args);
          const statement = bound.params.length ? d1.prepare(bound.sql).bind(...bound.params) : d1.prepare(bound.sql);
          const result = await statement.run();
          return { changes: result.meta?.changes ?? 0 };
        },
      };
    },
    async exec(sql: string) {
      await d1.exec(sql);
    },
    transaction(fn) {
      return fn();
    },
  };
}
