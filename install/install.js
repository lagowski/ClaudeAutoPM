#!/usr/bin/env node

/**
 * ClaudeAutoPM Installation Script - Node.js Implementation
 *
 * This script installs or updates the ClaudeAutoPM framework
 * including .claude, .claude-code, scripts folders
 * and handles CLAUDE.md migration/merging
 */

const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');
const readline = require('readline');
const PluginManager = require('../lib/plugins/PluginManager');

class Installer {
  constructor() {
    // ANSI color codes
    this.colors = {
      RED: '\x1b[0;31m',
      GREEN: '\x1b[0;32m',
      YELLOW: '\x1b[1;33m',
      BLUE: '\x1b[0;34m',
      CYAN: '\x1b[0;36m',
      NC: '\x1b[0m',
      BOLD: '\x1b[1m',
      DIM: '\x1b[2m'
    };

    // Configuration
    this.scriptDir = __dirname;
    this.baseDir = path.dirname(this.scriptDir);
    this.autopmDir = path.join(this.baseDir, 'autopm');
    this.targetDir = process.cwd();

    // Files and directories to install
    this.installItems = [
      '.claude/agents',
      '.claude/commands',
      '.claude/rules',
      '.claude/hooks',
      '.claude/scripts',
      '.claude/lib',  // engines and helpers that .claude/scripts require (#848)
      '.claude/checklists',
      '.claude/strategies',
      '.claude/mcp',
      '.claude/templates',
      '.claude/quick-ref',
      '.claude/includes',
      '.claude/.env.example',
      '.claude/teams.json',
      '.claude-code'
    ];

    // Parse command line arguments
    this.parseArgs();
  }

  parseArgs() {
    const args = process.argv.slice(2);
    this.options = {
      help: false,
      version: false,
      force: false,
      merge: false,
      checkEnv: false,
      setupHooks: false,
      enforceAgents: false,
      scenario: null,
      targetDir: null
    };

    for (let i = 0; i < args.length; i++) {
      const arg = args[i];

      if (arg === '--help' || arg === '-h') {
        this.options.help = true;
      } else if (arg === '--version' || arg === '-v') {
        this.options.version = true;
      } else if (arg === '--force') {
        this.options.force = true;
      } else if (arg === '--merge') {
        this.options.merge = true;
      } else if (arg === '--check-env') {
        this.options.checkEnv = true;
      } else if (arg === '--setup-hooks') {
        this.options.setupHooks = true;
      } else if (arg === '--enforce-agents') {
        this.options.enforceAgents = true;
      } else if (arg.startsWith('--scenario=')) {
        this.options.scenario = arg.split('=')[1];
      } else if (!arg.startsWith('-')) {
        this.options.targetDir = arg;
      }
    }

    if (this.options.targetDir) {
      this.targetDir = path.resolve(this.options.targetDir);
    }
  }

  // Color output methods
  printBanner() {
    console.log(`${this.colors.CYAN}${this.colors.BOLD}`);
    console.log('╔══════════════════════════════════════════════╗');
    console.log('║       ClaudeAutoPM Installation Script       ║');
    console.log('║      Autonomous Project Management           ║');
    console.log('╚══════════════════════════════════════════════╝');
    console.log(this.colors.NC);
  }

  printMsg(color, msg) {
    console.log(`${this.colors[color]}${msg}${this.colors.NC}`);
  }

  printStep(msg) {
    console.log(`${this.colors.BLUE}▶${this.colors.NC} ${msg}`);
  }

  printSuccess(msg) {
    console.log(`${this.colors.GREEN}✓${this.colors.NC} ${msg}`);
  }

  printWarning(msg) {
    console.log(`${this.colors.YELLOW}⚠${this.colors.NC} ${msg}`);
  }

  printError(msg) {
    console.log(`${this.colors.RED}✗${this.colors.NC} ${msg}`);
  }

  /**
   * Print scenario-specific next steps after installation
   */
  printScenarioNextSteps() {
    const scenario = this.currentScenario;
    if (!scenario) return;

    console.log(`${this.colors.CYAN}📋 Next Steps for "${scenario}" scenario:${this.colors.NC}`);
    console.log('');

    if (scenario === 'obsidian') {
      console.log('   1. Configure your Obsidian vault, in Claude Code:');
      console.log(`      ${this.colors.BOLD}/obsidian:setup --vault-path "<your-vault-path>"${this.colors.NC}`);
      console.log('');
      console.log(`      ${this.colors.DIM}Use quotes around the path. Examples per platform:${this.colors.NC}`);
      console.log(`      ${this.colors.DIM}  WSL:   --vault-path "/mnt/c/Users/You/Documents/My Vault"${this.colors.NC}`);
      console.log(`      ${this.colors.DIM}  macOS: --vault-path "/Users/you/Documents/My Vault"${this.colors.NC}`);
      console.log(`      ${this.colors.DIM}  Linux: --vault-path "/home/you/Obsidian/My Vault"${this.colors.NC}`);
      console.log('');
      console.log('   2. Open the vault folder in Obsidian and install recommended plugins');
      console.log(`      ${this.colors.DIM}(Dataview, Templater, Excalidraw, Mermaid Tools)${this.colors.NC}`);
      console.log('');
      console.log('   3. For continuous sync, in Claude Code:');
      console.log(`      ${this.colors.BOLD}/obsidian:sync --watch${this.colors.NC}`);
      console.log('');
      console.log(`   ${this.colors.DIM}Verify setup:     autopm validate${this.colors.NC}`);
      console.log(`   ${this.colors.DIM}Troubleshooting:  /obsidian:doctor (in Claude Code)${this.colors.NC}`);
      console.log('');
    } else {
      console.log('   1. Open your project in Claude Code:');
      console.log(`      ${this.colors.BOLD}cd your-project && claude${this.colors.NC}`);
      console.log('');
      console.log('   2. Start working! Slash commands are available inside Claude Code.');
      console.log(`      ${this.colors.DIM}Example: /pm:status, /pm:next, /pm:help${this.colors.NC}`);
      console.log('');
    }
  }

