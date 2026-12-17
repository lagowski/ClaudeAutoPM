/**
 * The everystate skill graft must be recorded under `## Pointers` in the
 * repo-root CLAUDE.md (fleet rule: one `- Skill added:` line per proven tool).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

function pointersSection(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '## Pointers');
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return end === -1 ? rest : rest.slice(0, end);
}

describe('CLAUDE.md everystate pointer', () => {
  const section = pointersSection(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8'));

  test('has a ## Pointers section', () => {
    expect(section).not.toBeNull();
  });

  test('## Pointers records the everystate skill', () => {
    expect(section.some((l) => l.startsWith('- Skill added: everystate (2026-12-01)'))).toBe(true);
  });
});
