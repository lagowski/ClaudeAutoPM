const fs = require('fs');
const os = require('os');
const path = require('path');

const { ConfigCommand } = require('../../bin/commands/config');

describe('config set refuses unsafe keys', () => {
  let tempDir, cwd, errors, logs, origErr, origLog;
  const configFile = () => path.join(tempDir, '.claude', 'config.json');

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'config-unsafe-'));
    fs.mkdirSync(path.join(tempDir, '.claude'));
    cwd = process.cwd();
    process.chdir(tempDir);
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
    process.chdir(cwd);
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
    await new ConfigCommand().set(key, 'yes');

    expect({}.polluted).toBeUndefined();
    expect({}.x).toBeUndefined();
    expect(fs.existsSync(configFile())).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^❌/);
    expect(errors[0]).toContain(key);
    expect(logs.join('\n')).not.toContain('✅');
  });

  test('control: github.owner is saved under providers.github.owner', async () => {
    await new ConfigCommand().set('github.owner', 'me');

    expect(JSON.parse(fs.readFileSync(configFile(), 'utf8')))
      .toEqual({ providers: { github: { owner: 'me' } } });
    expect(errors).toHaveLength(0);
  });
});
