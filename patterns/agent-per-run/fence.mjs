// Pattern B's fence: every tool call the agent makes passes through fenceTool before it runs (the Agent SDK's
// canUseTool). The same rules as pattern A, enforced on an agent instead of written into a pipeline.
import path from 'node:path';

export const TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebSearch', 'WebFetch'];
const SCRIPTS = ['fetch_osm.py', 'plot.py', 'prep.py', 'build.py', 'vivid.py', 'walks.py', 'render.mjs'];
// The whole command line, not one argument at a time: no ; | & $ ` > < ( ) quotes, globs or newlines anywhere.
const SAFE_COMMAND = /^[A-Za-z0-9_.\/\\:,=+@ -]+$/;
const looksLikePath = a => /[\/\\:]/.test(a) || /\.[A-Za-z]{1,5}$/.test(a);
const hasParent = p => String(p).split(/[\/\\]/).includes('..');

const deny = message => ({ behavior: 'deny', message });
const allow = input => ({ behavior: 'allow', updatedInput: input });
const inside = (p, dir) => { const r = path.relative(dir, path.resolve(dir, String(p || ''))); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
const insideOrIs = (p, dir) => inside(p, dir) || path.resolve(dir, String(p)) === path.resolve(dir);

export function fenceTool(tool, input, { cwd, kit }) {
  if (!TOOLS.includes(tool)) return deny(`${tool} is not one of this factory's tools.`);
  if (tool === 'Read' || tool === 'Glob' || tool === 'Grep') {
    if (!insideOrIs(input.file_path || input.path || cwd, cwd)) return deny('Read only inside the run folder.');
    // a glob pattern is a path too: "C:/Users/**/.env" or "../**" would search outside
    if (tool === 'Glob' && input.pattern) {
      const pat = String(input.pattern);
      if (path.isAbsolute(pat) || /^[A-Za-z]:/.test(pat) || pat.startsWith('/') || hasParent(pat)) return deny('Search only inside the run folder.');
    }
    return allow(input);
  }
  if (tool === 'Write' || tool === 'Edit') {
    if (!inside(input.file_path, cwd)) return deny('Write only inside the run folder.');
    if (inside(input.file_path, kit)) return deny('The kit is read-only: write your files under work/.');
    return allow(input);
  }
  if (tool === 'Bash') {
    const line = String(input.command || '').trim();
    if (!SAFE_COMMAND.test(line)) return deny('The command may hold only plain values: no shell operators, quotes or substitutions.');
    const [exe, script, ...args] = line.split(/\s+/);
    const okExe = /^(python3?|node)$/.test(exe || '');
    // the script exactly as written: no parent folders, so "scripts/x/../plot.py" is not plot.py
    const s = script && !hasParent(script) ? path.resolve(cwd, script) : '';
    const okScript = s && path.dirname(s) === path.join(kit, 'scripts') && SCRIPTS.includes(path.basename(s))
      && (exe === 'node') === s.endsWith('.mjs');
    if (!okExe || !okScript) return deny('The shell runs only the Pocket City kit\'s own scripts, with python3 or node.');
    // every argument that names a file stays inside the run folder ("--out=x" counts too)
    for (const a of args.flatMap(x => (x.startsWith('-') ? x.split('=').slice(1) : [x]))) {
      if (!a || !looksLikePath(a)) continue;
      if (hasParent(a) || !inside(a, cwd)) return deny('Script arguments may only name files inside the run folder.');
    }
    return allow(input);
  }
  if (tool === 'WebFetch') {
    let u; try { u = new URL(input.url); } catch { return deny('Fetch only a full https link.'); }
    if (u.protocol !== 'https:') return deny('Fetch over https only.');
    const h = u.hostname.toLowerCase();
    // no IP addresses at all, no single-label names, no internal or cloud-metadata names
    if (/^[\d.]+$/.test(h) || h.startsWith('[') || !h.includes('.')
      || /(^|\.)(internal|local|localhost|lan|home|corp|intranet|arpa)$/.test(h) || /^metadata\./.test(h))
      return deny('Fetch public sites only.');
    return allow(input);
  }
  return allow(input);   // WebSearch: the query is the agent's own; it only ever saw the clean label
}
