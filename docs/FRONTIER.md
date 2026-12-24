# Frontier

The game. It grew from Kevin's picks in Plans 3 to 6.
Goal: the tension of scanning a target, sending ships you might lose, and seeing an attack coming at you.

## The season (Plan 5, 2.1 and 3.2, `season.ts`)

- A season is 28 days in four acts: Arrival (day 1), Build-up (day 6), War (day 15), Reckoning (day 23). The calendar runs whether you play or not.
- Remnant garrisons are ×1 / 1.2 / 1.6 / 2 and raids ×0.8 / 1 / 1.4 / 1.8 per act. In War and Reckoning Heat never cools below 2 and 3, but always stays under the level at which they raid.
- Everything follows from the start time of the run, so the act is computed, never stored. Only the announcement is an event.
- Runs from before seasons (save version 8 and lower) have ended; the start screen says so and keeps their names.

## Races (4.1–4.3, `races.ts`)

| Race | Gift | Price | Trusts you (+25) | Distrusts you (−25) |
| --- | --- | --- | --- | --- |
| Hearthborn | Two buildings at once at home | Two breakthroughs to choose from instead of three | Combine | Drift |
| Vael | Every escort you order arrives as two | No Shield Generator | Clans | Combine |
| Ixen | See what a study brings; pay Data to look for others | Gifts win no trust | Drift | Clans |

## Requirements (5.1, `needs.ts`)

- At most two per thing: a building level, a breakthrough *area*, or both. Never one specific breakthrough, because offers are random.
- On screen (`Needs`) whatever is missing is a button to where you get it (`goGet` in `state.tsx`): a building opens on Base, an area opens Research with a note on how to get one. Never put `Needs` inside another button.
- An area you hold nothing of and didn't see last time goes first in the next offer, so it is on offer at least every second study.
- Ships: escort Shipyard 1, lander 2, striker 3, path ships 4. Flying: systems 4–5 Shipyard 3; 6–8 Shipyard 5 and Fleet; The Bastion Shipyard 6 and Fleet. Scans reach everywhere, and your own planets are always in reach.
- Roles: archive Lab 2, shipyard world Shipyard 3, fortress Gun Platform 3, listening post Scanner Array 3.
- Buildings: Shield Generator needs Gun Platform 3. Gun Platform 6+ Defence, Shipyard 7+ Fleet, Scanner Array 4+ Intelligence, Extractor and Refinery 8+ Realm.
- Research Lab (5.2): studies 1–2 need level 1, 3–4 level 2, 5–6 level 3, 7 level 4, 8 level 5. Eight heavier breakthroughs only appear from level 3.

## Specialisation (5.3, `specs.ts`)

At level 5 the Shipyard, Research Lab, Scanner Array, Gun Platform and Metal Extractor become one of two things for the rest of the season. Each has a gain and a price.

## Loop

1. **Scan** a planet in Sector 7 (coordinates `7:system:planet`, home `7:1:1`).
   - Surface scan: owner, loot, defences as a rough range (the range is skewed, so the middle is not the truth).
   - Defence scan: exact drones and turrets *at that moment*. Intel shows its age and its source: a trap's transmitter, the old telescope, the scout or the Drift also give exact numbers, and the planet panel says so.
   - Activity scan: alert level and the chance they call for help.
   - Every scan can be noticed (10 / 30 / 20%): alert +1, which means +15% defenders and +15% reinforcement chance. Alert drops 1 per 12 h.
2. **Send a fleet**: escorts (beat drones), strikers (beat turrets), landers (carry 250 each). Fleet speed = slowest ship. Fuel in Minerals.
3. **Reinforcements**: at launch a hidden roll decides if the planet calls for help. Halfway, you see it coming and choose: press on, turn back, or send more ships on afterburners (double fuel).
4. **Battle** in 3 rounds. Win only if every defender is gone; otherwise the survivors fly home.
5. **Landing orders** after a win: plunder (needs landers), salvage (needs a defence scan), copy archives (needs a surface scan), sabotage (needs an activity scan; heat −2), leave. Unavailable orders show why. No answer in 12 h = plunder if possible. A claim you can't pay for yet (as launch order or chosen on the surface) has no deadline: the fleet stays and claims the planet as soon as you can pay (`waitClaim`, looks every 5 min); any other order ends the wait. If all colony slots fill up meanwhile, it waits for a free slot and says so (`claimWaitsFor`).
6. **Heat**: fights +1, plunder +2, salvage/archives +1, sabotage −2, cools 1 per day. At 4 the Remnant sends a raid (heat −3).
7. **Raids**: visible from launch with ETA. ETA starts at 12 h and drops 0.5 h per breakthrough, never below 8 h. Defenders: ships at home + 2 turrets per Gun Platform level, Shield Generator blocks 10% per level. Surviving raiders take up to 30% of each stockpile. Buildings and the base are never lost (always recoverable).

