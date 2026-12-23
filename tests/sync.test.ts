import { describe, expect, it } from "vitest";
import * as F from "@/game/frontier/engine";
import { exportCode } from "@/game/storage";
import { newCode, readCode, showCode, syncOnce, type Api, type Link } from "@/game/sync";

const T0 = Date.UTC(2026, 11, 22, 12);
const game = (alias = "tester") => F.newFrontier(alias, "", T0, 4242, "vael");
/** Behaves like the functions in supabase/migrations. */
function fake() {
  const rows = new Map<string, { rev: number; body: string }>();
  const api: Api = {
    pull: async (c, known) => { const r = rows.get(c); return r ? { rev: r.rev, body: r.rev !== known ? r.body : null, age: 60 } : null; },
    push: async (c, base, body) => {
      const r = rows.get(c);
      if (r && r.rev !== base) return { ok: false, rev: r.rev };
      rows.set(c, { rev: (r?.rev ?? 0) + 1, body });
      return { ok: true, rev: (r?.rev ?? 0) + 1 };
    },
  };
  return { api, rows };
}
const body = (alias?: string) => () => exportCode(game(alias), T0);

describe("Device sync", () => {
  it("codes survive small letters, spaces and mix-ups", () => {
    const c = newCode();
    expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{16}$/);
    expect(readCode(` ${showCode(c).toLowerCase()} `)).toBe(c);
    expect(readCode("OI23-4567-89AB-CDEF")).toBe("0123456789ABCDEF");
    expect(readCode("1234")).toBeNull();
  });

  it("one device sends, the other takes over, and nothing moves when nothing happened", async () => {
    const { api } = fake(), code = newCode();
    const a: Link = { code, rev: 0, dirty: true }, b: Link = { code, rev: 0, dirty: false };
    expect(await syncOnce(api, a, body("first"))).toEqual({ kind: "sent", rev: 1 });
    const got = await syncOnce(api, b, body());
    expect(got).toMatchObject({ kind: "take", rev: 1, game: { gameNow: T0 + 60_000, save: { alias: "first" } } });
    expect(await syncOnce(api, { ...b, rev: 1 }, body())).toEqual({ kind: "same", rev: 1 });
    expect(await syncOnce(api, { ...b, rev: 1, dirty: true }, body("second"))).toEqual({ kind: "sent", rev: 2 });
    expect(await syncOnce(api, { ...a, rev: 1, dirty: false }, body())).toMatchObject({ kind: "take", rev: 2, game: { save: { alias: "second" } } });
  });

  it("never overwrites what the other device did: that is your choice", async () => {
    const { api, rows } = fake(), code = newCode();
    await syncOnce(api, { code, rev: 0, dirty: true }, body("theirs"));
    const o = await syncOnce(api, { code, rev: 0, dirty: true }, body("mine"));
    expect(o).toMatchObject({ kind: "conflict", rev: 1, game: { save: { alias: "theirs" } } });
    expect(rows.get(code)!.rev).toBe(1);
    // Choosing this device sends it on top of the version you saw.
    expect(await syncOnce(api, { code, rev: 1, dirty: true }, body("mine"))).toEqual({ kind: "sent", rev: 2 });
  });

  it("leaves a game from a newer version alone, and a lost row comes back", async () => {
    const { api, rows } = fake(), code = newCode();
    rows.set(code, { rev: 4, body: await exportCode({ ...game(), version: 99 }, T0) });
    expect(await syncOnce(api, { code, rev: 3, dirty: true }, body())).toEqual({ kind: "newer" });
    rows.set(code, { rev: 4, body: await exportCode({ ...game(), version: 9 }, T0) });
    expect(await syncOnce(api, { code, rev: 3, dirty: true }, body())).toEqual({ kind: "old", rev: 4 });
    rows.clear();
    expect(await syncOnce(api, { code, rev: 4, dirty: false }, body())).toEqual({ kind: "sent", rev: 1 });
  });
});