  async confirm(prompt) {
    // In test mode or auto-accept mode, auto-answer yes
    if (process.env.AUTOPM_TEST_MODE === '1' || process.env.AUTOPM_AUTO_ACCEPT === '1') {
      const mode = process.env.AUTOPM_TEST_MODE === '1' ? 'test mode' : 'auto-accepted';
      this.printMsg('CYAN', `❓ ${prompt} [y/n]: y (${mode})`);
      return true;
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    return new Promise((resolve) => {
      rl.question(`${this.colors.CYAN}❓ ${prompt} [y/n]: ${this.colors.NC}`, (answer) => {
        rl.close();
        resolve(answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes');
      });
    });
  }

  showHelp() {
    console.log(`
${this.colors.BOLD}ClaudeAutoPM Installation Script${this.colors.NC}

${this.colors.BOLD}Usage:${this.colors.NC}
  install.sh [TARGET_DIR] [OPTIONS]

${this.colors.BOLD}Options:${this.colors.NC}
  --help, -h         Show this help message
  --version, -v      Show version information
  --force            Force overwrite existing files
  --merge            Merge with existing CLAUDE.md
  --check-env        Check environment dependencies
  --setup-hooks      Setup git hooks after installation
  --enforce-agents   Register the enforce-agents hook (blocks verbose test runs, log reads, big-file reads)
  --scenario=NAME    Use predefined installation scenario

${this.colors.BOLD}Scenarios:${this.colors.NC}
  lite               Local PM only, minimal tokens (2 plugins)
  github             GitHub integration (4 plugins)
  docker             Containerized dev with GitHub (7 plugins)
  full               Full DevOps with GitHub (recommended, 10 plugins)
  performance        Maximum parallelization (12 plugins)
  obsidian           Local PM with an Obsidian vault

${this.colors.BOLD}Examples:${this.colors.NC}
  install.sh                    Install in current directory
  install.sh /path/to/project   Install in specific directory
  install.sh --scenario=full    Install with full DevOps features
  install.sh --force --merge    Force install and merge CLAUDE.md
`);
  }

  showVersion() {
    try {
      const packageJson = JSON.parse(fs.readFileSync(path.join(this.baseDir, 'package.json'), 'utf-8'));
      console.log(`ClaudeAutoPM v${packageJson.version}`);
    } catch {
      console.log('ClaudeAutoPM v1.0.0');
    }
  }

  checkEnvironment() {
    this.printStep('Checking environment...');

    const checks = [
      { cmd: 'node --version', name: 'Node.js' },
      { cmd: 'npm --version', name: 'npm' },
      { cmd: 'git --version', name: 'Git' }
    ];

    let allGood = true;
    console.log('\nEnvironment check:');

    for (const check of checks) {
      try {
        const result = execSync(check.cmd, { encoding: 'utf-8' }).trim();
        this.printSuccess(`${check.name}: ${result}`);
      } catch {
        this.printError(`${check.name}: not found`);
        allGood = false;
      }
    }

    // Check for optional tools
    console.log('\nOptional tools:');
    const optionalChecks = [
      { cmd: 'docker --version', name: 'Docker' },
      { cmd: 'kubectl version --client', name: 'kubectl' }
    ];

    for (const check of optionalChecks) {
      try {
        const result = execSync(check.cmd, { encoding: 'utf-8', stdio: 'pipe' }).split('\n')[0].trim();
        this.printSuccess(`${check.name}: ${result}`);
      } catch {
        this.printWarning(`${check.name}: not found (optional)`);
      }
    }

    return allGood;
  }

  validateTargetDir() {
    if (!fs.existsSync(this.targetDir)) {
      this.printError(`Target directory does not exist: ${this.targetDir}`);
      process.stderr.write(`Target directory does not exist: ${this.targetDir}\n`);
      return false;
    }

    if (!fs.statSync(this.targetDir).isDirectory()) {
      this.printError(`Target is not a directory: ${this.targetDir}`);
      process.stderr.write(`Target is not a directory: ${this.targetDir}\n`);
      return false;
    }

    return true;
  }

  backupExisting(filePath) {
    if (fs.existsSync(filePath)) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = `${filePath}.backup.${timestamp}`;
      // COPYFILE_EXCL: a backup never overwrites another one
      fs.copyFileSync(filePath, backupPath, fs.constants.COPYFILE_EXCL);
      this.printWarning(`Backed up existing file to: ${path.relative(this.targetDir, backupPath)}`);
      return backupPath;
    }
    return null;
  }

  /** The sha256 `.claude/.autopm-manifest` records for `targetPath`, or undefined (#790). */
  recordedHash(targetPath) {
    if (!this._recorded) this._recorded = Installer.readManifest(this.targetDir);
    return this._recorded.get(path.relative(path.join(this.targetDir, '.claude'), targetPath).split(path.sep).join('/'));
  }

  /** True when `targetPath` holds neither the shipped text, nor the recorded one, nor one this run wrote (#1169). */
  isUserText(targetPath, sourcePath) {
    if (this._written?.has(targetPath)) return false;
    const hash = sha256(targetPath);
    return hash !== this.recordedHash(targetPath) && !(fs.existsSync(sourcePath) && hash === sha256(sourcePath));
  }

  /** Remember that this run wrote `targetPath`: the manifest records its text as installed. */
  markWritten(targetPath) {
    this._written = (this._written || new Set()).add(targetPath);
  }

  /** Write the shipped file; a text of the user that it replaces is backed up first (#1169). */
  writeShipped(sourcePath, targetPath) {
    if (fs.existsSync(targetPath) && this.isUserText(targetPath, sourcePath)) this.backupExisting(targetPath);
    fs.copyFileSync(sourcePath, targetPath);
    this.markWritten(targetPath);
  }

  /** True when `sourcePath` (under autopm/.claude) is a file a marketplace plugin provides (#911). */
  isPluginShipped(sourcePath) {
    if (!this._pluginShipped) this._pluginShipped = Installer.pluginShippedPaths(this.baseDir || BASE_DIR);
    const rel = path.relative(path.join(this.autopmDir, '.claude'), sourcePath).split(path.sep).join('/');
    return this._pluginShipped.has(rel);
  }

  copyDirectory(source, target) {
    // Create target directory if it doesn't exist
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }

    const entries = fs.readdirSync(source, { withFileTypes: true });

    for (const entry of entries) {
      const sourcePath = path.join(source, entry.name);
      const targetPath = path.join(target, entry.name);

      if (entry.isDirectory()) {
        this.copyDirectory(sourcePath, targetPath);
      } else if (this.isPluginShipped(sourcePath)) {
        // An enabled plugin provides it (#911)
        continue;
      } else {
        // Handle directory collision: target is a directory but source is a file
        if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
          this.printWarning(`Skipping ${entry.name}: target is a directory`);
          continue;
        }

        // Skip if file exists and not forcing
        if (fs.existsSync(targetPath) && !this.options.force) {
          this.printWarning(`Skipping existing file: ${entry.name}`);
          continue;
        }

        this.writeShipped(sourcePath, targetPath);
      }
    }
  }

  /**
   * Register the framework's enforcement hooks where Claude Code reads them (#859).
   */
  removePluginCopies() {
    const claude = path.join(this.targetDir, '.claude');
    if (!fs.existsSync(claude)) return;
    try {
      const { removed, kept } = Installer.removePluginCopies(this.targetDir, this.baseDir);
      if (removed.length) this.printSuccess(`Removed ${removed.length} flat copies now provided by plugins`);
      if (kept.length) {
        this.printWarning(`Kept ${kept.length} locally edited file(s) a plugin now provides (shipped version beside each as .autopm-new):`);
        for (const rel of kept) console.log(`  .claude/${rel}`);
      }
    } catch (error) {
      this.printWarning(`Could not remove plugin copies: ${error.message}`);
    }
  }

  installClaudeHooks() {
    this.printStep('Registering Claude Code hooks...');
    try {
      // The project-level opt-in hook (#859); plugin-core no longer copies it in (#911)
      if (this.currentConfig?.features?.enforce_agents === true) {
        const src = path.join(this.baseDir, 'packages', 'plugin-core', 'hooks', 'enforce-agents.cjs');
        const dst = path.join(this.targetDir, '.claude', 'hooks', 'enforce-agents.cjs');
        if (fs.existsSync(src)) {
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          this.writeShipped(src, dst);
        }
      }
      const registered = Installer.registerClaudeHooks(this.targetDir, this.currentConfig || {});
      this.printSuccess(`Registered ${registered.length} hook(s) in .claude/settings.json`);
    } catch (error) {
      this.printWarning(`Could not register hooks: ${error.message}`);
    }
  }

  /**
   * Record the sha256 of every framework file as shipped in `.claude/.autopm-manifest`
   * ("<sha256>  <path relative to .claude>", sha256sum format). `install/update.sh` reads it to
   * tell a file the user edited from one it may replace (#790). A file this run skipped keeps its old
   * record, or gets the shipped hash, so an edit is never recorded as shipped (#1169). Files the
   * framework does not ship are not recorded, so update leaves them alone.
   */
  writeFrameworkManifest() {
    const sourceRoot = path.join(this.autopmDir, '.claude');
    const targetRoot = path.join(this.targetDir, '.claude');
    if (!fs.existsSync(sourceRoot) || !fs.existsSync(targetRoot)) return;

    const lines = [];
    const walk = (rel) => {
      for (const entry of fs.readdirSync(path.join(sourceRoot, rel), { withFileTypes: true })) {
        const childRel = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(childRel);
        } else if (entry.isFile() && !this.isPluginShipped(path.join(sourceRoot, childRel))) {
          const target = path.join(targetRoot, childRel);
          if (fs.existsSync(target) && fs.statSync(target).isFile()) {
            const onDisk = sha256(target);
            const shipped = sha256(path.join(sourceRoot, childRel));
            const hash = this._written?.has(target) || onDisk === shipped
              ? onDisk
              : this.recordedHash(target) || shipped;
            lines.push(`${hash}  ${childRel}`);
          }
        }
      }
    };
    walk('');
    fs.writeFileSync(path.join(targetRoot, '.autopm-manifest'), lines.join('\n') + (lines.length ? '\n' : ''));
  }

  installFramework() {
    this.printStep('Installing ClaudeAutoPM framework files...');

    for (const item of this.installItems) {
      const sourcePath = path.join(this.autopmDir, item);
      const targetPath = path.join(this.targetDir, item);

      if (!fs.existsSync(sourcePath)) {
        this.printWarning(`Source not found: ${item}`);
        continue;
      }

      this.printStep(`Installing ${item}...`);

      const stats = fs.statSync(sourcePath);
      if (stats.isDirectory()) {
        this.copyDirectory(sourcePath, targetPath);
      } else {
        const targetDir = path.dirname(targetPath);
        if (!fs.existsSync(targetDir)) {
          fs.mkdirSync(targetDir, { recursive: true });
        }

        if (fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()) {
          this.printWarning(`Skipping ${item}: target is a directory`);
        } else if (fs.existsSync(targetPath) && !this.options.force) {
          this.printWarning(`File exists, skipping: ${item}`);
        } else {
          this.writeShipped(sourcePath, targetPath);
        }
      }

      this.printSuccess(`Installed ${item}`);
    }
  }

  installScripts() {
    this.printStep('Installing utility scripts...');

    const scriptsDir = path.join(this.targetDir, 'scripts');
    if (!fs.existsSync(scriptsDir)) {
      fs.mkdirSync(scriptsDir, { recursive: true });
    }

    // Install both .sh wrappers and .js implementations
    for (const script of Object.keys(SHIPPED_SCRIPTS)) {
      const sourcePath = path.join(this.autopmDir, 'scripts', script);
      const targetPath = path.join(scriptsDir, script);

      if (!fs.existsSync(sourcePath)) continue;

      // `scripts/` is the project's folder: only a text the framework shipped is replaced (#1169)
      const pending = `${targetPath}.autopm-new`;
      if (fs.existsSync(targetPath)) {
        if (fs.statSync(targetPath).isDirectory()) {
          this.printWarning(`Skipping scripts/${script}: target is a directory`);
          continue;
        }
        const hash = sha256(targetPath);
        if (hash !== sha256(sourcePath) && !SHIPPED_SCRIPTS[script].includes(hash)) {
          if (!this.options.force) {
            fs.copyFileSync(sourcePath, pending);
            this.printWarning(`Kept your scripts/${script}; the shipped version is scripts/${script}.autopm-new`);
            continue;
          }
          this.backupExisting(targetPath);
        }
      }

      fs.copyFileSync(sourcePath, targetPath);
      fs.rmSync(pending, { force: true });
      // Make .sh files executable
      if (script.endsWith('.sh')) {
        fs.chmodSync(targetPath, 0o755);
      }
      this.printSuccess(`Installed ${script}`);
    }

    // Install package.json if it doesn't exist
    const packageJsonPath = path.join(this.targetDir, 'package.json');
    const packageJsonTemplatePath = path.join(this.autopmDir, 'scripts', 'package.json.template');

    if (!fs.existsSync(packageJsonPath) && fs.existsSync(packageJsonTemplatePath)) {
      this.printStep('Creating package.json from template...');
      const templateContent = fs.readFileSync(packageJsonTemplatePath, 'utf-8');

      // Try to get project name from directory
      const projectName = path.basename(this.targetDir);

      // Parse template and add name field
      const packageJson = JSON.parse(templateContent);
      packageJson.name = projectName;
      packageJson.version = packageJson.version || '1.0.0';
      packageJson.description = packageJson.description || '';
      packageJson.main = packageJson.main || 'index.js';
      packageJson.license = packageJson.license || 'ISC';

      fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2), 'utf-8');
      this.printSuccess('Created package.json');
    } else if (fs.existsSync(packageJsonPath)) {
      this.printStep('package.json already exists, skipping');
    }
  }

  installDependencies() {
    const packageJsonPath = path.join(this.targetDir, 'package.json');

    if (!fs.existsSync(packageJsonPath)) {
      this.printStep('No package.json found, skipping dependency installation');
      return;
    }

    this.printStep('Installing npm dependencies...');

    try {
      // Check if package.json has dependencies
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
      if (!packageJson.dependencies || Object.keys(packageJson.dependencies).length === 0) {
        this.printStep('No dependencies to install');
        return;
      }

      // Run npm install
      execSync('npm install', {
        cwd: this.targetDir,
        encoding: 'utf-8',
        stdio: 'inherit'
      });

      this.printSuccess('Dependencies installed successfully');
    } catch (error) {
      this.printWarning(`Failed to install dependencies: ${error.message}`);
      this.printStep('You can manually run: npm install');
    }
  }

  checkToolAvailability() {
    const tools = {
      docker: false,
      kubectl: false
    };

    try {
      execSync('docker --version', { encoding: 'utf-8', stdio: 'pipe' });
      tools.docker = true;
    } catch {
      tools.docker = false;
    }

    try {
      execSync('kubectl version --client', { encoding: 'utf-8', stdio: 'pipe' });
      tools.kubectl = true;
    } catch {
      tools.kubectl = false;
    }

    return tools;
  }

  async selectScenario() {
    if (this.options.scenario) {
      const known = [...Object.keys(this.scenarioConfigs()), 'custom'];
      if (!known.includes(this.options.scenario)) {
        this.printError(`Unknown scenario: ${this.options.scenario} (known: ${known.join(', ')})`);
        process.exit(1);
      }
      return this.options.scenario;
    }

    // Check available tools
    const availableTools = this.checkToolAvailability();

    // Show tool availability status
    console.log(`
${this.colors.BOLD}Detected Tools:${this.colors.NC}`);
    console.log(`  • Docker:     ${availableTools.docker ? this.colors.GREEN + '✓ Available' : this.colors.RED + '✗ Not installed'}${this.colors.NC}`);
    console.log(`  • kubectl:    ${availableTools.kubectl ? this.colors.GREEN + '✓ Available' : this.colors.RED + '✗ Not installed'}${this.colors.NC}`);

    if (!availableTools.docker || !availableTools.kubectl) {
      console.log(`
${this.colors.YELLOW}Note:${this.colors.NC} Some installation options require additional tools.`);
      if (!availableTools.docker) {
        console.log(`  Install Docker: ${this.colors.CYAN}https://docs.docker.com/get-docker/${this.colors.NC}`);
      }
      if (!availableTools.kubectl) {
        console.log(`  Install kubectl: ${this.colors.CYAN}https://kubernetes.io/docs/tasks/tools/${this.colors.NC}`);
      }
    }

    console.log(`
${this.colors.BOLD}Select installation scenario:${this.colors.NC}
`);

    // Option 0: Lite PM (always available) - local only, no provider sync
    console.log(`${this.colors.CYAN}0. Lite${this.colors.NC} - Local PM only (no provider sync)
   • Core + PM essentials (~32 commands)
   • Lowest context footprint
   • Best for: Local-first PM, learning
   • No GitHub sync
   ${this.colors.DIM}• Plugins: core, pm (2 plugins)${this.colors.NC}
`);

    // Option 1: GitHub (always available)
    console.log(`${this.colors.GREEN}1. GitHub${this.colors.NC} - PM with GitHub integration
   • Core + languages + PM + GitHub sync (~50 commands)
   • Issues, PRs, and workflow sync
   • Best for: GitHub-based projects
   ${this.colors.DIM}• Plugins: core, languages, pm, pm-github (4 plugins)${this.colors.NC}
`);

    // Option 2: Docker-only (requires Docker)
    if (availableTools.docker) {
      console.log(`${this.colors.CYAN}2. Docker${this.colors.NC} - Containerized development (GitHub)
   • Adaptive execution (smart sequential/parallel choice)
   • Docker containers for development environment
   • GitHub integration included
   ${this.colors.DIM}• Plugins: core, languages, frameworks, testing, devops, pm, pm-github (7 plugins)${this.colors.NC}
`);
    } else {
      console.log(`${this.colors.DIM}2. Docker${this.colors.NC} ${this.colors.RED}(Docker not installed)${this.colors.NC}
`);
    }

    // Option 3: Full DevOps (requires Docker and kubectl)
    if (availableTools.docker && availableTools.kubectl) {
      console.log(`${this.colors.GREEN}3. Full DevOps${this.colors.NC} - Complete CI/CD pipeline ${this.colors.BOLD}(RECOMMENDED)${this.colors.NC}
   • Adaptive execution with Docker-first priority
   • Kubernetes + cloud deployment ready
   • GitHub integration included
   • Best for: Production applications, enterprise projects
   ${this.colors.DIM}• Plugins: core, languages, frameworks, testing, devops, cloud, databases, pm, pm-github, ai (10 plugins)${this.colors.NC}
`);
    } else if (availableTools.docker) {
      console.log(`${this.colors.DIM}3. Full DevOps${this.colors.NC} ${this.colors.RED}(kubectl not installed)${this.colors.NC}
`);
    } else {
      console.log(`${this.colors.DIM}3. Full DevOps${this.colors.NC} ${this.colors.RED}(Docker and kubectl not installed)${this.colors.NC}
`);
    }

    // Option 4: Performance (requires Docker and kubectl)
    if (availableTools.docker && availableTools.kubectl) {
      console.log(`${this.colors.YELLOW}4. Performance${this.colors.NC} - Maximum parallel execution
   • Hybrid strategy: up to 5 parallel agents
   • Advanced context isolation and security
   • GitHub integration included
   • Best for: Large projects, power users
   ${this.colors.DIM}• Plugins: ALL (12 plugins including data, ml)${this.colors.NC}
`);
    } else if (availableTools.docker) {
      console.log(`${this.colors.DIM}4. Performance${this.colors.NC} ${this.colors.RED}(kubectl not installed)${this.colors.NC}
`);
    } else {
      console.log(`${this.colors.DIM}4. Performance${this.colors.NC} ${this.colors.RED}(Docker and kubectl not installed)${this.colors.NC}
`);
    }

    // Option 5: Custom (always available)
    console.log(`${this.colors.CYAN}5. Custom${this.colors.NC} - Manual configuration
   • Configure execution strategy manually
   • Choose your own agents and workflows
   • Advanced users only
`);

    // Option 6: Obsidian (always available)
    console.log(`${this.colors.CYAN}6. Obsidian${this.colors.NC} - PM + Obsidian vault integration (rsync, Dataview, templates)
   • Core + PM + Obsidian vault sync
   • Unidirectional project → vault mirroring
   • Best for: Knowledge management, documentation-heavy projects
   • After install, run in Claude Code: ${this.colors.BOLD}/obsidian:setup --vault-path "<path>"${this.colors.NC}
   ${this.colors.DIM}• Plugins: core, pm, obsidian (3 plugins)${this.colors.NC}
`);

    if (process.env.AUTOPM_TEST_MODE === '1') {
      this.printMsg('CYAN', 'Auto-selecting option 0 (lite) for test mode');
      return 'lite';
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    // Determine default based on available tools
    const defaultChoice = availableTools.docker && availableTools.kubectl ? '3' : '1';

    return new Promise((resolve) => {
      let chosen = false;
      rl.on('close', () => {
        if (chosen) return;
        console.log('');
        this.printError('The input ended before a scenario was chosen; nothing was installed. Run: autopm install --scenario=<name>');
        process.exit(1);
      });

      const askQuestion = () => {
        rl.question(`${this.colors.CYAN}Enter your choice (0-6) [${defaultChoice}]: ${this.colors.NC}`, (answer) => {
          const choice = answer.trim() || defaultChoice;
          const scenarios = {
            '0': 'lite',
            '1': 'github',
            '2': 'docker',
            '3': 'full',
            '4': 'performance',
            '5': 'custom',
            '6': 'obsidian'
          };

          const selectedScenario = scenarios[choice];

          // Validate choice based on available tools
          // Option 2 (Docker-only) requires Docker
          if (choice === '2' && !availableTools.docker) {
            console.log(`${this.colors.RED}✗ Docker is required for this option. Please install Docker first or choose option 0-1.${this.colors.NC}`);
            askQuestion();
            return;
          }

          // Options 3 (Full) and 4 (Performance) require Docker
          if ((choice === '3' || choice === '4') && !availableTools.docker) {
            console.log(`${this.colors.RED}✗ Docker is required for this option. Please install Docker first or choose option 0-1.${this.colors.NC}`);
            askQuestion();
            return;
          }

          // Options 3 (Full) and 4 (Performance) require kubectl
          if ((choice === '3' || choice === '4') && availableTools.docker && !availableTools.kubectl) {
            console.log(`${this.colors.RED}✗ kubectl is required for this option. Please install kubectl first or choose option 2 (Docker-only).${this.colors.NC}`);
            askQuestion();
            return;
          }

          if (!selectedScenario) {
            console.log(`${this.colors.RED}✗ Invalid choice. Please select 0-6.${this.colors.NC}`);
            askQuestion();
            return;
          }

          chosen = true;
          rl.close();
          resolve(selectedScenario);
        });
      };

      askQuestion();
    });
  }

  generateConfig(scenario) {
    const configs = this.scenarioConfigs();
    return configs[scenario] || configs.full;
  }

  /** Every named scenario's config; `custom` (interactive only) falls back to `full`. */
  scenarioConfigs() {
    // Get version from package.json
    let version = 'unknown';
    try {
      const packageJson = JSON.parse(fs.readFileSync(path.join(this.baseDir, 'package.json'), 'utf-8'));
      version = packageJson.version;
    } catch (error) {
      // Fallback to unknown if package.json can't be read
    }

    return {
      lite: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'sequential',
        tools: {
          docker: { enabled: false },
          kubernetes: { enabled: false }
        },
        plugins: ['plugin-core', 'plugin-pm']
      },
      github: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'sequential',
        tools: {
          docker: { enabled: false },
          kubernetes: { enabled: false }
        },
        plugins: ['plugin-core', 'plugin-languages', 'plugin-pm', 'plugin-pm-github']
      },
      docker: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'adaptive',
        tools: {
          docker: { enabled: true, first: false },
          kubernetes: { enabled: false }
        },
        plugins: ['plugin-core', 'plugin-languages', 'plugin-frameworks', 'plugin-testing', 'plugin-devops', 'plugin-pm', 'plugin-pm-github']
      },
      full: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'adaptive',
        tools: {
          docker: { enabled: true, first: true },
          kubernetes: { enabled: true }
        },
        plugins: ['plugin-core', 'plugin-languages', 'plugin-frameworks', 'plugin-testing', 'plugin-devops', 'plugin-cloud', 'plugin-databases', 'plugin-pm', 'plugin-pm-github', 'plugin-ai']
      },
      performance: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'hybrid',
        parallel_limit: 5,
        tools: {
          docker: { enabled: true, first: false },
          kubernetes: { enabled: true }
        },
        plugins: ['plugin-core', 'plugin-languages', 'plugin-frameworks', 'plugin-testing', 'plugin-devops', 'plugin-cloud', 'plugin-databases', 'plugin-data', 'plugin-pm', 'plugin-pm-github', 'plugin-ai', 'plugin-ml']
      },
      obsidian: {
        version: version,
        installed: new Date().toISOString(),
        execution_strategy: 'sequential',
        tools: {
          docker: { enabled: false },
          kubernetes: { enabled: false }
        },
        plugins: ['plugin-core', 'plugin-pm', 'plugin-obsidian']
      }
    };
  }

  installConfig(scenario) {
    this.printStep(`Installing configuration for scenario: ${scenario}`);

    const configDir = path.join(this.targetDir, '.claude');
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }

    const configPath = path.join(configDir, 'config.json');
    const old = fs.existsSync(configPath) ? readJsonObject(configPath) : {};
    if (!old) this.printWarning('.claude/config.json is not readable JSON; its values were not taken over (they are in the backup)');

    // The scenario owns its own keys; every other key is the user's and stays (#1169)
    const userKeys = Object.entries(old || {}).filter(([key]) => !SCENARIO_KEYS.includes(key));
    const config = { ...this.generateConfig(scenario), ...Object.fromEntries(userKeys) };
    if (this.options.enforceAgents) config.features = { ...config.features, enforce_agents: true };

    // Store for use in CLAUDE.md generation
    this.currentScenario = scenario;
    this.currentConfig = config;

    if (fs.existsSync(configPath)) {
      this.backupExisting(configPath);
    }

    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    this.printSuccess('Configuration installed');
  }

  installClaudeMd() {
    this.printStep('Setting up CLAUDE.md...');

    const targetPath = path.join(this.targetDir, 'CLAUDE.md');

    try {
      // Generate CLAUDE.md from templates based on configuration
      const claudeContent = this.generateClaudeFromTemplates();

      if (fs.existsSync(targetPath)) {
        if (this.options.merge) {
          // Use merge script for intelligent merging
          const mergeScript = path.join(this.scriptDir, 'merge-claude.sh');
          if (fs.existsSync(mergeScript)) {
            // Create temporary file with new content
            const tempFile = path.join(this.targetDir, 'CLAUDE.md.new');
            fs.writeFileSync(tempFile, claudeContent);

            try {
              execSync(`bash "${mergeScript}" "${targetPath}" "${tempFile}"`, { stdio: 'inherit' });
              // Clean up temp file
              fs.unlinkSync(tempFile);
              this.printSuccess('CLAUDE.md merged successfully');
            } catch (error) {
              fs.unlinkSync(tempFile);
              this.printError('Failed to merge CLAUDE.md, using backup method');
              // Fallback: backup and replace
              this.backupExisting(targetPath);
              fs.writeFileSync(targetPath, claudeContent);
              this.printSuccess('CLAUDE.md replaced (original backed up)');
            }
          } else {
            // No merge script, append new content
            const existing = fs.readFileSync(targetPath, 'utf-8');
            fs.writeFileSync(targetPath, existing + '\n\n<!-- NEW CLAUDE.md CONTENT -->\n\n' + claudeContent);
            this.printSuccess('CLAUDE.md content appended');
          }
        } else {
          this.backupExisting(targetPath);
          fs.writeFileSync(targetPath, claudeContent);
          this.printSuccess('CLAUDE.md updated from templates');
        }
      } else {
        fs.writeFileSync(targetPath, claudeContent);
        this.printSuccess('CLAUDE.md created from templates');
      }
    } catch (error) {
      this.printError(`Failed to generate CLAUDE.md: ${error.message}`);

      // Fallback to basic template
      const basicTemplate = `# ClaudeAutoPM Configuration

This project is configured with ClaudeAutoPM for autonomous project management.

## Configuration
- Execution Strategy: ${this.currentScenario || 'adaptive'}
- Docker Support: ${this.currentConfig?.tools?.docker?.enabled ? 'Enabled' : 'Disabled'}

## Available Commands
- \`/pm:validate\` - Validate project configuration
- \`/pm:status\` - Check project status
- \`/pm:help\` - Show available PM commands

## Documentation
See: https://github.com/lagowski/ClaudeAutoPM
`;

      if (!fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, basicTemplate);
        this.printSuccess('CLAUDE.md created with fallback template');
      }
    }
  }

  generateClaudeFromTemplates() {
    const templatesDir = path.join(this.autopmDir, '.claude', 'templates', 'claude-templates');
    const basePath = path.join(templatesDir, 'base.md');
    const addonsDir = path.join(templatesDir, 'addons');

    if (!fs.existsSync(basePath)) {
      throw new Error('Base template not found');
    }

    // Start with base template
    let content = fs.readFileSync(basePath, 'utf-8');

    // Determine which addons to include based on configuration
    const addons = this.getRequiredAddons();

    // Replace placeholder sections with addon content
    for (const addon of addons) {
      const addonPath = path.join(addonsDir, `${addon}.md`);
      if (fs.existsSync(addonPath)) {
        const addonContent = fs.readFileSync(addonPath, 'utf-8');
        content = this.mergeAddonContent(content, addon, addonContent);
      }
    }

    // Process variable substitutions
    content = this.processTemplateVariables(content);

    return content;
  }

  /**
   * Resolve the CI/CD provider from config.
   *
   * Historically this read `cicd.provider` only — a key nothing in the repo
   * ever writes, which made the github/gitlab branches unreachable and
   * silently stamped every scaffolded repo with a "no CI/CD" CLAUDE.md. We now
   * check the keys that are actually populated, most explicit first.
   *
   * @returns {'github'|'gitlab'|null} null when nothing indicates a provider
   */
  resolveCicdProvider(config) {
    if (!config) return null;

    const normalize = (value) => {
      if (typeof value !== 'string') return null;
      const v = value.trim().toLowerCase();
      if (v === 'none' || v === 'no' || v === 'false') return null;
      if (v.startsWith('github')) return 'github';
      if (v.startsWith('gitlab')) return 'gitlab';
      return null;
    };

    // 1. Explicit declaration wins.
    if (typeof config.cicd?.provider === 'string') {
      return normalize(config.cicd.provider);
    }

    // 2. The key the rest of the CLI reads/writes (bin/commands/config.js).
    if (typeof config.features?.cicd === 'string') {
      return normalize(config.features.cicd);
    }

    // 3. Infer from the GitHub Actions signals the config templates do set.
    //    Unlike `kubernetes`, the github_actions block carries no `enabled`
    //    key, so only a truthy toggle counts as evidence — an all-false block
    //    means "no GHA features on", not "GitHub Actions is the provider".
    if (config.features?.github_actions_k8s === true) return 'github';
    if (config.github_actions && typeof config.github_actions === 'object') {
      if (Object.values(config.github_actions).some(Boolean)) return 'github';
    }

    return null;
  }

  getRequiredAddons() {
    const addons = [];

    // ALWAYS include task-workflow (standard workflow for all projects)
    addons.push('task-workflow');

    // Based on scenario/configuration, determine required addons
    if (this.currentConfig) {
      if (this.currentConfig.tools?.docker?.enabled) {
        addons.push('docker-agents', 'docker-workflow');
      }

      if (this.currentConfig.execution_strategy === 'sequential' || this.currentConfig.execution?.strategy === 'minimal') {
        addons.push('minimal-agents', 'minimal-workflow');
      } else {
        addons.push('devops-agents', 'devops-workflow');
      }

      const cicdAddon = {
        github: 'github-actions',
        gitlab: 'gitlab-ci'
      }[this.resolveCicdProvider(this.currentConfig)];

      // An unresolved provider adds nothing: the scaffold must not assert a
      // CI/CD arrangement it has no evidence for. `no-cicd` is opt-in only.
      if (cicdAddon) {
        addons.push(cicdAddon);
      } else if (this.currentConfig.cicd?.emitPlaceholder) {
        addons.push('no-cicd');
      }

      if (this.currentConfig.git?.safety) {
        addons.push('git-safety');
      }
    } else {
      // Default addons for fallback
      addons.push('devops-agents', 'devops-workflow', 'github-actions');
    }

    return addons;
  }

  mergeAddonContent(baseContent, addonName, addonContent) {
    // Define section mapping for different addons
    const sectionMap = {
      'docker-agents': 'AGENT_SELECTION_SECTION',
      'devops-agents': 'AGENT_SELECTION_SECTION',
      'minimal-agents': 'AGENT_SELECTION_SECTION',
      'task-workflow': 'WORKFLOW_SECTION',
      'docker-workflow': 'WORKFLOW_SECTION',
      'devops-workflow': 'WORKFLOW_SECTION',
      'minimal-workflow': 'WORKFLOW_SECTION',
      'github-actions': 'CICD_SECTION',
      'gitlab-ci': 'CICD_SECTION',
      'no-cicd': 'CICD_SECTION',
      'git-safety': 'WORKFLOW_SECTION'
    };

    const placeholder = sectionMap[addonName];
    if (placeholder && baseContent.includes(`<!-- ${placeholder} -->`)) {
      return baseContent.replace(`<!-- ${placeholder} -->`, addonContent);
    }

    // If no placeholder found, append to end
    return baseContent + '\n\n' + addonContent;
  }

  processTemplateVariables(content) {
    // Replace template variables with actual values
    const variables = {
      PROJECT_NAME: path.basename(this.targetDir),
      EXECUTION_STRATEGY: this.currentScenario || 'adaptive',
      DOCKER_ENABLED: this.currentConfig?.tools?.docker?.enabled ? 'true' : 'false',
      PROVIDER: this.currentConfig?.provider || 'local',
      DATE: new Date().toISOString().split('T')[0]
    };

    let processedContent = content;

    for (const [key, value] of Object.entries(variables)) {
      const regex = new RegExp(`{{${key}}}`, 'g');
      processedContent = processedContent.replace(regex, value);
    }

    // Generate the agent list (Claude Code @path imports) from installed plugins
    const agentIncludes = this.generateAgentIncludes();
    processedContent = processedContent.replace(
      /<!-- AGENTS_START -->\s*<!-- AGENTS_END -->/,
      `<!-- AGENTS_START -->\n${agentIncludes}\n<!-- AGENTS_END -->`
    );

    return processedContent;
  }

  generateAgentIncludes() {
    if (!this.currentConfig?.installedPlugins) {
      return '';
    }

    const packagesDir = path.join(this.baseDir, 'packages');
    const agentsByCategory = {};

    // Collect all agents from installed plugins
    for (const plugin of this.currentConfig.installedPlugins) {
      const pluginPath = path.join(packagesDir, plugin.name);
      if (!PluginManager.manifestPath(pluginPath)) {
        continue;
      }

      try {
        const metadata = PluginManager.readManifest(pluginPath);

        if (metadata.agents && metadata.agents.length > 0) {
          for (const agent of metadata.agents) {
            const category = agent.category || 'other';

            if (!agentsByCategory[category]) {
              agentsByCategory[category] = [];
            }

            const filename = path.basename(agent.file);
            const installedPath = `.claude/agents/${category}/${filename}`;

            agentsByCategory[category].push({
              name: agent.name,
              path: installedPath,
              description: agent.description
            });
          }
        }
      } catch (error) {
        this.printWarning(`Failed to read plugin metadata for ${plugin.name}: ${error.message}`);
      }
    }

    // Claude Code imports with `@path` (#790). Only an agent the framework ships
    // under .claude/ is installed; plugin agents come from the marketplace
    // plugin (#911), so they are named, not imported (an import would dangle).
    const frameworkDir = this.autopmDir || path.join(this.baseDir, 'autopm');
    const line = agent => (fs.existsSync(path.join(frameworkDir, agent.path))
      ? `- @${agent.path}`
      : `- ${agent.name}`);
    const lines = [];
    const categoryOrder = ['core', 'languages', 'frameworks', 'testing', 'devops', 'cloud', 'databases', 'data', 'ai', 'ml'];

    for (const category of categoryOrder) {
      if (agentsByCategory[category]) {
        for (const agent of agentsByCategory[category]) {
          lines.push(line(agent));
        }
      }
    }

    for (const category of Object.keys(agentsByCategory)) {
      if (!categoryOrder.includes(category)) {
        for (const agent of agentsByCategory[category]) {
          lines.push(line(agent));
        }
      }
    }

    return lines.join('\n');
  }

  /**
   * Generate XML entries for plugin agents to inject into agent-registry.xml
   */
  generatePluginAgentXml(installedPlugins) {
    const packagesDir = path.join(this.baseDir, 'packages');
    const agentsByCategory = {};
    const categoryOrder = ['languages', 'frameworks', 'testing', 'integration', 'devops', 'cloud', 'databases', 'data', 'ai', 'ml'];

    for (const pluginName of installedPlugins) {
      const pluginDir = path.join(packagesDir, pluginName);
      if (!PluginManager.manifestPath(pluginDir)) continue;

      try {
        const metadata = PluginManager.readManifest(pluginDir);
        if (!metadata.agents) continue;

        for (const agent of metadata.agents) {
          if (agent.category === 'core') continue; // core agents are static in XML
          const category = agent.category || 'other';
          if (!agentsByCategory[category]) agentsByCategory[category] = [];

          const filename = path.basename(agent.file);
          agentsByCategory[category].push({
            name: agent.name,
            path: `agents/${category}/${filename}`,
            description: agent.description || agent.name
          });
        }
      } catch (error) {
        this.printWarning(`Failed to read plugin agents for ${pluginName}: ${error.message}`);
      }
    }

    const lines = [];
    const allCategories = [...categoryOrder, ...Object.keys(agentsByCategory).filter(c => !categoryOrder.includes(c))];

    for (const category of allCategories) {
      if (!agentsByCategory[category] || agentsByCategory[category].length === 0) continue;
      lines.push(`  <agents category="${category}">`);
      for (const agent of agentsByCategory[category]) {
        const escaped = agent.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        lines.push(`    <agent name="${agent.name}" path="${agent.path}">${escaped}</agent>`);
      }
      lines.push(`  </agents>`);
    }

    return lines.join('\n');
  }

  /**
   * Update agent-registry.xml with plugin agent entries
   */
  updateAgentRegistry(installedPlugins) {
    const registryPath = path.join(this.targetDir, '.claude', 'agents', 'agent-registry.xml');
    if (!fs.existsSync(registryPath)) {
      this.printWarning('agent-registry.xml not found, skipping plugin agent injection');
      return;
    }

    // The injection below is not a user edit: an unedited registry is recorded with it (#1169)
    const edited = this.isUserText(registryPath, path.join(this.autopmDir, '.claude', 'agents', 'agent-registry.xml'));

    const pluginXml = this.generatePluginAgentXml(installedPlugins);
    let content = fs.readFileSync(registryPath, 'utf8');

    const startMarker = '<!-- PLUGIN_AGENTS_START -->';
    const endMarker = '<!-- PLUGIN_AGENTS_END -->';

    const startIdx = content.indexOf(startMarker);
    const endIdx = content.indexOf(endMarker);

    if (startIdx === -1 || endIdx === -1) {
      this.printWarning('Plugin agent markers not found in agent-registry.xml');
      return;
    }

    const before = content.substring(0, startIdx + startMarker.length);
    const after = content.substring(endIdx);

    content = pluginXml ? `${before}\n${pluginXml}\n  ${after}` : `${before}\n  ${after}`;
    fs.writeFileSync(registryPath, content, 'utf8');
    if (!edited) this.markWritten(registryPath);

    const agentCount = (pluginXml.match(/<agent /g) || []).length;
    if (agentCount > 0) {
      this.printSuccess(`Injected ${agentCount} plugin agents into agent-registry.xml`);
    }
  }

  /**
   * Basenames of the rules the given plugins currently ship.
   */
  collectPluginRuleNames(packagesDir, pluginNames) {
    const names = new Set();

    for (const pluginName of pluginNames) {
      const pluginDir = path.join(packagesDir, pluginName);
      if (!PluginManager.manifestPath(pluginDir)) continue;

      try {
        const metadata = PluginManager.readManifest(pluginDir);
        for (const rule of metadata.rules || []) {
          if (rule.file) names.add(path.basename(rule.file));
        }
      } catch {
        // A malformed plugin.json is reported by the install loop below; here
        // we just decline to treat its rules as removable.
      }
    }

    return [...names];
  }

  /**
   * Remove the rules the framework no longer ships.
   *
   * Only a rule the manifest records, still with its recorded text, is ours to
   * delete. Every other file in `.claude/rules/` is the user's and stays (#1169).
   */
  cleanPluginRules(pluginRuleNames = []) {
    const rulesDir = path.join(this.targetDir, '.claude', 'rules');
    if (!fs.existsSync(rulesDir)) return;

    const frameworkRulesDir = path.join(this.autopmDir, '.claude', 'rules');
    const frameworkRules = fs.existsSync(frameworkRulesDir)
      ? new Set(fs.readdirSync(frameworkRulesDir))
      : new Set();
    const currentPluginRules = new Set(pluginRuleNames);

    const stale = fs.readdirSync(rulesDir).filter(file =>
      !frameworkRules.has(file) &&
      !currentPluginRules.has(file) &&
      fs.statSync(path.join(rulesDir, file)).isFile() &&
      this.recordedHash(path.join(rulesDir, file)) === sha256(path.join(rulesDir, file))
    );

    if (stale.length === 0) return;

    this.printStep(`Removing ${stale.length} stale plugin rule(s)...`);
    for (const file of stale) {
      fs.unlinkSync(path.join(rulesDir, file));
    }
  }

  async installPlugins() {
    if (!this.currentConfig || !this.currentConfig.plugins) {
      this.printStep('No plugins configured for this scenario');
      return;
    }

    const pluginsToInstall = this.currentConfig.plugins;

    console.log('');
    this.printStep('Installing plugins for selected scenario...');
    console.log('');
    this.printMsg('CYAN', `📦 Plugins to install (${pluginsToInstall.length}):`);

    for (const plugin of pluginsToInstall) {
      console.log(`  • ${plugin}`);
    }
    console.log('');

    const packagesDir = path.join(this.baseDir, 'packages');
    const installedPlugins = [];
    const failedPlugins = [];

    // Drop plugin rules that are no longer shipped, keeping the framework
    // rules installFramework() just laid down (base.md and the quick-ref docs
    // point at those; wiping them left the pointers dangling).
    this.cleanPluginRules(this.collectPluginRuleNames(packagesDir, pluginsToInstall));

    // Install each plugin directly
    for (const pluginName of pluginsToInstall) {
      try {
        this.printStep(`Installing ${pluginName}...`);

        const pluginPath = path.join(packagesDir, pluginName);
        if (!PluginManager.manifestPath(pluginPath)) {
          throw new Error(`Plugin metadata not found: ${path.join(pluginPath, '.claude-plugin', 'plugin.json')}`);
        }

        const metadata = PluginManager.readManifest(pluginPath);
        // Agents, commands, skills, hooks and scripts come from the plugin itself once it is
        // enabled from the marketplace (#911); only the zero-tolerance rules still install,
        // because a plugin can't put a rule in context on every turn.
        let rulesInstalled = 0;
        if (metadata.rules && metadata.rules.length > 0) {
          const targetDir = path.join(this.targetDir, '.claude', 'rules');
          fs.mkdirSync(targetDir, { recursive: true });

          for (const rule of metadata.rules) {
            const sourcePath = path.join(pluginPath, rule.file);
            const targetPath = path.join(targetDir, path.basename(rule.file));

            if (fs.existsSync(sourcePath) && (!fs.existsSync(targetPath) || this.options.force)) {
              this.writeShipped(sourcePath, targetPath);
              rulesInstalled++;
            }
          }
        }

        const displayName = metadata.displayName || metadata.name || pluginName;

        installedPlugins.push({
          name: pluginName,
          displayName: displayName,
          rules: rulesInstalled
        });

        this.printSuccess(`${displayName} ready${rulesInstalled > 0 ? ` (${rulesInstalled} rules)` : ''}`);
      } catch (error) {
        failedPlugins.push({ name: pluginName, error: error.message });
        this.printWarning(`Failed to install ${pluginName}: ${error.message}`);
      }
    }

    // Update agent-registry.xml with plugin agents
    const pluginNames = installedPlugins.map(p => p.name);
    this.updateAgentRegistry(pluginNames);

    // Enable the plugins from the marketplace instead of copying them (#911)
    try {
      const enabled = Installer.registerPlugins(this.targetDir, pluginNames, this.baseDir);
      this.printSuccess(`Enabled ${enabled.length} plugin(s) from marketplace ${MARKETPLACE} in .claude/settings.json`);
      this.printMsg('CYAN', 'If Claude Code does not offer them when you trust the folder, run:');
      console.log(`  /plugin marketplace add ${MARKETPLACE_REPO}`);
      for (const name of enabled) console.log(`  /plugin install ${name}@${MARKETPLACE}`);
    } catch (error) {
      this.printWarning(`Could not enable plugins in .claude/settings.json: ${error.message}`);
    }

    // Store installation results in config
    this.currentConfig.installedPlugins = installedPlugins;
    this.currentConfig.failedPlugins = failedPlugins;

    // Update config file with installation results
    const configPath = path.join(this.targetDir, '.claude', 'config.json');
    if (fs.existsSync(configPath)) {
      fs.writeFileSync(configPath, JSON.stringify(this.currentConfig, null, 2));
    }

    console.log('');
    if (installedPlugins.length > 0) {
      this.printMsg('GREEN', `✓ Successfully installed ${installedPlugins.length} plugin(s)`);
    }
    if (failedPlugins.length > 0) {
      this.printMsg('YELLOW', `⚠ Failed to install ${failedPlugins.length} plugin(s)`);
      this.printMsg('CYAN', `💡 Tip: Install missing plugins in Claude Code with: /plugin install <name>@${MARKETPLACE}`);
    }
    console.log('');
  }

  /** Add the missing servers to `.mcp.json`; servers and settings that are there stay as they are (#1169). */
  installMcpJson(servers) {
    const mcpJsonPath = path.join(this.targetDir, '.mcp.json');
    const exists = fs.existsSync(mcpJsonPath);
    const current = exists ? readJsonObject(mcpJsonPath) : {};
    const present = current?.mcpServers ?? {};
    if (!current || !isPlainObject(present)) {
      this.printWarning('.mcp.json is not readable as an MCP config; it was not changed');
      return;
    }

    const missing = Object.entries(servers).filter(([name]) => !Object.hasOwn(present, name));
    if (missing.length === 0) {
      this.printSuccess('.mcp.json already has every server');
      return;
    }
    current.mcpServers = { ...present, ...Object.fromEntries(missing) };
    fs.writeFileSync(mcpJsonPath, JSON.stringify(current, null, 2));
    this.printSuccess(exists
      ? `.mcp.json: added ${missing.map(([name]) => name).join(', ')}`
      : '.mcp.json created for Claude Code');
  }

  setupMCPIntegration() {
    const mcpServersPath = path.join(this.targetDir, '.claude', 'mcp-servers.json');
    const configPath = path.join(this.targetDir, '.claude', 'config.json');

    // Check if MCP servers configuration exists
    if (!fs.existsSync(mcpServersPath)) {
      return; // No MCP configuration, skip
    }

    try {
      // Read config to check for active servers
      let hasActiveServers = false;
      if (fs.existsSync(configPath)) {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        hasActiveServers = config.mcp?.activeServers?.length > 0;
      }

      // Read mcp-servers.json to check for any configured servers
      const mcpConfig = JSON.parse(fs.readFileSync(mcpServersPath, 'utf8'));
      const hasServers = Object.keys(mcpConfig.mcpServers || {}).length > 0;

      if (hasServers) {
        this.printStep('Setting up Claude Code MCP integration...');

        this.installMcpJson(mcpConfig.mcpServers);

        if (!hasActiveServers) {
          // Scan for available server definitions
          const mcpDir = path.join(this.targetDir, '.claude', 'mcp');
          const availableServers = [];
          if (fs.existsSync(mcpDir)) {
            const files = fs.readdirSync(mcpDir).filter(f => f.endsWith('.md') && f !== 'MCP-REGISTRY.md');
            for (const file of files) {
              try {
                const content = fs.readFileSync(path.join(mcpDir, file), 'utf8');
                const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
                if (fmMatch && fmMatch[1].includes('command:')) {
                  availableServers.push(path.basename(file, '.md'));
                }
              } catch (e) {
                // skip unreadable files
              }
            }
          }
          if (availableServers.length > 0) {
            console.log(`  📡 MCP Servers available: ${availableServers.join(', ')}`);
            console.log('     See the servers in Claude Code: /mcp');
            console.log('     Add one in the terminal: claude mcp add <name> -- <command>');
          } else {
            this.printMsg('CYAN', '💡 Tip: In Claude Code, /mcp shows the servers');
          }
        }
      }
    } catch (error) {
      this.printWarning(`Could not setup MCP integration: ${error.message}`);
    }
  }

  async setupGitHooks() {
    const gitDir = path.join(this.targetDir, '.git');
    if (!fs.existsSync(gitDir)) {
      this.printWarning('Not a git repository, skipping hooks setup');
      return;
    }

    this.printStep('Setting up git hooks...');

    // The package's own copy: the one in the project may be the user's (#1169)
    const setupScript = path.join(this.autopmDir, 'scripts', 'setup-hooks.sh');
    if (fs.existsSync(setupScript)) {
      try {
        execSync(`bash "${setupScript}"`, {
          stdio: 'inherit',
          cwd: this.targetDir
        });
        this.printSuccess('Git hooks configured');
      } catch (error) {
        this.printError('Failed to setup git hooks');
      }
    }
  }

  async runPostInstallCheck() {
    const PostInstallChecker = require('./post-install-check.js');
    const checker = new PostInstallChecker();

    try {
      await checker.runAllChecks();
    } catch (error) {
      this.printWarning(`Configuration check failed: ${error.message}`);
      console.log('You can run the check later with: autopm config validate\n');
    }
  }

  async run() {
    // Handle help and version
    if (this.options.help) {
      this.showHelp();
      process.exit(0);
    }

    if (this.options.version) {
      this.showVersion();
      process.exit(0);
    }

    // Print banner
    this.printBanner();

    // Check environment if requested
    if (this.options.checkEnv) {
      const envOk = this.checkEnvironment();
      process.exit(envOk ? 0 : 1);
    }

    // Validate target directory
    if (!this.validateTargetDir()) {
      process.exit(1);
    }

    this.printStep(`Installing to: ${this.targetDir}`);

    // Select scenario
    const scenario = await this.selectScenario();

    // Drop flat copies of plugin files an older install left behind (#911)
    this.removePluginCopies();

    // Install framework files
    this.installFramework();

    // Install scripts
    this.installScripts();

    // Install configuration
    this.installConfig(scenario);

    // Install plugins based on scenario
    await this.installPlugins();

    // Register enforcement hooks in .claude/settings.json (#859)
    this.installClaudeHooks();

    // Install CLAUDE.md
    this.installClaudeMd();

    // Record install-time hashes so `autopm update` keeps local edits (#790)
    this.writeFrameworkManifest();

    // Setup MCP integration for Claude Code
    this.setupMCPIntegration();

    // Setup git hooks if requested
    if (this.options.setupHooks) {
      await this.setupGitHooks();
    }

    // Install npm dependencies
    this.installDependencies();

    // Final success message
    console.log('');
    this.printMsg('GREEN', '╔══════════════════════════════════════════╗');
    this.printMsg('GREEN', '║     Installation complete! 🎉            ║');
    this.printMsg('GREEN', '╚══════════════════════════════════════════╝');
    console.log('');

    // Scenario-specific next steps
    this.printScenarioNextSteps();

    // Run post-installation configuration check
    await this.runPostInstallCheck();

    process.exit(0);
  }
}

