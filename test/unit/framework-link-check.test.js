/**
 * #864: every relative `.claude/...` file reference in the framework payload
 * (autopm/.claude md/sh/js files) must resolve to a shipped file, or to a file
 * a plugin installs (agents -> .claude/agents/<category>/, scripts/commands/
 * rules/hooks -> the same subpath under .claude/).
 *
 * Paths that only exist at runtime in a user project (epics, PRDs, context,
 * state files) and placeholder names used in "create your own" examples are
 * not links and are skipped.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const PAYLOAD = path.join(REPO, 'autopm', '.claude');
const PACKAGES = path.join(REPO, 'packages');

// Created in the user's project at runtime, never shipped
// (mcp-servers.json is written by `autopm mcp sync`).
const RUNTIME = /^(epics|prds|context|checkpoints|pm)\/|^(active-work|chat-history|sync-map|mcp-servers)\.json$|^(decisions|CLAUDE)\.md$/;
// Placeholder names in "add your own" examples.
const EXAMPLES = new Set([
  'mcp/my-custom-server.md',
  'templates/prds/custom-name.md',
  'templates/xml-prompts/dev/my-template.xml',
]);
// Known broken, fix pending (#864 PARTIAL): the worker that delivered #864 was
// not permitted to edit files under .claude/hooks/. Change the path to
// .claude/rules/agent-mandatory.xml and delete this entry.
const KNOWN_BROKEN = new Set([
  'autopm/.claude/hooks/pre-action-agent-reminder.js -> .claude/rules/agent-mandatory.md',
]);
const FILE_EXT = /\.(md|sh|js|json|xml|template|ya?ml)$/;
const REF = /(?<![\w.~/-])\.claude\/([A-Za-z0-9_./:@-]+)/g;

function walk(dir, filter, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, acc);
    else if (filter(e.name)) acc.push(p);
  }
  return acc;
}

function pluginInstalled() {
  const installed = new Set();
  for (const pkg of fs.readdirSync(PACKAGES)) {
    const manifest = path.join(PACKAGES, pkg, 'plugin.json');
    if (!fs.existsSync(manifest)) continue;
    const meta = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    for (const a of meta.agents || []) {
      if (a.file) installed.add(`agents/${meta.category}/${path.basename(a.file)}`);
    }
    for (const sub of ['scripts', 'commands', 'rules', 'hooks']) {
      const dir = path.join(PACKAGES, pkg, sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of walk(dir, () => true)) {
        installed.add(`${sub}/${path.relative(dir, f).split(path.sep).join('/')}`);
      }
    }
  }
  return installed;
}

function brokenReferences() {
  const installed = pluginInstalled();
  const broken = [];
  for (const file of walk(PAYLOAD, (n) => /\.(md|sh|js)$/.test(n))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(REF)) {
      const ref = m[1].replace(/[.:,)]+$/, '');
      if (!FILE_EXT.test(ref) || RUNTIME.test(ref) || EXAMPLES.has(ref)) continue;
      if (fs.existsSync(path.join(PAYLOAD, ref)) || installed.has(ref)) continue;
      broken.push(`${path.relative(REPO, file)} -> .claude/${ref}`);
    }
  }
  return [...new Set(broken)].filter((b) => !KNOWN_BROKEN.has(b)).sort();
}

describe('framework payload .claude/ references (#864)', () => {
  test('every .claude/ file reference in autopm/.claude resolves', () => {
    expect(brokenReferences()).toEqual([]);
  });

  test('dead copies are gone', () => {
    const gone = [
      'packages/plugin-core/rules-archive',
      'packages/plugin-pm-github/commands/pm:epic-sync-original.md',
      'packages/plugin-pm-github/commands/pm:epic-sync-modular.md',
      'autopm/.claude/commands/pm:epic-sync-original.md',
      'autopm/.claude/commands/pm:epic-sync-modular.md',
      'autopm/.claude/mcp-servers.json',
    ];
    expect(gone.filter((p) => fs.existsSync(path.join(REPO, p)))).toEqual([]);
  });

  test('plugin-core scripts keep one file per .sh/.js pair', () => {
    const dir = path.join(PACKAGES, 'plugin-core', 'scripts');
    const names = fs.readdirSync(dir);
    const twins = names.filter((n) => n.endsWith('.sh') && names.includes(n.replace(/\.sh$/, '.js')));
    expect(twins).toEqual([]);
  });
});
