// Runs on disk: one JSON file per run, the drawing, and its check picture. Never what anyone typed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function openStore(dataDir) {
  const dirs = { runs: path.join(dataDir, 'runs'), drawings: path.join(dataDir, 'drawings'), pictures: path.join(dataDir, 'pictures') };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  const file = id => path.join(dirs.runs, `${id}.json`);
  const safe = id => /^[a-z0-9-]{6,40}$/.test(String(id));
  const write = r => { fs.writeFileSync(file(r.id) + '.tmp', JSON.stringify(r, null, 1)); fs.renameSync(file(r.id) + '.tmp', file(r.id)); return r; };

  const store = {
    create() {
      const id = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
      return write({ id, status: 'queued', created: new Date().toISOString(), label: 'Waiting to look up', steps: [], issues: [], usd: 0 });
    },
    get(id) { if (!safe(id)) return null; try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } },
    update(id, patch) { const r = store.get(id); if (!r) return null; return write({ ...r, ...(typeof patch === 'function' ? patch(r) : patch) }); },
    list() {
      return fs.readdirSync(dirs.runs).filter(f => f.endsWith('.json')).map(f => store.get(f.slice(0, -5))).filter(Boolean)
        .sort((a, b) => (a.created < b.created ? 1 : -1));
    },
    drawingPath: id => path.join(dirs.drawings, `${id}.html`),
    picturePath: id => path.join(dirs.pictures, `${id}.png`),
    publish(id, html) {
      fs.writeFileSync(store.drawingPath(id), html);
      return store.update(id, { share: crypto.randomBytes(18).toString('base64url') });
    },
    byShare(token) { return token && store.list().find(r => r.share === token) || null; },
    createdToday() { const day = new Date().toISOString().slice(0, 10); return store.list().filter(r => r.created.startsWith(day)).length; },
  };
  return store;
}
