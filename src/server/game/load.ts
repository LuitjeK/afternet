import "server-only";
import { eq } from "drizzle-orm";
import { db, schema as t } from "../db";
import { settlePlayer, sweep } from "./engine";
import { buildSnapshot } from "./snapshot";

/** Initial page load: advance the universe, settle this player, build their snapshot, mark them seen. */
export async function loadGame(userId: string) {
  await sweep(true);
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(t.profiles).where(eq(t.profiles.id, userId));
    if (!p) return null;
    const ctx = await settlePlayer(tx, userId);
    const snap = await buildSnapshot(tx, ctx, p.lastSeenAt.getTime());
    await tx.update(t.profiles).set({ lastSeenAt: new Date() }).where(eq(t.profiles.id, userId));
    return snap;
  });
}
