/**
 * /obsidian:setup and /obsidian:link keep the text the user wrote (#1180).
 *
 * Every test builds a made-up project and vault in a temp folder and runs the
 * shipped script as a child process. rsync, the watch tools and (to break the
 * first sync) node are stubs in PATH.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPTS = path.join(__dirname, '..', '..', 'packages', 'plugin-obsidian', 'scripts', 'obsidian');
const START = '<!-- obsidian:link start -->';
const END = '<!-- obsidian:link end -->';
const LINK = '[[issues/2|#2]]';
const BLOCK = `${START}\n- ${LINK}\n${END}`;

let dir;
let project;
let vault;
let bin;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obsidian-keep-'));
  project = path.join(dir, 'project');
  vault = path.join(dir, 'vault');
  bin = path.join(dir, 'bin');
  for (const d of [path.join(project, '.claude'), vault, bin]) fs.mkdirSync(d, { recursive: true });
  stub('rsync', 'exit 0');
  for (const tool of ['fswatch', 'inotifywait']) {
    // Records the call and ends the sync script that would wait for it.
    stub(tool, `echo ${tool} >> "${path.join(dir, 'watched')}"\nkill $PPID`);
  }
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function stub(name, body) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

function write(file, content) {
  const full = path.join(dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');

function run(script, args) {
  const result = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], {
    cwd: project,
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function link(...args) {
  const result = run('link-vault.js', ['--project-root', project, ...args]);
  expect(result.status).toBe(0);
  return result.stdout;
}

const setup = (...args) =>
  run('setup.js', ['--vault-path', vault, '--prefix', 'p', '--project-root', project, ...args]);

describe('obsidian link', () => {
  beforeEach(() => {
    write('project/issues/2.md', '# Two\n');
  });

  const issue = () => read('project/issues/1.md');

  test('link keeps a section the user wrote', () => {
    const own = '## Related work\n\nOur own notes about the old login.\n\n### Details\n\nMore of them.\n';
    write('project/issues/1.md', `# One\n\nSee #2\n\n${own}`);

    link();

    expect(issue()).toBe(`# One\n\nSee #2\n\n${own}\n## Related\n\n${BLOCK}\n`);
  });

  test('keeps the text of the user in ## Related and puts the block at the end of the section', () => {
    write('project/issues/1.md', 'See #2\n\n## Related\n\nAsk Ann before release\n\n### Sub\n\ntext\n\n## Next\n\nkeep\n');

    link();

    expect(issue()).toBe(
      `See #2\n\n## Related\n\nAsk Ann before release\n\n### Sub\n\ntext\n\n${BLOCK}\n\n## Next\n\nkeep\n`
    );
  });

  test('an old ## Related with only generated links ends with each link once', () => {
    write('project/issues/1.md', `See #2\n\n## Related\n\n- ${LINK}\n`);

    link();

    expect(issue()).toBe(`See #2\n\n## Related\n\n${BLOCK}\n`);
  });

  test('keeps the other lines of an old ## Related', () => {
    write('project/issues/1.md', `See #2\n\n## Related\n\n- ${LINK}\n- ${LINK} is blocked\n- [[issues/9|#9]]\n`);

    link();

    expect(issue()).toBe(`See #2\n\n## Related\n\n- ${LINK} is blocked\n- [[issues/9|#9]]\n\n${BLOCK}\n`);
  });

  test('replaces only its own block', () => {
    write('project/issues/1.md', `See #2\n\nbefore\n${START}\n- [[issues/7|#7]]\n${END}\nafter\n`);

    link();

    expect(issue()).toBe(`See #2\n\nbefore\n${BLOCK}\nafter\n`);
  });

  test('a start marker without an end never takes the text below it', () => {
    write('project/issues/1.md', `See #2\n\n${START}\nmine\n`);

    link();
    link();

    expect(issue()).toBe(`See #2\n\n${START}\nmine\n\n## Related\n\n${BLOCK}\n`);
  });

  test('markers and headings inside a code fence are text', () => {
    const fence = `\`\`\`md\n## Related\n${START}\nexample\n${END}\n\`\`\`\n`;
    write('project/issues/1.md', `See #2\n\n${fence}`);

    link();

    expect(issue()).toBe(`See #2\n\n${fence}\n## Related\n\n${BLOCK}\n`);
  });

  test('a code fence that is never closed gets one block, not one more on each run', () => {
    write('project/issues/1.md', 'See #2\n\n```\ncode\n');

    link();
    link();

    expect(issue()).toBe(`See #2\n\n\`\`\`\ncode\n\n## Related\n\n${BLOCK}\n`);
  });

  test('a CRLF file has only CRLF line ends', () => {
    write('project/issues/1.md', 'See #2\r\n\r\n## Related\r\n\r\nmine\r\n');

    link();

    expect(issue()).toBe(`See #2\r\n\r\n## Related\r\n\r\nmine\r\n\r\n${BLOCK}\r\n`.replace(/\r?\n/g, '\r\n'));
  });

  test('a second run changes no byte and says that 0 files were linked', () => {
    write('project/issues/1.md', 'See #2\n\n## Related\n\nmine\n\n## Next\n');
    link();
    const after = issue();
    const before = fs.statSync(path.join(project, 'issues', '1.md')).mtimeMs;

    const out = link();

    expect(issue()).toBe(after);
    expect(fs.statSync(path.join(project, 'issues', '1.md')).mtimeMs).toBe(before);
    expect(out).toContain('0 files linked (0 links) out of 2 scanned');
  });

  test('--dry-run writes nothing', () => {
    write('project/issues/1.md', 'See #2\n');

    const out = link('--dry-run');

    expect(issue()).toBe('See #2\n');
    expect(out).toContain('1 files would be linked');
  });

  test('a file reached twice through .claude/issues is handled once', () => {
    write('project/issues/1.md', 'See #2\n');
    fs.symlinkSync(path.join('..', 'issues'), path.join(project, '.claude', 'issues'));

    const out = link('--dry-run');

    expect(out).toContain('1 files would be linked (1 links) out of 2 scanned');
  });
});

describe('obsidian setup', () => {
  const FRONT = [
    '---',
    '# why this is blocked',
    'title: One',
    'depends_on:',
    '  - 001',
    '  - 002',
    'labels:',
    '  - "a: b"',
    'meta:',
    '  status: nested',
  ];

  test.each([['LF', '\n'], ['CRLF', '\r\n']])(
    'adds only the missing frontmatter keys (%s)',
    (_name, eol) => {
      const head = FRONT.join(eol) + eol;
      const tail = ['---', '', '# One', ''].join(eol);
      write('project/issues/1.md', head + tail);

      expect(setup().status).toBe(0);

      const content = read('project/issues/1.md');
      expect(content.startsWith(head)).toBe(true);
      expect(content.endsWith(tail)).toBe(true);
      const added = content.slice(head.length, content.length - tail.length);
      expect(added.split(eol).map((line) => line.split(':')[0])).toEqual(
        ['type', 'status', 'created', 'updated', 'tags', '']
      );
      if (eol === '\r\n') expect(content.replace(/\r\n/g, '')).not.toContain('\n');
    }
  );

  test('leaves a file with all the keys, and bytes that are not UTF-8, alone', () => {
    const full = '---\ntype: x\nstatus: x\ncreated: x\nupdated: x\ntags: []\n---\n';
    write('project/issues/full.md', full);
    write('project/issues/latin1.md', Buffer.from('---\ntitle: caf\xe9\n---\n', 'latin1'));

    expect(setup().status).toBe(0);

    expect(read('project/issues/full.md')).toBe(full);
    const bytes = fs.readFileSync(path.join(project, 'issues', 'latin1.md'));
    expect(bytes.subarray(0, 16)).toEqual(Buffer.from('---\ntitle: caf\xe9\n', 'latin1'));
  });

  test('a second setup keeps the changed files and creates a missing one again', () => {
    expect(setup().status).toBe(0);
    const changed = ['MOC.md', 'DASHBOARD.md', 'diagrams/pizarra.excalidraw.md'];
    for (const file of changed) write(`vault/p/${file}`, `mine: ${file}\r\n`);
    fs.rmSync(path.join(vault, 'p', '_templates', 'issue.md'));

    const result = setup();

    expect(result.status).toBe(0);
    const [written, kept] = result.stdout.split('Kept (already in the vault):');
    for (const file of changed) {
      expect(read(`vault/p/${file}`)).toBe(`mine: ${file}\r\n`);
      expect(kept).toContain(path.join(vault, 'p', file));
      expect(written).not.toContain(path.join(vault, 'p', file));
    }
    expect(fs.existsSync(path.join(vault, 'p', '_templates', 'issue.md'))).toBe(true);
    expect(written).toContain(path.join(vault, 'p', '_templates', 'issue.md'));
  });

  test.each([['a wrong comma', '{"version": "1",}\n'], ['no object', 'null\n']])(
    'an unreadable config.json (%s): exit 1, nothing written',
    (_name, broken) => {
      write('project/.claude/config.json', broken);
      write('project/.claude/issues/1.md', '---\ntitle: One\n---\n');

      const result = setup();

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(path.join(project, '.claude', 'config.json'));
      expect(read('project/.claude/config.json')).toBe(broken);
      expect(read('project/.claude/issues/1.md')).toBe('---\ntitle: One\n---\n');
      expect(fs.existsSync(path.join(project, 'issues'))).toBe(false);
      expect(fs.readdirSync(vault)).toEqual([]);
    }
  );

  test.each([
    ['a new config', null],
    ['watch already true', '{"obsidian": {"watch": true}}'],
  ])('--watch starts no watcher and ends with watch: true (%s)', (_name, config) => {
    if (config) write('project/.claude/config.json', config);

    const result = setup('--watch');

    expect(result.status).toBe(0);
    expect(fs.existsSync(path.join(dir, 'watched'))).toBe(false);
    expect(JSON.parse(read('project/.claude/config.json')).obsidian.watch).toBe(true);
    expect(result.stdout).toContain('First sync completed.');
  });

  test('says that the first sync failed, and exits 0', () => {
    stub('node', 'exit 1');

    const result = setup();

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('First sync failed');
    expect(result.stdout).not.toContain('not available');
  });
});
