/**
 * Issue #906: the 10 domain plugins keep their command files without the
 * `<prefix>:` part (Windows can't store `:`); the plugin name adds the
 * namespace, so /<prefix>:<x> keeps working. The manifest's `namePrefix`
 * makes installs and the sync script map each file back to <prefix>:<x>.md.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { pluginCommandFiles } = require('../../scripts/sync-plugin-commands');

// workspace -> plugin name (= command namespace)
const PLUGINS = {
  'plugin-ai': 'ai',
  'plugin-cloud': 'cloud',
  'plugin-data': 'data',
  'plugin-databases': 'db',
  'plugin-devops': 'devops',
  'plugin-frameworks': 'framework',
  'plugin-languages': 'lang',
  'plugin-ml': 'ml',
  'plugin-obsidian': 'obsidian',
  'plugin-testing': 'test',
};

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    out.push(p);
    if (e.isDirectory()) walk(p, out);
  }
  return out;
}

const manifest = (pkg) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', pkg, '.claude-plugin', 'plugin.json'), 'utf8'));

describe.each(Object.entries(PLUGINS))('%s command file names (#906)', (pkg, prefix) => {
  const dir = path.join(ROOT, 'packages', pkg);

  test('no path in the workspace contains ":"', () => {
    const bad = walk(dir)
      .map((p) => path.relative(ROOT, p))
      .filter((p) => p.includes(':'));
    expect(bad).toEqual([]);
  });

  test(`plugin name is ${prefix} and commands entry sets namePrefix ${prefix}`, () => {
    const m = manifest(pkg);
    expect(m.name).toBe(prefix);
    expect(m.metadata.commands.map((c) => c.namePrefix)).toEqual([prefix]);
  });

  test(`every command maps back to ${prefix}:<x>.md`, () => {
    const files = fs.readdirSync(path.join(dir, 'commands')).filter((f) => f.endsWith('.md'));
    expect(files.length).toBeGreaterThan(0);
    const byFile = new Map(pluginCommandFiles().map((c) => [c.file, c.name]));
    for (const f of files) {
      expect(byFile.get(path.join(dir, 'commands', f))).toBe(`${prefix}:${f}`);
    }
  });
});
