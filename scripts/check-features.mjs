#!/usr/bin/env node
// Guards docs/features.json (the build checklist). Exit 1 on any problem.
//  1. Shape: every feature has id, name, milestone, passes, test.
//  2. A feature may be passes:true only if its test file exists and contains the named test title.
//  3. Milestones are ordered: a feature in M(n) may pass only if every feature in earlier milestones passes.
//     (This is what stops M3 work from being marked done while M2 is unfinished.)
//  3b. Two marks (decision C39): `passes` is "built", `proven` is "proven". proven may be true only if passes is true.
//  4. Against the base branch (BASE, default origin/main): no feature removed, and id/name/milestone never edited.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errs = [];
const load = (s) => JSON.parse(s).features;
const feats = load(readFileSync(join(root, 'docs/features.json'), 'utf8'));
const ms = (f) => Number(String(f.milestone).replace(/\D/g, ''));

for (const f of feats) {
  for (const k of ['id', 'name', 'milestone', 'passes']) if (f[k] === undefined) errs.push(`${f.id ?? '?'}: missing "${k}"`);
  if (f.passes) {
    if (!f.test) { errs.push(`${f.id}: passes is true but no "test" is named`); continue; }
    const p = join(root, f.test.file);
    if (!existsSync(p)) errs.push(`${f.id}: test file ${f.test.file} does not exist`);
    else if (!readFileSync(p, 'utf8').includes(f.test.match)) errs.push(`${f.id}: "${f.test.match}" not found in ${f.test.file}`);
  }
}
for (const f of feats) {
  if (f.proven !== undefined && typeof f.proven !== 'boolean') errs.push(`${f.id}: "proven" must be true or false`);
  if (f.proven && !f.passes) errs.push(`${f.id}: proven is true but passes (built) is not`);
}
for (const f of feats) {
  if (!f.passes) continue;
  const blocker = feats.find((g) => ms(g) < ms(f) && !g.passes);
  if (blocker) errs.push(`${f.id} (M${ms(f)}) passes while ${blocker.id} (M${ms(blocker)}) does not`);
}
const base = process.env.BASE || 'origin/main';
try {
  const old = load(execSync(`git show ${base}:docs/features.json`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  for (const o of old) {
    const n = feats.find((f) => f.id === o.id);
    if (!n) errs.push(`${o.id}: removed (not allowed)`);
    else if (n.name !== o.name || n.milestone !== o.milestone) errs.push(`${o.id}: name or milestone edited (not allowed)`);
  }
} catch { /* no base to compare with (first run, or shallow clone): skip */ }

if (errs.length) { console.error('check-features:\n  ' + errs.join('\n  ')); process.exit(1); }
console.error(`check-features: ok (built ${feats.filter((f) => f.passes).length}/${feats.length}, proven ${feats.filter((f) => f.proven).length}/${feats.length})`);
