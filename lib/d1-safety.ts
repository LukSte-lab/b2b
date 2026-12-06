/** Compare D1 snapshots taken before and after a deploy. Pure, so tests do not need wrangler. */

export type TableSnapshot = {
  name: string;
  count: number;
  /** Stable row identities (ids, dates, or composite keys). Not used for secret-bearing tables. */
  keys: string[];
};

export type DbSnapshot = {
  takenAt: string;
  tables: TableSnapshot[];
  /** Latest meals, body rows, and plan days — values only, no tokens or photo bytes. */
  latest: Record<string, unknown[]>;
};

export type SafetyDiff = {
  ok: boolean;
  vanished: { table: string; keys: string[] }[];
  countDrops: { table: string; before: number; after: number }[];
  messages: string[];
};

/** Tables whose row values must never be copied into the sidecar (tokens, photo blobs). Counts still compared. */
export const REDACTED_TABLES = new Set(["garmin_tokens", "photos"]);

export function compareSnapshots(before: DbSnapshot, after: DbSnapshot): SafetyDiff {
  const afterBy = new Map(after.tables.map((table) => [table.name, table]));
  const vanished: SafetyDiff["vanished"] = [];
  const countDrops: SafetyDiff["countDrops"] = [];
  const messages: string[] = [];

  for (const table of before.tables) {
    const next = afterBy.get(table.name);
    if (!next) {
      vanished.push({ table: table.name, keys: table.keys });
      messages.push(`Table ${table.name} is missing after the deploy.`);
      continue;
    }
    if (next.count < table.count) {
      countDrops.push({ table: table.name, before: table.count, after: next.count });
      messages.push(`${table.name} shrank from ${table.count} to ${next.count} rows.`);
    }
    if (REDACTED_TABLES.has(table.name)) continue;
    const remaining = new Set(next.keys);
    const lost = table.keys.filter((key) => !remaining.has(key));
    if (lost.length) {
      vanished.push({ table: table.name, keys: lost });
      messages.push(`${table.name} lost ${lost.length} existing row(s): ${lost.slice(0, 8).join(", ")}${lost.length > 8 ? "…" : ""}.`);
    }
  }

  return { ok: vanished.length === 0 && countDrops.length === 0, vanished, countDrops, messages };
}

export function formatSafetyReport(diff: SafetyDiff): string {
  if (diff.ok) return "D1 safety check passed: no existing rows vanished.";
  return ["D1 safety check FAILED: existing data disappeared.", ...diff.messages].join("\n");
}