8. **Catch a raid** (`raids.ts`, Plan 6, 3.3): a raid leaves one Remnant world and passes the systems on its way at set times. *Catch* it in between (you fire first, no turrets; what survives flies on), *hold it up* once (6 h later and 10% smaller, for a quarter of the ships you send), or win on the world it left, which has 40% of its garrison: then the raid falls apart. After a raid, Heat brings no new one for 36 h, and raids are 30% larger in return.

Planets regrow loot over 48 h and rebuild losses over 24 h; each win makes that planet 10% stronger (max +50%).

## Forecast and full burn (Plan 6)

- Every fight shows a forecast first (`forecast.ts`): the real battle rules, played 48 times against what you *know*. A rough scan gives a rough forecast, no scan gives none. The single power number stays as a hint only: in simulation escorts alone at three times the power lost every time against turrets.
- **Full burn** at launch: there in 60% of the time for four times the fuel, home at normal speed. It gives Minerals a use for the whole season, growing with fleet size and distance. The war stockpile asks for Minerals too.

## Fog, main mission and the map as main screen (Plan 6, step 1)
- **Fog** (`fog.ts`): a system is open, near (a vague signal) or dark. A finished scan, a landing, a colony or an ally opens it. Its neighbours show up as signals once you have landed there or scanned all its planets. What the Remnant or a faction shows you (a plan, a blockade, a request) becomes a signal too, and The Bastion does in the last act. You can only scan and fly to what you see. Sight is derived from the save, never stored.
- **Main mission** (`missions.ts`): eleven chapters, one at a time, each with a reason, a place and a button that goes there. It tells who the Remnant are. Old saves join at the chapter they have reached, without back pay. The older objectives are now side goals under Overview.
- **The damaged scout** (`SCOUT` in `events.ts`): one minute into a season. Shoot it (loot, and a search party five hours later), let it go and follow it (you know a world, they know you), or turn off the lights (nothing happens, and also the default).
- **Map screen** (`mapscreen.tsx`): mission and waiting decisions at the left, the picked system at the right, what is coming at the bottom (`timeline.ts`). `backdrop.tsx` paints nebulae and fog on a canvas, once per change. Profile has a calm mode without movement.

## Your realm (Plan 4, step 1)

- **Claim** (landing order): needs a lander, a free slot (8 colonies) and 350 Metals / 250 Minerals, ×1.5 per colony. Your fleet holds the planet for 1 h (unclaimed) or 8 h (Remnant). A Remnant planet may strike back at 60% of that time; without a surviving lander the claim is lost. One lander stays behind.
- **What a fleet is for** is picked first in the planet panel: *Take the planet* (role, outpost price and the chance that it becomes yours), *Raid it* or *Decide there*. That chance (`claim` in `forecast.ts`) counts a lander that survives the landing and a possible counterattack. An army that only just wins keeps a single lander alive about one time in five; a quarter more warships makes it nearly certain.
- **Role** per planet: mining world, shipyard world, fortress, listening post or archive world, five levels. Changing role resets it to level 1; the Bulwark (+2 turrets per level) stays.
- **Supply**: a colony only works if a chain of systems with a colony of yours connects it to home. A fortress works without supply.
- **Whole system**: owning every planet gives a bonus (`SYSTEM_BONUS`) and the right to name it.
- **Raids** pick a colony 65% of the time, once it is a day old. The stronger side after three rounds keeps the planet. An occupied colony loses one role and one Bulwark level and stops working; send a fleet to free it. Any fleet sent to your own colony stays as its guard. The base can be robbed, never taken.
- **Queues** of three for buildings, ships and each colony. The last building or colony order can be cancelled for a full refund.
- **Report on return** after 30 minutes or more away: what came in, what happened, what needs you.
- **Pace**: balanced for 1× with a few visits a day. 10× and 60× are test speeds.

Simulated with a bot at 1× and 4 visits a day (3 seeds, 28 days): 2 colonies on day 1, 8 around day 8–11, The Bastion beaten around day 15. Late in the run stock still piles up; step 2 has to give it a use.

## The opening

