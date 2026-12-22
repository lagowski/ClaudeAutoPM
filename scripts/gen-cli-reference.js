#!/usr/bin/env node
/**
 * Generate the help block of docs-site/docs/commands/cli-reference.md from the
 * real CLI. `--write` rewrites the block, `--check` exits 1 on drift, no flag
 * prints the block.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BIN = path.join(ROOT, 'bin', 'autopm.js');
const PAGE = path.join(ROOT, 'docs-site', 'docs', 'commands', 'cli-reference.md');
const START = '<!-- cli-reference:start -->';
const END = '<!-- cli-reference:end -->';
const VERSION = require('../package.json').version;

function help(args) {
  const out = execFileSync(process.execPath, [BIN, ...args, '--help'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, NO_COLOR: '1', FORCE_COLOR: '0', COLUMNS: '100' }
  });
  return out
    .split(ROOT).join('.')
    .split(`v${VERSION}`).join('v<version>')
    .split('\n').map(l => l.replace(/\s+$/, '')).join('\n')
    .trim();
}

const fence = (t) => '```text\n' + t + '\n```\n';

function render() {
  const top = help([]);
  const names = [...top.matchAll(/^ {2}autopm\.js (\w+)/gm)].map(m => m[1]);
  let out = '\n\n#### `autopm --help`\n\n' + fence(top);
  for (const n of names) out += `\n#### \`autopm ${n} --help\`\n\n` + fence(help([n]));
  return out + '\n';
}

function main() {
  const mode = process.argv[2];
  if (mode !== '--write' && mode !== '--check') {
    process.stdout.write(render());
    return;
  }
  const page = fs.readFileSync(PAGE, 'utf8');
  const s = page.indexOf(START);
  const e = page.indexOf(END);
  if (s < 0 || e < s) {
    console.error(`markers ${START} / ${END} not found in ${path.relative(ROOT, PAGE)}`);
    process.exit(1);
  }
  const next = page.slice(0, s + START.length) + render() + page.slice(e);
  if (mode === '--write') {
    fs.writeFileSync(PAGE, next);
  } else if (next !== page) {
    console.error('cli-reference.md is out of date: run node scripts/gen-cli-reference.js --write');
    process.exit(1);
  }
}

if (require.main === module) main();
module.exports = { render, START, END };
