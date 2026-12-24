#!/usr/bin/env node

/**
 * Safe Commit Script - Node.js implementation
 * Ensures everything is checked before commit
 * Usage: ./scripts/safe-commit.js "commit message"
 */

const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const readline = require('readline');

// Color codes
const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  reset: '\x1b[0m'
};

class SafeCommit {
  constructor() {
    this.failed = 0;
    this.commitMsg = process.argv[2];
  }

  /**
   * Print colored message
   */
  print(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
  }

  /**
   * Print banner
   */
  printBanner() {
    this.print('╔══════════════════════════════════════════════╗', 'cyan');
    this.print('║         SAFE COMMIT VERIFICATION             ║', 'cyan');
    this.print('╚══════════════════════════════════════════════╝', 'cyan');
  }

  /**
   * Check command status
   */
  checkStatus(description, success) {
    if (success) {
      this.print(`✓ ${description}`, 'green');
      return true;
    } else {
      this.print(`✗ ${description}`, 'red');
      this.failed = 1;
      return false;
    }
  }

  /**
   * Execute command and return status. The output is dropped, not collected:
   * collected output has a size limit, and passing it counts as a failure.
   */
  executeCommand(command) {
    try {
      execSync(command, { stdio: 'ignore' });
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Run git in the repository's root and return its output. No shell: every
   * argument reaches git exactly as given. Throws when git fails.
   */
  git(args, options = {}) {
    try {
      return execFileSync('git', args, {
        cwd: this.root,
        encoding: 'utf8',
        env: { ...process.env, LC_ALL: 'C' },
        maxBuffer: Infinity,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...options
      });
    } catch (error) {
      throw new Error((error.stderr || '').trim() || `git ${args[0]} failed: ${error.message}`);
    }
  }

  /**
   * File names from a git call, relative to the root. -z: names with spaces,
   * quotes or accents arrive unquoted.
   */
  gitFiles(...args) {
    return this.git([...args, '--name-only', '-z']).split('\0').filter(Boolean);
  }

  /**
   * Ask a yes/no question. Closed input counts as "no".
   */
  async promptUser(message) {
    if (!this.input) {
      // One reader for all questions: a second one would miss piped lines that
      // the first has already read. terminal: false keeps Ctrl+C working while
      // the formatters and tests run.
      this.input = readline.createInterface({ input: process.stdin, terminal: false });
      this.answers = this.input[Symbol.asyncIterator]();
    }

    process.stdout.write(message);
    const { value, done } = await this.answers.next();
    if (done) console.log('');
    return !done && value.trim().toLowerCase() === 'y';
  }

  closeInput() {
    if (this.input) this.input.close();
  }

  /**
   * Stage what the formatters changed, but only in files that were staged in
   * full. Anything else is a change the user did not stage.
   */
  stageFormatterChanges(stagedInFull) {
    const files = this.gitFiles('diff').filter(file => stagedInFull.has(file));
    if (files.length === 0) return;

    console.log('');
    this.print('📝 Staging formatter changes...', 'blue');
    this.git(['--literal-pathspecs', 'add', '--pathspec-from-file=-', '--pathspec-file-nul'], {
      input: files.join('\0')
    });
  }

  /**
   * Run formatters
   */
  async runFormatters() {
    console.log('');
    this.print('🎨 Running formatters...', 'blue');

    // Check for JavaScript/TypeScript formatters
    if (fs.existsSync('package.json')) {
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));

      // Prettier
      if (packageJson.devDependencies?.prettier || packageJson.dependencies?.prettier) {
        const success = this.executeCommand('npx prettier --write .');
        this.checkStatus('Prettier formatting', success);
      }

      // ESLint
      if (packageJson.devDependencies?.eslint || packageJson.dependencies?.eslint) {
        const success = this.executeCommand('npx eslint --fix .');
        this.checkStatus('ESLint fixes', success);
      }
    }

    // Check for Python formatters
    if (fs.existsSync('pyproject.toml') || fs.existsSync('setup.py')) {
      // Black
      const blackExists = this.executeCommand('which black');
      if (blackExists) {
        const success = this.executeCommand('black .');
        this.checkStatus('Black formatting', success);
      }

      // Flake8
      const flakeExists = this.executeCommand('which flake8');
      if (flakeExists) {
        const success = this.executeCommand('flake8 .');
        this.checkStatus('Flake8 linting', success);
      }
    }

    // Check for Go formatters
    if (fs.existsSync('go.mod')) {
      const success = this.executeCommand('go fmt ./...');
      this.checkStatus('Go formatting', success);
    }
  }

  /**
   * Run tests
   */
  async runTests() {
    console.log('');
    this.print('🧪 Running tests...', 'blue');

    // Node.js tests
    if (fs.existsSync('package.json')) {
      const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));

