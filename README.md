# Pocket Factory

Type an address; the factory draws a Pocket City of the place: a small hand-drawn isometric town you can turn,
share with a link, or download as one file. Behind one password, like the Reel Pick demo. Anyone with the password
sees every run, its steps, and its issues: what the factory fixed, what it suggests, and what it left undone.

It is the factory from the talk, built for real: good engineering practice formalized, with AI used to build a
deterministic system and the model used only where no script can do the job.

## Two patterns

**A. The factory (this site).** Plain code runs every step: look the place up, fetch the map, place the square,
build the scene, draw it, render a check picture, scan the result, publish. The model is asked at exactly two points:

| Step | Model | Worst case | Why a model |
|---|---|---|---|
| Research the place | Sonnet 5.5, up to 3 web searches | about $0.22 | climate, seasons and the look of ordinary buildings, each fact with a searched source |
| Check the picture | Haiku 5.5, one image | under $0.01 | does it look like the place; may fix one of four knobs |

Expected cost: well under $0.50 a drawing, so $100 buys a few hundred. Measure the first ten runs and set
`RUN_CAP_USD` from what they really cost.

**B. One agent per run** (`patterns/agent-per-run/`). A Claude agent works through the Pocket City skill as it is,
with every tool call passed through a fence (files only in its run folder, the shell only for the kit's own scripts,
the web over https to public sites). It reuses A's input fence, home rule and final leak scan. It is kept as a pattern,
not wired into the site: cost and time are not predictable (the recorded plaza run on Opus took 22 minutes and
$6.77), and an agent with a shell is harder to fence than a pipeline. It has never been run against the API.

## Run it

```
npm install
npm start                     # http://localhost:8787, password "local", model off
npm test                      # 60+ tests, including real kit runs on saved map data
npm run verify                # TLC on the TLA+ model (needs TLA_JAR; see below)
npm run gardener              # drafts recurring issues to data/gardener/drafts.md
```

Needs Node 22+, Python 3.9+ with `shapely` (set `PYTHON` to its interpreter), and Chrome or Chromium for the check
picture (`CHROME` if it is somewhere unusual). Map data comes from OpenStreetMap (Nominatim and Overpass); both are
free public services with usage policies, which the factory follows (one lookup a second, an identifying user agent).

## The model is off until you approve spend

With `MODEL_MODE` unset, no client is created and every drawing is free: the look is a plain default with one season,
and the run says so in its issues. To switch it on:

1. Create an **API key in the Claude Console** (it starts `sk-ant-api`). A Claude Code login cannot serve a shared
   site: other people's drawings would run on a personal subscription. The Claude key already on file in another project does not
   have the `sk-ant-api` shape; check which kind it is before using it.
2. In the Console, set a **spend limit of $100 on the workspace** that key belongs to. That is the hard stop; the
   factory's own ledger is the soft one in front of it.
3. Set `MODEL_MODE=claude` and `ANTHROPIC_API_KEY` on the host, and restart.

## What keeps a run safe

**Fence: what the factory takes in.** A place or an address, 3 to 120 characters, no links, code or email addresses.
Only real places: a place OpenStreetMap cannot find, or where almost nothing is mapped, is refused with a reason.
What was typed is used once, to look the place up, and is never stored, logged, or shown to the model.

**The home rule.** A house number in what was typed, or a house in what the geocoder found, makes it a home. Then:

- the square's centre is the centre of the 400 m grid cell just north of the home's cell, so the home is always
  200 to 630 m away: outside the 240 m square, inside the same neighbourhood; every home in a cell gets the same square;
- the square never slides (the kit slides squares to fit landmarks), and the placed square is checked against the home;
- every name leaves the scene: streets, buildings, shops; the page names only the town ("Near Columbus, Ohio");
- the raw map around the home is deleted as soon as the scene is built.

**Guardrails: what every run must pass.** The model's answers are fenced: colours must be hex, storeys 1 to 12, only
known facades and roofs, and every season's fact must cite a page its own search returned. The final check scans the
finished file for any part of the address (the typed text, house number and street, neighbourhood, coordinates) and
withholds the drawing if it finds one; nothing from a withheld run is kept.

**Budget.** Every model call reserves its worst case before it is sent and settles its real cost after (from the
usage the API reports, at the published prices). A call that would pass `TOTAL_CAP_USD` ($100, ever) or `RUN_CAP_USD`
(one drawing) is never sent; that step runs without the model and the run says so. The ledger survives restarts; a
reservation left open by a crash counts as spent. One drawing at a time, `RUNS_PER_DAY` a day, a short queue.

**Formal verification.** `verification/Factory.tla` models runs interleaving in any order and checks two invariants:
the budget is never passed (`NeverOverCap`) and a drawing carrying an address is never published (`NoLeakPublished`).
The factory as written is clean (1,601 states). Two broken variants prove the checks can fail: forgetting open
reservations breaks the budget, publishing before the final check breaks the leak rule. Each action names the code it
stands for, and a test keeps those names honest.

TLC: `C:/devl/tools/tla/tla2tools.jar` (v1.8.0) and Java 21 here. Elsewhere set `TLA_JAR` and `JAVA`; without them
the TLC tests are reported as skipped, never as passed.

## Deploy

`Dockerfile` builds one image (Node 22, Python with shapely, Chromium). `render.yaml` is a Render blueprint with a
1 GB disk at `/data`: the disk matters, because without it the budget ledger would reset on every deploy. Set
`SITE_PASSWORD` in the dashboard; `SESSION_SECRET` is generated. Leave `MODEL_MODE` off until spend is approved.

Share links (`/d/<token>`) open a drawing without the password when `SHARE_PUBLIC=true`; the token is 144 random bits.
Drawings are served with a strict content policy (no network access from the page).

## Licence

The drawing kit in `vendor/pocket-city` is PolyForm Noncommercial: free for personal, non-commercial use. A free
personal site is fine. Anything commercial, or branded for a business, needs a different licence first.
Map data © OpenStreetMap contributors (ODbL), credited in every drawing.

## Not done yet

- The model has never been called: the request shapes follow the SDK (1.19) and are tested against a stand-in
  client, but structured output together with web search, and the real cost per drawing, are unmeasured.
- Pattern B has never run.
- The gardener drafts to a file; turning a draft into a pull request is by hand.
