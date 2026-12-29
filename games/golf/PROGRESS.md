# Golf Rusuh progress

## Done
- Engine (`engine.js`), bots (`bots.js`), course helpers (`kit.js`)
- Render toolkit (`render/`), sound (`audio.js`), room logic (`room.js`), solo worker (`solo-worker.js`), client (`game.js`)
- World 1 Kuil Melayang: 3 holes, event, music
- Online play: golf branches in `worker/src/index.js`, tested with 3 browser sessions against `wrangler dev`
- World 2 Gunung Api: 3 holes, event, music. It uses only its own folder, plus two new shared effects (flames, falling strikes)
- World 3 Pasar Malam, world 4 Laut Dalam, world 5 Kutub Beku, world 6 Hutan Jamur: 3 holes, event, and music each. Every world uses only its own folder.
- World 7 Ladang Sawit, world 8 Stasiun Antariksa, world 9 Pabrik Robot, world 10 Kota Permen, world 11 Makam Pasir: 3 holes, event, and music each
- Quick reactions (`emotes.js`) and the cards Pusing, Rantai, Cermin, Copet, and Kentut
- Tests: `tests/golf-engine.test.js`, `tests/golf-courses.test.js`, `tests/golf-room.test.js`
- Home page card, cover, README entry
- Checked in Chrome: lost graphics context, hidden tab, old Worker message, failed download and retry, reduced motion, network log, memory over repeated world builds, sound level

## Phases
Room status: `lobby`, `playing`, `over`. Phases while playing: `loading`, `intro`, `aim`, `reveal`, `roll`, `event`, `result`, `shop`.
- `reveal` starts when all choices are final. It shows each card with its owner (1.5 s, or 1 s each when there are more than 3), then all aims with power and delay, and a 3 s countdown. It is skipped when nobody shoots.
- `cardPlan` in `engine.js` gives the list of cards to the simulation and to the reveal, so both always match.
- The bomb explodes at the start of `roll`, not in the reveal, because it moves balls that already have an aim.

## Decisions
- Seven bots with their own styles (`BOTS` in `bots.js`). A style changes only what a bot likes and how much it misses. The room picks bots at random. A bot that plays for a person has the normal style.
- Bot balance, 124 quick matches of 4 random bots with 13 cards: Messi wins 40%, the others 19% to 25%.
- Reactions are a fixed list, so nobody can type. The room checks and forwards them and saves nothing. A player can send 4 in 6 s. Bot reactions come from each client with the same random numbers.
- `cardPlan` also resolves Cermin: Pusing and Bom go back to their owner (`back`), Tukar and Rantai do nothing (`fail`).
- `long` on a hole gives extra seconds before a roll ends (Bukit Plinko). `look` sets the first aim view when the way to the hole hides the main attraction.
- Aim time is 20 s (`AIM_TIME` in `engine.js`). It was 15 s. Placing a card on the map needs more time.
- Es, Tembok, and Bom can be placed anywhere on the hole. A wall takes an angle from the player and cannot cover the hole (`beside` in `engine.js`).
- While a player aims, the picture shows the own card: the wall, the ice, the bomb, or the swapped balls. The server state does not change until the roll.
- A wall breaks only from a hard hit straight at it, or from a bomb. The engine sends a `break` event, so the picture removes it at once.
- Slow motion near the hole runs only in the best-shot replay. In the shared roll view it looked like lag.
- The server sends sparse path points. `pathAt` draws a smooth curve between them and keeps hits sharp.
- In `reveal` and `roll`, every player sees the same high camera (57 degrees, toward the hole) that keeps all balls in view. Balls are drawn up to 1.7 times larger when the camera is far away.
- One room state machine (`room.js`) serves the Worker and solo play. Solo runs it in a Web Worker.
- Moving parts follow the hole clock. The clock runs only while balls roll. It stops when the last ball stops, and the next roll continues from there.
- During aim, the solid parts stand still at the place where the next roll starts. A blue see-through copy shows the next 4 s, from the moment of the own shot. Before, the solid parts moved forward and backward, and players could not see the real start.
- Red and white stripes mark every edge where a ball can fall (`fallEdges` in `engine.js`). A test rolls a ball over every edge without stripes.
- The client sends a ping every 2.5 s in an online room. The Durable Object answers without waking up (`setWebSocketAutoResponse`). Green is below 120 ms, yellow is below 300 ms, red is slower or disconnected.
- Every player gets 2 coins after each hole, so the shop is always useful.
- A shot that is drawn but not locked still counts when the aim time ends.
- Strikes with `rd: 0` belong to the event only. An event does not use up a round of an Es or Tembok card.
- A locked shot still counts when its player loses the connection.
- The room mixes a secret random number into its seed, so a client cannot calculate the cards of the others.
- Other players' ids, shots, and card names never leave the server. The view shows only the number of cards.

## Known problems
- One launch with 5 online bots needs about 70 ms of CPU time on average and 272 ms at most (measured on an Apple M2 with Node). The Cloudflare documents do not say clearly if the free plan allows this in a Durable Object. Check it after the first deploy. Each bot needs about 15 ms, so fewer online bots lower the load.
- iOS Safari is not tested. No iOS simulator is installed on the build machine.
- After a restored graphics context, Chrome prints harmless warnings about old objects.
