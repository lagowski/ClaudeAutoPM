/**
 * E2E Tests for Critical User Paths
 * Tests the most important workflows from end to end
 */

const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

describe('E2E Critical Path Tests', () => {
  const testProjectPath = path.join(__dirname, '../../test-e2e-project');
  const autopmpBin = path.join(__dirname, '../../bin/autopm.js');

  beforeAll(() => {
    // Clean up any existing test project
    if (fs.existsSync(testProjectPath)) {
      fs.rmSync(testProjectPath, { recursive: true, force: true });
    }
  });

  afterAll(() => {
    // Clean up test project
    if (fs.existsSync(testProjectPath)) {
      fs.rmSync(testProjectPath, { recursive: true, force: true });
    }
  });

  describe('Installation Flow', () => {
    it('should install ClaudeAutoPM to a new project', () => {
      // Create test project directory
      fs.mkdirSync(testProjectPath, { recursive: true });

      // Initialize git repo
      execSync('git init', { cwd: testProjectPath });

      // Run non-interactive installation
      const result = execSync(
        `echo "1" | node ${autopmpBin} install`,
        {
          cwd: testProjectPath,
          encoding: 'utf8',
          env: { ...process.env, AUTOPM_TEST_MODE: '1', CI: 'true' },
          shell: true
        }
      );

      // Verify installation
      assert(result.includes('installation completed successfully') || result.includes('Installation complete'), 'Installation should complete');
      assert(fs.existsSync(path.join(testProjectPath, '.claude')), '.claude directory should exist');
      assert(fs.existsSync(path.join(testProjectPath, 'CLAUDE.md')), 'CLAUDE.md should exist');
    });

    it('should have correct configuration after installation', () => {
      const configPath = path.join(testProjectPath, '.claude/config.json');
      assert(fs.existsSync(configPath), 'Config file should exist');

      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      assert(Array.isArray(config.plugins) && config.plugins.length > 0, 'Should list installed plugins');
      assert(config.execution_strategy, 'Should have execution strategy');
    });
  });

  describe('Provider Router', () => {
    const routerPath = path.join(__dirname, '../../autopm/.claude/providers/router.js');
    let savedProvider;

    beforeEach(() => {
      savedProvider = process.env.AUTOPM_PROVIDER;
      delete process.env.AUTOPM_PROVIDER;
    });

    afterEach(() => {
      if (savedProvider === undefined) delete process.env.AUTOPM_PROVIDER;
      else process.env.AUTOPM_PROVIDER = savedProvider;
    });

    it('should route commands to correct provider', () => {
      const { ProviderRouter } = require(routerPath);
      const router = new ProviderRouter();

      // Test provider detection
      router.config = {
        projectManagement: {
          provider: 'github'
        }
      };

      assert.strictEqual(router.getActiveProvider(), 'github', 'Should detect GitHub provider');

      // The environment variable wins over the config file
      process.env.AUTOPM_PROVIDER = 'local';
      assert.strictEqual(router.getActiveProvider(), 'local', 'AUTOPM_PROVIDER should take priority');
    });

    it('should handle missing provider gracefully', () => {
      const { ProviderRouter } = require(routerPath);
      const router = new ProviderRouter();

      router.config = {};
      assert.strictEqual(router.getActiveProvider(), 'local', 'Should default to local');
    });
  });

  describe('Self-Maintenance Commands', () => {
    it('should run health check successfully', () => {
      const SelfMaintenance = require('../../scripts/self-maintenance.js');
      const maintenance = new SelfMaintenance();

      // Mock console.log to capture output
      const output = [];
      const originalLog = console.log;
      console.log = (...args) => output.push(args.join(' '));

      maintenance.runHealthCheck();

      console.log = originalLog;

      // Verify health check output
      const outputStr = output.join('\n');
      assert(outputStr.includes('Health Report'), 'Should generate health report');
      assert(outputStr.includes('System Metrics'), 'Should show system metrics');
    });

    it('should validate project structure', async () => {
      const SelfMaintenance = require('../../scripts/self-maintenance.js');
      const maintenance = new SelfMaintenance();

      // Mock console.log and process.stdout.write
      const output = [];
      const originalLog = console.log;
      const originalWrite = process.stdout.write;

      console.log = (...args) => output.push(args.join(' '));
      process.stdout.write = (str) => output.push(str);

      await maintenance.runValidation();

      console.log = originalLog;
      process.stdout.write = originalWrite;

      // Verify validation output
      const outputStr = output.join('');
      assert(outputStr.includes('Validation Checklist'), 'Should show validation checklist');
      assert(outputStr.includes('Agent registry'), 'Should check agent registry');
    });
  });

  describe('Performance Benchmarks', () => {
    it('should have benchmark scripts available', () => {
      const benchmarkDir = path.join(__dirname, '../../scripts/benchmarks');
      assert(fs.existsSync(benchmarkDir), 'Benchmark directory should exist');

      const benchmarks = fs.readdirSync(benchmarkDir);
      assert(benchmarks.includes('provider-router.bench.js'), 'Router benchmark should exist');
      assert(benchmarks.includes('self-maintenance-validate.bench.js'), 'Maintenance benchmark should exist');
    });
  });

  describe('Command Line Interface', () => {
    it('should show version information', () => {
      const result = execSync(`node ${autopmpBin} --version`, { encoding: 'utf8' });
      assert(/\d+\.\d+\.\d+/.test(result), 'Should show version number');
    });

    it('should show help information', () => {
      const result = execSync(`node ${autopmpBin} --help`, { encoding: 'utf8' });
      for (const command of ['install', 'update', 'config', 'mcp', 'validate', 'pm', 'issue', 'epic']) {
        assert(new RegExp(`autopm\\.js ${command}\\b`).test(result), `Should show ${command} command`);
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle missing configuration gracefully', () => {
      const { ProviderRouter } = require('../../autopm/.claude/providers/router.js');
      const router = new ProviderRouter();

      // Test with non-existent config path
      router.configPath = '/non/existent/path/config.json';
      const config = router.loadConfig();

      assert.deepStrictEqual(config, {}, 'Should return empty config when the file is missing');
    });
  });
});

// Run tests if executed directly
if (require.main === module) {
  // Tests will auto-run with node --test
}