/**
 * Measure the context Claude Code loads into every session of an installed
 * project: CLAUDE.md plus every `.claude/rules/**\/*.md` whose frontmatter has
 * no `paths:` key (#791). Tokens are estimated as ceil(chars / 4).
 * @param {string} targetDir - installed project root
 * @returns {{tokens: number, files: Array<{file: string, tokens: number}>}}
 */
Installer.measureAlwaysLoaded = function measureAlwaysLoaded(targetDir) {
  const estimate = text => Math.ceil(text.length / 4);
  const isPathScoped = text => {
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    return Boolean(fm && /^paths\s*:/m.test(fm[1]));
  };
  const files = [];
  const add = (abs, text) => files.push({
    file: path.relative(targetDir, abs).split(path.sep).join('/'),
    tokens: estimate(text)
  });

  const claudeMd = path.join(targetDir, 'CLAUDE.md');
  if (fs.existsSync(claudeMd)) add(claudeMd, fs.readFileSync(claudeMd, 'utf-8'));

  const walk = dir => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith('.md')) {
        const text = fs.readFileSync(abs, 'utf-8');
        if (!isPathScoped(text)) add(abs, text);
      }
    }
  };
  walk(path.join(targetDir, '.claude', 'rules'));

  return { tokens: files.reduce((sum, f) => sum + f.tokens, 0), files };
};

