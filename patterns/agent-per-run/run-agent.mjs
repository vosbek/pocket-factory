// Pattern B: one Claude agent per run, working through the Pocket City skill as written, inside fences.
// Kept as a pattern next to the factory (pattern A), not wired into the site. It has never been run against the API.
//
//   MODEL_MODE=claude ANTHROPIC_API_KEY=... node run-agent.mjs "Goodale Park, Columbus" --spend [--budget 3]
//
// What it reuses from pattern A, unchanged: the input fence, the geocoder, the home rule (area centre and label) and
// the final leak scan. What it adds: the agent, a tool fence on every call (fence.mjs), and the SDK's own budget stop.
// What it gives up: cost and time are not predictable (the recorded plaza run on Opus: 22 minutes, $6.77).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fenceTool, TOOLS } from './fence.mjs';
import { checkInput, looksPersonal } from '../../factory/fence.mjs';
import { areaCenter, areaLabel, publicLabel, findLeaks, homeSecrets, AREA_SIZE } from '../../factory/privacy.mjs';
import { openLedger } from '../../factory/ledger.mjs';
import { loadConfig } from '../../factory/config.mjs';
import { makeGeocoder } from '../../factory/geocode.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const bi = args.indexOf('--budget');
const budget = bi >= 0 && +args[bi + 1] > 0 ? +args[bi + 1] : 3;
const text = args.find((a, i) => !a.startsWith('--') && i !== bi + 1);

if (process.env.MODEL_MODE !== 'claude' || !process.env.ANTHROPIC_API_KEY || !args.includes('--spend')) {
  console.error('Pattern B spends real money on every run. Set MODEL_MODE=claude and ANTHROPIC_API_KEY, and pass --spend.');
  process.exit(2);
}

const cfg = loadConfig();
const input = checkInput(text);
if (!input.ok) { console.error(input.reason); process.exit(1); }
const place = await makeGeocoder(cfg)(input.text, input);
if (!place) { console.error('We could not find that place on OpenStreetMap.'); process.exit(1); }
const area = looksPersonal(input.text, place, input);
const c = area ? areaCenter(+place.lat, +place.lon) : { lat: +place.lat, lon: +place.lon };
const label = area ? areaLabel(place) : publicLabel(place);
const secrets = area ? homeSecrets(input.text, place) : [];

// The same ledger and the same $100 cap as the site: the whole budget for this run is reserved before the agent starts.
const ledger = openLedger(path.join(cfg.dataDir, 'ledger.json'), { ...cfg, runCapUsd: budget });
const hold = ledger.reserve(`agent-${Date.now().toString(36)}`, budget);
if (!hold.ok) { console.error(hold.reason); process.exit(1); }

// A fresh run folder with its own copy of the kit; the agent works only in here.
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-agent-'));
const kit = path.join(cwd, 'kit');
fs.cpSync(path.join(here, '..', '..', 'vendor', 'pocket-city'), kit, { recursive: true });
fs.mkdirSync(path.join(cwd, 'work'));

const prompt = `Make a Pocket City of ${label} by following kit/SKILL.md.
Use these coordinates, not a place name: --lat ${c.lat} --lon ${c.lon} --size ${area ? AREA_SIZE : 200}${area ? ' --slide 0' : ''}.
Keep every file under work/. Write the finished page to work/out.html.
${area ? 'This is a residential neighbourhood drawn instead of a home: draw no street names, house numbers, shop names or people\'s names, and do not move the square.' : ''}
Be economical: at most three web searches, one render to check, one round of fixes.`;

const { query } = await import('@anthropic-ai/claude-agent-sdk');
let result;
try {
for await (const m of query({ prompt, options: {
  cwd, model: process.env.AGENT_MODEL || 'claude-sonnet-5-5', tools: TOOLS, permissionMode: 'default', settingSources: [],
  maxTurns: 60, maxBudgetUsd: budget,
  canUseTool: async (tool, toolInput) => fenceTool(tool, toolInput, { cwd, kit }),
} })) {
  if (m.type === 'result') result = m;
  else if (m.type === 'assistant') process.stdout.write('.');
}
} finally {
  // what the SDK reports, or the whole reservation when it reports nothing (the safe side)
  ledger.settle(hold.id, Number.isFinite(result?.total_cost_usd) ? result.total_cost_usd : budget, 'pattern B agent run');
}
console.log(`\n${result?.subtype ?? 'no result'}: $${(result?.total_cost_usd ?? 0).toFixed(2)}`);

// Pattern A's guardrail, unchanged: nothing leaves without the leak scan.
const out = path.join(cwd, 'work', 'out.html');
if (!fs.existsSync(out)) { console.error('The agent did not produce work/out.html.'); process.exit(1); }
const html = fs.readFileSync(out, 'utf8');
if (findLeaks(html, secrets).length) { console.error('Withheld: the drawing still carried part of the address.'); fs.rmSync(cwd, { recursive: true, force: true }); process.exit(1); }
const dest = path.join(process.cwd(), `pocket-city-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`);
fs.copyFileSync(out, dest);
fs.rmSync(cwd, { recursive: true, force: true });
console.log(`Saved ${dest}`);
