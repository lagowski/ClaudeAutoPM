/**
 * `npm run lint:md` covers the hand-written docs only, is clean, and runs in CI (#1086).
 * It used to glob the generated CHANGELOG.md and the .claude/ payload (thousands
 * of findings), so nobody ran it.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const { scripts } = require(path.join(root, 'package.json'));

const DOCS = ['README.md', 'CONTRIBUTING.md', 'install/README.md'];
const ARGS = ['-c', '.markdownlint.jsonc', ...DOCS];

describe('markdownlint scope (#1086)', () => {
  it('lint:md covers the hand-written docs and is clean', () => {
    expect(scripts['lint:md'].split(' ')).toEqual(['markdownlint', ...ARGS]);

    const run = spawnSync(path.join(root, 'node_modules/.bin/markdownlint'), ARGS, {
      cwd: root,
      encoding: 'utf8',
      shell: process.platform === 'win32'
    });

    expect({ status: run.status, output: run.stderr }).toEqual({ status: 0, output: '' });
  });

  it('lint:fix fixes the same markdown files', () => {
    const markdown = scripts['lint:fix'].split('&&')[0].trim();

    expect(markdown.split(' ')).toEqual(['markdownlint', '--fix', ...ARGS]);
  });

  describe('lint.yml', () => {
    const file = path.join(root, '.github/workflows/lint.yml');
    const workflow = () => fs.readFileSync(file, 'utf8');

    it('runs lint:md on pull requests and pushes to develop', () => {
      expect(workflow()).toMatch(/^ {2}pull_request:/m);
      expect(workflow()).toMatch(/^ {2}push:\n {4}branches: \[ develop \]/m);
      expect(workflow()).toMatch(/run: npm run lint:md$/m);
    });

    it('has a read-only token and SHA-pinned actions', () => {
      expect(workflow()).toMatch(/^permissions:\n {2}contents: read$/m);

      const uses = workflow().match(/uses: .*/g);
      expect(uses).not.toBeNull();
      uses.forEach((line) => expect(line).toMatch(/^uses: \S+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/));
    });
  });
});
