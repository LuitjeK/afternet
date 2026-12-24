/// <reference types="next/image-types/global" />

// The faces of the game: your captains, the generals and the leaders. Painted once and shipped with the game as small
// images, see docs/FRONTIER.md, "How people are drawn". Everybody is looked up by name, because saves and messages hold names.

import type { StaticImageData } from "next/image";
import ansel from "./portraits/ansel.webp";
import clans from "./portraits/clans.webp";
import combine from "./portraits/combine.webp";
import curator from "./portraits/curator.webp";
import drift from "./portraits/drift.webp";
import hale from "./portraits/hale.webp";
import hammer from "./portraits/hammer.webp";
import ibo from "./portraits/ibo.webp";
import joss from "./portraits/joss.webp";
import linnea from "./portraits/linnea.webp";
import mara from "./portraits/mara.webp";
import mason from "./portraits/mason.webp";
import osric from "./portraits/osric.webp";
import rask from "./portraits/rask.webp";
import rhea from "./portraits/rhea.webp";
import solenne from "./portraits/solenne.webp";
import teodora from "./portraits/teodora.webp";
import thief from "./portraits/thief.webp";

export const FACES: Record<string, StaticImageData> = {
  "Mara Ilves": mara, "Joss Okafor-Lind": joss, "Teodora Brandt": teodora, "Ansel Quist": ansel,
  "Rhea Saldana-Voss": rhea, "Ibo Tamsen": ibo, "Linnea Marchetti": linnea, "Osric Fenn": osric,
  "Marshal Oda Vann": hammer, "Captain Sil Toller": thief, "Archivist Keel": mason,
  "Commander Corvin Hale": hale, "Commander Yara Solenne": solenne, "Commander Nox Rask": rask,
  "Ilse Tessar": combine, "Dagna Korr": clans, "Old Sem": drift, "The Curator": curator,
};

/** Small faces come closer, so you still see who it is. `state` shows on the picture itself. */
export function Face({ name, size = 48, state }: { name: string; size?: number; state?: "hurt" | "held" }) {
  const img = FACES[name];
  if (!img) return null;
  return (
    <span className={`face${size < 80 ? " near" : ""}${state ? ` ${state}` : ""}`} style={{ width: size, height: size }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static site: there is no server to resize images */}
      <img src={img.src} alt="" width={size} height={size} loading="lazy" decoding="async" />
    </span>
  );
}
