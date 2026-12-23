/**
 * #869, #1140: these docs may only tell the reader to run npm test scripts
 * that package.json has.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DOCS = [
  'docs-site/docs/developer-guide/plugin-development.md',
  'docs-site/docs/reference/troubleshooting.md',
  'autopm/PLAYBOOK.md'
];

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { scripts } = JSON.parse(read('package.json'));

// Every `npm run test:<name>` in a doc, with the line it is on.
const mentions = (rel) => read(rel).split('\n').flatMap((text, i) =>
  [...text.matchAll(/\bnpm run (test:[\w:-]+)/g)].map(([, script]) => ({ at: `${rel}:${i + 1}`, script })));

test('docs name only npm test scripts that exist (#869)', () => {
  const found = DOCS.flatMap(mentions);
  const exists = ({ script }) => Object.hasOwn(scripts, script);

  // Positive control: an extractor that matches nothing must not pass.
  expect(found.filter(exists).length).toBeGreaterThan(0);

  const missing = found.filter((m) => !exists(m)).map(({ at, script }) => `${at} ${script}`);
  expect(missing).toEqual([]);
});
