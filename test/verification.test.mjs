import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path';
import { check, JAR } from '../verification/check.mjs';
import { ROOT } from '../factory/config.mjs';

const V = path.join(ROOT, 'verification');
const expect = JSON.parse(fs.readFileSync(path.join(V, 'expect.json'), 'utf8'));

for (const [cfg, want] of Object.entries(expect)) {
  test(`TLC: ${cfg} is ${want}`, { skip: fs.existsSync(JAR) ? false : `no TLC at ${JAR} (set TLA_JAR); NOT checked`, timeout: 120_000 }, () => {
    const r = check(cfg);
    assert.equal(r.clean ? 'clean' : r.broken, want);
  });
}

test('every action in the model names the code it stands for, and that code exists', () => {
  const spec = fs.readFileSync(path.join(V, 'Factory.tla'), 'utf8');
  const named = [...spec.matchAll(/^\\\* (\w+): (\S+\.mjs) (\S+)/gm)];
  assert.deepEqual(named.map(m => m[1]), ['Reserve', 'Settle', 'Release', 'FinalCheck', 'Publish']);
  const code = {
    'ledger.mjs': fs.readFileSync(path.join(ROOT, 'factory', 'ledger.mjs'), 'utf8'),
    'pipeline.mjs': fs.readFileSync(path.join(ROOT, 'factory', 'pipeline.mjs'), 'utf8'),
  };
  for (const [, action, file] of named) assert.ok(code[file].includes(`// ${action} (Factory.tla)`), `${file} marks ${action}`);
});
