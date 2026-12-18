/**
 * Unit tests for PluginManager
 *
 * Rewritten for the current PluginManager API (#608):
 * - options live on `manager.options` (pluginDir, agentDir, projectRoot, ...)
 * - registryPath/includeGlobal options keep the suite hermetic (no real
 *   ~/.claudeautopm registry, no global npm discovery)
 * - the old `validateMetadata()` API no longer exists; those tests were removed
 */

const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const PluginManager = require('../../../lib/plugins/PluginManager');

describe('PluginManager', () => {
  let tempDir;
  let pluginDir;
  let projectRoot;
  let registryPath;
  let manager;

  beforeEach(() => {
    // Create temporary directories
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-test-'));
    projectRoot = path.join(tempDir, 'project');
    pluginDir = path.join(projectRoot, 'node_modules');
    registryPath = path.join(tempDir, 'registry.json');

    fs.ensureDirSync(pluginDir);
    fs.ensureDirSync(path.join(projectRoot, '.claude', 'agents'));

    // Create plugin manager instance (hermetic: temp registry, no global npm)
    manager = new PluginManager({
      projectRoot,
      pluginDir,
      agentDir: path.join(projectRoot, '.claude', 'agents'),
      registryPath,
      includeGlobal: false
    });
  });

  afterEach(() => {
    // Cleanup
    if (fs.existsSync(tempDir)) {
      fs.removeSync(tempDir);
    }
  });

  describe('Constructor', () => {
    it('should initialize with default options', () => {
      const defaultManager = new PluginManager();
      expect(defaultManager.options.projectRoot).toBe(process.cwd());
      expect(defaultManager.options.pluginDir).toBe(path.join(process.cwd(), 'node_modules'));
      expect(defaultManager.registryPath).toContain('.claudeautopm');
    });

    it('should initialize with custom options', () => {
      expect(manager.options.projectRoot).toBe(projectRoot);
      expect(manager.options.pluginDir).toBe(pluginDir);
      expect(manager.registryPath).toBe(registryPath);
    });

    it('should load registry on initialization', () => {
      expect(manager.registry).toBeDefined();
      expect(manager.registry.version).toBe('1.0.0');
      expect(Array.isArray(manager.registry.installed)).toBe(true);
      expect(Array.isArray(manager.registry.enabled)).toBe(true);
    });
  });

  describe('loadRegistry', () => {
    it('should create default registry if file does not exist', () => {
      const registry = manager.loadRegistry();

      expect(registry.version).toBe('1.0.0');
      expect(registry.installed).toEqual([]);
      expect(registry.enabled).toEqual([]);
      expect(registry.lastUpdate).toBeDefined();
    });

    it('should load existing registry from disk', () => {
      const testRegistry = {
        version: '1.0.0',
        installed: ['plugin-cloud'],
        enabled: ['plugin-cloud'],
        lastUpdate: '2025-01-01T00:00:00.000Z'
      };

      fs.writeFileSync(
        manager.registryPath,
        JSON.stringify(testRegistry),
        'utf-8'
      );

      const registry = manager.loadRegistry();
      expect(registry.installed).toEqual(['plugin-cloud']);
      expect(registry.enabled).toEqual(['plugin-cloud']);
    });

    it('should handle corrupted registry file', () => {
      fs.writeFileSync(manager.registryPath, 'invalid json', 'utf-8');

      const registry = manager.loadRegistry();
      expect(registry.installed).toEqual([]);
      expect(registry.enabled).toEqual([]);
    });
  });

  describe('saveRegistry', () => {
    it('should save registry to disk', () => {
      manager.registry.installed.push('plugin-test');
      manager.saveRegistry();

      const savedData = JSON.parse(
        fs.readFileSync(manager.registryPath, 'utf-8')
      );

      expect(savedData.installed).toEqual(['plugin-test']);
      expect(savedData.lastUpdate).toBeDefined();
    });

    it('should update lastUpdate timestamp', () => {
      jest.useFakeTimers();
      const oldTimestamp = manager.registry.lastUpdate;

      // Simulate time passing
      jest.advanceTimersByTime(10);
      manager.saveRegistry();
      expect(manager.registry.lastUpdate).not.toBe(oldTimestamp);
      jest.useRealTimers();
    });
  });

  describe('isInstalled', () => {
    it('should return false for non-installed plugin', () => {
      expect(manager.isInstalled('plugin-test')).toBe(false);
    });

    it('should return true for installed plugin', () => {
      manager.registry.installed.push('plugin-test');
      expect(manager.isInstalled('plugin-test')).toBe(true);
    });
  });

  describe('isEnabled', () => {
    it('should return false for non-enabled plugin', () => {
      expect(manager.isEnabled('plugin-test')).toBe(false);
    });

    it('should return true for enabled plugin', () => {
      manager.registry.enabled.push('plugin-test');
      expect(manager.isEnabled('plugin-test')).toBe(true);
    });
  });

  describe('enablePlugin', () => {
    it('should enable an installed plugin', () => {
      manager.registry.installed.push('plugin-test');
      manager.enablePlugin('plugin-test');

      expect(manager.registry.enabled).toContain('plugin-test');
    });

    it('should throw error for non-installed plugin', () => {
      expect(() => manager.enablePlugin('plugin-test')).toThrow('not installed');
    });

    it('should not duplicate enabled plugins', () => {
      manager.registry.installed.push('plugin-test');
      manager.enablePlugin('plugin-test');
      manager.enablePlugin('plugin-test');

      expect(manager.registry.enabled.filter(p => p === 'plugin-test').length).toBe(1);
    });
  });

  describe('disablePlugin', () => {
    it('should disable an enabled plugin', () => {
      manager.registry.enabled.push('plugin-test');
      manager.disablePlugin('plugin-test');

      expect(manager.registry.enabled).not.toContain('plugin-test');
    });

    it('should handle disabling non-enabled plugin gracefully', () => {
      expect(() => manager.disablePlugin('plugin-test')).not.toThrow();
    });
  });

  describe('getInstalledPlugins', () => {
    it('should return empty array when no plugins installed', () => {
      expect(manager.getInstalledPlugins()).toEqual([]);
    });

    it('should return list of installed plugins', () => {
      manager.registry.installed = ['plugin-cloud', 'plugin-devops'];
      expect(manager.getInstalledPlugins()).toEqual(['plugin-cloud', 'plugin-devops']);
    });
  });

  describe('getEnabledPlugins', () => {
    it('should return empty array when no plugins enabled', () => {
      expect(manager.getEnabledPlugins()).toEqual([]);
    });

    it('should return list of enabled plugins', () => {
      manager.registry.enabled = ['plugin-cloud'];
      expect(manager.getEnabledPlugins()).toEqual(['plugin-cloud']);
    });
  });

  describe('Plugin Installation Flow', () => {
    let pluginPath;
    let pluginMetadata;

    beforeEach(() => {
      // Create mock plugin directory structure
      pluginPath = path.join(pluginDir, '@claudeautopm', 'plugin-test');
      fs.ensureDirSync(path.join(pluginPath, 'agents'));

      // Create plugin metadata
      pluginMetadata = {
        name: '@claudeautopm/plugin-test',
        version: '1.0.0',
        displayName: 'Test Plugin',
        description: 'A test plugin for unit tests',
        category: 'test',
        compatibleWith: '>=2.8.0',
        agents: [
          {
            name: 'test-agent-1',
            file: 'agents/test-agent-1.md',
            description: 'First test agent'
          },
          {
            name: 'test-agent-2',
            file: 'agents/test-agent-2.md',
            description: 'Second test agent'
          }
        ],
        keywords: ['test', 'example']
      };

      // Write plugin.json
      fs.writeFileSync(
        path.join(pluginPath, 'plugin.json'),
        JSON.stringify(pluginMetadata, null, 2)
      );

      // Create agent files
      fs.writeFileSync(
        path.join(pluginPath, 'agents', 'test-agent-1.md'),
        '# Test Agent 1\n\nThis is a test agent.'
      );
      fs.writeFileSync(
        path.join(pluginPath, 'agents', 'test-agent-2.md'),
        '# Test Agent 2\n\nThis is another test agent.'
      );
    });

    describe('loadPluginMetadata', () => {
      it('should load plugin metadata successfully', async () => {
        const metadata = await manager.loadPluginMetadata('plugin-test');

        expect(metadata.name).toBe('@claudeautopm/plugin-test');
        expect(metadata.displayName).toBe('Test Plugin');
        expect(metadata.agents).toHaveLength(2);
        expect(metadata.path).toBeDefined();
      });

      it('should throw error if plugin.json not found', async () => {
        await expect(manager.loadPluginMetadata('plugin-nonexistent'))
          .rejects.toThrow('Plugin not found');
      });
    });

    describe('installPlugin', () => {
      // #995: Claude Code enables the plugins natively since #911, so
      // installPlugin only records the plugin in the registry; it copies nothing.
      it('exposes no file-copy install path', () => {
        for (const method of ['_safeCopy', '_installResourceFile', 'installResources',
          'installAgents', 'installCommands', 'installRules', 'installSkills',
          'installHooks', 'installScripts']) {
          expect(typeof manager[method]).toBe('undefined');
        }
      });

      it('copies no plugin file into the project', async () => {
        await manager.initialize();
        const result = await manager.installPlugin('plugin-test');

        expect(result.success).toBe(true);
        expect(result.category).toBe('test');
        expect(fs.existsSync(path.join(projectRoot, '.claude', 'agents', 'test'))).toBe(false);
      });

      it('should update registry after installation', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');

        expect(manager.registry.installed).toContain('plugin-test');
        expect(manager.registry.enabled).toContain('plugin-test');
      });

      it('should not duplicate installed plugins', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');
        await manager.installPlugin('plugin-test');

        expect(manager.registry.installed.filter(p => p === 'plugin-test').length).toBe(1);
      });
    });

    describe('uninstallPlugin', () => {
      beforeEach(async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');
      });

      it('removes agent copies left by an older autopm install', async () => {
        const categoryDir = path.join(projectRoot, '.claude', 'agents', 'test');
        fs.ensureDirSync(categoryDir);
        fs.writeFileSync(path.join(categoryDir, 'test-agent-1.md'), 'old copy');
        fs.writeFileSync(path.join(categoryDir, 'test-agent-2.md'), 'old copy');

        const result = await manager.uninstallPlugin('plugin-test');

        expect(result.success).toBe(true);
        expect(result.agentsRemoved).toBe(2);
        expect(fs.existsSync(categoryDir)).toBe(false);
      });

      it('should update registry after uninstallation', async () => {
        await manager.uninstallPlugin('plugin-test');

        expect(manager.registry.installed).not.toContain('plugin-test');
        expect(manager.registry.enabled).not.toContain('plugin-test');
      });
    });

    describe('findPluginForAgent / findPluginsForAgents', () => {
      it('finds the plugin that ships an agent, with or without .md', async () => {
        const info = await manager.findPluginForAgent('test-agent-1');

        expect(info.pluginName).toBe('plugin-test');
        expect(info.fullPluginName).toBe('@claudeautopm/plugin-test');
        expect(info.category).toBe('test');
        expect(info.agent.name).toBe('test-agent-1');
        expect(info.installed).toBe(false);
        expect((await manager.findPluginForAgent('test-agent-2.md')).agent.name).toBe('test-agent-2');
      });

      it('returns null for an agent no plugin ships', async () => {
        expect(await manager.findPluginForAgent('nobody-agent')).toBeNull();
      });

      it('groups found agents by plugin and lists the missing ones', async () => {
        const result = await manager.findPluginsForAgents(['test-agent-1', 'test-agent-2.md', 'ghost']);

        expect(result.found.size).toBe(2);
        expect(result.missing).toEqual(['ghost']);
        expect(result.byPlugin.get('plugin-test').agents).toEqual(['test-agent-1', 'test-agent-2.md']);
      });
    });

    describe('updatePlugin', () => {
      const childProcess = require('child_process');

      afterEach(() => jest.restoreAllMocks());

      it('rejects an invalid package name before running npm', async () => {
        const spy = jest.spyOn(childProcess, 'execFileSync');
        await expect(manager.updatePlugin('bad name;rm')).rejects.toThrow('Invalid plugin package name');
        expect(spy).not.toHaveBeenCalled();
      });

      it('refuses a plugin that is not installed', async () => {
        await manager.initialize();
        await expect(manager.updatePlugin('plugin-test')).rejects.toThrow('is not installed');
      });

      it('reports up to date when npm has the same version', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');
        jest.spyOn(childProcess, 'execFileSync').mockReturnValue('1.0.0\n');

        const result = await manager.updatePlugin('plugin-test');

        expect(result).toEqual({ upToDate: true, currentVersion: '1.0.0', updated: false });
      });

      it('reinstalls a newer version and keeps it registered and enabled', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');
        const calls = [];
        jest.spyOn(childProcess, 'execFileSync').mockImplementation((cmd, args) => {
          calls.push([cmd, ...args].join(' '));
          return args[0] === 'view' ? '1.1.0' : '';
        });

        const result = await manager.updatePlugin('plugin-test');

        expect(result).toEqual({ updated: true, oldVersion: '1.0.0', newVersion: '1.1.0' });
        expect(calls).toEqual([
          'npm view @claudeautopm/plugin-test version',
          'npm update -g @claudeautopm/plugin-test'
        ]);
        expect(manager.isInstalled('plugin-test')).toBe(true);
        expect(manager.isEnabled('plugin-test')).toBe(true);
      });

      it('wraps an npm failure in an update error', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');
        jest.spyOn(childProcess, 'execFileSync').mockImplementation(() => { throw new Error('offline'); });
        const errors = [];
        manager.on('update:error', e => errors.push(e));

        await expect(manager.updatePlugin('plugin-test')).rejects.toThrow('Failed to check npm');
        expect(errors).toHaveLength(1);
      });
    });

    describe('searchPlugins', () => {
      it('should find plugins by name', async () => {
        const results = await manager.searchPlugins('test');

        expect(results.length).toBeGreaterThan(0);
        expect(results[0].pluginName).toContain('test');
      });

      it('should find plugins by description', async () => {
        const results = await manager.searchPlugins('unit tests');

        expect(results.length).toBeGreaterThan(0);
      });

      it('should find plugins by keyword', async () => {
        const results = await manager.searchPlugins('example');

        expect(results.length).toBeGreaterThan(0);
      });

      it('should return empty array when no matches', async () => {
        const results = await manager.searchPlugins('nonexistent-keyword-xyz');

        expect(results).toEqual([]);
      });

      it('should be case-insensitive', async () => {
        const results = await manager.searchPlugins('TEST');

        expect(results.length).toBeGreaterThan(0);
      });
    });

    describe('getPluginInfo', () => {
      it('should return complete plugin info', async () => {
        const info = await manager.getPluginInfo('plugin-test');

        expect(info.name).toBe('@claudeautopm/plugin-test');
        expect(info.displayName).toBe('Test Plugin');
        expect(info.installed).toBe(false);
        expect(info.enabled).toBe(false);
      });

      it('should show correct installation status', async () => {
        await manager.initialize();
        await manager.installPlugin('plugin-test');

        const info = await manager.getPluginInfo('plugin-test');

        expect(info.installed).toBe(true);
        expect(info.enabled).toBe(true);
      });
    });
  });
});
