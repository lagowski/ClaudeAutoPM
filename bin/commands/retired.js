'use strict';

/**
 * Retired autopm subcommands (#997).
 *
 * In v5.0.0 the autopm CLI keeps only the subcommands that act outside Claude
 * Code (install, update, validate/doctor, config). Every other subcommand is
 * kept for one transition release as a hidden stub that prints a single
 * pointer to its Claude Code replacement on stderr and exits 1.
 */

/** Retired subcommand name -> Claude Code replacement. */
const RETIRED = Object.freeze({
  prd: '/pm:prd-new, /pm:prd-parse, /pm:prd-list',
  epic: '/pm:epic-decompose, /pm:epic-list, /pm:epic-show',
  issue: '/pm:issue-start, /pm:issue-show, /pm:issue-close',
  task: '/pm:next, /pm:epic-show',
  pm: '/pm:status, /pm:next, /pm:standup',
  agent: '/pm:agents',
  context: '/pm:context-create, /pm:context-prime, /pm:context-update',
  mcp: '/pm:mcp',
  obsidian: '/obsidian:setup, /obsidian:sync',
  team: '/pm:agents (agents ship as plugins: /plugin install <plugin>@claudeautopm)',
  plugin: '/plugin install <plugin>@claudeautopm'
});

/**
 * Build hidden yargs command modules for every retired subcommand.
 * @returns {Array<object>} yargs command modules
 */
function retiredCommands() {
  return Object.entries(RETIRED).map(([name, replacement]) => ({
    command: `${name} [args..]`,
    describe: false,
    builder: (y) => y.strict(false).help(false).version(false),
    handler: () => {
      console.error(`autopm ${name} was removed in v5.0.0. In Claude Code use ${replacement} instead.`);
      process.exit(1);
    }
  }));
}

module.exports = { RETIRED, retiredCommands };