// Hook scripts the framework owns in `.claude/hooks/`. An entry in settings.json whose command runs
// one of these is ours: re-install replaces it, so re-runs never duplicate it. Retired names are
// listed so their stale entries get removed. Everything else in settings.json is the user's (#859).
const FRAMEWORK_HOOK_SCRIPTS = [
  'enforce-agents.cjs', 'docker-first-enforcement.sh',
  // retired in #859
  'pre-action-agent-reminder.js', 'context7-enforcement.js', 'pre-agent-context7.js',
  'pre-command-context7.js', 'pre-commit-clear-reminder.sh', 'test-hook.sh',
  'unified-context7-enforcement.sh', 'strict-enforce-agents.sh', 'enforce-agents.sh', 'enforce-agents.js'
];

/**
 * Merge the framework's PreToolUse hooks into `<targetDir>/.claude/settings.json`, keeping every
 * user entry and setting. A hook is registered only if its script exists in `.claude/hooks/`.
 * `enforce-agents.cjs` is opt-in: only when `config.features.enforce_agents === true` (`--enforce-agents`).
 * Docker scenarios also get `pre-push-docker-tests.sh` as the git pre-push hook unless one exists.
 * Returns the registered script names. Used by install and by `install/update.sh`.
 */
Installer.registerClaudeHooks = function registerClaudeHooks(targetDir, config = {}) {
  const hooksDir = path.join(targetDir, '.claude', 'hooks');
  const dockerEnabled = config.tools?.docker?.enabled === true;
  const wanted = [
    config.features?.enforce_agents === true && { script: 'enforce-agents.cjs', matcher: 'Bash|Read', runner: 'node' },
    dockerEnabled && { script: 'docker-first-enforcement.sh', matcher: 'Bash', runner: 'bash' }
  ].filter(h => h && fs.existsSync(path.join(hooksDir, h.script)));

  const settingsPath = path.join(targetDir, '.claude', 'settings.json');
  let settings = {};
  if (fs.existsSync(settingsPath)) {
    // Invalid JSON throws: never overwrite a settings file we cannot read
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
  }

  const isOurs = handler => FRAMEWORK_HOOK_SCRIPTS.some(name =>
    typeof handler?.command === 'string' && handler.command.includes(`.claude/hooks/${name}`));
  const hooks = settings.hooks && typeof settings.hooks === 'object' ? settings.hooks : {};
  for (const event of Object.keys(hooks)) {
    if (!Array.isArray(hooks[event])) continue;
    hooks[event] = hooks[event]
      .map(entry => (Array.isArray(entry?.hooks)
        ? { ...entry, hooks: entry.hooks.filter(h => !isOurs(h)) }
        : entry))
      .filter(entry => !Array.isArray(entry?.hooks) || entry.hooks.length > 0);
    if (hooks[event].length === 0) delete hooks[event];
  }

  if (wanted.length > 0) {
    hooks.PreToolUse = (hooks.PreToolUse || []).concat(wanted.map(h => ({
      matcher: h.matcher,
      hooks: [{ type: 'command', command: `${h.runner} "$CLAUDE_PROJECT_DIR/.claude/hooks/${h.script}"` }]
    })));
  }
  if (Object.keys(hooks).length > 0) settings.hooks = hooks;
  else delete settings.hooks;

  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');

  // Git pre-push hook: run the Docker test suite before a push (docker scenarios only)
  const prePush = path.join(hooksDir, 'pre-push-docker-tests.sh');
  const gitHooks = path.join(targetDir, '.git', 'hooks');
  const gitPrePush = path.join(gitHooks, 'pre-push');
  if (dockerEnabled && fs.existsSync(prePush) && fs.existsSync(gitHooks) && !fs.existsSync(gitPrePush)) {
    fs.writeFileSync(gitPrePush,
      '#!/bin/sh\n# Installed by ClaudeAutoPM (#859)\nexec bash "$(git rev-parse --show-toplevel)/.claude/hooks/pre-push-docker-tests.sh" "$@"\n');
    fs.chmodSync(gitPrePush, 0o755);
  }

  return wanted.map(h => h.script);
};

