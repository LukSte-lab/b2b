import fs from "fs";
import puppeteer from "puppeteer-core";

function localPasscode() {
  if (process.env.APP_PASSCODE) return process.env.APP_PASSCODE;
  const line = fs.readFileSync(".env.local", "utf8").split("\n").find((entry) => entry.startsWith("APP_PASSCODE="));
  return line ? line.slice("APP_PASSCODE=".length).trim() : "";
}

const passcode = localPasscode();
const base = process.env.BASE_URL || "http://127.0.0.1:43123";
const out = process.env.SHOT_DIR || "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

const chrome = ["/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((path) =>
  fs.existsSync(path),
);
if (!chrome) throw new Error("Chrome not found");

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

async function shot(name) {
  await new Promise((resolve) => setTimeout(resolve, 400));
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log("shot", name);
}

await page.goto(`${base}/login`, { waitUntil: "networkidle0" });
await page.waitForSelector("#passcode");
await shot("login");
await page.type("#passcode", passcode);
await page.click("button[type=submit]");
await page.waitForFunction(() => document.body.innerText.includes("Shoulders"), { timeout: 20000 });
await shot("today");

await page.goto(`${base}/plan`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Eight weeks"));
await shot("plan");
const pre = await page.$$("button");
for (const button of pre) {
  const text = await button.evaluate((node) => node.textContent.trim());
  if (text === "Pre") await button.click();
}
await page.waitForFunction(() => document.body.innerText.includes("Before the block"));
await shot("plan-history");

await page.goto(`${base}/log`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Recovery"));
await shot("log");

await page.goto(`${base}/fuel`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Nothing logged yet"));
await shot("fuel");

await page.goto(`${base}/body`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("93.1"));
await shot("body");

await page.goto(`${base}/progress`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Adherence"));
await shot("progress");

await page.goto(`${base}/more`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Dates and honey"));
await shot("more");

// Exercise the write paths, then put the database back.
await page.goto(`${base}/`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Done"));
const buttons = await page.$$("button");
let done;
for (const button of buttons) {
  const text = await button.evaluate((node) => node.textContent);
  if (text && text.trim() === "Done") done = button;
}
await done.click();
await page.waitForFunction(() => document.body.innerText.includes("planned") === false, { timeout: 10000 }).catch(() => {});
await new Promise((r) => setTimeout(r, 800));

const cookie = (await page.cookies()).find((item) => item.name === "b2b_session");
const headers = { cookie: `b2b_session=${cookie.value}`, "content-type": "application/json" };

async function call(path, init = {}) {
  const response = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const today = await call("/api/v1/today?date=2026-12-02");
if (today.plan.status !== "done") throw new Error(`status stayed ${today.plan.status}`);
await call("/api/v1/plan/2026-12-02", { method: "PATCH", body: JSON.stringify({ status: "planned" }) });

const meal = await call("/api/v1/food", {
  method: "POST",
  body: JSON.stringify({
    date: "2026-12-02",
    time: "07:10",
    mealType: "breakfast",
    foods: "Eggs, rice, dates",
    portions: "2 eggs, 150 g rice, 2 dates",
    kcal: 520,
    proteinG: 28,
    carbsG: 62,
    fatG: 16,
    confidence: "high",
    note: "Pre-gym",
  }),
});
const fuel = await call("/api/v1/food?date=2026-12-02");
if (fuel.logged.kcal !== 520) throw new Error(`kcal ${fuel.logged.kcal}`);
await page.goto(`${base}/fuel?date=2026-12-02`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Eggs, rice, dates"));
await shot("fuel-logged");
await call(`/api/v1/food/${meal.id}`, { method: "DELETE" });

const activity = await call("/api/v1/activities", {
  method: "POST",
  body: JSON.stringify({
    date: "2026-12-02",
    kind: "gym",
    name: "Chest & triceps",
    durationMin: 48,
    avgHr: 118,
    trainingLoad: 32,
    notes: "Left 2 reps in reserve",
  }),
});
await page.goto(`${base}/log?date=2026-12-02`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.body.innerText.includes("Left 2 reps"));
await shot("log-filled");
await call(`/api/v1/activities/${activity.id}`, { method: "DELETE" });

const measure = await call("/api/v1/body", {
  method: "POST",
  body: JSON.stringify({ date: "2026-12-02", waistCm: 98, note: "Check tape" }),
});
await call(`/api/v1/body/${measure.id}`, { method: "DELETE" });

const swapped = await call("/api/v1/plan/swap", {
  method: "POST",
  body: JSON.stringify({ a: "2026-12-08", b: "2026-12-10" }),
});
if (swapped.days[0].km !== 6) throw new Error("swap did not move Thursday onto Tuesday");
await call("/api/v1/plan/swap", { method: "POST", body: JSON.stringify({ a: "2026-12-08", b: "2026-12-10" }) });
for (const date of ["2026-12-08", "2026-12-10"]) {
  await call(`/api/v1/plan/${date}`, { method: "PATCH", body: JSON.stringify({ status: "planned", swapNote: null }) });
}
const restored = await call("/api/v1/today?date=2026-12-08");
if (restored.plan.km !== 6 || restored.plan.status !== "planned") {
  throw new Error(`swap did not restore, km=${restored.plan.km} status=${restored.plan.status}`);
}

const exported = await fetch(`${base}/api/v1/export?dataset=plan&format=csv`, { headers });
const csv = await exported.text();
if (!csv.startsWith("date,week")) throw new Error(csv.slice(0, 80));

const finalToday = await call("/api/v1/today?date=2026-12-02");
if (finalToday.plan.status !== "planned") throw new Error("left today marked");
if (finalToday.foods.length || finalToday.activities.length) throw new Error("left test rows behind");

console.log("errors", errors.filter((line) => !line.includes("favicon")));
await browser.close();
console.log("ok");
