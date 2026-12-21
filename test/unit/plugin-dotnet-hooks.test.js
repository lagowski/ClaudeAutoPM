/**
 * packages/plugin-dotnet ships its Claude Code hooks as Python 3 scripts (standard library only)
 * with their own unittest suite. This runs that suite in `npm test`, so CI covers the hooks too.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const PLUGIN = path.join(__dirname, '..', '..', 'packages', 'plugin-dotnet');

describe('plugin-dotnet hooks (Python unittest suite)', () => {
  test('python3 -m unittest discover passes', () => {
    const r = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', 'tests'], {
      cwd: PLUGIN,
      encoding: 'utf8',
      timeout: 120000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }
    });
    expect(r.error).toBeUndefined();
    const out = `${r.stdout}\n${r.stderr}`;
    expect({ status: r.status, tail: out.trim().split('\n').slice(-15).join('\n') })
      .toEqual({ status: 0, tail: expect.stringMatching(/\nOK\s*$/) });
  }, 180000);
});
