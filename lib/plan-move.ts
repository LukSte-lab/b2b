import type { DB } from "./db";
import { getPlanDay, listDaily, mergeDaily, swapPlanDays } from "./repo";

/**
 * Move a missed session onto a free day by exchanging the two days' session content.
 * The free day gets the missed session as "planned"; the missed day takes the free day's
 * (rest/optional) content and is marked skipped.
 */
export async function movePlanSession(db: DB, from: string, to: string) {
  await swapPlanDays(db, from, to);
  const setStatus = (date: string, status: string, note: string) =>
    db.prepare("UPDATE plan_days SET status = ?, swap_note = ? WHERE date = ?").run(status, note, date);
  await setStatus(to, "planned", `Moved from ${from}`);
  await setStatus(from, "skipped", `Moved to ${to}`);
  const daily = await listDaily(db);
  for (const [date, adherence] of [
    [to, "planned"],
    [from, "skipped"],
  ] as const) {
    if (daily.some((d) => d.date === date && d.adherence === "swapped")) {
      await mergeDaily(db, date, { adherence });
    }
  }
  return [(await getPlanDay(db, from))!, (await getPlanDay(db, to))!];
}
