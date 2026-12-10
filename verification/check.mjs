// Runs TLC on every config in this folder and compares each result with expect.json.
// A config that is meant to break must break: a check that cannot fail proves nothing.
//   TLA_JAR=/path/tla2tools.jar JAVA=/path/java node verification/check.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const JAR = process.env.TLA_JAR || 'C:/devl/tools/tla/tla2tools.jar';
export const JAVA = process.env.JAVA || (fs.existsSync('C:/devl/jdk21/jdk-21.0.10+7/bin/java.exe') ? 'C:/devl/jdk21/jdk-21.0.10+7/bin/java' : 'java');

export function check(cfg) {
  const meta = fs.mkdtempSync(path.join(os.tmpdir(), 'tlc-'));
  let out = '';
  try { out = execFileSync(JAVA, ['-cp', JAR, 'tlc2.TLC', '-workers', '1', '-deadlock', '-noGenerateSpecTE', '-metadir', meta, '-config', cfg, 'Factory.tla'], { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
  finally { fs.rmSync(meta, { recursive: true, force: true }); }
  const broken = out.match(/Invariant (\w+) is violated/)?.[1] || null;
  const clean = /Model checking completed\. No error has been found/.test(out);
  if (!broken && !clean) throw new Error(`TLC did not finish on ${cfg}:\n${out.slice(-600)}`);
  return { broken, clean, states: +(out.match(/(\d+) distinct states found/)?.[1] || 0) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(JAR)) { console.error(`No TLC at ${JAR}. Set TLA_JAR. Nothing was checked.`); process.exit(2); }
  const expect = JSON.parse(fs.readFileSync(path.join(here, 'expect.json'), 'utf8'));
  let bad = 0;
  for (const [cfg, want] of Object.entries(expect)) {
    const r = check(cfg), got = r.clean ? 'clean' : r.broken;
    console.log(`${got === want ? 'ok  ' : 'FAIL'} ${cfg}: ${got}${r.clean ? ` (${r.states} states)` : ''}, expected ${want}`);
    if (got !== want) bad++;
  }
  process.exit(bad ? 1 : 0);
}
