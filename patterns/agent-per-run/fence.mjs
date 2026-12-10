// Pattern B's fence: every tool call the agent makes passes through fenceTool before it runs (the Agent SDK's
// canUseTool). The same rules as pattern A, enforced on an agent instead of written into a pipeline.
import path from 'node:path';

export const TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebSearch', 'WebFetch'];
const SCRIPTS = ['fetch_osm.py', 'plot.py', 'prep.py', 'build.py', 'vivid.py', 'walks.py', 'render.mjs'];
const SAFE_ARG = /^[A-Za-z0-9_.\/\\:,=+@-]+$/;   // no ; | & $ ` > < ( ) quotes or spaces inside one argument

const deny = message => ({ behavior: 'deny', message });
const allow = input => ({ behavior: 'allow', updatedInput: input });
const inside = (p, dir) => { const r = path.relative(dir, path.resolve(dir, String(p || ''))); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

export function fenceTool(tool, input, { cwd, kit }) {
  if (!TOOLS.includes(tool)) return deny(`${tool} is not one of this factory's tools.`);
  if (tool === 'Read' || tool === 'Glob' || tool === 'Grep') {
    const p = input.file_path || input.path || cwd;
    return inside(p, cwd) || path.resolve(p) === path.resolve(cwd) ? allow(input) : deny('Read only inside the run folder.');
  }
  if (tool === 'Write' || tool === 'Edit') {
    if (!inside(input.file_path, cwd)) return deny('Write only inside the run folder.');
    if (inside(input.file_path, kit)) return deny('The kit is read-only: write your files under work/.');
    return allow(input);
  }
  if (tool === 'Bash') {
    const parts = String(input.command || '').trim().split(/\s+/);
    const [exe, script, ...args] = parts;
    const okExe = /^(python3?|node)$/.test(exe || '');
    const s = script ? path.resolve(cwd, script) : '';
    const okScript = s && path.dirname(s) === path.join(kit, 'scripts') && SCRIPTS.includes(path.basename(s))
      && (exe === 'node') === s.endsWith('.mjs');
    if (!okExe || !okScript) return deny('The shell runs only the Pocket City kit\'s own scripts, with python3 or node.');
    if (!args.every(a => SAFE_ARG.test(a))) return deny('Script arguments may hold only plain values: no shell operators, quotes or substitutions.');
    return allow(input);
  }
  if (tool === 'WebFetch') {
    let u; try { u = new URL(input.url); } catch { return deny('Fetch only a full https link.'); }
    if (u.protocol !== 'https:') return deny('Fetch over https only.');
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|0\.)/.test(u.hostname) || !u.hostname.includes('.'))
      return deny('Fetch public sites only.');
    return allow(input);
  }
  return allow(input);   // WebSearch: the query is the agent's own; it only ever saw the clean label
}
