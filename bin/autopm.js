#!/usr/bin/env node

/**
 * ClaudeAutoPM CLI - Refactored with yargs
 * This is the main CLI entry point using yargs for command management
 */

const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const path = require('path');

// Get package info for version
const packageJson = require('../package.json');
const VERSION = packageJson.version;

// Main CLI function
function main() {
  const cli = yargs(hideBin(process.argv));

  cli
    // Main commands
    .command('install', 'Install ClaudeAutoPM framework in current project directory',
      (yargs) => {
        return yargs
          .option('force', { describe: 'Force overwrite existing files', type: 'boolean', default: false })
          .option('merge', { describe: 'Merge CLAUDE.md with the existing one', type: 'boolean', default: false })
          .option('check-env', { describe: 'Check the environment before installing', type: 'boolean', default: false })
          .option('setup-hooks', { describe: 'Install the git hooks', type: 'boolean', default: false })
          .option('enforce-agents', { describe: 'Register the enforce-agents hook', type: 'boolean', default: false })
          .option('scenario', {
            describe: 'Installation scenario (lite, github, azure, docker, full, full-azure, performance, obsidian)',
            type: 'string'
          });
      },
      (argv) => {
        // Delegate to install.js directly (not install.sh) to pass flags
        const { execFileSync } = require('child_process');
        const installJsPath = path.join(__dirname, '..', 'install', 'install.js');
        const args = ['force', 'merge', 'check-env', 'setup-hooks', 'enforce-agents']
          .filter(flag => argv[flag])
          .map(flag => `--${flag}`);
        if (argv.scenario) args.push(`--scenario=${argv.scenario}`);
        try {
          // Pass arguments as an array (no shell) to prevent command injection
          execFileSync('node', [installJsPath, ...args], { stdio: 'inherit' });
        } catch (error) {
          console.error('Installation failed:', error.message);
          process.exit(1);
        }
      }
    )
    .command('update', 'Update ClaudeAutoPM framework to latest version in current project',
      (yargs) => {
        return yargs
          .option('force', {
            describe: 'Force update even if project structure differs',
            type: 'boolean',
            default: false
          })
          .option('backup', {
            describe: 'Create backup before updating',
            type: 'boolean',
            default: true
          })
          .option('preserve-config', {
            describe: 'Preserve existing configuration files',
            type: 'boolean',
            default: true
          })
          .example('autopm update', 'Update to latest version')
          .example('autopm update --force', 'Force update ignoring conflicts')
          .example('autopm update --no-backup', 'Update without creating backup');
      },
      (argv) => {
        // Delegate to the update script
        const { execFileSync } = require('child_process');
        const updatePath = path.join(__dirname, '..', 'install', 'update.sh');
        try {
          const env = {
            ...process.env,
            AUTOPM_FORCE: argv.force ? '1' : '0',
            AUTOPM_BACKUP: argv.backup ? '1' : '0',
            AUTOPM_PRESERVE_CONFIG: argv.preserveConfig ? '1' : '0'
          };
          execFileSync('bash', [updatePath], {
            stdio: 'inherit',
            env
          });
        } catch (error) {
          console.error('Update failed:', error.message);
          process.exit(1);
        }
      }
    )
    // Config management command
    .command(require('./commands/config'))
    // Validation command (doctor is an alias)
    .command(['validate', 'doctor'], 'Validate ClaudeAutoPM configuration and setup',
      (yargs) => {
        return yargs
          .example('autopm validate', 'Check all configuration requirements')
          .example('autopm validate --verbose', 'Show detailed validation info')
          .example('autopm doctor', 'Same as autopm validate');
      },
      async (argv) => {
        const PostInstallChecker = require('../install/post-install-check.js');
        const checker = new PostInstallChecker();

        try {
          await checker.runAllChecks();
          process.exit(0);
        } catch (error) {
          console.error(`❌ Validation error: ${error.message}`);
          if (argv.debug) {
            console.error(error.stack);
          }
          process.exit(1);
        }
      }
    )
    // Retired in v5.0.0: each prints its Claude Code replacement and exits 1
    .command(require('./commands/retired').retiredCommands())
    // Global options
    .option('verbose', {
      type: 'boolean',
      description: 'Run with verbose logging'
    })
    .option('debug', {
      type: 'boolean',
      description: 'Run with debug output'
    })
    // Help and version
    .version(VERSION)
    .alias('version', 'v')
    .help()
    .alias('help', 'h')
    // Error handling and requirements
    .demandCommand(1, 'You must provide a command. Use --help to see available options.')
    .recommendCommands()
    .strictCommands()
    .wrap(cli.terminalWidth())
    // Enhanced help epilogue
    .epilogue(`
ClaudeAutoPM v${VERSION}: AI-powered project management for Claude Code

Quick start:
   autopm install                       # Install the framework in this project
   autopm config set provider github    # Configure your provider
   claude .                             # Open Claude Code and use /pm:* commands

Commands:
   autopm install [--force]             # Install or reinstall the framework
   autopm update                        # Update the framework to the latest version
   autopm validate                      # Check installation and configuration (alias: doctor)
   autopm config show                   # View the current configuration
   autopm config set <key> <value>      # Set a configuration value
   autopm config switch <provider>      # Switch between github and azure
   autopm config validate               # Validate the provider configuration

Tokens (store them in .claude/.env):
   GITHUB_TOKEN=ghp_...                 # Scopes: repo, workflow, admin:repo_hook
   AZURE_DEVOPS_PAT=...                 # Scopes: Work Items (read/write), Code (read/write)

Moved to Claude Code (v5.0.0):
   The PM workflow lives in the /pm:* commands, for example /pm:prd-new,
   /pm:epic-decompose, /pm:issue-start and /pm:status. Agents ship as plugins:
   /plugin install <plugin>@claudeautopm. Running the old 'autopm <old-command>'
   prints its replacement.

Docs: https://github.com/rafeekpro/ClaudeAutoPM
`)
    .fail((msg, err, yargs) => {
      if (err) {
        console.error('Error:', err.message);
        if (process.env.DEBUG) {
          console.error(err.stack);
        }
      } else {
        console.error(msg);
      }
      console.error('\nRun "autopm --help" for usage information');
      process.exit(1);
    })
    .argv;
}

// Run the CLI
try {
  main();
} catch (error) {
  console.error('Fatal error:', error.message);
  if (process.env.DEBUG) {
    console.error(error.stack);
  }
  process.exit(1);
}