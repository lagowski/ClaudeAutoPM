/**
 * #1054 (part D of #1043): no Azure route in pm scripts, cli-parser and pm commands.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

const FILES = [
  '.claude/commands/pm:issue-start.md',
  '.claude/lib/cli-parser.js',
  '.claude/lib/commands/pm/prdParse.js',
  '.claude/scripts/setup-context7.js',
  'autopm/.claude/commands/pm:epic-oneshot.md',
  'autopm/.claude/commands/pm:issue-start.md',
  'autopm/.claude/commands/pm:prd-new.md',
  'autopm/.claude/lib/cli-parser.js',
  'autopm/.claude/lib/commands/pm/prdParse.js',
  'autopm/.claude/scripts/pm/context.js',
  'autopm/.claude/scripts/pm/epic-oneshot.cjs',
  'autopm/.claude/scripts/pm/issue-close.js',
  'autopm/.claude/scripts/pm/issue-show.js',
  'autopm/.claude/scripts/pm/issue-start.cjs',
  'autopm/.claude/scripts/pm/prd-new.js',
  'autopm/.claude/scripts/pm/sync.js',
  'autopm/.claude/scripts/setup-context7.js',
  'packages/plugin-core/scripts/setup-context7.js',
  'packages/plugin-pm/commands/epic-oneshot.md',
  'packages/plugin-pm/commands/issue-start.md',
  'packages/plugin-pm/commands/prd-new.md',
  'packages/plugin-pm/scripts/pm/context.js',
  'packages/plugin-pm/scripts/pm/epic-oneshot.cjs',
  'packages/plugin-pm/scripts/pm/issue-close.js',
  'packages/plugin-pm/scripts/pm/issue-show.js',
  'packages/plugin-pm/scripts/pm/issue-start.cjs',
  'packages/plugin-pm/scripts/pm/prd-new.js',
  'packages/plugin-pm/scripts/pm/sync.js',
  'test/local-mode/local-flag.test.js',
  'test/unit/ported-r5/setup-context7.test.js',
];

describe('pm scripts, cli-parser and pm commands have no Azure route', () => {
  test.each(FILES)('%s does not mention azure', (file) => {
    expect(fs.readFileSync(path.join(root, file), 'utf8')).not.toMatch(/azure/i);
  });

  test.each(['.claude/lib/cli-parser.js', 'autopm/.claude/lib/cli-parser.js'])(
    '%s rejects --azure as unknown',
    (file) => {
      const { parsePMCommand } = require(path.join(root, file));
      expect(() => parsePMCommand(['epic-decompose', 'feat', '--azure'])).toThrow(/unknown/i);
    }
  );
});
