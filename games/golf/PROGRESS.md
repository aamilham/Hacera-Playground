# Golf Rusuh progress

## Done
- Engine (`engine.js`), bots (`bots.js`), course helpers (`kit.js`)
- Render toolkit (`render/`), sound (`audio.js`), room logic (`room.js`), solo worker (`solo-worker.js`), client (`game.js`)
- World 1 Kuil Melayang: 3 holes, event, music
- Online play: golf branches in `worker/src/index.js`, tested with 3 browser sessions against `wrangler dev`
- World 2 Gunung Api: 3 holes, event, music. It uses only its own folder, plus two new shared effects (flames, falling strikes)

## Next
1. Worlds 3 to 10 in the listed order
2. Tests, home card, cover, README, final measurements

## Decisions
- One room state machine (`room.js`) serves the Worker and solo play. Solo runs it in a Web Worker.
- Moving parts follow the hole clock. The clock runs only while balls roll. During aim, the client previews the next 3 s in a loop.
- Every player gets 2 coins after each hole, so the shop is always useful.
- A shot that is drawn but not locked still counts when the aim time ends.
- Other players' ids, shots, and card names never leave the server. The view shows only the number of cards.

## Known problems
- None recorded.