      if (packageJson.scripts?.test) {
        console.log('Running npm test...');
        const success = this.executeCommand('npm test');
        this.checkStatus('JavaScript tests', success);
      }
    }

    // Python tests
    if (fs.existsSync('pytest.ini') || fs.existsSync('tests/')) {
      const pytestExists = this.executeCommand('which pytest');
      if (pytestExists) {
        console.log('Running pytest...');
        const success = this.executeCommand('pytest --quiet');
        this.checkStatus('Python tests', success);
      }
    }

    // Go tests
    if (fs.existsSync('go.mod')) {
      console.log('Running go test...');
      const success = this.executeCommand('go test ./... -short');
      this.checkStatus('Go tests', success);
    }
  }

  /**
   * Check what is staged for sensitive data. Returns true when nothing was found.
   */
  checkSensitiveData() {
    console.log('');
    this.print('🔒 Checking for sensitive data...', 'blue');

    const patterns = [
      { pattern: /api[_-]?key.*=.*['"][^'"]+['"]/i, name: 'API keys' },
      { pattern: /password.*=.*['"][^'"]+['"]/i, name: 'Passwords' },
      { pattern: /secret.*=.*['"][^'"]+['"]/i, name: 'Secrets' },
      { pattern: /token.*=.*['"][^'"]+['"]/i, name: 'Tokens' },
      { pattern: /private[_-]?key/i, name: 'Private keys' }
    ];

    let foundSensitive = false;

    // The staged content, not the working copy: that is what gets committed
    for (const file of this.gitFiles('diff', '--cached', '--diff-filter=d', '--ignore-submodules=all')) {
      const content = this.git(['cat-file', 'blob', `:0:${file}`]);

      for (const { pattern, name } of patterns) {
        if (pattern.test(content)) {
          this.print(`⚠️  Potential ${name} found in ${file}`, 'yellow');
          foundSensitive = true;
        }
      }
    }

    if (foundSensitive) {
      this.print('⚠️  Review the files above for sensitive data', 'yellow');
    } else {
      this.checkStatus('No sensitive data detected', true);
    }
    return !foundSensitive;
  }

  /**
   * Main execution. Returns the exit code.
   */
  async run() {
    this.printBanner();

    // Check if message was provided
    if (!this.commitMsg) {
      this.print('❌ Error: Commit message required', 'red');
      console.log('Usage: safe-commit.js "your commit message"');
      return 1;
    }

    // Throws outside a git repository
    this.root = this.git(['rev-parse', '--show-toplevel']).replace(/\r?\n$/, '');

    // Check git status
    console.log('');
    this.print('📊 Git Status:', 'blue');
    console.log(this.git(['status', '--short']).trimEnd());

    const staged = this.gitFiles('diff', '--cached');
    if (staged.length === 0) {
      this.print('❌ Nothing staged. Add files with "git add" first.', 'red');
      return 1;
    }

    // Check for unstaged changes
    console.log('');
    this.print('🔍 Checking for unstaged changes...', 'blue');

    const unstaged = new Set(this.gitFiles('diff'));
    if (unstaged.size > 0) {
      this.print('⚠️  You have unstaged changes:', 'yellow');
      console.log(this.git(['diff', '--stat']).trimEnd());
      this.print('They will not be in the commit. Add them with "git add" if they belong to it.', 'yellow');

      if (!(await this.promptUser('Continue anyway? (y/N): '))) return 1;
    } else {
      this.checkStatus('No unstaged changes', true);
    }

    // Run formatters
    await this.runFormatters();
    this.stageFormatterChanges(new Set(staged.filter(file => !unstaged.has(file))));

    // Run tests
    await this.runTests();

    // Check for sensitive data
    const clean = this.checkSensitiveData();

    // Final summary
    console.log('');
    this.print('📋 Summary:', 'blue');

    if (this.failed > 0) {
      this.print('❌ Verification failed! Fix issues before committing.', 'red');
      return 1;
    }

    if (clean) {
      this.print('✅ All checks passed!', 'green');
    } else if (!(await this.promptUser('Possible secrets are staged. Commit anyway? (y/N): '))) {
      this.print('❌ Not committed.', 'red');
      return 1;
    }

    // Commit. git and the project's hooks get the terminal, so stop reading it
    this.closeInput();
    console.log('');
    this.print('💾 Creating commit...', 'blue');
    this.git(['commit', '-m', this.commitMsg], { stdio: 'inherit', env: process.env });

    this.print('✅ Commit successful!', 'green');
    return 0;
  }
}

// Run if called directly
if (require.main === module) {
  const safeCommit = new SafeCommit();
  safeCommit.run().catch(error => {
    console.error(`${colors.red}Fatal error: ${error.message}${colors.reset}`);
    return 1;
  }).then(code => {
    safeCommit.closeInput();
    process.exitCode = code;
  });
}

module.exports = SafeCommit;
