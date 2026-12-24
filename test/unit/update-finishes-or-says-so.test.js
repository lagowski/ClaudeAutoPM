/**
 * `autopm update` does all of its work, or says what is missing and can be run again (#1171).
 *
 * install/update.sh runs as a child process in a throwaway project. Most tests copy it into a
 * throwaway "package root" with its own payload; the hook and plugin tests run the real one, because
 * they need install.js and packages/. TMPDIR is always a folder of the test, so a leftover shows.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const UPDATE_SH = path.join(ROOT, 'install', 'update.sh');
const REAL_VERSION = require('../../package.json').version;

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

describe('autopm update finishes, or says what is missing (#1171)', () => {
  let base;
  let project;
  let tmp;
  let script;

  const claude = rel => path.join(project, '.claude', rel);
  const read = rel => fs.readFileSync(claude(rel), 'utf8');
  const readJson = rel => JSON.parse(read(rel));
  const config = value => write(claude('config.json'), JSON.stringify(value, null, 2) + '\n');

  const release = (version, files) => {
    const root = path.join(base, 'pkg');
    fs.rmSync(path.join(root, 'autopm'), { recursive: true, force: true });
    write(path.join(root, 'package.json'), JSON.stringify({ name: 'pkg', version }));
    for (const [rel, content] of Object.entries(files)) write(path.join(root, 'autopm', '.claude', rel), content);
  };

  const update = (env = {}, updateSh = script) => {
    const r = spawnSync('bash', [updateSh], {
      cwd: project,
      env: {
        ...process.env,
        AUTOPM_BACKUP: '0',
        AUTOPM_FORCE: '0',
        AUTOPM_PRESERVE_CONFIG: '1',
        TMPDIR: tmp,
        ...env
      },
      encoding: 'utf8'
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-1171-'));
    project = path.join(base, 'project');
    tmp = path.join(base, 'tmp');
    fs.mkdirSync(tmp);
    script = path.join(base, 'pkg', 'install', 'update.sh');
    write(script, fs.readFileSync(UPDATE_SH, 'utf8'));
    release('1.0.0', { 'rules/x.md': 'x v1\n' });
    config({ version: '0.9.0' });
  });

  afterEach(() => {
    // Success or failure, the script leaves nothing in its temp location
    const left = fs.readdirSync(tmp);
    fs.rmSync(base, { recursive: true, force: true });
    expect(left).toEqual([]);
  });

  test('update without preserved config runs to the end', () => {
    config({ version: '0.9.0', provider: 'github', plugins: ['plugin-core'] });

    const r = update({ AUTOPM_PRESERVE_CONFIG: '0' });

    expect(r.out).toContain('Update completed successfully');
    expect(r.status).toBe(0);
    expect(readJson('config.json')).toEqual({
      version: '1.0.0', provider: 'github', plugins: ['plugin-core'], updated: expect.any(String)
    });
  });

  test('a broken settings.json: update incomplete, old version kept, and a second run does the rest', () => {
    config({ version: '0.9.0', plugins: ['plugin-core', 'plugin-pm'] });
    write(claude('settings.json'), '{ "model": "x", ');

    const first = update({}, UPDATE_SH);

    expect(first.status).toBe(1);
    expect(first.out).toContain('Update incomplete');
    expect(first.out).toContain('.claude/settings.json');
    expect(first.out).not.toContain('completed successfully');
    expect(readJson('config.json').version).toBe('0.9.0');
    expect(read('settings.json')).toBe('{ "model": "x", ');

    write(claude('settings.json'), '{ "model": "x" }');
    const second = update({}, UPDATE_SH);

    expect(second.status).toBe(0);
    expect(second.out).toContain('Update completed successfully');
    expect(readJson('config.json').version).toBe(REAL_VERSION);
    expect(readJson('settings.json')).toMatchObject({
      model: 'x',
      enabledPlugins: { 'core@claudeautopm': true, 'pm@claudeautopm': true }
    });
  }, 60000);

  test('an incomplete --force run says that the next run needs --force too', () => {
    config({ version: REAL_VERSION });
    write(claude('settings.json'), '{');

    const r = update({ AUTOPM_FORCE: '1' }, UPDATE_SH);

    expect(r.status).toBe(1);
    expect(r.out).toContain('autopm update --force');
  }, 60000);

  test('an own file with a newly shipped name is kept, with the shipped text beside it', () => {
    expect(update().status).toBe(0);
    write(claude('rules/git-strategy.md'), 'our strategy\n');
    release('1.0.1', { 'rules/x.md': 'x v2\n', 'rules/git-strategy.md': 'shipped v1\n' });

    const r = update();

    expect(r.status).toBe(0);
    expect(read('rules/git-strategy.md')).toBe('our strategy\n');
    expect(read('rules/git-strategy.md.autopm-new')).toBe('shipped v1\n');
    expect(r.out).toContain('rules/git-strategy.md');
    expect(read('rules/x.md')).toBe('x v2\n');

    // still the user's on the update after that
    release('1.0.2', { 'rules/x.md': 'x v2\n', 'rules/git-strategy.md': 'shipped v2\n' });
    expect(update().status).toBe(0);
    expect(read('rules/git-strategy.md')).toBe('our strategy\n');
    expect(read('rules/git-strategy.md.autopm-new')).toBe('shipped v2\n');
  });

  test('without a manifest (an old install) a changed file is replaced, as before', () => {
    write(claude('rules/x.md'), 'x v0\n');

    expect(update().status).toBe(0);

    expect(read('rules/x.md')).toBe('x v1\n');
    expect(fs.existsSync(claude('rules/x.md.autopm-new'))).toBe(false);
    expect(fs.existsSync(claude('.autopm-manifest'))).toBe(true);
  });

  test('only the top-level version changes, and the current version is one line', () => {
    config({ app: { version: '1.2.3', updated: 'never' }, version: '0.9.0', updated: 'then' });

    const r = update();

    expect(r.status).toBe(0);
    expect(r.out).toMatch(/Current version: 0\.9\.0\n {3}New version: 1\.0\.0\n/);
    const after = readJson('config.json');
    expect(after.app).toEqual({ version: '1.2.3', updated: 'never' });
    expect(after.version).toBe('1.0.0');
    expect(Date.parse(after.updated)).not.toBeNaN();
  });

  test('--force without config.json writes one, and the next update is up to date', () => {
    fs.rmSync(claude('config.json'));

    expect(update({ AUTOPM_FORCE: '1' }).status).toBe(0);
    expect(readJson('config.json')).toEqual({ version: '1.0.0', updated: expect.any(String) });

    const next = update();
    expect(next.status).toBe(0);
    expect(next.out).toContain('Already up to date (v1.0.0)');
  });

  test.each([['not JSON', '{ "version": "0.9.0", '], ['not an object', '["0.9.0"]']])(
    'a config.json that is %s stops the update before any change, also with --force', (_, text) => {
      write(claude('config.json'), text);
      write(claude('rules/x.md'), 'x v0\n');

      const r = update({ AUTOPM_FORCE: '1', AUTOPM_BACKUP: '1' });

      expect(r.status).toBe(1);
      expect(r.out).toContain('.claude/config.json');
      expect(read('config.json')).toBe(text);
      expect(read('rules/x.md')).toBe('x v0\n');
      expect(fs.readdirSync(project)).toEqual(['.claude']);
      expect(fs.readdirSync(claude('.')).sort()).toEqual(['config.json', 'rules']);
    });

  test('the output names a backup folder only when one was made', () => {
    expect(update().out).not.toMatch(/claude-backup|Backup:/);

    release('1.0.1', { 'rules/x.md': 'x v2\n' });
    const r = update({ AUTOPM_BACKUP: '1' });
    const [backup] = fs.readdirSync(project).filter(f => f.startsWith('.claude-backup-'));
    expect(backup).toBeDefined();
    expect(r.out).toContain(`Backup: ${backup}`);
  });

  test('a run that stops in the middle fails and leaves no temp folder', () => {
    fs.rmSync(path.join(base, 'pkg', 'autopm'), { recursive: true, force: true });

    const r = update();

    expect(r.status).toBe(1);
    expect(readJson('config.json').version).toBe('0.9.0');
    // afterEach checks the temp folder
  });
});
