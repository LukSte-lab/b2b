export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startGarminScheduler } = await import("./lib/garmin/job");
    startGarminScheduler();
  }
}
