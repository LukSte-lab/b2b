import type { GarminTokens } from "./connect";

/** SQL that stores a garminconnect token dump in D1. The caller deletes the file afterwards. */
export function tokenInsertSql(raw: string): string {
  const parsed = JSON.parse(raw) as Partial<GarminTokens>;
  if (!parsed.di_token || !parsed.di_refresh_token || !parsed.di_client_id) {
    throw new Error("Token file is missing di_token, di_refresh_token, or di_client_id.");
  }
  const payload = JSON.stringify({
    di_token: parsed.di_token,
    di_refresh_token: parsed.di_refresh_token,
    di_client_id: parsed.di_client_id,
    display_name: parsed.display_name,
  });
  const literal = payload.replace(/'/g, "''");
  return `INSERT INTO garmin_tokens (id, json, updated_at) VALUES (1, '${literal}', datetime('now')) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at;\n`;
}
