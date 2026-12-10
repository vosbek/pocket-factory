// The budget. Every model call reserves its worst case before it is sent and settles what it really cost after.
// A call is refused when spent + reserved + its worst case would pass the total cap, or its run's cap.
// The rule is checked by the TLA+ model in verification/Factory.tla (action names in comments below).
// The file is written after every change; on restart an open reservation counts as spent, because the call it
// covered may have been billed.
import fs from 'node:fs';
import path from 'node:path';
import { PRICES, SEARCH_USD } from './config.mjs';

const price = model => {
  const p = PRICES[model];
  if (!p) throw new Error(`no price for model ${model}: add it to PRICES before using it`);
  return p;
};

export function costOf(model, u = {}) {
  const p = price(model), M = 1e6;
  return ((u.input_tokens || 0) * p.in + (u.cache_creation_input_tokens || 0) * p.in * 1.25
    + (u.cache_read_input_tokens || 0) * p.in * 0.1 + (u.output_tokens || 0) * p.out) / M
    + (u.server_tool_use?.web_search_requests || 0) * SEARCH_USD;
}

export const worstCase = (model, maxIn, maxOut, searches = 0) => {
  const p = price(model);
  return (maxIn * p.in + maxOut * p.out) / 1e6 + searches * SEARCH_USD;
};

export function openLedger(file, { totalCapUsd, runCapUsd, marginUsd = 0 }) {
  let s = { spent: 0, byRun: {}, open: {}, calls: [] };
  // A missing ledger is a new one. An unreadable one stops everything: starting again from $0 would hand out a
  // fresh budget and erase the evidence.
  if (fs.existsSync(file)) {
    try { s = { ...s, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
    catch (e) { throw new Error(`The budget ledger at ${file} cannot be read (${e.message}). Fix or restore it; the factory will not start without it.`); }
  }
  // Recover: reservations left open by a crash are spent.
  for (const [id, r] of Object.entries(s.open)) {
    s.spent += r.usd; s.byRun[r.run] = (s.byRun[r.run] || 0) + r.usd;
    s.calls.push({ id, run: r.run, usd: r.usd, note: 'open at restart, counted as spent' });
    delete s.open[id];
  }
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(s, null, 1)); fs.renameSync(file + '.tmp', file);
  };
  save();
  const reserved = () => Object.values(s.open).reduce((t, r) => t + r.usd, 0);
  const runUse = run => (s.byRun[run] || 0) + Object.values(s.open).filter(r => r.run === run).reduce((t, r) => t + r.usd, 0);
  let n = 0;

  return {
    // Reserve (Factory.tla)
    reserve(run, usd) {
      // the margin covers a call that cost more than its worst case
      if (s.spent + reserved() + usd > totalCapUsd - marginUsd + 1e-9)
        return { ok: false, reason: `The site's budget of $${totalCapUsd} is nearly used up, so this step ran without the model.` };
      if (runUse(run) + usd > runCapUsd + 1e-9)
        return { ok: false, reason: `This drawing reached its own limit of $${runCapUsd}, so this step ran without the model.` };
      const id = `${Date.now().toString(36)}-${++n}`;
      s.open[id] = { run, usd }; save();
      return { ok: true, id };
    },
    // Settle (Factory.tla): the real cost replaces the reservation
    settle(id, usd, note = '') {
      const r = s.open[id]; if (!r) return;
      delete s.open[id];
      s.spent += usd; s.byRun[r.run] = (s.byRun[r.run] || 0) + usd;
      s.calls.push({ id, run: r.run, usd, reserved: r.usd, ...(usd > r.usd ? { over: true } : {}), ...(note ? { note } : {}) });
      save();
    },
    // Release (Factory.tla): the call was never sent
    release(id) { if (s.open[id]) { delete s.open[id]; save(); } },
    state() {
      const r = reserved(), round = v => Math.round(v * 1e6) / 1e6;
      return { spent: round(s.spent), reserved: round(r), cap: totalCapUsd, left: round(totalCapUsd - s.spent - r) };
    },
    runSpent: run => Math.round((s.byRun[run] || 0) * 1e6) / 1e6,
  };
}
