// #910: a plugin can't ship rule files (docs/plugin-format-migration.md), so the
// situational rules become skills/<rule>/SKILL.md. Only the four zero-tolerance
// rules stay under packages/plugin-core/rules (delivered by the installer).

const fs = require('fs');
const os = require('os');
const path = require('path');
const PluginManager = require('../../lib/plugins/PluginManager');

const ROOT = path.join(__dirname, '..', '..');
const PACKAGES = path.join(ROOT, 'packages');

// plugin-pm (issue-structure.xml) is not part of #910's scope.
const IN_SCOPE = ['plugin-core', 'plugin-ai', 'plugin-cloud', 'plugin-data', 'plugin-databases',
  'plugin-devops', 'plugin-frameworks', 'plugin-languages', 'plugin-testing'];

const CRITICAL_RULES = ['agent-mandatory-optimized.md', 'context7-enforcement-optimized.md',
  'naming-conventions.md', 'tdd.enforcement.md'];

function listRules(plugin) {
  const dir = path.join(PACKAGES, plugin, 'rules');
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

function skillDirs(plugin) {
  const dir = path.join(PACKAGES, plugin, 'skills');
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

function frontmatter(file) {
  const m = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-z-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

describe('#910 situational rules are skills', () => {
  it('only the four zero-tolerance rules remain under packages/*/rules', () => {
    const remaining = IN_SCOPE.flatMap(p => listRules(p).map(f => `${p}/${f}`));
    expect(remaining.sort()).toEqual(CRITICAL_RULES.map(f => `plugin-core/${f}`));
  });

  it('every plugin that had situational rules now ships skills', () => {
    for (const p of IN_SCOPE) {
      expect({ plugin: p, skills: skillDirs(p).length > 0 }).toEqual({ plugin: p, skills: true });
    }
  });

  it('every SKILL.md has a valid name matching its directory and a description', () => {
    const bad = [];
    for (const p of fs.readdirSync(PACKAGES)) {
      for (const s of skillDirs(p)) {
        const file = path.join(PACKAGES, p, 'skills', s, 'SKILL.md');
        const fm = fs.existsSync(file) ? frontmatter(file) : null;
        if (!fm || fm.name !== s || !/^[a-z0-9-]{1,64}$/.test(fm.name) ||
            !fm.description || fm.description.length > 1024) {
          bad.push(`${p}/skills/${s}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('manifests list exactly the shipped skills and only existing rules', () => {
    for (const p of IN_SCOPE) {
      const dir = path.join(PACKAGES, p);
      const meta = PluginManager.readManifest(dir);
      const listed = (meta.skills || []).map(s => s.file).sort();
      expect({ p, listed }).toEqual({ p, listed: skillDirs(p).map(s => `skills/${s}/SKILL.md`) });
      for (const rule of meta.rules || []) {
        expect(fs.existsSync(path.join(dir, rule.file))).toBe(true);
      }
    }
  });
});

describe('PluginManager removes old skill copies', () => {
  let dir;
  let manager;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-skills-'));
    const pluginPath = path.join(dir, 'node_modules', '@claudeautopm', 'plugin-demo');
    fs.mkdirSync(path.join(pluginPath, 'skills', 'demo-skill'), { recursive: true });
    fs.writeFileSync(path.join(pluginPath, 'skills', 'demo-skill', 'SKILL.md'),
      '---\nname: demo-skill\ndescription: Use when testing.\n---\n# Demo\n');
    fs.writeFileSync(path.join(pluginPath, 'package.json'), JSON.stringify({ name: '@claudeautopm/plugin-demo' }));
    fs.writeFileSync(path.join(pluginPath, 'plugin.json'), JSON.stringify({
      name: '@claudeautopm/plugin-demo', version: '1.0.0', schemaVersion: '2.0', category: 'demo', compatibleWith: '>=2.0.0',
      skills: [{ name: 'demo-skill', file: 'skills/demo-skill/SKILL.md', description: 'Use when testing.' }]
    }));
    manager = new PluginManager({
      pluginDir: path.join(dir, 'node_modules'),
      agentDir: path.join(dir, '.claude', 'agents'),
      projectRoot: dir,
      scopePrefix: '@claudeautopm',
      includeGlobal: false,
      registryPath: path.join(dir, 'registry.json')
    });
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  // #995: install copies nothing (Claude Code loads the plugin's skills);
  // uninstall still removes a SKILL.md copy an older autopm left behind.
  it('removes an old .claude/skills/<name>/SKILL.md copy on uninstall', async () => {
    await manager.initialize();
    await manager.installPlugin('plugin-demo');
    const target = path.join(dir, '.claude', 'skills', 'demo-skill', 'SKILL.md');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'old copy');

    const removed = await manager.uninstallPlugin('plugin-demo');
    expect(removed.skillsRemoved).toBe(1);
    expect(fs.existsSync(path.join(dir, '.claude', 'skills', 'demo-skill'))).toBe(false);
  });
});

describe('installer delivers skills, not situational rules', () => {
  const originalArgv = process.argv;
  let dir;

  afterAll(() => {
    process.argv = originalArgv;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  // Since #911 the skills come from the enabled plugin, not a copy in .claude/skills.
  it('full scenario: skills come from the enabled plugins, moved rules not in .claude/rules', async () => {
    process.argv = ['node', 'install.js', '--force'];
    const Installer = require('../../install/install');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-skills-install-'));
    const installer = new Installer();
    installer.targetDir = dir;
    installer.options.force = true;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
      installer.installFramework();
      installer.installConfig('full');
      installer.currentConfig = installer.generateConfig('full');
      await installer.installPlugins();
    } finally {
      log.mockRestore();
    }
    expect(fs.existsSync(path.join(dir, '.claude', 'skills', 'datetime', 'SKILL.md'))).toBe(false);
    expect(fs.existsSync(path.join(PACKAGES, 'plugin-core', 'skills', 'datetime', 'SKILL.md'))).toBe(true);
    const settings = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
    expect(settings.enabledPlugins['core@claudeautopm']).toBe(true);
    expect(fs.existsSync(path.join(dir, '.claude', 'rules', 'datetime.md'))).toBe(false);
    expect(fs.existsSync(path.join(dir, '.claude', 'rules', 'tdd.enforcement.md'))).toBe(true);
  });
});