const MARKETPLACE = 'claudeautopm';
const MARKETPLACE_REPO = 'lagowski/ClaudeAutoPM';
const BASE_DIR = path.dirname(__dirname);
const sha256 = file => require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The JSON object in `file`, or null when the file does not hold one. */
function readJsonObject(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isPlainObject(value) ? value : null;
  } catch {
    return null;
  }
}

/** The keys of `.claude/config.json` an install sets; the others are the user's (#1169). */
const SCENARIO_KEYS = ['version', 'installed', 'execution_strategy', 'parallel_limit', 'tools', 'plugins',
  'installedPlugins', 'failedPlugins'];

/**
 * The files installed into the project's `scripts/`, each with the sha256 of every text the framework
 * ever shipped, newest last. A file with another text is the user's (#1169). Append the new hash when
 * you change a script in `autopm/scripts/`.
 */
const SHIPPED_SCRIPTS = {
  'safe-commit.sh': [
    '0ed0c125a17cff2d63765e54a71d1f9b70e1fb135510f34ef2673da97a909025',
    '538693cb17a54fe308cf3eea4c278c916225c9de5862126ce73cd62b1a4947d4',
    '3e4108d3ad8c98d21ac40192ec5b905da522206269d1f8c96c46c116d472ae00'
  ],
  'safe-commit.js': [
    '9181d1d440a82a6eac1c1b2e6fa37cb5436fdb2b4087e9d2741a5f9622cdedd5',
    'c48863090b97e994da60932efc61591909254a35f52ac0ba4a331a38a1e2e79f',
    'fb5124ec445211787062eb95354c004bdfa7b375465dd4efa52c6db0f574b835'
  ],
  'setup-hooks.sh': [
    '2c8356480ab0eda3a92f8ab2bfdf5e2f5fbc7dbd01cd79e6f00f72d462e28340',
    'f0d1ef3fbef47aa3c00e189d4d53088deabcfbcd2623e62b0378f4debc352ee4'
  ],
  'setup-hooks.js': [
    '0939faa37311bead9eb802f3e5a085b79dff3486e631feb35243182ea67d96b7',
    '69e8bec39859e67765c8ffa6e06ba5526eb00e2e98ea483cdb77f163cebee023',
    '49aacff29768eaaa04d367e3df1c402ff579b1b9a526dc1b84cc601f9127bbc8'
  ],
  'epic-status.sh': [
    '24456ba619925cc6a3388c1e7948b147924be873cad7e4db4be987e496a0d36d',
    'f93f5a714c65fd56091440e54729e0e638b8d6b781a6fcbce25d26beeeb2b0f0'
  ]
};
Installer.SHIPPED_SCRIPTS = SHIPPED_SCRIPTS;

