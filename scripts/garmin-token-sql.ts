import fs from "fs";
import { tokenInsertSql } from "../lib/garmin/token-sql";

const file = process.argv[2];
if (!file) {
  process.stderr.write("Usage: tsx scripts/garmin-token-sql.ts /tmp/garmin-tokens.json\n");
  process.exit(1);
}
process.stdout.write(tokenInsertSql(fs.readFileSync(file, "utf8")));
