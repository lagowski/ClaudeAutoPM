/**
 * #1170: `autopm config` never erases a file it cannot read, refused commands
 * exit 1, and `autopm doctor` agrees with `autopm config validate`.
 *
 * Everything runs the real CLI as a child process in a throwaway project. The
 * token below is a placeholder, and the child never sees a real one.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const BIN = path.join(__dirname, '../../bin/autopm.js');
const BROKEN = '{\n  "version": "4.0.0",\n  "tools": { "docker": { "enabled": true } },\n}\n';

describe('#1170 config and doctor tell the truth', () => {
  let dir;
  const file = (name) => path.join(dir, '.claude', name);
  const write = (content) =>
    fs.writeFileSync(file('config.json'), typeof content === 'string' ? content : JSON.stringify(content));
  const raw = () => fs.readFileSync(file('config.json'), 'utf8');
  const saved = () => JSON.parse(raw());
  const addToken = () => fs.writeFileSync(file('.env'), 'GITHUB_TOKEN=placeholder\n');

  function autopm(...args) {
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (/^(GITHUB_TOKEN|GH_TOKEN|DOTENV_.*|GIT_DIR|GIT_WORK_TREE)$/.test(name)) delete env[name];
    }
    // A repository above the temp folder must not count as the project's own.
    env.GIT_CEILING_DIRECTORIES = path.dirname(dir);
    const r = spawnSync(process.execPath, [BIN, ...args], { cwd: dir, env, encoding: 'utf8', timeout: 15000 });
    return { code: r.status, stdout: r.stdout, out: `${r.stdout}${r.stderr}` };
  }
  const gitInit = () => expect(spawnSync('git', ['init', '-q'], { cwd: dir }).status).toBe(0);

  beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-truth-')));
    for (const sub of ['agents', 'commands']) fs.mkdirSync(path.join(dir, '.claude', sub), { recursive: true });
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  describe('a config file that cannot be read', () => {
    test('set does not touch a config file it cannot read', () => {
      write(BROKEN);
      const { code, out } = autopm('config', 'set', 'github.repo', 'shop2');
      expect(raw()).toBe(BROKEN);
      expect(code).toBe(1);
      expect(out).toContain('.claude/config.json');
      expect(out).toMatch(/JSON/);
      expect(out).not.toContain('✅');
    });

    test('toggle does not touch it either', () => {
      write(BROKEN);
      const { code, out } = autopm('config', 'toggle', 'docker-first');
      expect(raw()).toBe(BROKEN);
      expect(code).toBe(1);
      expect(out).toContain('.claude/config.json');
      expect(out).not.toContain('✅');
    });

    test.each(['', 'null', '[]', '"text"'])('set refuses content that is not a JSON object: %j', (content) => {
      write(content);
      expect(autopm('config', 'set', 'mode', 'fast').code).toBe(1);
      expect(raw()).toBe(content);
    });

    test.each([['show'], ['validate'], ['get', 'provider']])('config %s exits 1 and says to repair it', (...args) => {
      write(BROKEN);
      const { code, out } = autopm('config', ...args);
      expect(code).toBe(1);
      expect(out).toMatch(/repair/i);
      expect(out).not.toContain('autopm install');
      expect(out).not.toContain('Not set');
    });

    test('doctor advises to repair it, not to run config set', () => {
      write(BROKEN);
      gitInit();
      const { code, out } = autopm('doctor');
      expect(code).toBe(1);
      expect(out).toMatch(/repair \.claude\/config\.json/i);
      expect(out).not.toContain('autopm config set');
    });
  });

  test('set and toggle without a file still create one', () => {
    expect(autopm('config', 'set', 'github.repo', 'shop').code).toBe(0);
    expect(saved()).toEqual({ providers: { github: { repo: 'shop' } } });
    fs.rmSync(file('config.json'));
    expect(autopm('config', 'toggle', 'docker-first').code).toBe(0);
    expect(saved()).toEqual({ features: { dockerFirst: true } });
  });

  describe('doctor and config validate agree on the GitHub setup', () => {
    test('the documented steps are accepted by both; without the token both exit 1', () => {
      gitInit();
      expect(autopm('config', 'set', 'provider', 'github').code).toBe(0);
      expect(autopm('config', 'set', 'github.owner', 'acme').code).toBe(0);
      expect(autopm('config', 'set', 'github.repo', 'shop').code).toBe(0);

      const without = autopm('doctor');
      expect(without.code).toBe(1);
      expect(without.out).toMatch(/GitHub Provider\s+MISSING\s+Missing: token\n/);
      expect(autopm('config', 'validate').code).toBe(1);

      addToken();
      const complete = autopm('doctor');
      expect(complete.out).toMatch(/✅ GitHub Provider\s+OK\s+Configured: acme\/shop/);
      expect(complete.out).not.toContain('placeholder');
      expect(complete.code).toBe(0);
      expect(autopm('validate').code).toBe(0);
      expect(autopm('config', 'validate').code).toBe(0);
    });

    test('an old config with the github key still works', () => {
      gitInit();
      write({ provider: 'github', github: { owner: 'acme', repo: 'shop' } });
      addToken();
      const { code, out } = autopm('doctor');
      expect(out).toContain('Configured: acme/shop');
      expect(code).toBe(0);
      expect(autopm('config', 'validate').code).toBe(0);
      expect(autopm('config', 'get', 'github.owner').stdout).toBe('acme\n');
      expect(autopm('config', 'show').out).not.toContain('GitHub owner not set');
    });

    test('providers.github wins over the old github key', () => {
      gitInit();
      write({
        provider: 'github',
        github: { owner: 'old', repo: 'old' },
        providers: { github: { owner: 'acme', repo: 'shop' } }
      });
      addToken();
      expect(autopm('doctor').out).toContain('Configured: acme/shop');
    });

    test('doctor exits 1 in an empty folder', () => {
      fs.rmSync(path.join(dir, '.claude'), { recursive: true });
      expect(autopm('doctor').code).toBe(1);
    });
  });

  describe('refused commands exit 1 and change nothing', () => {
    test.each([
      ['config set provider gitlab', ['set', 'provider', 'gitlab']],
      ['config switch gitlab', ['switch', 'gitlab']],
      ['config set __proto__.x 1', ['set', '__proto__.x', '1']],
      ['config toggle __proto__', ['toggle', '__proto__']]
    ])('%s', (_name, args) => {
      const before = JSON.stringify({ provider: 'local' });
      write(before);
      const { code, out } = autopm('config', ...args);
      expect(code).toBe(1);
      expect(raw()).toBe(before);
      expect(out).not.toContain('✅');
    });

    test('config show without a configuration', () => {
      const { code, out } = autopm('config', 'show');
      expect(code).toBe(1);
      expect(out).toContain('autopm install');
      expect(fs.existsSync(file('config.json'))).toBe(false);
    });
  });

  describe('true and false', () => {
    test('config set features.autoCommit false saves the boolean and show says Disabled', () => {
      expect(autopm('config', 'set', 'features.autoCommit', 'false').code).toBe(0);
      expect(saved().features.autoCommit).toBe(false);
      expect(autopm('config', 'show').out).toMatch(/Auto Commit:\s+❌ Disabled/);
      autopm('config', 'set', 'features.autoCommit', 'true');
      expect(saved().features.autoCommit).toBe(true);
    });

    test('names below github. and providers. and other values stay text', () => {
      autopm('config', 'set', 'github.repo', 'true');
      autopm('config', 'set', 'providers.github.owner', 'false');
      autopm('config', 'set', 'parallel_limit', '5');
      expect(saved()).toEqual({
        providers: { github: { repo: 'true', owner: 'false' } },
        parallel_limit: '5'
      });
    });

    test('show and toggle read an old text "false" as false', () => {
      write({ features: { autoCommit: 'false', dockerFirst: 'false', kubernetes: 'false' } });
      const { out } = autopm('config', 'show');
      expect(out).toMatch(/Auto Commit:\s+❌ Disabled/);
      expect(out).toMatch(/Docker:\s+❌ Disabled/);
      expect(out).toMatch(/Kubernetes:\s+❌ Disabled/);
      expect(autopm('config', 'toggle', 'auto-commit').out).toContain('Auto Commit: Enabled');
      expect(saved().features.autoCommit).toBe(true);
    });
  });

  describe('config get', () => {
    test('prints exactly the value, also with a .claude/.env', () => {
      addToken();
      autopm('config', 'set', 'provider', 'github');
      autopm('config', 'set', 'github.owner', 'acme');
      expect(autopm('config', 'get', 'github.owner')).toEqual({ code: 0, stdout: 'acme\n', out: 'acme\n' });
      expect(autopm('config', 'get', 'provider').out).toBe('github\n');
    });

    test('prints false and 0; a missing key is "Not set" with exit 0', () => {
      write({ features: { mcp: false }, parallel_limit: 0 });
      expect(autopm('config', 'get', 'features.mcp').stdout).toBe('false\n');
      expect(autopm('config', 'get', 'parallel_limit').stdout).toBe('0\n');
      for (const key of ['github.owner', 'nothing.here', 'constructor']) {
        expect(autopm('config', 'get', key)).toMatchObject({ code: 0, stdout: 'Not set\n' });
      }
    });
  });

  test('show and doctor only advise commands that exist', () => {
    const mcp = path.join(dir, '.claude', 'mcp');
    for (const withServer of [false, true]) {
      if (withServer) {
        fs.mkdirSync(mcp);
        fs.writeFileSync(path.join(mcp, 'context7.md'), '---\nname: context7\ncommand: npx\n---\n');
      }
      write({ provider: 'local' });
      for (const args of [['config', 'show'], ['doctor']]) {
        const { out } = autopm(...args);
        expect(out).not.toMatch(/autopm (mcp|obsidian)/);
        expect(out).toContain('claude mcp add');
      }
      expect(autopm('doctor').out).toContain('/obsidian:setup');
    }
  });
});
