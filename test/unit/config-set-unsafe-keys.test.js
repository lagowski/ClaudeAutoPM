const fs = require('fs');
const os = require('os');
const path = require('path');

const { ConfigCommand } = require('../../bin/commands/config');

describe('config set refuses unsafe keys', () => {
  let tempDir, errors, logs, origErr, origLog;
  const configFile = () => path.join(tempDir, '.claude', 'config.json');
  const command = () => {
    const cmd = new ConfigCommand();
    cmd.configPath = configFile();
    return cmd;
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-unsafe-'));
    fs.mkdirSync(path.join(tempDir, '.claude'));
    errors = [];
    logs = [];
    origErr = console.error;
    origLog = console.log;
    console.error = (...a) => errors.push(a.join(' '));
    console.log = (...a) => logs.push(a.join(' '));
  });

  afterEach(() => {
    console.error = origErr;
    console.log = origLog;
    delete Object.prototype.polluted;
    delete Object.prototype.x;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test.each([
    ['config set refuses a __proto__ key', '__proto__.polluted'],
    ['config set refuses constructor.prototype.x', 'constructor.prototype.x'],
    ['config set refuses an empty part', 'a..b'],
    ['config set refuses a bare __proto__ key', '__proto__'],
  ])('%s', async (_name, key) => {
    await command().set(key, 'yes');

    expect({}.polluted).toBeUndefined();
    expect({}.x).toBeUndefined();
    expect(fs.existsSync(configFile())).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^❌/);
    expect(errors[0]).toContain(key);
    expect(logs.join('\n')).not.toContain('✅');
  });

  test('control: github.owner is saved under providers.github.owner', async () => {
    await command().set('github.owner', 'me');

    expect(JSON.parse(fs.readFileSync(configFile(), 'utf8')))
      .toEqual({ providers: { github: { owner: 'me' } } });
    expect(errors).toHaveLength(0);
  });

  describe('other config paths keep working', () => {
    const saved = () => JSON.parse(fs.readFileSync(configFile(), 'utf8'));

    test('set saves a plain key and a nested key', async () => {
      const cmd = command();
      await cmd.set('mode', 'fast');
      await cmd.set('a.b.c', '1');
      await cmd.set('a.b.d', '2');
      expect(saved()).toEqual({ mode: 'fast', a: { b: { c: '1', d: '2' } } });
      expect(logs.join('\n')).toContain('✅ Mode set to: fast');
    });

    test('set provider github saves and prints the guide; other providers are refused', async () => {
      const cmd = command();
      await cmd.switch('gitlab');
      expect(errors[0]).toMatch(/^❌ Invalid provider: gitlab/);
      expect(fs.existsSync(configFile())).toBe(false);
      await cmd.switch('github');
      expect(saved()).toEqual({ provider: 'github', providers: { github: {} } });
      expect(logs.join('\n')).toContain('GitHub Provider Configuration');
    });

    test('toggle flips a feature', async () => {
      const cmd = command();
      await cmd.toggle('docker-first');
      expect(saved().features.dockerFirst).toBe(true);
      await cmd.toggle('docker-first');
      expect(saved().features.dockerFirst).toBe(false);
      expect(logs).toEqual(['✅ Docker First: Enabled', '✅ Docker First: Disabled']);
    });

    test('show reports a missing config and prints a saved one', async () => {
      const cmd = command();
      await cmd.show();
      expect(errors[0]).toContain('No configuration found');
      await cmd.set('provider', 'github');
      await cmd.set('github.owner', 'me');
      await cmd.toggle('kubernetes');
      logs.length = 0;
      await cmd.show();
      const out = logs.join('\n');
      expect(out).toContain('Provider:        github');
      expect(out).toContain('Owner:           me');
      expect(out).toContain('Kubernetes:      ✅ Enabled');
    });

    test('loadConfig reports an unreadable file and returns null', async () => {
      fs.writeFileSync(configFile(), '{not json');
      expect(await command().loadConfig()).toBeNull();
      expect(errors[0]).toContain('Error loading config');
    });

    test('validate reports a missing config and missing github fields', async () => {
      const cmd = command();
      expect(await cmd.validate()).toBe(false);
      await cmd.set('provider', 'github');
      errors.length = 0;
      expect(await cmd.validate()).toBe(false);
      expect(errors.join('\n')).toContain('Missing GitHub owner');
      expect(errors.join('\n')).toContain('Missing GitHub repository');
    });

    test('init prints a pointer to set', async () => {
      await command().init();
      expect(logs.join('\n')).toContain('autopm config set');
    });
  });
});
