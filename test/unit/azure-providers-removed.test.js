// Guard for #1058 (part B2 of #1043): Azure DevOps support is removed, so the
// shipped autopm Azure providers, the plugin-pm Azure provider and the
// azure-devops-node-api dependency are gone, and no npm script runs Azure.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const AZURE_DIRS = ['autopm/.claude/providers/azure', 'packages/plugin-pm/providers/azure'];
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

describe('#1058', () => {
  it('no Azure provider and no azure-devops-node-api', () => {
    expect(AZURE_DIRS.filter((dir) => fs.existsSync(path.join(ROOT, dir)))).toEqual([]);

    const deps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.optionalDependencies,
      ...pkg.peerDependencies,
    };
    expect(Object.keys(deps)).not.toContain('azure-devops-node-api');

    const azureScripts = Object.entries(pkg.scripts)
      .filter(([name, cmd]) => /azure/i.test(name) || /azure/i.test(cmd))
      .map(([name]) => name);
    expect(azureScripts).toEqual([]);
  });
});
