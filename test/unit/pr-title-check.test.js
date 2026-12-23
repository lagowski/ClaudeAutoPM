/**
 * PR titles become the squash commit messages that release-please reads (#1083).
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

// Exit 1 is "the message broke a rule"; a missing binary or config exits differently.
const lint = (title) =>
  spawnSync(path.join(ROOT, 'node_modules', '.bin', 'commitlint'), [], {
    cwd: ROOT,
    input: title,
    encoding: 'utf8'
  }).status;

describe('PR-title check', () => {
  it('PR-title check rejects a non-conforming title', () => {
    expect(lint('dx/item/1008 port security regression jest')).toBe(1);
    expect(lint('Fix stuff')).toBe(1);
    expect(lint('fix(plugins): quote @ in command frontmatter')).toBe(0);
    expect(lint('chore: bump deps (#123)')).toBe(0);
  });

  it('accepts the titles bots open here', () => {
    expect(lint('deps(deps): bump the prod-minor-patch group with 5 updates')).toBe(0);
    expect(lint('deps-dev(deps-dev): bump the dev-minor-patch group with 3 updates')).toBe(0);
    expect(lint('chore(develop): release 5.0.0')).toBe(0);
    // The Dependabot exception covers its "bump" titles only.
    expect(lint('deps-dev(deps-dev): tidy up')).toBe(1);
  });
});

describe('release-please configuration', () => {
  it('releases the root package as node, from the current version', () => {
    const config = readJson('release-please-config.json');
    expect(config.packages['.']['release-type']).toBe('node');
    expect(config.packages['.']['changelog-path']).toBe('CHANGELOG.md');
    expect(readJson('.release-please-manifest.json')['.']).toBe(readJson('package.json').version);
  });

  it('tags as vX.Y.Z, the pattern npm-publish.yml listens for', () => {
    expect(readJson('release-please-config.json')['include-component-in-tag']).toBe(false);
  });
});
