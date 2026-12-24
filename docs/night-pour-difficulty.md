# Night Pour difficulty over stages 1–30

The report samples 32 pinned seeds per stage (960 generated racks) through the game’s existing core. Both solvers use the shipped maximal-pour rules. The game solver uses its current 40,000- or 20,000-state bound. The independent solver caps expanded states at 20,000. The minimum-move distributions include solved racks only. Grades use the reference solver’s thresholds of up to 6 moves for easy, 7–12 for medium and 13 or more for hard.

| Stages | Colours | Configured empty vials | Median minimum moves | 90th percentile | Hard per 32 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 11–13 | 8 | 2 | 14 | 18 | 31 |
| 14–30 | 8 | 1 | 14 | 16 | 25 |

- At stage 14 the median stays at 14 and the 90th percentile drops from 18 to 16. The number of hard racks falls from 31 to 25.
- From stage 14 through 30 the sampled median, upper tail and grades stay flat while the configured scramble target rises from 50 to 98. Stage 30 shows no late spike in this sample.
- Both solvers found the same minimum on all 960 racks, with zero budgets exhausted. The grades measure optimal move counts. Night Pour’s reveal rules can still change how difficult a rack feels to play.

Run `node tools/night-pour-difficulty.mjs` to print the report. Add `--write` to regenerate the committed fixture. `npm test` regenerates the data and compares it with that fixture.
