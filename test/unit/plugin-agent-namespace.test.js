/**
 * Plugin agents are namespaced `<plugin>:<agent>` (issue #909,
 * docs/plugin-format-migration.md): an unqualified name does not resolve to a
 * plugin agent. Every agent reference in packages/*\/{commands,rules,agents}
 * must therefore carry the plugin name of the plugin that ships the agent, and
 * the installer payload (autopm/.claude/commands) keeps the bare names until
 * marketplace step 10/11, via scripts/sync-plugin-commands.js.
 */

const fs = require('fs');
const path = require('path');
const {
  agentIndex,
  agentRefPattern,
  stripAgentNamespaces,
} = require('../../scripts/sync-plugin-commands');

const ROOT = path.resolve(__dirname, '..', '..');
const PACKAGES = path.join(ROOT, 'packages');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out);
    else if (/\.(md|xml)$/.test(e.name)) out.push(f);
  }
  return out;
}

const pluginFiles = fs
  .readdirSync(PACKAGES)
  .flatMap((pkg) => ['commands', 'rules', 'agents'].flatMap((d) => walk(path.join(PACKAGES, pkg, d))));

const rel = (f) => path.relative(ROOT, f);

describe('plugin agent references are <plugin>:<agent> (issue #909)', () => {
  const agents = agentIndex();
  const pattern = agentRefPattern(agents);

  test('indexes the plugin agents', () => {
    expect(agents.get('code-analyzer')).toEqual(
      expect.objectContaining({ plugin: 'core', pkg: 'plugin-core' })
    );
    expect(agents.size).toBeGreaterThan(50);
  });

  test('no bare agent name is left in plugin commands, rules or agents', () => {
    const bare = [];
    for (const file of pluginFiles) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(pattern)) {
        if (!m[1]) bare.push(`${rel(file)}: ${m[2]}`);
      }
    }
    expect(bare).toEqual([]);
  });

  test('every <plugin>:<agent> reference resolves to an agent file in that plugin', () => {
    const unresolved = [];
    let count = 0;
    for (const file of pluginFiles) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(pattern)) {
        if (!m[1]) continue;
        count++;
        const agent = agents.get(m[2]);
        const prefix = m[1].slice(0, -1);
        if (!agent || agent.plugin !== prefix || !fs.existsSync(agent.file)) {
          unresolved.push(`${rel(file)}: ${m[1]}${m[2]}`);
        }
      }
    }
    expect(unresolved).toEqual([]);
    expect(count).toBeGreaterThan(0);
  });

  test('an agent own frontmatter name stays bare', () => {
    const file = agents.get('code-analyzer').file;
    expect(fs.readFileSync(file, 'utf8')).toMatch(/^---\nname: code-analyzer\n/);
  });

  test('the payload sync strips the namespace back to the bare name', () => {
    expect(stripAgentNamespaces('Use `@core:code-analyzer` and cloud:aws-cloud-architect.')).toBe(
      'Use `@code-analyzer` and aws-cloud-architect.'
    );
    // Commands and unknown names are untouched.
    expect(stripAgentNamespaces('/pm:issue-start core:not-an-agent')).toBe('/pm:issue-start core:not-an-agent');
  });

  test('the installer payload commands keep the bare names', () => {
    const namespaced = [];
    for (const file of walk(path.join(ROOT, 'autopm', '.claude', 'commands'))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(pattern)) {
        if (m[1]) namespaced.push(`${rel(file)}: ${m[0]}`);
      }
    }
    expect(namespaced).toEqual([]);
  });
});
