/**
 * Azure (DevOps and cloud) was removed from ClaudeAutoPM (#1043); the docs must not
 * describe it any more (#1056, part E). CHANGELOG.md is history and is not checked.
 * docs/vault/ is outside #1056's Scope and is excluded until the issue widens it.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SKIP = new Set(['node_modules', '.git', 'dist', 'cache', '.temp']);
const EXCLUDE = new Set([path.join('docs', 'vault')]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (EXCLUDE.has(path.relative(ROOT, p))) continue;
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = [
  ...walk(path.join(ROOT, 'docs-site', 'docs')),
  ...walk(path.join(ROOT, 'docs')),
  path.join(ROOT, 'README.md'),
  path.join(ROOT, 'CONTRIBUTING.md'),
].filter((f) => !/\.(png|jpe?g|gif|ico|webp)$/i.test(f));

describe('docs mention no Azure', () => {
  it('the Azure DevOps command page is gone', () => {
    expect(fs.existsSync(path.join(ROOT, 'docs-site/docs/commands/azure-devops.md'))).toBe(false);
  });

  it('no doc file matches /azure/i', () => {
    expect(files.length).toBeGreaterThan(20);
    const hits = files
      .filter((f) => /azure/i.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(ROOT, f));
    expect(hits).toEqual([]);
  });
});
