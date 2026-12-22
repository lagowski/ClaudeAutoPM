/**
 * Architecture decision records (issue #1088): every docs/adr/NNNN-*.md
 * (except the 0000 template) is listed in docs/adr/README.md with its status,
 * follows the MADR sections, and the numbering has no gaps.
 */
const fs = require('fs');
const path = require('path');

const ADR_DIR = path.join(__dirname, '..', '..', 'docs', 'adr');
const SECTIONS = ['Status', 'Context', 'Options', 'Decision', 'Consequences'];
const STATUSES = ['proposed', 'accepted', 'rejected', 'deprecated', 'superseded'];

const read = (f) => fs.readFileSync(path.join(ADR_DIR, f), 'utf8');
const adrFiles = () =>
  (fs.existsSync(ADR_DIR) ? fs.readdirSync(ADR_DIR) : [])
    .filter((f) => /^\d{4}-.+\.md$/.test(f) && !f.startsWith('0000-'))
    .sort();
const headings = (text) => [...text.matchAll(/^## +(.+?)\s*$/gm)].map((m) => m[1]);
const statusOf = (text) => {
  const m = text.match(/^## +Status\s*\n+\s*`?([a-z]+)`?/m);
  return m ? m[1] : null;
};

describe('docs/adr', () => {
  test('every ADR is in the index and follows the template', () => {
    expect(fs.existsSync(path.join(ADR_DIR, 'README.md'))).toBe(true);
    expect(fs.existsSync(path.join(ADR_DIR, '0000-template.md'))).toBe(true);

    const files = adrFiles();
    expect(files.length).toBeGreaterThan(0);

    // no gaps: 0001, 0002, ... in order
    files.forEach((f, i) => expect(Number(f.slice(0, 4))).toBe(i + 1));

    // the template and every ADR carry the MADR sections, in order
    for (const f of ['0000-template.md', ...files]) {
      const h = headings(read(f)).filter((x) => SECTIONS.includes(x));
      expect({ file: f, sections: h }).toEqual({ file: f, sections: SECTIONS });
    }

    // every ADR is listed in the index with the status it declares
    const index = read('README.md');
    for (const f of files) {
      const status = statusOf(read(f));
      expect({ file: f, status: STATUSES.includes(status) }).toEqual({ file: f, status: true });
      const row = index.split('\n').find((l) => l.startsWith('|') && l.includes(`(${f})`));
      expect({ file: f, row: Boolean(row) }).toEqual({ file: f, row: true });
      expect({ file: f, status: row.toLowerCase().includes(status) }).toEqual({ file: f, status: true });
    }
  });
});
