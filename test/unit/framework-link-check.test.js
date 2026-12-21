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
const PluginManager = require('../../lib/plugins/PluginManager');

const REPO = path.join(__dirname, '..', '..');
const PAYLOAD = path.join(REPO, 'autopm', '.claude');
const PACKAGES = path.join(REPO, 'packages');

// Created in the user's project at runtime, never shipped (mcp-servers.json is
// written by `autopm mcp sync`, settings*.json by Claude Code and install).
const RUNTIME = /^(epics|prds|context|checkpoints|pm)\/|^(active-work|chat-history|sync-map|mcp-servers|settings|settings\.local)\.json$|^(decisions|CLAUDE)\.md$/;
// Placeholder names in "add your own" examples.
const EXAMPLES = new Set([
  'mcp/my-custom-server.md',
  'templates/prds/custom-name.md',
  'templates/xml-prompts/dev/my-template.xml',
]);
const FILE_EXT = /\.(md|sh|js|json|xml|template|ya?ml)$/;
// `.claude/x` or `./.claude/x`, but not `~/.claude/x`, `../.claude/x` or `dir/.claude/x`.
const REF = /(?:(?<![\w.~/-])|(?<=(?:^|[^\w.~/-])\.\/))\.claude\/([A-Za-z0-9_./:@-]+)/g;

function walk(dir, filter, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, filter, acc);
    else if (filter(e.name)) acc.push(p);
  }
  return acc;
}

// Plugin agents come from the marketplace plugin (#911), not from a fixed
// `.claude/agents/<category>/` file, so an agent reference counts when the
// agent it names exists in a plugin manifest.
function pluginAgents() {
  const names = new Set();
  for (const pkg of fs.readdirSync(PACKAGES)) {
    const meta = PluginManager.readManifest(path.join(PACKAGES, pkg));
    for (const a of (meta && meta.agents) || []) if (a.file) names.add(path.basename(a.file));
  }
  return names;
}

function pluginInstalled() {
  const installed = new Set();
  for (const pkg of fs.readdirSync(PACKAGES)) {
    if (!PluginManager.readManifest(path.join(PACKAGES, pkg))) continue;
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
  const agents = pluginAgents();
  const broken = [];
  for (const file of walk(PAYLOAD, (n) => /\.(md|sh|js)$/.test(n))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(REF)) {
      const ref = m[1].replace(/[.:,)]+$/, '');
      if (!FILE_EXT.test(ref) || RUNTIME.test(ref) || EXAMPLES.has(ref)) continue;
      if (fs.existsSync(path.join(PAYLOAD, ref)) || installed.has(ref)) continue;
      if (/^agents\/[\w-]+\/[\w-]+\.md$/.test(ref) && agents.has(path.basename(ref))) continue;
      broken.push(`${path.relative(REPO, file)} -> .claude/${ref}`);
    }
  }
  return [...new Set(broken)].sort();
}

// Broken refs in files outside #864's Scope; they wait on the Scope request in
// #864. This list may only shrink: an entry that resolves fails the test too.
const KNOWN_BROKEN = [
  'autopm/.claude/docs/xml-prompts/README.md -> .claude/commands/xml/prompt-xml.md',
  'autopm/.claude/docs/xml-prompts/README.md -> .claude/commands/xml/template.md',
  'autopm/.claude/docs/xml-prompts/README.md -> .claude/templates/xml-prompts/dev/microservice.xml',
  'autopm/.claude/docs/xml-prompts/templates-guide.md -> .claude/templates/xml-prompts/dev/microservice.xml',
  'autopm/.claude/guides/memory-patterns.md -> .claude/templates/session-start.md',
  'autopm/.claude/lib/commands/pm/prdParse.js -> .claude/commands/pm/prd-parse.md',
];

describe('framework payload .claude/ references (#864)', () => {
  test('every .claude/ file reference in autopm/.claude resolves', () => {
    expect(brokenReferences()).toEqual(KNOWN_BROKEN);
  });

  test('dead copies are gone', () => {
    const gone = [
      'packages/plugin-core/rules-archive',
      'packages/plugin-pm/commands/epic-sync-original.md',
      'packages/plugin-pm/commands/epic-sync-modular.md',
      'autopm/.claude/commands/pm:epic-sync-original.md',
      'autopm/.claude/commands/pm:epic-sync-modular.md',
    ];
    expect(gone.filter((p) => fs.existsSync(path.join(REPO, p)))).toEqual([]);
  });
});