- Your people bring in 150 Metals, 90 Minerals and 12 Data an hour without any building. That carries the first days and hardly counts later.
- Building levels 2 to 5 cost 50, 60, 75 and 90% of the curve. From level 6 it is the full price.
- You start with enough for a study, a first claim and two buildings at once. The first objectives pay for the next steps.
- Simulated at 1× (6 runs, a player who looks every 5 minutes): about 23 orders in the first hour instead of 13, first breakthrough after 1.5 h instead of 6. Income after day 1 is about half as high again. Over 28 days the realm ends up about as big, and where The Bastion falls it is still on day 26 or 27.

## Breakthroughs (Plan 4, step 2a)

- A **study** costs Metals, Minerals and Data and takes 1.5 h the first time and 4 h the second, then about 11 h, ×1.35 each time. It ends in three breakthroughs from three areas. The choice waits for the player.
- You keep one. **The Remnant takes the one it wants most** of the other two; the screen shows which before you confirm. The third goes back in the pool.
- **8 of 24** per run. Each has its own effect for the player and for the Remnant (`breakthroughs.ts`); rules check `mine(s, id)` and `theirs(s, id)` at the place they apply.
- The old percentage research is gone. Levels already researched keep working. Shipyard levels now add 3% attack and hull and 2% speed to ships.

Simulated at 1× (6 seeds, 4 visits a day, rotating choices): 3–5 breakthroughs by day 11–15, all 8 by day 28, no slower growth than without them. Data no longer piles up as fast, but Metals still do after week three.

## Commander path (Plan 4, step 2b)

One choice per run, open after the first won landing or claim (`paths.ts`). No deadline.

| Path | Always | Own ship | Action |
|---|---|---|---|
| Privateer | Fleets fly home in half the time | Corsair: very fast, carries 120 | Ransack: take all loot whatever the cargo room, Heat +4 (48 h) |
| Warden | +2 turrets on every colony | Sentinel: slow, 26 hull | Call to Arms: double turrets at the target of the coming raid (48 h) |
| Shade | Scans take half the time and Data | Phantom: a fleet of only Phantoms causes no call for help, alert or Heat | Turn a World: a calm Remnant planet joins after 8 h without a fight, or agents free an occupied colony (72 h) |

Simulated at 1× (4 seeds, 28 days), compared with no path: Privateer brings home up to 3× the loot, Warden loses about half the ships, Shade gains 2–3 planets without a fight.

## Standing orders (Plan 4, step 2c)

- **On landing**, per fleet at launch: any landing order, or claim with a role. If it isn't possible on arrival, the fleet waits for the player.
- **Reinforcements** (all fleets): fly on, turn back when the extra drones are worth more than a third of the fleet's power, or always turn back. The player can still answer by hand.
- **Raids on their way**: half the warships at home try to catch them, only when that works out in at least 60% of 24 trial fights.
- **Raided colony**: send half the warships at home if they arrive before the raid. Survivors fly home afterwards.
- **Warden**: Call to Arms as soon as a raid is seen.

Everything is off by default, so older saves behave the same.

## Factions (Plan 4, step 3a)

Three peoples answer after your first win or claim. Everything is rule-based and seeded, so it is free and replays the same after a long absence.

| Faction | Plan | Likes | Service (better for friends) |
|---|---|---|---|
| Tessari Combine | settles unclaimed planets, up to 3 | claims, raids held | market, 3 for 1 (2 for 1), every 12 h, also on the Base screen |
| Korr Clans | takes planets from the Remnant, up to 3, and can lose them | wins, raids destroyed | warband, ready at once (a third cheaper), every 48 h |
| The Drift | moves its camp every 3 days | sabotage, archives, leaving planets alone | full unnoticed scan (free), every 24 h |

- They act every 12 h. They never settle in your home system, The Bastion, or on a planet you hold or are flying to. Their planets can't be scanned or attacked for now.
- **Trust** runs from −100 to 100. Deeds change it. A gift gives +8 once a day, gets dearer, cools the other two by 3, and stops working at 60.
- **Friendly (30+)**: your supply runs through their systems, and their planets count for a whole system if one there is yours. **Cold (−30)**: no service.
- Your scans go unnoticed in the system where the Drift camps, unless they are cold to you.

## One alliance (Plan 4, step 3b)

