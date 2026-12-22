// Guard for #1057 (part B1 of #1043): Azure DevOps support is removed, so the
// repo's own dev copy .claude/providers/azure is gone and nothing under
// scripts/ or .claude/ requires a path under it.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const AZURE_DIR = path.join(ROOT, '.claude', 'providers', 'azure');
const SCAN_DIRS = ['scripts', '.claude'];
const SKIP = new Set(['node_modules', 'worktrees']);
const REQUIRE = /(?:require\(\s*|from\s+|import\(\s*)['"]([^'"]+)['"]/g;

function jsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : jsFiles(full);
    return /\.(c|m)?js$/.test(entry.name) ? [full] : [];
  });
}

function azureRequires(file) {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(REQUIRE)]
    .map((m) => m[1])
    .filter((spec) => spec.startsWith('.'))
    .filter((spec) => {
      const target = path.resolve(path.dirname(file), spec);
      return target === AZURE_DIR || target.startsWith(AZURE_DIR + path.sep);
    })
    .map((spec) => `${path.relative(ROOT, file)} -> ${spec}`);
}

describe('#1057', () => {
  it('.claude/providers has no azure provider', () => {
    expect(fs.existsSync(AZURE_DIR)).toBe(false);

    const files = SCAN_DIRS.flatMap((dir) => jsFiles(path.join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(0);
    expect(files.flatMap(azureRequires)).toEqual([]);
  });
});
