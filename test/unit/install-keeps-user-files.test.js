/**
 * `autopm install` keeps the user's rules, scripts, settings and MCP servers (#1169).
 *
 * Every test runs the real installer as a child process in a throwaway project, with a temp HOME and
 * a stub `npm`. Tests that need another shipped text run a copy of the package.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPTS = path.join(ROOT, 'autopm', 'scripts');
const Installer = require('../../install/install.js');

jest.setTimeout(60000);

const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const text = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(text(file));

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

let base;
let project;
const inProject = rel => path.join(project, rel);
/** Names beside `rel` that start with its basename and `.backup`. */
const backupsOf = rel => fs.readdirSync(path.dirname(inProject(rel)))
  .filter(f => f.startsWith(`${path.basename(rel)}.backup`));

function childEnv(extra = {}) {
  const env = {
    ...process.env,
    HOME: path.join(base, 'home'),
    PATH: `${path.join(base, 'bin')}${path.delimiter}${process.env.PATH}`,
    ...extra
  };
  delete env.AUTOPM_TEST_MODE;
  delete env.AUTOPM_AUTO_ACCEPT;
  return env;
}

function run(root, args, input = '') {
  return spawnSync(process.execPath, [path.join(root, 'install', 'install.js'), ...args], {
    cwd: project, env: childEnv(), encoding: 'utf8', input
  });
}

