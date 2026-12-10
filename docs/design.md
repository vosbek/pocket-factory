# Pocket Factory: design (10 December 2026)

## Intent

The talk showed a factory with a run board, a fence, guardrails and a gardener. This makes it real: a site behind one
password where anyone with the password types an address and gets a Pocket City they can share or download. The
point it proves: a factory is ordinary good engineering made explicit, and the model does only what code cannot.

## Decided with the owner

- Pattern A (scripts run the pipeline, the model only for judgment) is the site; pattern B (one agent per run) lives
  in the repo as a pattern.
- One password, no user accounts. Everyone signed in sees all runs, active and finished, with their results and their
  issues in plain words, each marked fixed, suggested, or not done.
- Share or download: share links open without the password.
- Real places only. A home address gets its area, never the house, the way the owner's own home drawing was done.
- $100 total API spend, ever. Be efficient.
- Landmarks: best effort. No human decisions during a run; problems become issues.
- Hosted like Reel Pick (one container, password, secrets in host environment variables).
- No API credits spent until the owner approves.

## Calls made while the owner was away

- **Model choice:** Sonnet 5.5 for research (web search, structured output, effort low), Haiku 5.5 for the picture
  check. Opus is not needed for either; the per-call worst case is reserved before sending.
- **Home rule:** a fixed 400 m grid, centre one cell north, square 240 m, no sliding. Simple enough to state, test
  over 5,000 random homes, and explain to a leader; deterministic, so the same home always gives the same square.
  Cost if wrong: drawings of homes show a neighbourhood up to 630 m away rather than the immediate street.
- **Treat any house number as a home**, even for public buildings with street numbers. Cost if wrong: a museum asked
  for by its street address is drawn as "Near <town>" instead of by name. Asking for it by name works.
- **The typed text never reaches the model.** The model sees only the label made from the geocoder's answer.
- **A refused or failed run stays on the board** with its reason, so everyone sees what the fence caught.
- **Busy map servers:** one retry after 20 s, then a plain "try again in a few minutes".
- **Gardener drafts go to a file,** not a page: the owner reviews them; nothing changes automatically.
- **Hard backstop:** a $100 spend limit on the Console workspace, in front of which the factory's ledger runs.

## Not covered by tests

- Real API calls (none made). The fake client checks request shape, fencing of answers, and settlement.
- The container's Chromium launch is covered by building and running the image once, not by the suite.
