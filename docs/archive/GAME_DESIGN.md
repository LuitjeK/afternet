# AFTERNET — First Contact · Game Design

Status: **proposal** · All numbers are starting values to tune during the test. They live in one config file (`src/game/config.ts`) so balancing never needs a migration.

## 1. Core loop in time

| When | What the player does | What pulls them back |
|---|---|---|
| Minute 0–10 | Registers, names planet, queues Metal Extractor, reads first signal | First build finishes in ~2 min |
| Minute 10–30 | Builds Probe Bay, launches first Scan | Scan returns in ~15 min with a named discovery |
| Hour 1 | Starts research, joins `#universe`, shares discovery | Research + longer mission running |
| Day 1 evening | Survey of a distant planet returns, Archive shows another player's first discovery | New signal appeared overnight (world event) |
| Day 2+ | Deeper signals need research (Deep Scanning, Signal Analysis) | Story arc: fragments of the Precursor relay |

Design rule: **at any moment the player should have something running that finishes between 15 min and 8 h from now**, never forcing a login at a precise time.

## 2. Resources

| Resource | Type | Source | Main use |
|---|---|---|---|
| Metals | Stockpile | Metal Extractor | Buildings, probes |
| Minerals | Stockpile | Mineral Refinery | Buildings, research |
| Data | Stockpile | Data Uplink, discoveries | Research, deep missions |
| Energy | **Balance** (produced − consumed) | Solar Array | Powers other buildings |

**Why energy is a balance:** it gives a real planning decision ("upgrade the mine or the power first?") without a fourth pile of numbers. If consumption exceeds production, all production is scaled by `produced / consumed`. The UI shows this clearly in amber.

Starting stock: 500 Metals, 300 Minerals, 50 Data. Base trickle (no buildings): 30 Metals/h, 15 Minerals/h.

## 3. Buildings (6)

`cost(level) = base × 1.6^(level−1)` · `time(level) = baseTime × 1.7^(level−1)` · Max level in test: 12.

| Building | Base cost (Met / Min / Data) | Base time | Effect per level | Energy use |
|---|---|---|---|---|
| Metal Extractor | 60 / 15 / 0 | 2 min | +40 × L × 1.1^L Metals/h | 10 × L |
| Mineral Refinery | 50 / 25 / 0 | 2 min | +25 × L × 1.1^L Minerals/h | 10 × L |
| Solar Array | 75 / 30 / 0 | 2 min | +22 × L × 1.1^L Energy | — |
| Data Uplink | 120 / 80 / 0 | 5 min | +6 × L × 1.1^L Data/h | 15 × L |
| Storage Depot | 200 / 100 / 0 | 6 min | Caps: 5,000 × 1.5^L per stockpile (L0 = 5,000) | — |
| Probe Bay | 150 / 100 / 20 | 8 min | +1 probe slot per level; unlocks missions | 5 × L |

Rough timer check: level 5 ≈ 17 min, level 8 ≈ 1.4 h, level 12 ≈ 11 h. Good spread for a 14-day test.

