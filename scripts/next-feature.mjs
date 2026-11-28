#!/usr/bin/env node
// Prints the next unfinished feature as JSON (or "none"). With a milestone argument (e.g. M3), only that milestone.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const feats = JSON.parse(readFileSync(join(root, 'docs/features.json'), 'utf8')).features;
const only = process.argv[2];
// SKIP lists ids that the reviewer accepted but that stay open on purpose (they need a real model or a human), so the loop moves on.
const skip = new Set((process.env.SKIP ?? '').split(/\s+/).filter(Boolean));
const next = feats.find((f) => !f.passes && !skip.has(f.id) && (!only || f.milestone === only));
console.log(next ? JSON.stringify(next) : 'none');