/** `<targetDir>/.claude/.autopm-manifest` as a Map: path relative to `.claude` -> recorded sha256 (#790). */
Installer.readManifest = function readManifest(targetDir) {
  const manifest = new Map();
  const manifestPath = path.join(targetDir, '.claude', '.autopm-manifest');
  if (!fs.existsSync(manifestPath)) return manifest;
  for (const line of fs.readFileSync(manifestPath, 'utf8').split('\n')) {
    const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (m) manifest.set(m[2], m[1]);
  }
  return manifest;
};

/** Package dir (`plugin-pm-github`) -> marketplace plugin name (`github`), from each plugin.json. */
Installer.marketplacePluginNames = function marketplacePluginNames(baseDir = BASE_DIR) {
  const names = new Map();
  const packagesDir = path.join(baseDir, 'packages');
  if (!fs.existsSync(packagesDir)) return names;
  for (const dir of fs.readdirSync(packagesDir)) {
    const manifest = path.join(packagesDir, dir, '.claude-plugin', 'plugin.json');
    try {
      const { name } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      if (name) names.set(dir, name);
    } catch { /* not a plugin */ }
  }
  return names;
};

/**
 * Add marketplace `claudeautopm` and enable the given plugin packages in
 * `<targetDir>/.claude/settings.json`, keeping every other setting. Returns the enabled names (#911).
 */
