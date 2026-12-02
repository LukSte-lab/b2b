import fs from "fs";

const file = process.argv[2];
const dataset = process.argv[3];
if (!file) {
  console.error("Usage: npm run import -- ./garmin.json");
  console.error("       npm run import -- ./activities.csv activities");
  process.exit(1);
}

function fromEnvFile(name) {
  if (process.env[name]) return process.env[name];
  if (!fs.existsSync(".env.local")) return "";
  const line = fs
    .readFileSync(".env.local", "utf8")
    .split("\n")
    .find((entry) => entry.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : "";
}

const base = process.env.BASE_URL || "http://127.0.0.1:43123";
const key = fromEnvFile("IMPORT_API_KEY");
if (!key) {
  console.error("Set IMPORT_API_KEY");
  process.exit(1);
}

let payload = fs.readFileSync(file, "utf8");
if (file.endsWith(".csv")) {
  if (!dataset) {
    console.error("Name the dataset: plan, activities, daily, food, or body");
    process.exit(1);
  }
  payload = JSON.stringify({ dataset, csv: payload });
}

const response = await fetch(`${base}/api/v1/import`, {
  method: "POST",
  headers: {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  },
  body: payload,
});
const text = await response.text();
console.log(response.status, text);
if (!response.ok) process.exit(1);
