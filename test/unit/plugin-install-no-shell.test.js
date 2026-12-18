/**
 * #846: no CLI path hands user input to a shell.
 * `autopm plugin` was retired in v5.0.0 (#997); the update path remains.
 */
const fs = require('fs');
const path = require('path');

describe('CLI shell safety (#846)', () => {
  it('bin/autopm.js runs update.sh via execFileSync, not a shell string', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../bin/autopm.js'), 'utf8');
    expect(src).not.toMatch(/execSync\(`bash /);
    expect(src).toMatch(/execFileSync\('bash', \[updatePath\]/);
  });
});