- From 50 trust you can seal an alliance with one faction. The other two lose 15 trust, and gifts to them count half.
- Your ally destroys part of every raid as it sets out (Korr Clans 35%, the others 20%) and shares a scan every 12 h, of a planet you know least about.
- Extra per ally: the Combine pays back half of what raiders steal, the Drift sees raids 4 h earlier and shares complete scans.
- An ally whose trust drops below 20 leaves, and can come back. If **you** break it, that faction stays at −100 for the rest of the run and the others lose 10.

## Promises (Plan 4, step 3c)

- Every 36 h each faction may ask something: the Combine goods or escorts, the Clans ships or a victory, the Drift a defence scan or Data. Amounts grow with your base, and planets are never more than you have reached before (system 3 at the start).
- An offer stands for 36 h. Letting it pass costs nothing.
- Once you promise, the deadline counts: 24 h, or 48 h for a victory. Ships and goods you hand over yourself. Scans and victories count by themselves, and claiming or turning the planet counts as a victory.
- **Kept**: +12 trust (also above the gift limit) and a reward. **Broken**: −15 trust, −3 with the other two, and each later promise to that faction is worth 3 less, down to 4.
- The Clans never take a planet that a request is about.

## Joint attacks (Plan 4, step 3d)

- A friendly faction (30+ trust) can fly along on an attack, each once every 48 h. You pick it when you launch, and arrive together.
- They bring ships in proportion to yours: the Clans 80% of your power, the Combine 50%, the Drift 40%, and your ally 30 points more. So a planet that is too heavy for you alone comes within reach.
- Losses are split per ship type. Loot and wrecks are split by the power each side brought. The Combine takes only half its part, and the Drift halves the chance of a call for help. Archives can be copied by both, and a planet you claim is yours alone.
- Winning together gives +5 trust, losing costs 4, and turning back on the way costs 4.
- In code the partner is a second set of ships on the same fleet (`joint.ts`), so another player could take that place in multiplayer.

## Code

- `src/game/frontier/` — pure engine (`engine.ts`), units and numbers (`config.ts`), colonies and supply (`colonies.ts`), factions (`factions.ts`, `promises.ts`, `joint.ts`, `diplomacy.ts`), sector generation (`sector.ts`), battles (`combat.ts`).
- `src/components/frontier/` — its own shell and screens. Storage keys `afternet.frontier.v1`, `afternet.frontier.clock.v1`.
- Production buildings and the economy (`economy.ts`, `hourlyRates`) live outside the folder because they know nothing about the sector.

## Screens (Plan 5, 7.1–7.3)

- Two frames around the same screens (`FShell.tsx`). A **phone** (under 900 px) has four places in the tab bar: Map (Map, Overview), Base (Base, Colonies, Research, Projects), Fleet (Fleet, Reports) and People (Factions, You), with a switch at the top. A **desktop** has every screen in its menu (`rail.tsx`), in four groups with a status line. The game opens on the Map.
- From 1240 px there is a fixed column on the right (`side.tsx`) on every screen: day and threat, the mission, what waits for an answer, what is coming. The map then leaves those out. Between 900 and 1240 px the map keeps them, and other screens have a Mission button that opens the same as a panel.
- On a desktop `Columns` (`ui.tsx`) lays panels out in two or three columns that fill up on their own; on a phone the same panels follow each other in the order given.
- Pointing with a mouse at a planet, a fleet or a raid on the map shows a card beside it (`HintCard` in `map.tsx`), and at a resource in the top bar how fast it fills up. Always an extra: a touch screen gets the same facts in the panels.
- A planet opens as a panel over the current screen (`planet.tsx`), from below on a phone and at the side on a desktop. Setting `target` is all it takes to open it.
- `Panel` takes a `fold` key: on a phone it can be closed and stays that way.

## A world that moves (Plan 5, 1.2–1.5)

State in `save.world` (`world.ts`); filled in at the start of a season.

