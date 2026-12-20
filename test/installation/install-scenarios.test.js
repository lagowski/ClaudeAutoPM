#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs').promises;
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const os = require('os');

/**
 * Installation Scenarios Test Suite
 *
 * Tests the installer scenarios (`autopm install --scenario=NAME`):
 * lite (sequential), docker (adaptive), full (adaptive), performance (hybrid)
 */

class InstallationTester {
  constructor() {
    this.testDir = null;
    this.autopmBin = path.join(process.cwd(), 'bin', 'autopm.js');
    this.scenarios = {
      minimal: {
        flag: 'lite',
        expectedStrategy: 'sequential',
        expectedFiles: ['.claude/config.json', 'CLAUDE.md'],
        configChecks: {
          'execution_strategy': 'sequential',
          'tools.docker.enabled': false,
          'tools.kubernetes.enabled': false
        }
      },
      docker: {
        flag: 'docker',
        expectedStrategy: 'adaptive',
        expectedFiles: ['.claude/config.json', 'CLAUDE.md'],
        configChecks: {
          'execution_strategy': 'adaptive',
          'tools.docker.enabled': true,
          'tools.kubernetes.enabled': false
        }
      },
      fullDevops: {
        flag: 'full',
        expectedStrategy: 'adaptive',
        expectedFiles: ['.claude/config.json', 'CLAUDE.md'],
        configChecks: {
          'execution_strategy': 'adaptive',
          'tools.docker.enabled': true,
          'tools.docker.first': true,
          'tools.kubernetes.enabled': true
        }
      },
      performance: {
        flag: 'performance',
        expectedStrategy: 'hybrid',
        expectedFiles: ['.claude/config.json', 'CLAUDE.md'],
        configChecks: {
          'execution_strategy': 'hybrid',
          'parallel_limit': 5,
          'tools.docker.enabled': true,
          'tools.kubernetes.enabled': true
        }
      }
    };
  }

  async setup() {
    // Create temporary test directory
    const tmpDir = os.tmpdir();
    this.testDir = path.join(tmpDir, `autopm-test-${Date.now()}`);
    await fs.mkdir(this.testDir, { recursive: true });

    // Initialize git repo (required by install script)
    execSync('git init', { cwd: this.testDir });
  }

  async cleanup() {
    if (this.testDir) {
      await fs.rm(this.testDir, { recursive: true, force: true });
    }
  }

  async runInstallation(scenario) {
    const scenarioConfig = this.scenarios[scenario];

    try {
      execFileSync('node', [this.autopmBin, 'install', `--scenario=${scenarioConfig.flag}`], {
        cwd: this.testDir,
        stdio: 'pipe',
        env: { ...process.env, AUTOPM_AUTO_ACCEPT: '1' },
        timeout: 60000
      });
    } catch (error) {
      throw new Error(`Installation failed for ${scenario}: ${error.message}`);
    }
  }

  async verifyFiles(scenario) {
    const scenarioConfig = this.scenarios[scenario];
    const errors = [];

    for (const file of scenarioConfig.expectedFiles) {
      const filePath = path.join(this.testDir, file);
      try {
        await fs.access(filePath);
      } catch {
        errors.push(`Missing file: ${file}`);
      }
    }

    return errors;
  }

  async verifyConfig(scenario) {
    const scenarioConfig = this.scenarios[scenario];
    const configPath = path.join(this.testDir, '.claude/config.json');

    try {
      const configContent = await fs.readFile(configPath, 'utf8');
      const config = JSON.parse(configContent);
      const errors = [];

      for (const [path, expectedValue] of Object.entries(scenarioConfig.configChecks)) {
        const actualValue = this.getNestedValue(config, path);

        if (actualValue !== expectedValue) {
          errors.push(
            `Config mismatch at ${path}: expected ${expectedValue}, got ${actualValue}`
          );
        }
      }

      return errors;
    } catch (error) {
      return [`Failed to read config: ${error.message}`];
    }
  }

  async verifyStrategy(scenario) {
    const configPath = path.join(this.testDir, '.claude/config.json');

    try {
      const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
      const expectedMode = this.scenarios[scenario].expectedStrategy;
      return config.execution_strategy === expectedMode
        ? []
        : [`Strategy mismatch: expected ${expectedMode}, got ${config.execution_strategy}`];
    } catch (error) {
      return [`Failed to read config: ${error.message}`];
    }
  }

  async verifyClaude(scenario) {
    const claudePath = path.join(this.testDir, 'CLAUDE.md');

    try {
      const claudeContent = await fs.readFile(claudePath, 'utf8');
      const errors = [];

      // Check for essential sections
      const requiredSections = [
        'CRITICAL PRIORITIES',
        'TDD: RED',
        '.claude/rules/',
        '.claude/checklists/'
      ];

      for (const section of requiredSections) {
        if (!claudeContent.includes(section)) {
          errors.push(`CLAUDE.md missing: ${section}`);
        }
      }

      // Check for scenario-specific content
      if (scenario === 'docker' || scenario === 'fullDevops' || scenario === 'performance') {
        if (!claudeContent.includes('Docker')) {
          errors.push('CLAUDE.md should mention Docker for this scenario');
        }
      }

      if (scenario === 'fullDevops' || scenario === 'performance') {
        if (!claudeContent.includes('Kubernetes')) {
          errors.push('CLAUDE.md should mention Kubernetes for this scenario');
        }
      }

      return errors;
    } catch (error) {
      return [`Failed to read CLAUDE.md: ${error.message}`];
    }
  }

