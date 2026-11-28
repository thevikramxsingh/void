#!/usr/bin/env node
// Prints the next unfinished feature as JSON (or "none"). With a milestone argument (e.g. M3), only that milestone.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const feats = JSON.parse(readFileSync(join(root, 'docs/features.json'), 'utf8')).features;
const only = process.argv[2];
const next = feats.find((f) => !f.passes && (!only || f.milestone === only));
console.log(next ? JSON.stringify(next) : 'none');