Installer.registerPlugins = function registerPlugins(targetDir, pluginDirs = [], baseDir = BASE_DIR) {
  const names = Installer.marketplacePluginNames(baseDir);
  const enabled = pluginDirs.map(d => names.get(d)).filter(Boolean);

  const settingsPath = path.join(targetDir, '.claude', 'settings.json');
  // Invalid JSON throws: never overwrite a settings file we cannot read
  const settings = fs.existsSync(settingsPath) ? JSON.parse(fs.readFileSync(settingsPath, 'utf8')) : {};
  settings.extraKnownMarketplaces = {
    ...(settings.extraKnownMarketplaces || {}),
    [MARKETPLACE]: { source: { source: 'github', repo: MARKETPLACE_REPO } }
  };
  settings.enabledPlugins = { ...(settings.enabledPlugins || {}) };
  for (const name of enabled) settings.enabledPlugins[`${name}@${MARKETPLACE}`] = true;

  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
  return enabled;
};

/**
 * Paths under autopm/.claude (posix, relative) that a marketplace plugin now provides: plugin
 * commands with a payload copy, every `<plugin>:<cmd>.md` copy, and agents a plugin ships (#911).
 */
Installer.pluginShippedPaths = function pluginShippedPaths(baseDir = BASE_DIR) {
  const shipped = new Set();
  const syncScript = path.join(baseDir, 'scripts', 'sync-plugin-commands.js');
  const payload = path.join(baseDir, 'autopm', '.claude');
  if (!fs.existsSync(path.join(baseDir, 'packages')) || !fs.existsSync(syncScript)) return shipped;
  const { pairs, agentIndex } = require(syncScript);
  const toRel = p => path.relative(payload, p).split(path.sep).join('/');

  for (const p of pairs()) shipped.add(toRel(p.payloadFile));
  const commandsDir = path.join(payload, 'commands');
  if (fs.existsSync(commandsDir)) {
    for (const f of fs.readdirSync(commandsDir)) if (f.endsWith('.md') && f.includes(':')) shipped.add(`commands/${f}`);
  }

  const agents = agentIndex();
  const walk = dir => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.md') && e.name !== 'README.md' && agents.has(e.name.slice(0, -3))) shipped.add(toRel(p));
    }
  };
  walk(path.join(payload, 'agents'));
  return shipped;
};

