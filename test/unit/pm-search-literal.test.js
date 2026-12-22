const fs = require('fs');
const os = require('os');
const path = require('path');
const { searchContent } = require('../../packages/plugin-pm/scripts/pm/search.js');

describe('pm search literal query', () => {
  let dir;
  let cwd;

  beforeEach(() => {
    cwd = process.cwd();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-search-'));
    fs.mkdirSync(path.join(dir, '.claude/prds'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.claude/epics/e1'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude/prds/p1.md'), 'We use c++ (fast). Also C++ again.\nabc\n');
    fs.writeFileSync(path.join(dir, '.claude/epics/e1/epic.md'), 'epic uses c++ here\n');
    process.chdir(dir);
  });

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('search finds a query with regex characters literally', () => {
    const r = searchContent('c++');
    expect(r.prds).toEqual([{ name: 'p1', matches: 2 }]);
    expect(r.epics).toEqual([{ name: 'e1', matches: 1 }]);
  });

  it('does not treat . as a wildcard', () => {
    expect(searchContent('a.c').prds).toEqual([]);
  });

  it('returns results for an unbalanced parenthesis', () => {
    expect(searchContent('(').prds).toEqual([{ name: 'p1', matches: 1 }]);
  });
});