  async verifyReferences() {
    const errors = [];

    // Check if key directories are created and referenced
    const expectedDirs = [
      '.claude/agents',
      '.claude/commands',
      '.claude/rules',
      '.claude/scripts',
      '.claude/checklists'
    ];

    for (const dir of expectedDirs) {
      const dirPath = path.join(this.testDir, dir);
      try {
        const stats = await fs.stat(dirPath);
        if (!stats.isDirectory()) {
          errors.push(`${dir} is not a directory`);
        }
      } catch {
        errors.push(`Missing directory: ${dir}`);
      }
    }

    // Check if COMMIT_CHECKLIST.md exists
    const commitChecklistPath = path.join(
      this.testDir,
      '.claude/checklists/COMMIT_CHECKLIST.md'
    );

    try {
      await fs.access(commitChecklistPath);
    } catch {
      errors.push('COMMIT_CHECKLIST.md not found in checklists');
    }

    // Check if safe-commit.sh exists
    const safeCommitPath = path.join(this.testDir, 'scripts/safe-commit.sh');

    try {
      const stats = await fs.stat(safeCommitPath);
      if (!(stats.mode & 0o100)) {
        errors.push('safe-commit.sh is not executable');
      }
    } catch {
      errors.push('safe-commit.sh not found');
    }

    return errors;
  }

  getNestedValue(obj, path) {
    return path.split('.').reduce((current, key) => {
      return current?.[key];
    }, obj);
  }
}

describe('Installation Scenarios Tests', () => {
  let tester;

  beforeEach(async () => {
    tester = new InstallationTester();
    await tester.setup();
  });

  afterEach(async () => {
    await tester.cleanup();
  });

  describe('Scenario 1: Minimal Installation', () => {
    it('should install with sequential strategy', async () => {
      await tester.runInstallation('minimal');

      const fileErrors = await tester.verifyFiles('minimal');
      assert.deepStrictEqual(fileErrors, [], 'All files should be created');

      const configErrors = await tester.verifyConfig('minimal');
      assert.deepStrictEqual(configErrors, [], 'Config should match lite settings');

      const strategyErrors = await tester.verifyStrategy('minimal');
      assert.deepStrictEqual(strategyErrors, [], 'Sequential strategy should be installed');
    });
  });

  describe('Scenario 2: Docker-only Installation', () => {
    it('should install with adaptive strategy', async () => {
      await tester.runInstallation('docker');

      const fileErrors = await tester.verifyFiles('docker');
      assert.deepStrictEqual(fileErrors, [], 'All files should be created');

      const configErrors = await tester.verifyConfig('docker');
      assert.deepStrictEqual(configErrors, [], 'Config should have Docker enabled');

      const strategyErrors = await tester.verifyStrategy('docker');
      assert.deepStrictEqual(strategyErrors, [], 'Adaptive strategy should be installed');
    });
  });

  describe('Scenario 3: Full DevOps Installation', () => {
    it('should install with adaptive strategy and all features', async () => {
      await tester.runInstallation('fullDevops');

      const fileErrors = await tester.verifyFiles('fullDevops');
      assert.deepStrictEqual(fileErrors, [], 'All files should be created');

      const configErrors = await tester.verifyConfig('fullDevops');
      assert.deepStrictEqual(configErrors, [], 'Config should have all DevOps features');

      const strategyErrors = await tester.verifyStrategy('fullDevops');
      assert.deepStrictEqual(strategyErrors, [], 'Adaptive strategy should be installed');

      const claudeErrors = await tester.verifyClaude('fullDevops');
      assert.deepStrictEqual(claudeErrors, [], 'CLAUDE.md should have DevOps content');
    });
  });

  describe('Scenario 4: Performance Installation', () => {
    it('should install with hybrid strategy and max parallelization', async () => {
      await tester.runInstallation('performance');

      const fileErrors = await tester.verifyFiles('performance');
      assert.deepStrictEqual(fileErrors, [], 'All files should be created');

      const configErrors = await tester.verifyConfig('performance');
      assert.deepStrictEqual(configErrors, [], 'Config should have performance settings');

      const strategyErrors = await tester.verifyStrategy('performance');
      assert.deepStrictEqual(strategyErrors, [], 'Hybrid strategy should be installed');
    });
  });

  describe('Cross-Scenario Validations', () => {
    it('should have consistent references across all scenarios', async () => {
      // Test each scenario for consistent structure
      for (const scenario of Object.keys(tester.scenarios)) {
        await tester.setup(); // Fresh directory for each test
        await tester.runInstallation(scenario);

        const refErrors = await tester.verifyReferences();
        assert.deepStrictEqual(
          refErrors,
          [],
          `${scenario} should have all required references`
        );

        await tester.cleanup();
      }
    });

    it('should generate valid CLAUDE.md for all scenarios', async () => {
      for (const scenario of Object.keys(tester.scenarios)) {
        await tester.setup();
        await tester.runInstallation(scenario);

        const claudeErrors = await tester.verifyClaude(scenario);
        assert.strictEqual(
          claudeErrors.length,
          0,
          `${scenario} should generate valid CLAUDE.md`
        );

        await tester.cleanup();
      }
    });
  });
});

module.exports = { InstallationTester };