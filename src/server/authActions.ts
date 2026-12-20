"use server";

import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as t } from "./db";
import { env } from "./env";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { rateLimit } from "./rateLimit";
import { headers } from "next/headers";
import { HOME_SLOTS, systemById } from "@/game/content";
import { BUILDINGS, START_STOCK } from "@/game/config";
import { seedKnowledge, universeInfo } from "./game/engine";

export type FormState = { error?: string } | undefined;

const RESERVED = ["admin", "system", "afternet", "archive", "moderator", "null"];

const registerSchema = z.object({
  code: z.string().trim(),
  alias: z.string().trim().regex(/^[A-Za-z0-9_-]{3,16}$/, "Alias: 3–16 letters, digits, _ or -."),
  email: z.email("Enter a valid email address."),
  password: z.string().min(10, "Password: at least 10 characters.").max(72),
});

async function clientKey() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export async function register(_: FormState, form: FormData): Promise<FormState> {
  if (!(await rateLimit(`register:${await clientKey()}`, 5, 3600))) return { error: "Too many attempts. Try again later." };
  const parsed = registerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { code, alias, email, password } = parsed.data;
  if (!env.signupCode || code !== env.signupCode) return { error: "That invite code is not valid." };
  if (RESERVED.includes(alias.toLowerCase())) return { error: "That alias is reserved." };

  const taken = await db.select({ id: t.profiles.id }).from(t.profiles).where(sql`lower(${t.profiles.alias}) = lower(${alias})`);
  if (taken.length) return { error: "That alias is already taken." };

  // Accounts are created server-side (public sign-up stays disabled), so the invite code can't be bypassed.
  const admin = supabaseAdmin();
  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) return { error: error?.message?.includes("already") ? "An account with this email already exists." : "Could not create the account." };
  const userId = created.user.id;

  try {
    await db.transaction(async (tx) => {
      const u = await universeInfo(tx);
      const used = await tx.select({ systemId: t.planets.systemId, slot: t.planets.slot }).from(t.planets);
      const home = HOME_SLOTS.find((h) => !used.some((u) => u.systemId === h.systemId && u.slot === h.slot));
      if (!home) throw new Error("universe full");
      const now = new Date();
      await tx.insert(t.profiles).values({ id: userId, alias, lastSeenAt: now });
      const [planet] = await tx.insert(t.planets).values({
        ownerId: userId, systemId: home.systemId, slot: home.slot, name: `${systemById(home.systemId)?.name} ${home.slot}`,
        ...START_STOCK, resourcesAt: now,
      }).returning();
      await tx.insert(t.buildings).values(BUILDINGS.map((b) => ({ planetId: planet.id, type: b.id, level: b.id === "probe_bay" || b.id === "solar_array" ? 1 : 0 })));
      await tx.insert(t.probes).values({ playerId: userId, name: `Probe ${alias.slice(0, 2).toUpperCase()}-1` });
      await seedKnowledge(tx, userId, home.systemId, u.start, now);
      await tx.insert(t.archive).values({ kind: "join", text: `${alias} entered the universe at ${systemById(home.systemId)?.name}.`, at: now, actorId: userId });
    });
  } catch (e) {
    await admin.auth.admin.deleteUser(userId);
    console.error("[register]", e);
    return { error: e instanceof Error && e.message === "universe full" ? "The universe is full." : "Could not create your planet. Please try again." };
  }

  const supabase = await supabaseServer();
  await supabase.auth.signInWithPassword({ email, password });
  redirect("/");
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  if (!(await rateLimit(`login:${await clientKey()}`, 10, 600))) return { error: "Too many attempts. Wait a few minutes." };
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Wrong email or password." };
  redirect("/");
}

export async function logout() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}
