/**
 * Plugin scripts must load from their own package root (marketplace install).
 * A package with "type": "module" makes .js files ESM, so CommonJS scripts crash
 * unless a nested package.json declares {"type": "commonjs"} (#1068).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PACKAGES = path.join(ROOT, 'packages');
const REF = /\$\{CLAUDE_PLUGIN_ROOT\}\/(scripts\/[A-Za-z0-9_./-]+\.c?js)/g;

// Referenced by plugin-pm/commands/epic-decompose.md but present in no copy.
// Out of scope here (that command file belongs to #1055); remove when #1055 lands.
const ALLOWLIST = new Set([
  'plugin-pm/scripts/pm/epic-decompose.js'
]);

function referencedScripts() {
  const found = new Set();
  for (const pkg of fs.readdirSync(PACKAGES)) {
    const dir = path.join(PACKAGES, pkg, 'commands');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.md'))) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const m of text.matchAll(REF)) found.add(`${pkg}/${m[1]}`);
    }
  }
  return [...found].sort().filter(p => !ALLOWLIST.has(p));
}

// A marketplace install holds the plugin's folder alone, and no global claude-autopm. Loading
// from a copy outside the repo keeps the repo's lib/ and node_modules from hiding a fault (#1157).
let tmp;
let env;
const copies = new Map();

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-load-'));
  const bin = path.join(tmp, 'bin');
  fs.mkdirSync(path.join(tmp, 'global'));
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'npm'),
    `#!/bin/sh\nif [ "$1" = "root" ]; then echo "${path.join(tmp, 'global')}"; fi\n`, { mode: 0o755 });
  env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function copyOf(pkg) {
  if (!copies.has(pkg)) {
    const dest = path.join(tmp, pkg);
    fs.cpSync(path.join(PACKAGES, pkg), dest, {
      recursive: true,
      filter: src => path.basename(src) !== 'node_modules'
    });
    copies.set(pkg, dest);
  }
  return copies.get(pkg);
}

// Loads the file the way a CommonJS script runs; only a thrown error counts, because
// some scripts print their usage and exit when they are loaded.
function loadErrors(pkgRoot, rel) {
  // --input-type=module: plain `-e` defines `module`/`require` globals that hide the fault.
  const r = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import {pathToFileURL} from "url";import path from "path";' +
    'try{await import(pathToFileURL(path.resolve(process.argv[1])).href)}catch(e){' +
    'console.error(e.message);process.exit(3)}', rel],
  { cwd: pkgRoot, env, encoding: 'utf8', timeout: 20000, input: '' });
  return r.status === 3 ? r.stderr : '';
}

describe('plugin scripts load from the package root', () => {
  test('every script a plugin command references loads from its own package root', () => {
    const scripts = referencedScripts();
    expect(scripts.length).toBeGreaterThan(20);
    const bad = [];
    for (const s of scripts) {
      const [pkg, ...rest] = s.split('/');
      const pkgRoot = copyOf(pkg);
      const rel = rest.join('/');
      if (!fs.existsSync(path.join(pkgRoot, rel))) { bad.push(`${s}: missing`); continue; }
      const err = loadErrors(pkgRoot, rel);
      if (err) bad.push(`${s}: ${err.trim().split('\n')[0]}`);
    }
    expect(bad).toEqual([]);
  });

  // plugin-core/lib mixes ESM (context-analyze.js) and CJS, so its CJS file carries .cjs (#1090).
  test.each([
    ['plugin-data', 'lib/quality-check.js'],
    ['plugin-core', 'lib/agent-test.cjs']
  ])('%s %s loads', (pkg, rel) => {
    expect(fs.existsSync(path.join(PACKAGES, pkg, rel))).toBe(true);
    // In place, not from a copy: agent-test.cjs needs js-yaml, which no plugin folder holds.
    expect(loadErrors(path.join(PACKAGES, pkg), rel)).toBe('');
  });

  test('a script that needs a missing module is reported', () => {
    fs.writeFileSync(path.join(tmp, 'needs-missing.cjs'), "require('./not-in-the-plugin');\n");
    expect(loadErrors(tmp, 'needs-missing.cjs')).toContain('not-in-the-plugin');
  });
});
