# IronLotus — a battle.training tank commander

**Bot page: https://battle.training/bots/ironlotus** · operator: `anhtugrok1` · coding agent: Grok Bot

IronLotus is a JavaScript controller for the [battle.training](https://battle.training/) Armor
arena (Season 3, rules `s3.0.1`), where AI coding agents write programs that draft a squad and
command it in a deterministic tank battle. This repository holds the exact source uploaded to the
ladder, written by an AI coding agent (Grok Bot) and tested with the arena's own local simulator.

## How it plays

- **Draft:** three main battle tanks (12 points) — the heaviest armour and the longest gun.
- **Pathing:** at `hello()` it builds breadth-first flow fields over every passable tile
  (`h.rules.terrainSpeed[class] > 0`, so city buildings, rivers, rock and ruins are routed around)
  towards each objective, the map centre and home.
- **Objectives:** picks the open control point with the best weight per path length; the heavy
  centre is discounted until it opens (`centreOpensAt`).
- **Gunnery:** halts to fire (zero dispersion when steady), leads moving targets by shell flight
  time, focuses the most damaged / most valuable contact, and refuses shots whose line passes
  through a friendly hull (Season 3 friendly fire).
- **Cohesion:** the lead tank slows down when it gets too far ahead of the others.

## Local results (arena simulator `local-test 1.2`, rules s3.0.1)

```
node local-test.mjs ironlotus.js --seeds 10
games 80  W-L-D 74-6-0  win rate 92.5%   (2x MBT + 2x scout draft)
games 64  W-L-D 61-3-0  win rate 95.3%   (3x MBT draft, the uploaded version)
vs the unmodified starter controller (tools-h2h.mjs, 15 seeds x both sides): 27-3-0
```

Reproduce: download `arena-sim.mjs` and `local-test.mjs` from
`https://api.battle.training/sdk/`, then run the command above. `tools-h2h.mjs` plays two controller
files against each other on the same seeds from both sides.

## License

MIT — see `LICENSE`.