Storage: production stops at the cap (no loss of existing stock). Discovery rewards may exceed the cap (they're rare and should feel good).

## 4. Research (8)

Single research queue per player. `cost(level) = base × 1.8^(level−1)`.

| Tech | Max | Effect | Unlocks |
|---|---|---|---|
| Survey Optics | 3 | −10% mission duration / level | — |
| Deep Scanning | 3 | +1 scan range (jumps) / level | Systems farther from home |
| Signal Analysis | 3 | Can investigate signals of strength ≤ level | Signals |
| Probe Shielding | 2 | Probes survive hazardous discoveries | Hazard sites |
| Efficient Extraction | 5 | +5% Metals & Minerals | — |
| Energy Grid | 5 | +5% Energy | — |
| Data Compression | 3 | +10% Data, +1 Data reward per discovery | — |
| Xenolinguistics | 3 | Decodes Precursor fragments (story) | Story arc chapters |

## 5. Galaxy & fog of discovery

- 12 systems placed by hand on a 1000×1000 plane, connected by **jump lanes** (graph). Distance = number of jumps.
- 3 "settled" systems near the core host home planets (≈5 slots each, 15 players max).
- 9 frontier systems contain the ~20 discoverable planets + ~10 signals.
- Per-player knowledge state for each system/planet/signal:

`unknown` → `detected` (you know something is there) → `scanned` (planets & basic data visible) → `surveyed` (planet discovery revealed)

- Players start with their home system scanned and adjacent systems detected.
- Knowledge shared in chat is *text*. To get the state yourself you must send a probe — but sharing coordinates makes the trip safe and fast (see "Charted lanes" below). This makes sharing valuable without making it free.

**Charted lanes:** once any player has scanned a system, missions to it by others are 25% faster. Social benefit, credit goes to the first scanner in the Archive.

## 6. Probes & missions

- Probe cost: 100 Met / 60 Min / 10 Data, build time 3 min. Count limited by Probe Bay slots.
- Probe returns home after a mission and can be reused. Hazards can destroy it (unless Probe Shielding).

| Mission | Target | Duration (base) | Result |
|---|---|---|---|
| Scan system | detected system | 10 min + 15 min × jumps | Reveal planets & signals in system; Data reward |
| Survey planet | planet in scanned system | 20 min + 20 min × jumps | Planet discovery (text, reward, first-discoverer credit) |
| Investigate signal | signal | 30 min + 30 min × jumps, × strength | Signal event: lore, rare rewards, story progress, sometimes reveals a hidden system |

Mission resolution is deterministic from the discovery definition + a seeded roll stored at launch (so refreshing can't reroll).

## 7. Discoveries (content)

~30 handwritten entries for the test, each with: title, description (2–4 sentences, mysterious tone), kind, reward, first-discoverer bonus, optional follow-up unlock.

Kinds:
- **Planet traits** (20): e.g. *"Glass Plains of Vey-3 — the surface is fused silica in perfect hexagons. Too regular for geology."* Reward: Minerals + Data.
- **Signals** (8): repeating transmissions, a derelict beacon, a "mirror" of your own probe's signal returning 3 days early.
- **Hazards** (2): ion storm, gravitational shear. Probe lost without shielding; Data reward if survived.

### Story arc: "The Relay"
A light thread across the 14 days. Fragments of a Precursor message are found in signals. When the community collectively decodes 5 fragments (any players), a world event reveals a 13th hidden system, **Null Meridian**, visible to everyone. This rewards cooperation and gives everyone a reason to talk.

## 8. World events (the universe keeps moving)

Scripted, scheduled, run by the server scheduler. Examples for the 14-day test:

| Day | Event |
|---|---|
| 2 | A new weak signal appears in a frontier system (for everyone) |
| 4 | Ion storm in system X: missions there +50% duration for 24 h |
| 6 | Signal "Choir" begins to fade — must be investigated within 48 h |
| 8 | Archive "anomaly": an entry appears authored by an unknown alias |
| Trigger | 5 fragments decoded → Null Meridian revealed |
| 12 | Final transmission; universe archived at day 14 |

Events are data rows (`world_events`) with `fires_at` and a `kind` + payload, so the admin can add/shift them during the test without deploying.

## 9. Reputation

`reputation = 10 × first discoveries + 2 × other discoveries + 5 × story fragments decoded + 1 × systems first-scanned`. Shown on profile, in the user list, and as a title tier (Drifter < Surveyor < Cartographer < Archivist). Purely recognition, no gameplay power.

## 10. Organizations

Create (costs 500 Metals — tiny sink, prevents spam), name + tag, description. Open join. Founder can remove members. Members see each other's discovery journals (the one gameplay benefit). One org per player.

## 11. Anti-patterns we deliberately avoid
No daily login rewards, no streaks, no FOMO timers shorter than 48 h, no push notifications, no paid speed-ups, no loss of progress from being offline.