- **Three threats, too few hands** (`plans.ts`, Plan 6, 3.1): waves from day 3, two plans at once in act 1 and three after that, each with its own goal, gathering place and deadline (the first after 60 to 40 h depending on the act, the others 16 h apart). You always see the goal and the time. *Where* they gather (garrison ×1.6) takes an activity scan (the next one), a listening post nearby, or the Drift or Deep Array (all). *Retake* sends a large raid at a colony, *encircle* cuts a system off for 48 h, *strike* costs a faction a world (never its home), *push* settles up to two free worlds, *forge* builds a war foundry: every raid 15% larger until you win there (three at most). A won landing where they gather cancels a plan: Heat −2, and +10 trust from a faction you saved.
- **The moving front** (`front.ts`, 3.2): every 60, 48, 36 or 24 h (per act) the Remnant settles a free world, the farthest from you first, and the goal is announced one step ahead. With no free world left it digs in next to you: +15% garrison, three times at most. A won landing frees a settled world or fills in the trenches. It never enters your home system and never takes a claimed world, so a long absence costs chances and not the realm. `worldAt` and `worlds` give planets as they are this season; use those in rules instead of `planetAt` and `sector`.
- **What you let happen comes back**: foundries (12%), settled worlds (4%) and trenches (3%) make The Bastion stronger, 60% at most.
- **Factions among themselves**: every third event is a quarrel. Back one (they win; +9/−12 trust), mediate (Data, both at 0 trust or more) or stay out. After 36 h the loser gives up a world. Nobody ever loses their last one.
- **Events** (`events.ts`): every 48 to 72 h, 24 h to answer. The last option is always free and safe, and happens if you don't answer. No event returns within a season. Amounts grow with the day of the season.
- **Leaders** (`leaders.ts`): fixed texts, each tied to a number in the save passing a mark. Nothing is generated.

## What you see (Plan 5, 1.1 and 6.1–6.4)

- **Map**: `map.ts` decides who holds what, which lanes are supply, front or Remnant, and how far each fleet is. `components/frontier/map.tsx` draws it: wide on a desktop, home at the bottom on a phone. Planets you never scanned stay open circles, and their system counts as Remnant space until you know better. The list is the second view.
- **Scans** that are running show as a beam from your base with a bar at the planet, and as a bar with the time left in the planet list and the planet panel.
- **Raids** leave from the farthest system the Remnant still holds and fly along the lanes, so you see them coming.
- **Base** (`base.tsx`): every building stands there, grows with its level, and has a crane while it is being worked on.
- **Planets** show their role and level (`PlanetArt`), and turn red when occupied.
- **Peoples** (`ships.tsx`): each race, faction and the Remnant has a colour, an emblem and its own ship shape. Teal stays the colour of "good", gold of "price", whatever your race.
- **Replay** (`replay.tsx`): a battle report keeps both starting forces in `sides`; the rounds do the rest. Reports from before this have no replay.

## Devices (`src/game/sync.ts`)

Profile gives a link code of 16 characters; typing it on another device links it. A linked game is compared with the server on opening, on returning, every 30 s while visible and shortly after every action. The table and its functions are in `supabase/migrations`.

## What it is all for (Plan 5, 2.2–2.4, 3.1 and 5.4)

- **War stockpile** (`war.ts`): from day 6, ten stages of Metals and Data, each 1.3× dearer. +3% strength at The Bastion per stage. The sink for late Metals.
- **Grand projects** (`war.ts`): Jump Gate, Sector Shield and Deep Listening Array. Each asks for a building, a breakthrough area and a level 3 colony with the right role, then three paid phases of 24 hours. Two a season. Lose the colony or change its role and it falls silent until that is put right.
- **The siege** (`finale.ts`): in act four. Three rings, one after the other. Damage stays, 20% of a ring is repaired a day, and the next ring can be reached 36 hours after one breaks, so the finale takes most of the week. `readiness` is the only place that adds up strength: stockpile, ally, friends, kept promises and the Jump Gate.
- **Endings**: `broken` (all rings), `peace` (50 scans, at most 3 plunders, 8 gentle landings, the Deep Array, 15k Data, 24 hours of talks), `held` (day 28, after one last raid on the base). No game over. After an ending there are no raids, plans or events, and you can keep looking around.
- **Next season**: another arm of the sector with its own names (the arm is stored in the seed). `honours` carries over and nothing with power does. Starting over early keeps the season number and gives no honour.
- Save version 10 (Plan 6, step 2) ended all earlier seasons once. Name and hall of honour carry over.
- Balance (bot, 18 seasons each): four visits a day breaks The Bastion on day 26 to 27 every time; two visits and small orders does so in 7 of 18. A bot that plays for peace gets it in about half of its seasons.

## Back in one minute (Plan 6, 5.3)

After more than half an hour away you go card by card through it (`recap.ts`, `recap.tsx`): the gains, at most three fights with losses first, what the Remnant did, every decision that waits (answered on the card itself), and what stands still.

## Who leads and how (Plan 6, 1.2, 3.4, 4.1 and 4.2)

