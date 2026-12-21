# Frontier

A second singleplayer run, next to First Contact, built from Kevin's picks in Plan 3 (A, 1.1–1.3, 2.1–2.2, 3.1–3.3, 4.1–4.3).
Goal: the tension of scanning a target, sending ships you might lose, and seeing an attack coming at you.

## Loop

1. **Scan** a planet in Sector 7 (coordinates `7:system:planet`, home `7:1:1`).
   - Surface scan: owner, loot, defences as a rough range (the range is skewed, so the middle is not the truth).
   - Defence scan: exact drones and turrets *at that moment*. Intel shows its age.
   - Activity scan: alert level and the chance they call for help.
   - Every scan can be noticed (10 / 30 / 20%, less with Quiet Scanners): alert +1, which means +15% defenders and +15% reinforcement chance. Alert drops 1 per 12 h.
2. **Send a fleet**: escorts (beat drones), strikers (beat turrets), landers (carry 250 each). Fleet speed = slowest ship. Fuel in Minerals.
3. **Reinforcements**: at launch a hidden roll decides if the planet calls for help. Halfway, you see it coming and choose: press on, turn back, or send more ships on afterburners (double fuel).
4. **Battle** in 3 rounds. Win only if every defender is gone; otherwise the survivors fly home.
5. **Landing orders** after a win: plunder (needs landers), salvage (needs a defence scan), copy archives (needs a surface scan), sabotage (needs an activity scan; heat −2), leave. Unavailable orders show why. No answer in 12 h = plunder if possible.
6. **Heat**: fights +1, plunder +2, salvage/archives +1, sabotage −2, cools 1 per day. At 4 the Remnant sends a raid (heat −3).
7. **Raids**: visible from launch with ETA. ETA starts at 12 h and drops 0.5 h per research level, never below 6 h. Defenders: ships at home + 2 turrets per Gun Platform level, Shield Generator blocks 10% per level. Surviving raiders take up to 30% of each stockpile. Buildings and the base are never lost (always recoverable).

Planets regrow loot over 48 h and rebuild losses over 24 h; each win makes that planet 10% stronger (max +50%).

## Code

- `src/game/frontier/` — pure engine (`engine.ts`), units and numbers (`config.ts`), sector generation (`sector.ts`), battles (`combat.ts`).
- `src/components/frontier/` — its own shell and screens. Storage keys `afternet.frontier.v1`, `afternet.frontier.clock.v1`, `afternet.mode.v1`.
- Production buildings and the economy (`economy.ts`, `hourlyRates`) are shared with First Contact.

## Later (Kevin's picks)

5.1 colonies and outposts, 5.2 a final boss in The Bastion.
