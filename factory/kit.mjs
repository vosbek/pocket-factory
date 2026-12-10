// The Pocket City kit's own scripts, run as plain programs. No model anywhere in here.
import { execFile } from 'node:child_process';
import path from 'node:path';

const run = (cmd, args, { timeout = 180_000, env } = {}) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout, maxBuffer: 8 << 20, env: { ...process.env, ...env } }, (err, stdout, stderr) => {
    if (err) reject(Object.assign(new Error(`${path.basename(args[0] || cmd)} failed: ${String(stderr || stdout || err.message).trim().split('\n').slice(-2).join(' ')}`), { stdout, stderr }));
    else resolve(String(stdout));
  });
});

export function makeKit(cfg) {
  const py = (script, args) => run(cfg.python, [path.join(cfg.kitDir, 'scripts', script), ...args]);
  return {
    fetchOsm: (lat, lon, size, out) => py('fetch_osm.py', ['--lat', String(lat), '--lon', String(lon), '--size', String(size), '--out', out]),
    plot: (osm, out, { size, slide }) => py('plot.py', ['--osm', osm, '--size', String(size), '--slide', String(slide), '--out', out]),
    prep: (osm, plot, drive, out) => py('prep.py', ['--osm', osm, '--plot', plot, '--drive', drive, '--out', out]),
    build: (scene, city, out) => py('build.py', ['--scene', scene, '--city', city, '--out', out]),
    render: (html, outDir) => run(process.execPath, [path.join(cfg.kitDir, 'scripts', 'render.mjs'), html, '--out', outDir, '--view', 'iso'],
      { timeout: 120_000, env: cfg.chrome ? { CHROME: cfg.chrome } : {} }),
  };
}
