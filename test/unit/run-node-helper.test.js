const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'comprehensive-installation',
  'fresh-install-behavior',
  'non-interactive',
  'package-based-install'
].map(n => path.join(ROOT, 'test', 'installation', `${n}.test.js`));

describe('runNode helper', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-node-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it('runNode passes arguments and env values without a shell', () => {
    const { runNode } = require('../helpers/run-node');
    const script = path.join(dir, 'probe.js');
    fs.writeFileSync(script,
      'console.log(JSON.stringify({argv: process.argv.slice(2), v: process.env.PROBE}))');
    const args = ['a;b', '$(touch PWNED)', "it's", '"q"'];
    const out = runNode(script, args, { cwd: dir, env: { ...process.env, PROBE: '; touch PWNED2' } });
    expect(JSON.parse(out)).toEqual({ argv: args, v: '; touch PWNED2' });
    expect(fs.existsSync(path.join(dir, 'PWNED'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'PWNED2'))).toBe(false);
  });

  it.each(FILES.map(f => [path.basename(f), f]))(
    '%s builds no shell string for exec/execSync', (_n, file) => {
      const src = fs.readFileSync(file, 'utf8');
      expect(src).not.toMatch(/\bexec(Sync)?\(\s*`/);
      expect(src).not.toMatch(/\bexec(Sync)?\(\s*(['"])(?:(?!\1).)*\1\s*\+/);
      expect(src).not.toMatch(/\bexec(Sync)?\(\s*[A-Za-z_$][\w$.]*\s*\+/);
    });
});
