// Starts the factory: the web server, the queue, and the pipeline behind it.
//   npm start                       locally: password "local", model off, data in ./data
//   MODEL_MODE=claude ANTHROPIC_API_KEY=... npm start     the model on (this spends money; see README)
import path from 'node:path';
import { loadConfig } from '../factory/config.mjs';
import { openStore } from '../factory/store.mjs';
import { openLedger } from '../factory/ledger.mjs';
import { makeQueue } from '../factory/queue.mjs';
import { makeJudgment } from '../factory/judgment.mjs';
import { makeGeocoder } from '../factory/geocode.mjs';
import { runPipeline } from '../factory/pipeline.mjs';
import { createApp } from './app.mjs';

const cfg = loadConfig();
const store = openStore(cfg.dataDir);
const ledger = openLedger(path.join(cfg.dataDir, 'ledger.json'), cfg);
const judgment = makeJudgment(cfg, ledger);
const geocode = makeGeocoder(cfg);
const queue = makeQueue({ cfg, store, runner: job => runPipeline(job, { cfg, store, ledger, judgment, geocode }) });

createApp({ cfg, store, ledger, queue }).listen(cfg.port, cfg.hosted ? '0.0.0.0' : '127.0.0.1', () => {
  const s = ledger.state();
  console.log(`Pocket Factory on http://${cfg.hosted ? '0.0.0.0' : 'localhost'}:${cfg.port}`);
  console.log(`  model: ${cfg.modelMode === 'claude' ? `ON (${cfg.researchModel} research, ${cfg.judgeModel} picture check)` : 'off (no API spend)'}`);
  console.log(`  budget: $${s.spent.toFixed(2)} spent of $${s.cap}; $${cfg.runCapUsd} a drawing at most; ${cfg.runsPerDay} drawings a day`);
});
