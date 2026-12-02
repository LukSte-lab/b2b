import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// OpenNext copies .env.local into the Worker as a fallback. Production secrets
// come from `wrangler secret put` only, so hide env files for the duration of the build.
const root = process.cwd();
const parked = [];
for (const name of fs.readdirSync(root)) {
  if (!name.startsWith(".env") || name.endsWith(".example")) continue;
  const from = path.join(root, name);
  if (!fs.statSync(from).isFile()) continue;
  const to = path.join(os.tmpdir(), `b2b-parked-${process.pid}-${name}`);
  fs.renameSync(from, to);
  parked.push([from, to]);
}

let status = 1;
try {
  const result = spawnSync("npx", ["opennextjs-cloudflare", "build"], { stdio: "inherit", cwd: root });
  status = result.status ?? 1;
} finally {
  for (const [from, to] of parked.reverse()) {
    if (!fs.existsSync(from)) fs.renameSync(to, from);
    else fs.rmSync(to, { force: true });
  }
}
process.exit(status);
