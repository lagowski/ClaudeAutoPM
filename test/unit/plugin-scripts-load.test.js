/**
 * Plugin scripts must load from their own package root (marketplace install).
 * A package with "type": "module" makes .js files ESM, so CommonJS scripts crash
 * unless a nested package.json declares {"type": "commonjs"} (#1068).
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PACKAGES = path.join(ROOT, 'packages');
const REF = /\$\{CLAUDE_PLUGIN_ROOT\}\/(scripts\/[A-Za-z0-9_./-]+\.js)/g;

// Referenced by plugin-pm/commands/epic-decompose.md but present in no copy.
// Out of scope here (that command file belongs to #1055); remove when #1055 lands.
const ALLOWLIST = new Set([
  'plugin-pm/scripts/pm/epic-decompose.js',
  // plugin-obsidian commands say scripts/sync-to-obsidian.js; the file lives at
  // scripts/obsidian/sync-to-obsidian.js. Wrong path in the command; follow-up filed in #1068 comment.
  'plugin-obsidian/scripts/sync-to-obsidian.js'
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

// Loads the file the way a CommonJS script runs; only module-scope errors count.
function loadErrors(pkgRoot, rel) {
  // --input-type=module: plain `-e` defines `module`/`require` globals that hide the fault.
  const r = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import {pathToFileURL} from "url";import path from "path";' +
    'try{await import(pathToFileURL(path.resolve(process.argv[1])).href)}catch(e){' +
    'if(/ES module scope/.test(e.message)){' +
    'console.error(e.message);process.exit(3)}}', rel],
  { cwd: pkgRoot, encoding: 'utf8', timeout: 20000, input: '' });
  return r.status === 3 ? r.stderr : '';
}

describe('plugin scripts load from the package root', () => {
  test('every script a plugin command references loads from its own package root', () => {
    const scripts = referencedScripts();
    expect(scripts.length).toBeGreaterThan(20);
    const bad = [];
    for (const s of scripts) {
      const [pkg, ...rest] = s.split('/');
      const pkgRoot = path.join(PACKAGES, pkg);
      const rel = rest.join('/');
      if (!fs.existsSync(path.join(pkgRoot, rel))) { bad.push(`${s}: missing`); continue; }
      const err = loadErrors(pkgRoot, rel);
      if (err) bad.push(`${s}: ${err.trim().split('\n')[0]}`);
    }
    expect(bad).toEqual([]);
  });

  // plugin-core/lib/agent-test.js is not listed: plugin-core/lib mixes ESM (context-analyze.js) and CJS, so a
  // directory-wide package.json cannot fix it. Follow-up: per-file extensions (.cjs/.mjs), outside #1068 Scope.
  test.each([
    ['plugin-data', 'lib/quality-check.js']
  ])('%s %s loads', (pkg, rel) => {
    expect(loadErrors(path.join(PACKAGES, pkg), rel)).toBe('');
  });
});
