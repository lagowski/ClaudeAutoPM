#!/usr/bin/env node

/**
 * Setup script for git hooks - Node.js implementation
 * Points git at the project's .githooks folder, and only when that switches
 * hooks on: it never switches off a hook that runs today.
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Color codes
const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  reset: '\x1b[0m'
};

// The file names git runs from a hooks folder (git help hooks)
const HOOK_NAMES = new Set([
  'applypatch-msg', 'pre-applypatch', 'post-applypatch', 'pre-commit', 'pre-merge-commit',
  'prepare-commit-msg', 'commit-msg', 'post-commit', 'pre-rebase', 'post-checkout', 'post-merge',
  'pre-push', 'pre-receive', 'update', 'proc-receive', 'post-receive', 'post-update',
  'reference-transaction', 'push-to-checkout', 'pre-auto-gc', 'post-rewrite', 'sendemail-validate',
  'p4-changelist', 'p4-prepare-changelist', 'p4-post-changelist', 'p4-pre-submit', 'post-index-change'
]);

class SetupHooks {
  constructor() {
    this.hooksDir = '.githooks';
  }

  /**
   * Print colored message
   */
  print(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
  }

  /**
   * Run git in the repository's root and return its output. Throws when git fails.
   */
  git(...args) {
    return execFileSync('git', args, {
      cwd: this.root,
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: 'C' },
      stdio: ['ignore', 'pipe', 'pipe']
    }).replace(/\r?\n$/, '');
  }

  /**
   * The value of core.hooksPath from any git config file, or null when it is not set
   */
  currentHooksPath() {
    try {
      return this.git('config', '--type=path', '--get', 'core.hooksPath');
    } catch (error) {
      if (error.status === 1) return null;
      throw error;
    }
  }

  /**
   * The hooks in a folder. git skips a hook that is not executable.
   */
  listHooks(dir) {
    const hooks = { active: [], notExecutable: [] };
    if (!fs.existsSync(dir)) return hooks;

    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      if (!HOOK_NAMES.has(name) || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
      try {
        fs.accessSync(file, fs.constants.X_OK);
        hooks.active.push(name);
      } catch (error) {
        hooks.notExecutable.push(name);
      }
    }
    return hooks;
  }

  /**
   * Main execution. Returns the exit code.
   */
  async run() {
    console.log('🔧 Setting up git hooks for code protection...');

    // Ask git: in a worktree .git is a file, not a folder
    try {
      this.root = this.git('rev-parse', '--show-toplevel');
    } catch (error) {
      this.print(`❌ Error: ${(error.stderr || '').trim() || error.message}`, 'red');
      return 1;
    }

    const target = path.join(this.root, this.hooksDir);
    const current = this.currentHooksPath();
    const configured = current !== null && path.resolve(this.root, current) === target;

    if (current !== null && !configured) {
      this.print(`❌ core.hooksPath is already set to "${current}". Nothing was changed.`, 'red');
      return 1;
    }

    const hooks = this.listHooks(target);
    if (hooks.active.length === 0) {
      this.print(`❌ Nothing to set up: ${this.hooksDir}/ has no hook that git can run. Nothing was changed.`, 'red');
      if (hooks.notExecutable.length > 0) {
        this.print(`   not executable (chmod +x): ${hooks.notExecutable.join(', ')}`, 'yellow');
      }
      if (configured) {
        this.print(`⚠️  core.hooksPath already points to ${this.hooksDir}, so git runs no hook at all now.`, 'yellow');
        console.log('   To use the hooks in .git/hooks again: git config --unset core.hooksPath');
      }
      return 1;
    }

    if (!configured) {
      const defaultDir = path.resolve(this.root, this.git('rev-parse', '--git-path', 'hooks'));
      const existing = this.listHooks(defaultDir).active;
      if (existing.length > 0) {
        this.print(`❌ ${defaultDir} has active hooks: ${existing.join(', ')}. Nothing was changed.`, 'red');
        console.log(`   git runs hooks from one folder only. Move them to ${this.hooksDir}/ and run this again.`);
        return 1;
      }
      this.git('config', 'core.hooksPath', this.hooksDir);
    }

    this.print('✅ Git hooks configured successfully!', 'green');
    console.log('');
    console.log('📋 Active hooks:');
    for (const name of hooks.active) console.log(`  • ${name}`);
    if (hooks.notExecutable.length > 0) {
      this.print(`⚠️  not executable, git skips them (chmod +x): ${hooks.notExecutable.join(', ')}`, 'yellow');
    }
    console.log('');
    console.log('To disable temporarily:');
    console.log('  git commit --no-verify');
    console.log('');
    console.log('To disable permanently:');
    console.log('  git config --unset core.hooksPath');
    return 0;
  }
}

// Run if called directly
if (require.main === module) {
  const setupHooks = new SetupHooks();
  setupHooks.run().catch(error => {
    console.error(`${colors.red}Fatal error: ${error.message}${colors.reset}`);
    return 1;
  }).then(code => {
    process.exitCode = code;
  });
}

module.exports = SetupHooks;