- **How you attack** (`tactics.ts`, replaces the battle plans): Storm, Siege or Precision. Each gives something and costs something, and the attack screen puts the outcomes side by side (`compareLandings`) without naming a best one.
  - *Storm*: attack +50%, hull −15%. Holds a planet half as long, half the chance of a counterattack and of a call for help. Loot ×0.85 on a weak planet to ×0.6 on a strong one, outpost 25 to 50% dearer.
  - *Siege*: hull +40%, attack −10%, no Heat from the fight. It starts 3 h (weak) to 12 h (strong) later, and a call for help is up to 2.2 times as likely, by how long it takes. Even Phantoms are seen.
  - *Precision*: loot ×1.15 on a weak planet to ×1.3 on a strong one, where a claimed planet also starts at level 2. Attack −10%, hull −5%, Heat +2.
  - Weak and strong is `gritOf`: drones plus 2.5 per turret, from 5 to 40, fixed when the fleet leaves. Without an exact scan the screen shows a range of hours. Against The Bastion the values for a strong planet hold.
- **Formations** have a good and a bad side: a wall fires 25% harder but never strikes back, a swarm fires 20% lighter but always strikes back and with 40% more, an open ring is 15% weaker but 40% of the loot flees and Heat rises by 1. They change it every 48 hours; what stood there when you left is what you meet.
- **Turn back at 40% losses** can be ordered at launch.
- **Freeing a colony**: a storm costs it a level, precision gives one. **Raids**: a storm leaves half the salvage, a siege that fails still holds them up 6 h, precision triples the salvage. **The Bastion**: after a storm the next ring opens in 20 h instead of 36, after precision it starts 15% weaker. Each formation also changes how fast a ring repairs.
- A fleet without an approach (standing orders, signals) fights plainly. Fleets that left with an old battle plan still fly it (`withOldPlan`).
- Measured with real landings from weak to strong worlds (loot minus ships lost): a storm pays best with a fleet that only just wins, a siege with one that is half again as large, precision with an oversized one. A bot that always takes the best value picks precision almost every time if Heat is worth nothing to it, a mix at 150 to 300 resources per point of Heat, and only sieges at 500.
- **Captains** (`captains.ts`): one from the start, four at most (three wins or four claims, fourteen wins, or a find). Deeds become traits, three at most. A lost or costly fight can wound them (30 h). A fleet that is wiped out leaves its captain on that world: win there, or wait six days. They never die.
- **Generals** (`generals.ts`): Vann leads the attacks on colonies and heavy raids, Toller fast raids and strikes at factions, Keel foundries, blockades and settlements. Two encounters or activity scans where they gather show the weak spot, which then works by itself. Every defeat makes them 8% stronger, three times at most. The last raid of a season belongs to whichever raider did best against you.
- **Strange signals** (`finds.ts`): each system except yours hides a wreck, an ambush, a station or people, each twice, spread by the seed. The signal shows once you know the system; only a fleet finds out what it is. It then waits 12 hours for a choice, and the last option is always safe and happens by itself. Rewards grow by the day and by system.
- All fields are optional: saves from step 2 keep working, and get a first captain on their next event.
- Balance: see `DECISIONS.md`. Plans you broke count at The Bastion (+1.5% each, 20% at most).

## Finish (Plan 6, 5.2, 6.2, 6.3 and 7.2)

- **Building in the drawing** (`base.tsx`, `BaseScreen`): tap a building to see and order its next level. An arrow marks what you can order this minute. The long list is gone; everything it said is on the card of the building.
- **Big moments** (`moments.ts`, `moments.tsx`): a landing, a conquest, a loss and a new act fill the screen while you play. They follow from the reports, so nothing is stored in the save; which act you saw is remembered per device. After an absence the recap tells it instead. Calm mode and reduced motion keep them still.
- **Battle film** (`film.ts`, `replay.tsx`): twenty seconds on a canvas, computed from the report. Everybody who fell in the report falls in the film. The round in which the balance moved most towards the winner is the turning point: it gets the most time and a line of text.
- **Morning paper** (`news.ts`, `paper.tsx`): three reporters, each writing for their own people, take turns. Stories come from reports, finds, the front, and log lines that carry a `news` mark. One issue at a time, about the day before; only the last day you read is saved. It shows on an old terminal that glows in the colour of the people who write it (`.paper` in `globals.css`, font VT323). An issue you haven't read comes in line by line; a tap shows it all, and calm mode and reduced motion skip it. The lead story has a picture in dots, one scene per kind of news (`pixels.ts`), so a new `StoryKind` needs a scene there. The screen itself is the class `.crt` with a colour in `--from`; messages (colour of the sender, the face stays painted) and the scan reports (scan blue) use it too.