function install({ root = ROOT, scenario = 'lite', flags = [] } = {}) {
  const r = run(root, [`--scenario=${scenario}`, ...flags]);
  if (r.status !== 0) throw new Error(`install failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

function update(root) {
  const r = spawnSync('bash', [path.join(root, 'install', 'update.sh')], {
    cwd: project,
    env: childEnv({ AUTOPM_BACKUP: '0', AUTOPM_FORCE: '1', AUTOPM_PRESERVE_CONFIG: '1' }),
    encoding: 'utf8'
  });
  if (r.status !== 0) throw new Error(`update.sh failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
}

/** A copy of the package whose shipped files a test may change. */
function packageCopy() {
  const root = path.join(base, 'pkg');
  for (const item of ['autopm', 'packages', 'install', 'lib', 'scripts', 'package.json']) {
    fs.cpSync(path.join(ROOT, item), path.join(root, item), { recursive: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  return { root, shipped: rel => path.join(root, 'autopm', '.claude', rel) };
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-keeps-'));
  project = path.join(base, 'project');
  for (const dir of ['project', 'home', 'bin']) fs.mkdirSync(path.join(base, dir));
  fs.writeFileSync(path.join(base, 'bin', 'npm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
});

afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

describe('rules', () => {
  test('an own rule survives the install', () => {
    write(inProject('.claude/rules/house-rules.md'), 'our house rules\n');

    install();

    expect(fs.existsSync(inProject('.claude/rules/house-rules.md'))).toBe(true);
    expect(text(inProject('.claude/rules/house-rules.md'))).toBe('our house rules\n');
  });

  test('a recorded rule the framework no longer ships is removed, unless it was edited', () => {
    const { root, shipped } = packageCopy();
    for (const name of ['retired.md', 'retired-edited.md']) write(shipped(`rules/${name}`), 'shipped once\n');
    install({ root });
    fs.appendFileSync(inProject('.claude/rules/retired-edited.md'), 'and edited\n');
    for (const name of ['retired.md', 'retired-edited.md']) fs.rmSync(shipped(`rules/${name}`));

    install({ root });

    expect(fs.existsSync(inProject('.claude/rules/retired.md'))).toBe(false);
    expect(fs.existsSync(inProject('.claude/rules/retired-edited.md'))).toBe(true);
    expect(text(inProject('.claude/rules/retired-edited.md'))).toBe('shipped once\nand edited\n');
  });
});

describe('the manifest does not record an edit as shipped', () => {
  test('edit, install again, update: the edit stays and .autopm-new has the shipped text', () => {
    const { root, shipped } = packageCopy();
    install({ root });
    write(inProject('.claude/rules/git-strategy.md'), 'edited\n');
    install({ root });
    write(shipped('rules/git-strategy.md'), 'git-strategy v2\n');
    write(shipped('rules/standard-patterns.md'), 'standard-patterns v2\n');

    update(root);

    expect(text(inProject('.claude/rules/git-strategy.md'))).toBe('edited\n');
    expect(text(inProject('.claude/rules/git-strategy.md.autopm-new'))).toBe('git-strategy v2\n');
    expect(text(inProject('.claude/rules/standard-patterns.md'))).toBe('standard-patterns v2\n');
  });

  test('an unedited file of an older version is still updated after an install skipped it', () => {
    const { root, shipped } = packageCopy();
    install({ root });
    write(shipped('rules/git-strategy.md'), 'git-strategy v2\n');
    install({ root });
    expect(text(inProject('.claude/rules/git-strategy.md'))).not.toBe('git-strategy v2\n');

    update(root);

    expect(text(inProject('.claude/rules/git-strategy.md'))).toBe('git-strategy v2\n');
    expect(fs.existsSync(inProject('.claude/rules/git-strategy.md.autopm-new'))).toBe(false);
  });

  test('a file that was there before the first install is recorded with the shipped hash', () => {
    write(inProject('.claude/rules/git-strategy.md'), 'MINE\n');

    install();

    const shippedHash = sha(fs.readFileSync(path.join(ROOT, 'autopm', '.claude', 'rules', 'git-strategy.md')));
    expect(text(inProject('.claude/.autopm-manifest'))).toContain(`${shippedHash}  rules/git-strategy.md\n`);
  });

  test("the installer's own change to agent-registry.xml is not an edit, the user's is", () => {
    const { root, shipped } = packageCopy();
    const registry = '.claude/agents/agent-registry.xml';
    install({ root });
    install({ root, scenario: 'full' });
    expect(text(inProject('.claude/.autopm-manifest')))
      .toContain(`${sha(fs.readFileSync(inProject(registry)))}  agents/agent-registry.xml\n`);

    fs.appendFileSync(inProject(registry), '<!-- mine -->\n');
    install({ root });
    fs.appendFileSync(shipped('agents/agent-registry.xml'), '<!-- v2 -->\n');
    update(root);

    expect(text(inProject(registry))).toContain('<!-- mine -->');
    expect(text(inProject(`${registry}.autopm-new`))).toContain('<!-- v2 -->');
  });
});

describe('--force', () => {
  test('twice over own files: their text is still in a backup, and its name was printed', () => {
    // a framework rule, a rule a plugin ships, and a file outside rules/
    const own = ['.claude/rules/git-strategy.md', '.claude/rules/naming-conventions.md', '.claude/teams.json'];
    for (const rel of own) write(inProject(rel), 'MINE v1\n');

    const first = install({ flags: ['--force'] });
    const second = install({ flags: ['--force'] });

    for (const rel of own) {
      expect(text(inProject(rel))).not.toBe('MINE v1\n');
      const backups = backupsOf(rel);
      expect(backups).toHaveLength(1);
      expect(text(path.join(path.dirname(inProject(rel)), backups[0]))).toBe('MINE v1\n');
      expect(first).toContain(backups[0]);
      expect(second).not.toContain(`${path.basename(rel)}.backup`);
    }
  });

  test('makes no backup of a file the user did not touch', () => {
    const { root, shipped } = packageCopy();
    install({ root });
    write(shipped('rules/git-strategy.md'), 'git-strategy v2\n');

    install({ root, flags: ['--force'] });

    expect(text(inProject('.claude/rules/git-strategy.md'))).toBe('git-strategy v2\n');
    expect(backupsOf('.claude/rules/git-strategy.md')).toEqual([]);
    expect(backupsOf('.claude/agents/agent-registry.xml')).toEqual([]);
  });
});

describe('scripts/', () => {
  test('an own safe-commit.sh stays, with the shipped one beside it', () => {
    write(inProject('scripts/safe-commit.sh'), '#!/bin/sh\necho mine\n');

    const out = install();

    expect(text(inProject('scripts/safe-commit.sh'))).toBe('#!/bin/sh\necho mine\n');
    expect(text(inProject('scripts/safe-commit.sh.autopm-new'))).toBe(text(path.join(SCRIPTS, 'safe-commit.sh')));
    expect(out).toContain('scripts/safe-commit.sh.autopm-new');
    // the others were not there, so they are installed
    expect(text(inProject('scripts/safe-commit.js'))).toBe(text(path.join(SCRIPTS, 'safe-commit.js')));
  });

  test('--force backs an own script up and replaces it', () => {
    write(inProject('scripts/safe-commit.sh'), 'mine\n');

    const out = install({ flags: ['--force'] });

    expect(text(inProject('scripts/safe-commit.sh'))).toBe(text(path.join(SCRIPTS, 'safe-commit.sh')));
    const backups = backupsOf('scripts/safe-commit.sh');
    expect(backups).toHaveLength(1);
    expect(text(inProject(`scripts/${backups[0]}`))).toBe('mine\n');
    expect(out).toContain(backups[0]);
  });

  test('an older shipped script is replaced, without a backup', () => {
    // The package ships a next text, so the text of today is an older shipped one.
    const { root } = packageCopy();
    write(inProject('scripts/safe-commit.sh'), text(path.join(SCRIPTS, 'safe-commit.sh')));
    write(path.join(root, 'autopm', 'scripts', 'safe-commit.sh'), '#!/bin/bash\n# next\n');

    install({ root });

    expect(text(inProject('scripts/safe-commit.sh'))).toBe('#!/bin/bash\n# next\n');
    expect(fs.readdirSync(inProject('scripts')).filter(f => f.startsWith('safe-commit.sh.'))).toEqual([]);
  });

  test('the list of shipped texts knows every script of today; append the new hash when you change one', () => {
    const shipped = Installer.SHIPPED_SCRIPTS || {};
    const names = ['epic-status.sh', 'safe-commit.js', 'safe-commit.sh', 'setup-hooks.js', 'setup-hooks.sh'];
    expect(Object.keys(shipped).sort()).toEqual(names);
    for (const name of names) {
      expect({ name, hashes: shipped[name] })
        .toEqual({ name, hashes: expect.arrayContaining([sha(fs.readFileSync(path.join(SCRIPTS, name)))]) });
    }
  });

  test("--setup-hooks does not run the user's own scripts/setup-hooks.sh", () => {
    spawnSync('git', ['init', '-q'], { cwd: project });
    write(inProject('scripts/setup-hooks.sh'), 'touch own-script-ran\n');
    // setup-hooks points git at .githooks only when it has a hook git can run (#1172)
    write(inProject('.githooks/pre-commit'), '#!/bin/sh\n');
    fs.chmodSync(inProject('.githooks/pre-commit'), 0o755);

    install({ flags: ['--setup-hooks'] });

    expect(fs.existsSync(inProject('own-script-ran'))).toBe(false);
    expect(spawnSync('git', ['config', 'core.hooksPath'], { cwd: project, encoding: 'utf8' }).stdout.trim())
      .toBe('.githooks');
  });
});

describe('.claude/config.json', () => {
  const config = () => json(inProject('.claude/config.json'));

  test("a second install keeps the user's keys and sets the scenario's", () => {
    install({ scenario: 'performance' });
    expect(config().parallel_limit).toBe(5);
    write(inProject('.claude/config.json'), JSON.stringify({
      ...config(), provider: 'github', providers: { github: { owner: 'acme' } }, own: { key: [1] }
    }));

    install({ scenario: 'lite' });

    expect(config()).toMatchObject({
      provider: 'github',
      providers: { github: { owner: 'acme' } },
      own: { key: [1] },
      execution_strategy: 'sequential',
      plugins: ['plugin-core', 'plugin-pm']
    });
    expect(config()).not.toHaveProperty('parallel_limit');
    expect(config().installedPlugins).toHaveLength(2);
    expect(backupsOf('.claude/config.json')).toHaveLength(1);
  });

  test('an unreadable config is backed up, and the output says its values were not taken over', () => {
    write(inProject('.claude/config.json'), '{ "provider": "github", ');

    const out = install();

    const [backup] = backupsOf('.claude/config.json');
    expect(text(inProject(`.claude/${backup}`))).toBe('{ "provider": "github", ');
    expect(out).toMatch(/config\.json.*not taken over/);
    expect(config().plugins).toEqual(['plugin-core', 'plugin-pm']);
  });
});

describe('.mcp.json', () => {
  beforeEach(() => write(inProject('.claude/mcp-servers.json'), JSON.stringify({
    mcpServers: { context7: { command: 'npx' }, billing: { command: 'framework' } }
  })));

  test('missing servers are added; the ones that are there stay as they are', () => {
    write(inProject('.mcp.json'), JSON.stringify({ own: true, mcpServers: { billing: { command: 'mine' } } }));

    install();

    expect(json(inProject('.mcp.json'))).toEqual({
      own: true, mcpServers: { billing: { command: 'mine' }, context7: { command: 'npx' } }
    });
  });

  test.each(['{ "mcpServers": { "billing": ', '[]\n', '{"mcpServers": "x"}'])(
    'an unreadable .mcp.json is not changed, and the output says so: %j', broken => {
      write(inProject('.mcp.json'), broken);

      const out = install();

      expect(text(inProject('.mcp.json'))).toBe(broken);
      expect(out).toMatch(/\.mcp\.json.*not changed/);
    });
});

describe('the input ends before a scenario is chosen', () => {
  test.each([['closed input', ''], ['a wrong answer, then the end', '9\n']])('%s: exit 1, nothing written', (_, input) => {
    const r = run(ROOT, [], input);

    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toContain('--scenario=<name>');
    expect(fs.readdirSync(project)).toEqual([]);
  });

  test('a piped answer still installs', () => {
    const r = run(ROOT, [], '0\n');

    expect(r.status).toBe(0);
    expect(json(inProject('.claude/config.json')).plugins).toEqual(['plugin-core', 'plugin-pm']);
  });
});
