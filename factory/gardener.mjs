// The gardener: reads every run's issues, finds the ones that keep coming back, and drafts them for the owner.
// It changes nothing by itself. The owner reads the drafts and decides what becomes a rule (a pull request).
//   npm run gardener            writes data/gardener/drafts.md
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const key = t => String(t).toLowerCase().replace(/\$?\d+(\.\d+)?/g, '#').replace(/"[^"]*"/g, '"…"').replace(/\s+/g, ' ').trim();

export function recurring(runs, min = 3) {
  const seen = new Map();
  for (const r of runs) {
    const once = new Set();
    for (const i of r.issues || []) {
      const k = `${i.status}|${key(i.text)}`;
      if (once.has(k)) continue; once.add(k);
      const e = seen.get(k) || { status: i.status, example: i.text, runs: 0 };
      e.runs++; seen.set(k, e);
    }
  }
  return [...seen.values()].filter(e => e.runs >= min).sort((a, b) => b.runs - a.runs);
}

export function draftReport(runs, { min = 3 } = {}) {
  const list = recurring(runs, min);
  const lines = [`# Gardener drafts`, '', `Read ${runs.length} runs. Nothing here changes the factory: each draft is for the owner to accept as a rule, or not.`, ''];
  if (!list.length) lines.push(`No issue came back in ${min} or more runs.`);
  for (const e of list) {
    lines.push(`## ${e.example}`, '', `- Seen in ${e.runs} of ${runs.length} runs, marked ${e.status}.`,
      `- Draft: decide whether a fixed rule in the pipeline should handle this, and add a test that fails without it.`, '');
  }
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('./config.mjs');
  const { openStore } = await import('./store.mjs');
  const cfg = loadConfig();
  const md = draftReport(openStore(cfg.dataDir).list());
  const out = path.join(cfg.dataDir, 'gardener', 'drafts.md');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md);
  console.log(`Wrote ${out}`);
}