## How ships and buildings are drawn

- **Ships** (`hulls.tsx`): parts (hull, wings, engines, guns, crates) seen from above, nose to the right, about 40 by 26 around 0,0. The type decides which parts a ship has, the people the shape of hull and wings, so a new people needs one colour and one style. Paint in the colour of the owner on grey metal keeps sides apart when small.
- **Buildings** (`buildings.tsx`): each stands on y = 0, about 68 wide and at most 76 high, and gains parts with its level. The same drawing serves the base, the building list and the card. A building you don't have yet shows as a faint outline.
- Every drawing carries its own gradients with unique ids, because the battle film turns single ships into pictures.

## How people are drawn

- `faces.tsx` shows the eight captains, three generals, four leaders and three rival commanders; the pictures are 512 px webp files in `portraits/`. Everybody is looked up by name, so a new person needs a line in `FACES` (a test checks this).
- They are painted with FLUX.2 klein 4B (Apache 2.0, runs on a normal computer, free), not at play time. Shared style: painterly portrait, head and shoulders, three-quarter view, dark space behind. Your captains get warm light with a teal rim, the Remnant amber light with a red rim, each faction its own light.
- A wounded captain has a gold edge and faded colours, a captured one is grey behind bars.

## Planets with a character (Plan 7, step 1, `kinds.ts`)

- **Aptitude**: every kind has one role at 140% and one at 70%. It counts for income, the shipyard and listening levels, and fortress turrets. An ordinary world yields 15% less than before, so the total income of a season stays the same and picking the right world is what pays.
- **Ground**: five kinds of terrain change one thing in a fight: landers take 40% more fire (magma), turrets are hit 25% harder (loose), a Storm loses 15% hull (bunker), Precision loses 10% attack and a Siege is hardly noticed (static), a Siege takes 40% less time (deep). The forecast uses the same functions as the fight.
- **Scans** each tell something else: surface = what it is made for, defence = the ground, activity = who lives there and the rare find. One verdict line sums it up in the planet panel.
- **Rare finds** lie on one planet in six, fixed by the seed. A surface scan hints, an activity scan or standing on it tells. They work while you hold the planet and a supply line reaches it. Raids and the Combine and Clans prefer such worlds.
- **Changes** (`world.shifts`): every 48 to 72 h one planet you own or can see is announced to change, 54 h ahead, for 48 to 72 h. It never costs a planet. What you scanned moves along with it. During an eruption nobody can land, raids included.

## Fights worth watching (Plan 7, step 2, `fights.ts`, `film.ts`, `replay.tsx`)

- **One unexpected moment** per fight. `luck(seed)` pushes the guns of each side by up to 25%; `momentOf` tells the story of it, from the ground, the general, your captain or plain chance. The forecast plays with the same luck, so its chance already holds it. The rings of The Bastion have none: that fight is what the whole season prepared.
- **One lesson** after a fight against 15 or more (a turret counts for 2.5): Data from the wrecks, a look at where they gather, or 10% harder hits in the next fight against that general. Every Remnant world answers to one general, by system (`commanderOf`). 48 hours to pick, in the film or in the report.
- **They don't always fight on**: from your fourth win, a garrison that faces 2.5 times its power may flee (the drones turn up on another world), give up (let them go or strip their ships) or ask for four hours. Mercy moves both the chance that they give up and the chance that the request is a trap. Doing nothing never costs you the landing.
- **The film** plays above the planet itself: who attacks comes from above, guns stand on the ground. A Storm dives, a Siege closes a ring, Precision aims one gun at a time. It lasts 12 seconds for one round, 20 for three.

## Generals with a will of their own (Plan 7, step 3, `lords.ts`)

- **What they want**: Vann takes your weakest guarded colony, Toller your base when storage is 60% full and otherwise the colony that earns most, Keel the system that most other colonies hang on (blockades). `wants` is one function for raids, plans and the screen, so what you read is what they do. You can bait them. They react to your realm, never to your favourite approach.
- **They fly around** from the third day (`world.lords`). Where one stands the garrison has extra drones; when they leave, 30% of the garrison goes along and what stays needs time to recover. In open systems you see them fly, next to those you hear a rumour, beyond that nothing. Never in your home system or at The Bastion.
- **Beat one where they stand** and you get Data, Heat −2, and four days without a raid in that name. A beaten raid keeps its general away for 40 hours. With Vann and Toller both gone a raid comes without a general, 30% smaller.
- **The Curator** has one of four moods per season, from the seed: patient, paranoid, furious or curious. It shifts garrisons, raids, plans, how soon scans are noticed and how long generals stay. The game never names it before the end; three messages hint at it.

