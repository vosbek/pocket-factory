// Shared test setup: a temp data folder, the real kit, a fixture instead of the network, the model off.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { loadConfig, ROOT } from '../factory/config.mjs';

export const FIX = path.join(ROOT, 'test', 'fixtures');
export const PYTHON = process.env.PYTHON || ['C:/devl/workspace/presentation/places/.venv/Scripts/python.exe', '/opt/venv/bin/python']
  .find(p => fs.existsSync(p)) || 'python3';

export function testConfig(extra = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-data-'));
  return { ...loadConfig({ DATA_DIR: dataDir, PYTHON }), ...extra };
}

// A geocoder that answers from a fixture file, or with a made-up result.
export const fixtureGeocode = file => async () => JSON.parse(fs.readFileSync(path.join(FIX, file), 'utf8'))[0];
export const fakeGeocode = place => async () => place;
