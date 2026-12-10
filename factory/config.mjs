// Everything the factory reads from the environment, in one place, with safe defaults.
// The model is OFF unless MODEL_MODE=claude and ANTHROPIC_API_KEY are both set: with it off, every run is free.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Prices per million tokens, from the Claude API model reference (December 2026). Web search: $10 per 1,000.
export const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
  'claude-opus-5-5': { in: 4, out: 20 },
};
export const SEARCH_USD = 0.01;

const num = (v, d) => (v === undefined || v === '' || !Number.isFinite(+v) ? d : +v);

export function loadConfig(env = process.env) {
  const hosted = !!env.PORT && env.NODE_ENV === 'production';
  const cfg = {
    hosted,
    port: num(env.PORT, 8787),
    dataDir: path.resolve(env.DATA_DIR || path.join(ROOT, 'data')),
    password: env.SITE_PASSWORD || (hosted ? '' : 'local'),
    sessionSecret: env.SESSION_SECRET || '',
    sharePublic: env.SHARE_PUBLIC !== 'false',
    // budget: the whole site may spend TOTAL_CAP_USD, ever; one run may spend RUN_CAP_USD
    totalCapUsd: num(env.TOTAL_CAP_USD, 100),
    runCapUsd: num(env.RUN_CAP_USD, 0.75),
    marginUsd: num(env.MARGIN_USD, 1),   // kept back from the total, for a call that costs more than its worst case
    runsPerDay: num(env.RUNS_PER_DAY, 25),
    queueMax: num(env.QUEUE_MAX, 10),
    // the model
    modelMode: env.MODEL_MODE === 'claude' && env.ANTHROPIC_API_KEY ? 'claude' : 'off',
    researchModel: env.RESEARCH_MODEL || 'claude-sonnet-5-5',
    judgeModel: env.JUDGE_MODEL || 'claude-haiku-5-5',
    maxSearches: num(env.MAX_SEARCHES, 3),
    // the drawing kit
    python: env.PYTHON || 'python3',
    kitDir: path.resolve(env.KIT_DIR || path.join(ROOT, 'vendor', 'pocket-city')),
    chrome: env.CHROME || '',
    nominatim: env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org',
    userAgent: env.OSM_USER_AGENT || 'pocket-factory/0.1 (a small hobby site)',
    offline: env.OFFLINE_FIXTURE || '',   // tests: a folder with osm.json + geocode.json instead of the network
  };
  if (hosted && !cfg.password) throw new Error('SITE_PASSWORD must be set when hosted');
  if (hosted && cfg.sessionSecret.length < 32) throw new Error('SESSION_SECRET (32+ characters) must be set when hosted');
  return cfg;
}
