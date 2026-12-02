import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { initRaw, type RawDb } from "./db";
import { expand, type Sql, type SqlStatement } from "./sql";

/** Node-only database. Loaded dynamically so the Worker bundle never evaluates the native module. */
export function openSqlite(file: string): Sql {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const raw = new Database(file);
  raw.pragma("journal_mode = WAL");
  raw.pragma("foreign_keys = ON");
  initRaw(raw as unknown as RawDb);
  return wrap(raw);
}

function wrap(raw: Database.Database): Sql {
  return {
    prepare(sql: string): SqlStatement {
      return {
        async get(...args: unknown[]) {
          const bound = expand(sql, args);
          return raw.prepare(bound.sql).get(...bound.params);
        },
        async all(...args: unknown[]) {
          const bound = expand(sql, args);
          return raw.prepare(bound.sql).all(...bound.params);
        },
        async run(...args: unknown[]) {
          const bound = expand(sql, args);
          const result = raw.prepare(bound.sql).run(...bound.params);
          return { changes: result.changes };
        },
      };
    },
    async exec(sql: string) {
      raw.exec(sql);
    },
    async transaction<T>(fn: () => Promise<T>): Promise<T> {
      raw.exec("BEGIN");
      try {
        const value = await fn();
        raw.exec("COMMIT");
        return value;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
