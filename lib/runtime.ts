/** True inside a Cloudflare Worker (including wrangler dev / miniflare). */
export function onWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}
