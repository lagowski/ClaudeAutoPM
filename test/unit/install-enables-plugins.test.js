/**
 * Marketplace 10/11 (#911): `autopm install` enables the scenario's plugins from marketplace
 * `claudeautopm` in the project's .claude/settings.json instead of copying their commands and agents,
 * and `autopm update` removes the flat copies an older install left behind (matched by the #790
 * manifest hashes), keeping an edited one with the shipped version beside it as `.autopm-new`.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const INSTALL_JS = path.join(ROOT, 'install', 'install.js');
const UPDATE_SH = path.join(ROOT, 'install', 'update.sh');
const PAYLOAD = path.join(ROOT, 'autopm', '.claude');

const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

describe('#911 install enables plugins instead of copying them', () => {
  let project;
  let stdout;

  beforeAll(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-911-install-'));
    const r = spawnSync('node', [INSTALL_JS, '--scenario=lite', project], {
      cwd: project,
      env: { ...process.env, AUTOPM_TEST_MODE: '1' },
      encoding: 'utf8'
    });
    if (r.status !== 0) throw new Error(`install failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
    stdout = r.stdout;
  });

  afterAll(() => fs.rmSync(project, { recursive: true, force: true }));

  test('settings.json adds marketplace claudeautopm and enables core and pm', () => {
    const settings = JSON.parse(fs.readFileSync(path.join(project, '.claude', 'settings.json'), 'utf8'));
    expect(settings.extraKnownMarketplaces.claudeautopm.source).toEqual({ source: 'github', repo: 'lagowski/ClaudeAutoPM' });
    expect(settings.enabledPlugins).toEqual({ 'core@claudeautopm': true, 'pm@claudeautopm': true });
  });

  test('no plugin command or agent is copied into .claude/', () => {
    const commands = path.join(project, '.claude', 'commands');
    const copied = fs.existsSync(commands) ? fs.readdirSync(commands).filter(f => f.includes(':')) : [];
    expect(copied).toEqual([]);
    expect(fs.existsSync(path.join(project, '.claude', 'agents', 'core', 'code-analyzer.md'))).toBe(false);
    // payload-only framework files still install
    expect(fs.existsSync(path.join(project, '.claude', 'agents', 'agent-registry.xml'))).toBe(true);
  });

  test('the zero-tolerance rules still install', () => {
    expect(fs.existsSync(path.join(project, '.claude', 'rules', 'tdd.enforcement.xml'))).toBe(true);
  });

  test('prints the /plugin commands as a fallback', () => {
    expect(stdout).toContain('/plugin install pm@claudeautopm');
  });

  test('the manifest records no plugin-provided file', () => {
    const manifest = fs.readFileSync(path.join(project, '.claude', '.autopm-manifest'), 'utf8');
    expect(manifest).not.toMatch(/ {2}commands\/pm:/);
    expect(manifest).not.toMatch(/ {2}agents\/core\/code-analyzer\.md/);
  });
});

describe('#911 update removes flat copies a plugin now provides', () => {
  let project;
  let stdout;
  const claude = rel => path.join(project, '.claude', rel);

  beforeAll(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-911-update-'));
    write(claude('config.json'), JSON.stringify({ version: '0.0.0', plugins: ['plugin-core', 'plugin-pm'] }));
    // An old-style install: flat copies recorded in the #790 manifest.
    const copies = ['commands/pm:status.md', 'commands/pm:standup.md', 'agents/core/code-analyzer.md'];
    const lines = [];
    for (const rel of copies) {
      fs.mkdirSync(path.dirname(claude(rel)), { recursive: true });
      fs.copyFileSync(path.join(PAYLOAD, rel), claude(rel));
      lines.push(`${sha(claude(rel))}  ${rel}`);
    }
    write(claude('.autopm-manifest'), lines.join('\n') + '\n');
    fs.appendFileSync(claude('commands/pm:standup.md'), '\nmy local edit\n');
    write(claude('commands/my-own.md'), 'a user command\n');

    const r = spawnSync('bash', [UPDATE_SH], {
      cwd: project,
      env: { ...process.env, AUTOPM_BACKUP: '0', AUTOPM_FORCE: '0' },
      encoding: 'utf8'
    });
    if (r.status !== 0) throw new Error(`update failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
    stdout = r.stdout;
  });

  afterAll(() => fs.rmSync(project, { recursive: true, force: true }));

  test('unedited copies are removed', () => {
    expect(fs.existsSync(claude('commands/pm:status.md'))).toBe(false);
    expect(fs.existsSync(claude('agents/core/code-analyzer.md'))).toBe(false);
  });

  test('an edited copy is kept, the shipped one goes beside it as .autopm-new, and it is reported', () => {
    expect(fs.readFileSync(claude('commands/pm:standup.md'), 'utf8')).toContain('my local edit');
    expect(fs.existsSync(claude('commands/pm:standup.md.autopm-new'))).toBe(true);
    expect(stdout).toContain('commands/pm:standup.md');
  });

  test('files the framework never shipped are left alone', () => {
    expect(fs.existsSync(claude('commands/my-own.md'))).toBe(true);
  });

  test('update does not copy plugin commands back and enables the plugins', () => {
    expect(fs.readdirSync(claude('commands')).filter(f => f.endsWith('.md') && f.includes(':'))).toEqual(['pm:standup.md']);
    const settings = JSON.parse(fs.readFileSync(claude('settings.json'), 'utf8'));
    expect(settings.enabledPlugins).toEqual({ 'core@claudeautopm': true, 'pm@claudeautopm': true });
  });
});

describe('#911 Installer.registerPlugins keeps user settings', () => {
  test('merges into existing keys', () => {
    const Installer = require(INSTALL_JS);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-911-reg-'));
    try {
      write(path.join(dir, '.claude', 'settings.json'),
        JSON.stringify({ model: 'x', enabledPlugins: { 'other@elsewhere': true } }));
      const enabled = Installer.registerPlugins(dir, ['plugin-core', 'plugin-pm-github', 'plugin-nope']);
      expect(enabled).toEqual(['core', 'github']);
      const s = JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
      expect(s.model).toBe('x');
      expect(s.enabledPlugins).toEqual({ 'other@elsewhere': true, 'core@claudeautopm': true, 'github@claudeautopm': true });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('#911 (absorbs #866) autopm install forwards every installer flag', () => {
  const help = spawnSync('node', [path.join(ROOT, 'bin', 'autopm.js'), 'install', '--help'], { encoding: 'utf8' }).stdout;

  test('--merge, --check-env, --setup-hooks are accepted', () => {
    for (const flag of ['--merge', '--check-env', '--setup-hooks']) expect(help).toContain(flag);
  });

  test('the dead [preset] positional is gone and every scenario is listed', () => {
    expect(help).not.toMatch(/\[preset\]/);
    for (const s of ['lite', 'github', 'docker', 'full', 'performance', 'obsidian']) {
      expect(help).toContain(s);
    }
    expect(help).not.toMatch(/azure/i);
  });
});

describe('#1052 the azure scenarios are gone', () => {
  test.each(['azure', 'full-azure'])('install --scenario=%s is rejected as unknown', (scenario) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-1052-'));
    try {
      const r = spawnSync('node', [INSTALL_JS, `--scenario=${scenario}`, dir], {
        cwd: dir,
        env: { ...process.env, AUTOPM_TEST_MODE: '1' },
        encoding: 'utf8'
      });
      expect(r.status).not.toBe(0);
      expect(`${r.stdout}${r.stderr}`).toContain(`Unknown scenario: ${scenario}`);
      expect(fs.existsSync(path.join(dir, '.claude', 'config.json'))).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('#911 team validation counts agents an enabled plugin provides', () => {
  test('a plugin agent is not reported missing once its plugin is enabled', () => {
    const { validateAgentFiles } = require(path.join(ROOT, 'bin', 'commands', 'team.js'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-911-team-'));
    try {
      fs.mkdirSync(path.join(dir, '.claude', 'agents'), { recursive: true });
      expect(validateAgentFiles(['code-analyzer.md'], dir)).toEqual(['code-analyzer.md']);
      write(path.join(dir, '.claude', 'settings.json'), JSON.stringify({ enabledPlugins: { 'core@claudeautopm': true } }));
      expect(validateAgentFiles(['code-analyzer.md', 'no-such-agent.md'], dir)).toEqual(['no-such-agent.md']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
