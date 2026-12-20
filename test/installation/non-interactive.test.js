#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs').promises;
const path = require('path');
const { execSync } = require('child_process');
const os = require('os');

/**
 * Non-Interactive Installation Test Suite
 *
 * Tests command-line parameters for fully automated installation
 */

class NonInteractiveInstallTester {
  constructor() {
    this.testDir = null;
    this.originalCwd = process.cwd();
    this.packageRoot = this.originalCwd;
    this.autopmBin = path.join(this.packageRoot, 'bin', 'autopm.js');
  }

  async setup() {
    this.testDir = await fs.mkdtemp(path.join(os.tmpdir(), 'autopm-non-interactive-'));
    process.chdir(this.testDir);
  }

  async cleanup() {
    process.chdir(this.originalCwd);
    if (this.testDir) {
      await fs.rm(this.testDir, { recursive: true, force: true });
    }
  }

  runAutopmInstall(args = '') {
    const result = execSync(`node ${this.autopmBin} install ${args}`, {
      cwd: this.testDir,
      encoding: 'utf8',
      stdio: 'pipe',
      env: {
        ...process.env,
        AUTOPM_PACKAGE_ROOT: this.packageRoot,
        AUTOPM_AUTO_ACCEPT: '1'
      }
    });
    return result;
  }

  async readConfig() {
    return JSON.parse(await fs.readFile(path.join(this.testDir, '.claude', 'config.json'), 'utf8'));
  }

  assertNoPrompt(output) {
    assert(!output.includes('Select installation scenario'), 'Should not show the scenario menu');
    assert(!output.includes('Enter your choice'), 'Should not prompt for a choice');
  }

  async testMinimalNonInteractive() {
    const output = this.runAutopmInstall('--scenario=lite');

    this.assertNoPrompt(output);
    assert(
      output.includes('Installing configuration for scenario: lite'),
      'Should install the lite scenario'
    );

    const config = await this.readConfig();
    assert.strictEqual(config.execution_strategy, 'sequential', 'Lite should be sequential');
    assert.strictEqual(config.tools.docker.enabled, false, 'Lite should not enable Docker');
    assert.strictEqual(config.tools.kubernetes.enabled, false, 'Lite should not enable Kubernetes');

    return { passed: true };
  }

  async testDevOpsNonInteractive() {
    const output = this.runAutopmInstall('--scenario=full');

    this.assertNoPrompt(output);
    assert(
      output.includes('Installing configuration for scenario: full'),
      'Should install the full scenario'
    );

    const config = await this.readConfig();
    assert.strictEqual(config.execution_strategy, 'adaptive', 'Full should be adaptive');
    assert(config.tools.docker.enabled, 'Full config should have Docker enabled');
    assert(config.tools.kubernetes.enabled, 'Full config should have Kubernetes enabled');

    return { passed: true };
  }

  async testPerformanceNonInteractive() {
    const output = this.runAutopmInstall('--scenario=performance');

    this.assertNoPrompt(output);

    const config = await this.readConfig();
    assert.strictEqual(config.execution_strategy, 'hybrid', 'Performance config should use hybrid mode');
    assert.strictEqual(config.parallel_limit, 5, 'Performance config should allow 5 parallel agents');

    return { passed: true };
  }

  async testInvalidPreset() {
    // An unknown scenario is not rejected: the installer falls back to the full configuration
    const output = this.runAutopmInstall('--scenario=invalid-preset');

    this.assertNoPrompt(output);

    const config = await this.readConfig();
    assert.strictEqual(config.execution_strategy, 'adaptive', 'Unknown scenario should fall back to full');
    assert(config.tools.kubernetes.enabled, 'Fallback should be the full configuration');

    return { passed: true };
  }
}

describe('Non-Interactive Installation', () => {
  let tester;

  beforeEach(async () => {
    tester = new NonInteractiveInstallTester();
    await tester.setup();
  });

  afterEach(async () => {
    await tester.cleanup();
  });

  it('should support minimal non-interactive installation', async () => {
    const result = await tester.testMinimalNonInteractive();
    assert(result.passed, 'Minimal non-interactive installation should work');
    console.log('✓ Minimal non-interactive: --scenario=lite');
  });

  it('should support DevOps non-interactive installation', async () => {
    const result = await tester.testDevOpsNonInteractive();
    assert(result.passed, 'DevOps non-interactive installation should work');
    console.log('✓ DevOps non-interactive: --scenario=full');
  });

  it('should support Performance non-interactive installation', async () => {
    const result = await tester.testPerformanceNonInteractive();
    assert(result.passed, 'Performance non-interactive installation should work');
    console.log('✓ Performance non-interactive: --scenario=performance');
  });

  it('should fall back to the full configuration for an unknown scenario', async () => {
    const result = await tester.testInvalidPreset();
    assert(result.passed, 'Should handle invalid presets');
    console.log('✓ Unknown scenario falls back to full');
  });
});

// Allow running directly
if (require.main === module) {
  console.log('🧪 Running Non-Interactive Installation Tests...\n');

  const runManualTest = async () => {
    const tester = new NonInteractiveInstallTester();
    await tester.setup();

    try {
      console.log('🏃 Testing minimal non-interactive...');
      await tester.testMinimalNonInteractive();
      console.log('✓ Minimal installation works\n');

      await tester.cleanup();
      await tester.setup();

      console.log('🚀 Testing DevOps non-interactive...');
      await tester.testDevOpsNonInteractive();
      console.log('✓ DevOps installation works\n');

      await tester.cleanup();
      await tester.setup();

      console.log('⚡ Testing Performance non-interactive...');
      await tester.testPerformanceNonInteractive();
      console.log('✓ Performance installation works\n');

      console.log('🎉 All non-interactive tests passed!');

    } catch (error) {
      console.error('❌ Test error:', error.message);
    } finally {
      await tester.cleanup();
    }
  };

  runManualTest();
}