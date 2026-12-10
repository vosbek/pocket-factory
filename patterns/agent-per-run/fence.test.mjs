import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fenceTool, TOOLS } from './fence.mjs';

const cwd = path.resolve('/runs/r1'), kit = path.join(cwd, 'kit');
const allow = (t, i) => assert.equal(fenceTool(t, i, { cwd, kit }).behavior, 'allow', `${t} ${JSON.stringify(i)}`);
const deny = (t, i) => { const r = fenceTool(t, i, { cwd, kit }); assert.equal(r.behavior, 'deny', `${t} ${JSON.stringify(i)}`); assert.ok(r.message.length > 10); };

test('the agent gets a short list of tools and nothing else', () => {
  assert.deepEqual(TOOLS, ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebSearch', 'WebFetch']);
  deny('Task', {}); deny('NotebookEdit', {}); deny('mcp__anything__x', {});
});

test('files only inside the run folder', () => {
  allow('Read', { file_path: path.join(kit, 'SKILL.md') });
  allow('Write', { file_path: path.join(cwd, 'work', 'city.json') });
  deny('Read', { file_path: path.resolve('/etc/passwd') });
  deny('Write', { file_path: path.join(cwd, '..', 'r2', 'x.json') });
  deny('Edit', { file_path: path.join(kit, 'scripts', 'build.py') });   // the kit itself is read-only
});

test('the shell runs only the kit\'s own scripts', () => {
  allow('Bash', { command: `python3 ${kit}/scripts/fetch_osm.py --lat 1 --lon 2 --size 200 --out work/osm.json` });
  allow('Bash', { command: `node ${kit}/scripts/render.mjs work/out.html --out shots --view iso` });
  deny('Bash', { command: 'curl https://evil.example' });
  deny('Bash', { command: `python3 ${kit}/scripts/build.py; rm -rf /` });
  deny('Bash', { command: `python3 -c "import os"` });
  deny('Bash', { command: `python3 ${kit}/scripts/build.py $(cat ~/.ssh/id_rsa)` });
});

test('the web is read over https only, and never handed an address', () => {
  allow('WebFetch', { url: 'https://en.wikipedia.org/wiki/Columbus,_Ohio', prompt: 'climate' });
  deny('WebFetch', { url: 'http://insecure.example', prompt: 'x' });
  deny('WebFetch', { url: 'https://localhost:8080/admin', prompt: 'x' });
  deny('WebFetch', { url: 'https://169.254.169.254/latest/meta-data', prompt: 'x' });
  allow('WebSearch', { query: 'Columbus Ohio climate' });
});