/**
 * Remove the flat copies of plugin-provided files an older install left in `<targetDir>/.claude`
 * (#911). A copy whose hash matches the #790 manifest or the shipped file is removed; an edited one
 * is kept, with the shipped version beside it as `.autopm-new`. Returns `{ removed, kept }`.
 */
Installer.removePluginCopies = function removePluginCopies(targetDir, baseDir = BASE_DIR) {
  const claude = path.join(targetDir, '.claude');
  const payload = path.join(baseDir, 'autopm', '.claude');
  const manifest = Installer.readManifest(targetDir);

  const removed = [];
  const kept = [];
  for (const rel of [...Installer.pluginShippedPaths(baseDir)].sort()) {
    const dst = path.join(claude, rel);
    const src = path.join(payload, rel);
    const pending = `${dst}.autopm-new`;
    if (!fs.existsSync(dst) || !fs.statSync(dst).isFile()) {
      fs.rmSync(pending, { force: true });
      continue;
    }
    const hash = sha256(dst);
    if (hash === manifest.get(rel) || (fs.existsSync(src) && hash === sha256(src))) {
      fs.rmSync(dst);
      fs.rmSync(pending, { force: true });
      removed.push(rel);
    } else {
      if (fs.existsSync(src)) fs.copyFileSync(src, pending);
      kept.push(rel);
    }
  }
  return { removed, kept };
};

// Main execution
if (require.main === module) {
  const installer = new Installer();
  installer.run().catch(error => {
    console.error(`${installer.colors.RED}Error:${installer.colors.NC} ${error.message}`);
    process.exit(1);
  });
}

module.exports = Installer;