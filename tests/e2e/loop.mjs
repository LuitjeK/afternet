// End-to-end smoke test of the First Contact loop against a running dev server + local Supabase.
// Usage: node tests/e2e/loop.mjs [baseUrl]
// Fast-forwards time by editing timestamps in the local database (never run against production).
import { chromium } from "playwright-core";
import postgres from "postgres";

const base = process.argv[2] ?? "http://localhost:3000";
const sql = postgres(process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const alias = `tester${Date.now() % 100000}`;
const shots = process.env.SHOTS ?? "/tmp/shots";
const step = (s) => console.log(`✓ ${s}`);

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));

try {
  // 1–3: register, enter, receive a planet
  await page.goto(`${base}/register`);
  await page.fill("#code", "firstcontact");
  await page.fill("#alias", alias);
  await page.fill("#email", `${alias}@example.test`);
  await page.fill("#password", "correct-horse-battery");
  await page.click("button:has-text('Enter the universe')");
  await page.waitForSelector(`text=${alias}`, { timeout: 20000 });
  step(`registered ${alias} and entered the universe`);
  await page.screenshot({ path: `${shots}/e2e-1-command.png` });

  // 4: build a mine
  await page.goto(`${base}/#planet`);
  await page.click("button:has-text('Upgrade to 1') >> nth=0");
  await page.waitForSelector("text=Upgrading to 1");
  step("metal extractor upgrade queued");

  // 5: fast-forward: finish the build, check production
  const [p] = await sql`select pr.id from profiles pr where alias = ${alias}`;
  await sql`update queue_items set finishes_at = now() - interval '1 second', started_at = now() - interval '2 minutes' where player_id = ${p.id} and status = 'active'`;
  await page.reload();
  await page.waitForSelector("text=Metal Extractor lv 1", { timeout: 15000 }).catch(() => {});
  const [b] = await sql`select level from buildings b join planets pl on pl.id = b.planet_id where pl.owner_id = ${p.id} and type = 'metal_extractor'`;
  if (b.level !== 1) throw new Error("building did not complete");
  step("building completed after its timer");

  // 6: research (needs data: give the tester a little)
  await sql`update planets set data = 500, minerals = 1000 where owner_id = ${p.id}`;
  await page.goto(`${base}/#research`);
  await page.reload();
  await page.click("button:has-text('Start') >> nth=0");
  await page.waitForSelector("text=Researching level 1");
  step("research started");

  // 7–8: galaxy map, launch a scan
  await page.goto(`${base}/#galaxy`);
  await page.reload();
  const [home] = await sql`select system_id from planets where owner_id = ${p.id}`;
  const [det] = await sql`select subject_id from knowledge where player_id = ${p.id} and subject_type = 'system' and state = 'detected' limit 1`;
  await page.goto(`${base}/#explore`);
  await page.reload();
  await page.selectOption("#target", det.subject_id);
  await page.click("button:has-text('Launch')");
  await page.waitForSelector("text=Probe launched", { timeout: 10000 });
  step(`scan launched from ${home.system_id} to ${det.subject_id}`);

  // Duplicate-resolution guard: two concurrent refreshes after arrival must resolve the mission once.
  await sql`update missions set arrives_at = now() - interval '1 second' where player_id = ${p.id} and status = 'in_flight'`;
  await Promise.all([page.reload(), page.context().newPage().then((p2) => p2.goto(base))]);
  await page.waitForTimeout(1500);
  const missions = await sql`select status, result from missions where player_id = ${p.id}`;
  if (missions.length !== 1 || missions[0].status !== "resolved") throw new Error("mission not resolved exactly once");
  step(`9: mission resolved once: ${missions[0].result.title}`);

  // Survey a revealed planet and get a discovery
  const [planet] = await sql`select subject_id from knowledge where player_id = ${p.id} and subject_type = 'planet' and state = 'scanned' and subject_id like ${det.subject_id + "%"} limit 1`;
  if (planet) {
    await page.goto(`${base}/#explore`);
    await page.reload();
    await page.click("button[role=tab]:has-text('Survey')");
    await page.selectOption("#target", planet.subject_id);
    await page.click("button:has-text('Launch')");
    await page.waitForSelector("text=Probe launched", { timeout: 10000 });
    await sql`update missions set arrives_at = now() - interval '1 second' where player_id = ${p.id} and status = 'in_flight'`;
    await page.reload();
    await page.waitForTimeout(1000);
    const [d] = await sql`select discovery_id, is_first from player_discoveries where player_id = ${p.id}`;
    step(`discovered ${d.discovery_id} (first: ${d.is_first})`);
    await page.screenshot({ path: `${shots}/e2e-2-explore.png`, fullPage: false });

    // 10: share the discovery
    await page.goto(`${base}/#explore`);
    await page.reload();
    await page.click("button:has-text('Share in #universe') >> nth=0");
    await page.waitForSelector("text=shared discovery", { timeout: 10000 });
    step("10: discovery shared in #universe");
  }

  // Chat persists
  await page.goto(`${base}/#comms`);
  await page.fill("input[aria-label=Message] >> nth=0", "hello from the e2e test");
  await page.press("input[aria-label=Message] >> nth=0", "Enter");
  await page.waitForSelector("text=hello from the e2e test");
  await page.reload();
  await page.waitForSelector("text=hello from the e2e test");
  step("chat message persisted across reload");
  await page.screenshot({ path: `${shots}/e2e-3-comms.png` });

  // 11: organization
  await sql`update planets set metals = 2000 where owner_id = ${p.id}`;
  await page.goto(`${base}/#org`);
  await page.reload();
  const tag = `T${Math.floor(Math.random() * 900 + 100)}`;
  await page.fill("#org-name", `Test Relay ${tag}`);
  await page.fill("#org-tag", tag);
  await page.click("button:has-text('Found organization')");
  await page.waitForSelector("text=Members", { timeout: 10000 });
  step("11: organization founded");

  // 12: return later: production accrued while offline
  const [before] = await sql`select metals, resources_at from planets where owner_id = ${p.id}`;
  await sql`update planets set resources_at = resources_at - interval '3 hours' where owner_id = ${p.id}`;
  await page.goto(base);
  await page.waitForTimeout(800);
  const [after] = await sql`select metals from planets where owner_id = ${p.id}`;
  if (!(after.metals >= before.metals + 85)) throw new Error(`no offline production (${before.metals} → ${after.metals})`);
  step(`12: 3 hours offline produced ${Math.round(after.metals - before.metals)} metals`);

  // Mobile layout
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/#galaxy`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${shots}/e2e-4-mobile-galaxy.png` });
  step("mobile galaxy rendered");
  console.log("\nALL STEPS PASSED");
} catch (e) {
  console.error("FAILED:", e.message);
  await page.screenshot({ path: `${shots}/e2e-fail.png` });
  process.exitCode = 1;
} finally {
  await browser.close();
  await sql.end();
}
