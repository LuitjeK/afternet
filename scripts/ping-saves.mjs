// Keeps the free Supabase project awake (.github/workflows/keep-saves-awake.yml). It pauses after a week with
// hardly any database use; a few requests a day are enough. Asks for links that don't exist, so it reads
// nothing of anybody and stores nothing.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const src = readFileSync(new URL("../src/game/sync.ts", import.meta.url), "utf8");
const url = src.match(/const URL = "([^"]+)"/)?.[1], key = src.match(/const KEY = "([^"]+)"/)?.[1];
if (!url || !key) throw new Error("The address or key is not in src/game/sync.ts any more.");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask() {
  const r = await fetch(`${url}save_pull`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ link: `PING-${randomUUID().slice(0, 30)}`, known: 0 }),
  });
  const text = await r.text();
  if (!r.ok || text.trim() !== "null") throw new Error(`${r.status} ${text.slice(0, 200)}`);
}

for (let i = 0; i < 4; i++) {
  for (let attempt = 1; ; attempt++) {
    try { await ask(); break; } catch (e) {
      if (attempt === 4) { console.error("The save server doesn't answer. If it is paused: open the project on supabase.com and press Restore.\n", e.message); process.exit(1); }
      await wait(attempt * 15_000);
    }
  }
  await wait(2_000);
}
console.log("The save server is awake: 4 requests answered.");
