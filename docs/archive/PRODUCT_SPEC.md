# AFTERNET — First Contact · Product Spec

Status: **proposal, awaiting approval** · Version 0.1 · 2026-12-20

## 1. What First Contact must prove

One question: **after one session, do testers want to come back tomorrow?**

Everything in this spec serves the 12-step loop from the brief. Anything that doesn't make that loop better is out of scope for this test, even if it is core to AFTERNET later.

The hypothesis we are testing:

> A slow, mysterious universe where your planet quietly grows while you're away, and where every mission might reveal something nobody has seen before, is enough to pull 5–15 people back daily for two weeks, without combat.

## 2. Test parameters (proposed)

| Parameter | Proposal | Why |
|---|---|---|
| Testers | 5–15, invite-only (invite codes) | Controlled, no public signup to defend |
| Test length | 14 days, one universe, then archived | Long enough for "return tomorrow", short enough to iterate |
| Game speed | Short timers: builds 1–60 min, missions 15 min–8 h | Testers check in 1–3× a day; something must finish between visits |
| Platforms | Desktop first, fully usable on mobile web | Mobile is where people "check in" |
| Language | English UI | Matches the brief; confirm |
| Combat | **None** | See §5 |
| Cost to run | €0–€25/month | Free tiers, optional Supabase Pro for backups |

## 3. Smallest viable feature set

### Must have (the loop breaks without it)

**A. Identity**
- Register with email + password using an invite code, choose a unique alias (3–16 chars, letters/digits/`_-`).
- Profile page: alias, joined date, short bio, reputation, organization, discovery history.
- Reputation in v1 = a simple score derived from discoveries (first discoveries count more). No voting, no karma from other players.

**B. Home planet**
- Assigned on registration in a "settled" system near the galaxy core.
- Planet screen: name (renamable once), type, resources, production per hour, storage caps, buildings, construction queue (1 slot).

**C. Economy**
- Four resources: Metals, Minerals, Data (stockpiles) and Energy (a balance, not a stockpile — see GAME_DESIGN §2).
- 6 buildings, ~8 research projects, 1 build queue + 1 research queue.
- All values computed server-side from timestamps; production continues offline.

**D. Exploration**
- One galaxy map, 12 star systems, ~20 discoverable planets, ~10 unknown signals.
- Fog of discovery per player: unknown → signal → scanned → surveyed.
- Probes as the only "ship". Three mission types: Scan system, Survey planet, Investigate signal.
- Handwritten discoveries with text, rewards and first-discoverer credit.
- A shared **Archive** (universe log) recording first discoveries and world events.

**E. Communication**
- IRC-style channels: `#universe` (public), `#org-<tag>` (organization), and direct messages.
- Persistent history, realtime delivery, basic presence (online / away / last seen).
- "Share discovery" posts a rich discovery card into a channel.

**F. Organizations**
- Create (name + 3–4 char tag), join (open join in v1), leave, member list, org channel.

**G. A living universe**
- Scheduled world events (scripted): new signals appear, a signal fades, a hidden system reveals itself after collective progress. This is what makes "return later and find the universe has changed" true.

### Should have (for the test, built in Phase 4)
- Invite codes + admin page (users, missions, world events, grant/repair state).
- In-game feedback button (writes to DB, screenshot optional later).
- Basic usage metrics (sessions, loop step reached, retention by day).
- Nightly database backup.

### Explicitly out of scope for First Contact
Combat, fleets other than probes, trade/market, colonizing additional planets, diplomacy, org ranks/permissions beyond founder, multiple galaxies, notifications/email digests, OAuth/social login, mobile apps, monetisation.

## 4. Main screens

| Screen | Purpose |
|---|---|
| **Command** (home) | Status at a glance: resources, queues, missions in flight, new Archive entries since last visit, chat snippet. The "what changed while I was away" screen. |
| **Planet** | Buildings, upgrade costs/timers, production breakdown, storage. |
| **Research** | Tech list, costs, current project. |
| **Galaxy map** | 12 systems, fog, signals, probe routes in flight. Tap a system → system panel with its planets. |
| **Exploration** | Probe bay, launch mission, active missions with countdowns, mission reports. |
| **Archive** | Universe log + your discovery journal. |
| **Comms** | IRC-style channels, DMs, user list with presence. |
| **Profile** | Own/other player profile, reputation, discoveries, org. |
| **Organization** | Create/join, members, link to org channel. |

On desktop: left rail navigation, main panel, collapsible comms dock on the right (IRC feel). On mobile: bottom tab bar (Command, Map, Explore, Comms, More).

## 5. Assumptions I'm challenging

1. **No combat in First Contact.** Combat brings balancing, griefing and "must be online" pressure, which violates principles 3 and 9 with 15 testers. Interaction in v1 is cooperative-competitive: racing for first discovery, sharing coordinates, pooling knowledge in orgs. If the loop is fun without combat, combat later is a bonus; if it isn't, combat would only have hidden the problem.
2. **Content is the real product, not code.** "Something new to discover" depends on ~30 well-written discoveries and a small story arc. I propose we treat writing discoveries as a first-class milestone, not filler.
3. **PixiJS is not needed.** 12 systems render perfectly as SVG in React, are accessible, and work on mobile. Revisit at ~200+ systems.
4. **Private messages are cheap if chat is channel-based.** A DM is just a channel with two members, so DMs are in scope at almost no extra cost.
5. **"Reliable background jobs" are mostly unnecessary.** Production and queue completion are computed lazily from timestamps when anyone looks. Only world events and a safety sweep need a scheduler. This removes the biggest class of async bugs.
6. **Phase 2 shouldn't be a throwaway mockup.** Build the real Next.js app with a mock data layer, then swap in the real backend in Phase 3.

## 6. Success criteria (measurable)

- ≥ 80% of testers complete loop steps 1–9 in their first session.
- ≥ 60% of testers return on day 2; ≥ 40% active on day 7.
- ≥ 1 discovery shared in chat per active tester.
- At least 2 organizations formed.
- No resource/mission exploit found that we didn't fix within 24 h.
- Usable on a 375 px wide phone (all screens).

## 7. Decisions needed from Kevin

See the proposal summary. Short version: combat-free test (yes/no), test length & game speed, UI language, who owns the hosting accounts, GitHub repo.
