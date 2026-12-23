/**
 * The supported Node range is stated in three places: package.json engines, the
 * CI matrix and .nvmrc. They must agree with each other and with what the
 * production dependencies accept (#1076).
 */
const fs = require('fs');
const path = require('path');
const semver = require('semver');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const pkg = JSON.parse(read('package.json'));

describe('engines, CI matrix and .nvmrc follow the supported Node lines', () => {
  it('engines.node starts no lower than any production dependency', () => {
    const floor = semver.minVersion(pkg.engines.node);
    const tooHigh = Object.keys(pkg.dependencies)
      .map((dep) => ({ dep, node: JSON.parse(read(`node_modules/${dep}/package.json`)).engines?.node }))
      .filter(({ node }) => node && semver.gt(semver.minVersion(node), floor));
    expect(tooHigh).toEqual([]);
  });

  it('the test.yml matrix runs 22.x, 24.x and 26.x', () => {
    const { jobs } = yaml.load(read('.github/workflows/test.yml'));
    expect(jobs['test-matrix'].strategy.matrix['node-version'])
      .toEqual(expect.arrayContaining(['22.x', '24.x', '26.x']));
  });

  it('.nvmrc holds 26', () => {
    expect(read('.nvmrc').trim()).toBe('26');
  });
});
