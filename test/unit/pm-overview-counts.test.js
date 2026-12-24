/**
 * #1183: prd-list, prd-status and context count right and name what they cannot read.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const scripts = path.join(__dirname, '..', '..', 'autopm', '.claude', 'scripts', 'pm');

describe('PM overview counts (#1183)', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-overview-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  };
  const prd = (name, status) => write(`.claude/prds/${name}.md`, `---\nname: ${name}\nstatus: ${status}\n---\n`);
  const run = (script, command = process.execPath) =>
    spawnSync(command, [path.join(scripts, script)], { cwd: dir, encoding: 'utf8' });

  test('a PRD with status in_progress is in progress', () => {
    prd('one', 'in_progress');

    expect(run('prd-list.js').stdout).toContain('In-Progress: 1');
    expect(run('prd-status.js').stdout).toContain('In Progress: 1');
  });
});