## Neighbours with a life (Plan 7, step 4, `neighbours.ts`, `channel.ts`)

- **Strength and mood** (4.1): each people has a strength (0 to 100). It grows 4 per half day, and a war costs 5. Below 30 they are exhausted. Now and then they are short of what you can give, and a gift counts one and a half times.
- **War between two peoples**: from about day 4, at most one at a time, 60 to 108 hours, never in the last act. The stronger side takes one world, never the last one. While at war or exhausted a people helps nobody: no joint attack, no flight, and as your ally they stop half as much of a raid.
- **Friends come by themselves** (4.2): when a raid leaves, a friendly people may fly out (35% plus trust / 250) and shoot down 10 to 38% of it on the way. When you lose a colony a friend sends a convoy with Metals. You see both on the map. Afterwards they ask something back, and leaving that unanswered costs 10 trust. An ordinary question still costs nothing to ignore.
- **The open channel** (4.4): every 7 to 13 hours somebody says something on the People screen. Lines come from what is really going on (a general seen, a plan, a full storage, a war). Tips are true 7 out of 10 times. Some talk has fixed answers with a price or an effect written on them. A story is not told twice within 45 talks. No service behind it: the same save always hears the same talk.

## The world does things too (Plan 7, step 5, `secrets.ts`, `leviathan.ts`, `sky.tsx`)

- **Season secrets** (5.1): two of eight great events per season, one from day 8 and one from day 16, never in the last four days. A vague omen comes 78 hours ahead, a plain one 36 hours ahead. Every event gives and takes, and all of them pass after four to six days: a star dies, the Remnant splits, a dark world drifts in (land there once), the rust, the great silence, an old gate, the long summer, the exodus. Numbers are in `SECRETS`.
- **The Leviathan** (6.1): announced on day 7, arrives two days later at the far side. It rests 30 hours, swims 14 hours, and always goes to a neighbouring system: the one with the strongest smell of wrecks. Every fight leaves smell (one per lost ship or gun), and smell fades 30% per move.
- Where it rests it eats 60% of the drones and 40% of the guns, foundries and trenches included, breaks up what the Remnant gathers there, and chases generals away. They rebuild as after a fight. The people living there lose 10 strength. Your colonies there make nothing until it leaves. Nobody can land there, and a raid on that system turns around.
- **Leading it**: lay wrecks in a neighbouring system for Metals (400, growing 12% a day), once per 20 hours. It goes to The Bastion only if it smells something there, and eats 30% of the ring that stands. Laying wrecks where a people lives costs 6 trust.

## Three other commanders (Plan 7, step 6, `rivals.ts`, `rivals.tsx`)

- **Who**: Corvin Hale (conquers, attacks where defences are weak), Yara Solenne (settles unclaimed planets and trades, breaks a pact sooner when you lead) and Nox Rask (raids, comes for your stock, breaks a pact most often). They turn up from hour 60, 17 hours apart, on a planet from system 4 outwards that nobody uses. In a running season they turn up at once: every field is optional, so saves stay valid.
- **Their turn** comes every 15 to 26 hours: settle, take a world from the Remnant, each other or a people, or come for you. A flight takes 6 h plus 3 h per system, is drawn on the map where you have sight, and never lands on your colony. At most 4 worlds each; ships grow with worlds and days, up to 35 + 6 per day. The Remnant sometimes throws them off a world.
- **On you**: raids from day 6, at least 84 h apart for all three together, with 45% of their ships and the normal warning. Rask comes for the stock, the others for a colony older than two days. In return the raids of the Remnant are 12% smaller (`SHARED_ATTENTION`).
- **You on them**: attack like any other planet, no Heat, −25 trust. Whoever loses the last world is out, and 8 escorts and 6 strikers come over to you.
- **Deals**: a trade every 36 h (Hale strikers, Solenne Data, Rask Minerals at the cost of 3 trust with the Combine); a pact for 6 days; or pay one to go after another, with 30% odds that the other finds out. A pact is never broken without a sign one turn earlier. Ending one yourself costs 25 trust there and 5 with the others.
- **The race**: worlds ×100 + ships ×4. Shown on the Factions screen and in the end report. Each pact in the finale gives 5% readiness.
- They fight at the level of worlds and ships, not with a full base like yours: a second economy per rival would cost much and show little.

## Next

Later (Plan 5): the Ossari (4.4).
