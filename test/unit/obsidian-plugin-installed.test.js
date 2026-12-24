/**
 * Issue #1181: the obsidian commands work from an installed plugin.
 *
 * Claude Code runs a marketplace plugin from its own cache folder
 * (~/.claude/plugins/cache/...), so the scripts cannot find the project by
 * walking up from their own location. Every test copies the plugin to such a
 * folder in a temp HOME and runs the scripts as child processes.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync, execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PLUGIN = path.join(ROOT, 'packages', 'plugin-obsidian');
const COMMANDS_DIR = path.join(PLUGIN, 'commands');
const COMMANDS = fs.readdirSync(COMMANDS_DIR).filter((f) => f.endsWith('.md'));

const SYNC_SCRIPTS = [
  ['sync-to-obsidian.sh', 'bash'],
  ['sync-to-obsidian.js', process.execPath]
];
const ALL_SCRIPTS = [...SYNC_SCRIPTS, ['doctor.js', process.execPath]];

let base;
let home;
let plugin;
let project;
let vault;

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function writeConfig(dir, vaultPath, prefix) {
  write(
    path.join(dir, '.claude', 'config.json'),
    JSON.stringify({ obsidian: { vault_path: vaultPath, vault_prefix: prefix, watch: false } })
  );
}

function copyPlugin(dest) {
  fs.cpSync(PLUGIN, dest, {
    recursive: true,
    filter: (src) => !['tests', 'node_modules'].includes(path.basename(src))
  });
}

function env(extra = {}) {
  const result = { ...process.env, HOME: home, ...extra };
  delete result.CLAUDE_PLUGIN_ROOT;
  return result;
}

function finish(result) {
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function run([script, runner], { cwd = project, args = [], extraEnv = {}, from = plugin } = {}) {
  return finish(
    spawnSync(runner, [path.join(from, 'scripts', 'obsidian', script), ...args], {
      cwd,
      env: env(extraEnv),
      encoding: 'utf8',
      timeout: 15000
    })
  );
}

/** A PATH with stub programs, each a bash body; $REAL_RSYNC is the real rsync. */
function stubPath(stubs) {
  const bin = path.join(base, 'stub-bin');
  for (const [name, body] of Object.entries(stubs)) {
    write(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    fs.chmodSync(path.join(bin, name), 0o755);
  }
  return {
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    REAL_RSYNC: execSync('command -v rsync', { encoding: 'utf8' }).trim()
  };
}

const RSYNC_DISK_FULL = 'echo "rsync: write failed: No space left on device (28)" >&2; exit 11';

beforeEach(() => {
  // The space in the name proves that the paths are quoted
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian installed-')));
  home = path.join(base, 'home');
  plugin = path.join(home, '.claude', 'plugins', 'cache', 'claudeautopm', 'obsidian', '2.0.1');
  project = path.join(home, 'work', 'project');
  vault = path.join(base, 'vault');

  copyPlugin(plugin);
  fs.mkdirSync(vault);
  writeConfig(project, vault, 'shop');
  write(path.join(project, '.claude', 'prds', 'login.md'), '# Login PRD\n');
  write(path.join(project, '.claude', 'rules', 'style.md'), '# Style\n');
  write(path.join(project, 'README.md'), '# Shop\n');
});

afterEach(() => {
  fs.rmSync(base, { recursive: true, force: true });
});

describe('the project is found from an installed plugin', () => {
  test('sync finds the project from the current folder', () => {
    const { status, output } = run(SYNC_SCRIPTS[0]);

    expect(output).not.toContain('Could not find project root');
    expect(status).toBe(0);
    expect(fs.readFileSync(path.join(vault, 'shop', 'prds', 'login.md'), 'utf8')).toBe('# Login PRD\n');
  });

  test('sync-to-obsidian.js finds the project from the current folder', () => {
    const { status, output } = run(SYNC_SCRIPTS[1]);

    expect(output).toContain('Done:');
    expect(status).toBe(0);
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
  });

  test('doctor.js finds the project from the current folder', () => {
    const { status, output } = run(ALL_SCRIPTS[2]);

    expect(output).toContain(vault);
    expect(status).toBe(0);
  });

  test.each(ALL_SCRIPTS)('%s works from a subfolder of the project', (...script) => {
    const cwd = path.join(project, 'src', 'deep');
    fs.mkdirSync(cwd, { recursive: true });

    const { status, output } = run(script, { cwd });

    expect(output).toContain(vault);
    expect(status).toBe(0);
    if (script[0] !== 'doctor.js') {
      expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
    }
  });

  test.each(ALL_SCRIPTS)('%s: --project-root wins over the current folder', (...script) => {
    const other = path.join(base, 'other');
    const otherVault = path.join(base, 'other-vault');
    fs.mkdirSync(otherVault);
    writeConfig(other, otherVault, 'other');

    const { status, output } = run(script, { args: ['--project-root', other] });

    expect(output).toContain(otherVault);
    expect(status).toBe(0);
    expect(fs.readdirSync(vault)).toEqual([]);
  });

  test.each(ALL_SCRIPTS)('%s: the current folder wins over the folder of the script', (...script) => {
    const other = path.join(base, 'other');
    writeConfig(other, path.join(base, 'missing-vault'), 'other');
    const inOther = path.join(other, 'tools', 'obsidian');
    copyPlugin(inOther);

    const { status, output } = run(script, { from: inOther });

    expect(output).toContain(vault);
    expect(output).not.toContain('missing-vault');
    expect(status).toBe(0);
  });

  test.each(ALL_SCRIPTS)('%s: a copy inside the project still finds it from elsewhere', (...script) => {
    const inProject = path.join(project, 'tools', 'obsidian');
    copyPlugin(inProject);
    const cwd = path.join(base, 'elsewhere');
    fs.mkdirSync(cwd);

    const { status, output } = run(script, { cwd, from: inProject });

    expect(output).toContain(vault);
    expect(status).toBe(0);
  });
});

describe('the home folder is a project only when it is the current folder', () => {
  let homeVault;
  let stray;

  beforeEach(() => {
    homeVault = path.join(base, 'home-vault');
    fs.mkdirSync(homeVault);
    writeConfig(home, homeVault, 'home');
    write(path.join(home, '.claude', 'prds', 'private.md'), '# Private\n');
    stray = path.join(home, 'stray');
    fs.mkdirSync(stray);
  });

  test.each(ALL_SCRIPTS)('%s: a folder below it without a config is no project', (...script) => {
    const { status, output } = run(script, { cwd: stray });

    expect(output).toContain('Could not find project root');
    expect(status).toBe(1);
    expect(fs.readdirSync(homeVault)).toEqual([]);
  });

  test.each(ALL_SCRIPTS)('%s: the search from the plugin folder does not end there', (...script) => {
    const cwd = path.join(base, 'elsewhere');
    fs.mkdirSync(cwd);

    const { status, output } = run(script, { cwd });

    expect(output).toContain('Could not find project root');
    expect(status).toBe(1);
    expect(fs.readdirSync(homeVault)).toEqual([]);
  });

  test.each(ALL_SCRIPTS)('%s: a symbolic link to the home folder counts as the home folder', (...script) => {
    const link = path.join(base, 'home-link');
    fs.symlinkSync(home, link);

    const { status, output } = run(script, { cwd: stray, extraEnv: { HOME: link } });

    expect(output).toContain('Could not find project root');
    expect(status).toBe(1);
    expect(fs.readdirSync(homeVault)).toEqual([]);
  });

  test.each(ALL_SCRIPTS)('%s: a project below it is found', (...script) => {
    const { status, output } = run(script);

    expect(output).toContain(vault);
    expect(status).toBe(0);
    expect(fs.readdirSync(homeVault)).toEqual([]);
  });

  test.each(ALL_SCRIPTS)('%s: works in the home folder itself', (...script) => {
    const { status, output } = run(script, { cwd: home });

    expect(output).toContain(homeVault);
    expect(status).toBe(0);
    if (script[0] !== 'doctor.js') {
      expect(fs.existsSync(path.join(homeVault, 'home', 'prds', 'private.md'))).toBe(true);
    }
  });
});

describe('a failed copy is not a success', () => {
  test.each(SYNC_SCRIPTS)('%s: rsync exit 11 is an incomplete sync', (...script) => {
    const { status, output } = run(script, { extraEnv: stubPath({ rsync: RSYNC_DISK_FULL }) });

    expect(status).toBe(1);
    expect(output).toMatch(/Sync incomplete.*\.claude\/rules\/.*\.claude\/prds\//);
    expect(output).toContain('No space left on device');
    expect(output).not.toContain('Done');
  });

  test.each(SYNC_SCRIPTS)('%s: the other folders are still copied', (...script) => {
    const rsync = `case "$*" in *"/.claude/rules/"*) ${RSYNC_DISK_FULL} ;; esac\nexec "$REAL_RSYNC" "$@"`;
    const { status, output } = run(script, { extraEnv: stubPath({ rsync }) });

    expect(status).toBe(1);
    const summary = output.split('\n').find((line) => line.includes('Sync incomplete'));
    expect(summary).toContain('.claude/rules/');
    expect(summary).not.toContain('.claude/prds/');
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
    expect(fs.existsSync(path.join(vault, 'shop', 'README.md'))).toBe(true);
  });

  test.each(SYNC_SCRIPTS)('%s: a failed copy of the root files is named', (...script) => {
    // Folders with the name of the file: neither cp nor rsync can replace them
    const obstacle = path.join(vault, 'shop', 'README.md');
    write(path.join(obstacle, 'README.md', 'keep.md'), 'x\n');
    fs.utimesSync(obstacle, 0, 0); // `cp -u` skips a target that is newer

    const { status, output } = run(script);

    expect(status).toBe(1);
    expect(output).toMatch(/Sync incomplete.*root \*\.md/);
    expect(output).not.toContain('Done');
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
  });

  test.each(SYNC_SCRIPTS)('%s: a folder that cannot be created is named', (...script) => {
    write(path.join(vault, 'shop', 'rules'), 'a file, not a folder\n');

    const { status, output } = run(script);

    expect(status).toBe(1);
    expect(output).toMatch(/Sync incomplete.*\.claude\/rules\//);
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
  });

  test.each(SYNC_SCRIPTS)('%s: rsync exit 24 (a file disappeared) is a success', (...script) => {
    const { status, output } = run(script, {
      extraEnv: stubPath({ rsync: '"$REAL_RSYNC" "$@"; exit 24' })
    });

    expect(status).toBe(0);
    expect(output).toContain('Done');
    expect(output).not.toContain('Sync incomplete');
  });

  test.each(SYNC_SCRIPTS)('%s: a root file with the name of a synced folder is skipped', (...script) => {
    write(path.join(project, 'issues'), 'a list, not a folder\n');

    const { status, output } = run(script);

    expect(output).toContain('Done');
    expect(status).toBe(0);
  });

  test.each(SYNC_SCRIPTS)('%s: watch mode goes on after a failed copy', async (script, runner) => {
    const child = spawn(runner, [path.join(plugin, 'scripts', 'obsidian', script), '--watch'], {
      cwd: project,
      env: env(
        stubPath({
          rsync: RSYNC_DISK_FULL,
          inotifywait: 'sleep 0.2',
          fswatch: 'while echo change; do sleep 0.2; done'
        })
      ),
      detached: true
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));

    const incomplete = () => output.split('Sync incomplete').length - 1;
    try {
      const deadline = Date.now() + 10000;
      while (incomplete() < 2 && child.exitCode === null && Date.now() < deadline) {
        write(path.join(project, 'README.md'), `# Shop ${Date.now()}\n`);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      expect(output).toContain('Watching for changes');
      expect(incomplete()).toBeGreaterThanOrEqual(2);
      expect(child.exitCode).toBeNull();
    } finally {
      if (child.exitCode === null) {
        const closed = new Promise((resolve) => child.once('close', resolve));
        process.kill(-child.pid, 'SIGKILL');
        await closed;
      }
    }
  });
});

describe('the command files', () => {
  /** The bash blocks of a command, as Claude Code hands them over. */
  function bashBlocks(command, args = '') {
    const text = fs.readFileSync(path.join(COMMANDS_DIR, command), 'utf8');
    return [...text.matchAll(/^```bash\n([\s\S]*?)^```$/gm)].map((match) =>
      match[1].replaceAll('${CLAUDE_PLUGIN_ROOT}', plugin).replaceAll('$ARGUMENTS', args)
    );
  }

  /** Runs every block in a shell of its own: a variable does not survive a block. */
  function runBlocks(command, { args, extraEnv, cwd = project } = {}) {
    const blocks = bashBlocks(command, args);
    expect(blocks.length).toBeGreaterThan(0);
    return blocks.map((block) =>
      finish(spawnSync('bash', ['-c', block], { cwd, env: env(extraEnv), encoding: 'utf8', timeout: 15000 }))
    );
  }

  test.each(COMMANDS)('%s names no path of this repository', (command) => {
    expect(fs.readFileSync(path.join(COMMANDS_DIR, command), 'utf8')).not.toContain('packages/plugin-obsidian/');
  });

  test.each(COMMANDS)('%s calls only scripts of the plugin, in quotes', (command) => {
    const text = fs.readFileSync(path.join(COMMANDS_DIR, command), 'utf8');
    const paths = [...text.matchAll(/(.?)\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"'`]*)(.?)/g)];

    expect(paths.length).toBeGreaterThan(0);
    for (const [whole, before, file, after] of paths) {
      expect({ whole, quotes: before + after }).toEqual({ whole, quotes: '""' });
      expect({ file, isFile: fs.statSync(path.join(PLUGIN, file), { throwIfNoEntry: false })?.isFile() }).toEqual({
        file,
        isFile: true
      });
    }
  });

  test('/obsidian:sync copies the project, also from a subfolder', () => {
    const cwd = path.join(project, 'src');
    fs.mkdirSync(cwd);

    for (const { status, output } of runBlocks('sync.md', { cwd })) {
      expect(output).not.toContain('❌');
      expect(status).toBe(0);
    }
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
  });

  test('/obsidian:sync --check copies nothing', () => {
    for (const { status, output } of runBlocks('sync.md', { args: '--check' })) {
      expect(output).toContain('dry-run complete');
      expect(status).toBe(0);
    }
    expect(fs.readdirSync(vault)).toEqual([]);
  });

  test('/obsidian:doctor checks the vault of the project', () => {
    const results = runBlocks('doctor.md');

    expect(results.map((r) => r.status)).toEqual(results.map(() => 0));
    expect(results.map((r) => r.output).join('')).toContain(vault);
  });

  test('/obsidian:link syncs the project after linking', () => {
    const results = runBlocks('link.md');

    expect(results.map((r) => r.status)).toEqual(results.map(() => 0));
    expect(fs.existsSync(path.join(vault, 'shop', 'prds', 'login.md'))).toBe(true);
  });

  test('/obsidian:setup configures a new project', () => {
    const fresh = path.join(home, 'work', 'fresh');
    fs.mkdirSync(fresh);

    const results = runBlocks('setup.md', { cwd: fresh, extraEnv: { VAULT_PATH: vault, PREFIX: 'fresh' } });

    expect(results.map((r) => r.output).join('')).toContain('First sync completed');
    expect(results.map((r) => r.status)).toEqual(results.map(() => 0));
    const config = JSON.parse(fs.readFileSync(path.join(fresh, '.claude', 'config.json'), 'utf8'));
    expect(config.obsidian.vault_path).toBe(vault);
  });
});

describe('the texts', () => {
  test.each([
    'packages/plugin-obsidian/README.md',
    'packages/plugin-obsidian/claude-md/obsidian-section.md',
    'packages/plugin-obsidian/tests/docs.test.js',
    'docs/plugins/obsidian.md',
    ...COMMANDS.map((f) => `packages/plugin-obsidian/commands/${f}`),
    ...ALL_SCRIPTS.map(([f]) => `packages/plugin-obsidian/scripts/obsidian/${f}`)
  ])('%s does not name the removed `autopm obsidian`', (file) => {
    expect(fs.readFileSync(path.join(ROOT, file), 'utf8')).not.toContain('autopm obsidian');
  });

  test.each(['packages/plugin-obsidian/README.md', 'docs/plugins/obsidian.md'])(
    '%s names the scenario of the installer',
    (file) => {
      const installer = fs.readFileSync(path.join(ROOT, 'install', 'install.js'), 'utf8');
      const number = installer.match(/'(\d+)': 'obsidian'/)[1];
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');

      expect(text.match(/scenario (\d+)/)[1]).toBe(number);
    }
  );
});
