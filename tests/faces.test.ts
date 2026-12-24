import { describe, expect, it } from "vitest";
import { FACES } from "@/components/frontier/faces";
import { PEOPLE } from "@/game/frontier/captains";
import { GENERALS } from "@/game/frontier/generals";
import { LEADERS } from "@/game/frontier/leaders";
import { RIVALS } from "@/game/frontier/rivals";

describe("faces", () => {
  it("gives everybody with a name a face of their own", () => {
    const names = [...PEOPLE.map(([n]) => n), ...GENERALS.map((g) => g.name), ...Object.values(LEADERS).map((l) => l.name), ...RIVALS.map((r) => r.name)];
    expect(names.filter((n) => !FACES[n])).toEqual([]);
    expect(Object.keys(FACES).length).toBe(names.length);
  });
});
