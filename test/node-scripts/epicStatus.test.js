const fs = require('fs');
const path = require('path');
const os = require('os');

const {
  parseFrontmatter,
  findTaskFiles,
  countTasksByStatus,
  generateProgressBar,
  getSubEpicBreakdown,
  formatEpicStatus,
  listAvailableEpics
} = require('../../autopm/.claude/lib/commands/pm/epicStatus');

describe('epicStatus.js', () => {
  let tempDir;

  beforeEach(() => {
    // Create temp directory for tests
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-status-test-'));
  });

  afterEach(() => {
    // Clean up temp directory
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('parseFrontmatter', () => {
    it('should parse frontmatter from markdown file', () => {
      const testFile = path.join(tempDir, 'test.md');
      fs.writeFileSync(testFile, `---
name: Test Task
status: completed
priority: high
---

# Task Content
Some content here.
`);

      const frontmatter = parseFrontmatter(testFile);

      expect(frontmatter.name).toBe('Test Task');
      expect(frontmatter.status).toBe('completed');
      expect(frontmatter.priority).toBe('high');
    });

    it('should return empty object for file without frontmatter', () => {
      const testFile = path.join(tempDir, 'no-frontmatter.md');
      fs.writeFileSync(testFile, '# Just a title\n\nSome content.');

      const frontmatter = parseFrontmatter(testFile);

      expect(frontmatter).toEqual({});
    });

    it('should return empty object for non-existent file', () => {
      const frontmatter = parseFrontmatter('/non/existent/file.md');

      expect(frontmatter).toEqual({});
    });
  });

  describe('findTaskFiles', () => {
    it('should find task files matching pattern', () => {
      // Create test structure
      fs.mkdirSync(path.join(tempDir, 'epic1'));
      fs.writeFileSync(path.join(tempDir, 'epic1', '001.md'), 'task 1');
      fs.writeFileSync(path.join(tempDir, 'epic1', '002.md'), 'task 2');
      fs.writeFileSync(path.join(tempDir, 'epic1', 'other.md'), 'not a task');

      const files = findTaskFiles(path.join(tempDir, 'epic1'));

      expect(files.length).toBe(2);
      expect(files.some(f => f.endsWith('001.md'))).toBeTruthy();
      expect(files.some(f => f.endsWith('002.md'))).toBeTruthy();
      expect(files.some(f => f.endsWith('other.md'))).toBeFalsy();
    });

    it('should find tasks in subdirectories up to maxDepth', () => {
      // Create nested structure
      fs.mkdirSync(path.join(tempDir, 'epic1'));
      fs.mkdirSync(path.join(tempDir, 'epic1', 'sub1'));
      fs.writeFileSync(path.join(tempDir, 'epic1', '001.md'), 'task 1');
      fs.writeFileSync(path.join(tempDir, 'epic1', 'sub1', '002.md'), 'task 2');

      const files = findTaskFiles(path.join(tempDir, 'epic1'), 2);

      expect(files.length).toBe(2);
    });

    it('should return empty array for non-existent directory', () => {
      const files = findTaskFiles('/non/existent/dir');

      expect(files).toEqual([]);
    });
  });

  describe('countTasksByStatus', () => {
    it('should count tasks by status correctly', () => {
      // Create task files
      const epic = path.join(tempDir, 'epic1');
      fs.mkdirSync(epic);

      // Completed task
      fs.writeFileSync(path.join(epic, '001.md'), `---
status: completed
---
Task 1`);

      // In-progress task
      fs.writeFileSync(path.join(epic, '002.md'), `---
status: in-progress
---
Task 2`);

      // Pending task (no status)
      fs.writeFileSync(path.join(epic, '003.md'), `---
name: Task 3
---
Task 3`);

      const files = findTaskFiles(epic);
      const counts = countTasksByStatus(files);

      expect(counts.total).toBe(3);
      expect(counts.completed).toBe(1);
      expect(counts.in_progress).toBe(1);
      expect(counts.pending).toBe(1);
    });

    it('should handle in_progress status variant', () => {
      const epic = path.join(tempDir, 'epic1');
      fs.mkdirSync(epic);

      fs.writeFileSync(path.join(epic, '001.md'), `---
status: in_progress
---
Task 1`);

      const files = findTaskFiles(epic);
      const counts = countTasksByStatus(files);

      expect(counts.in_progress).toBe(1);
    });

    it('should return zero counts for empty array', () => {
      const counts = countTasksByStatus([]);

      expect(counts.total).toBe(0);
      expect(counts.completed).toBe(0);
      expect(counts.in_progress).toBe(0);
      expect(counts.pending).toBe(0);
    });
  });

  describe('generateProgressBar', () => {
    it('should generate progress bar for 0%', () => {
      const bar = generateProgressBar(0, 10);
      expect(bar).toBe('[----------] 0%');
    });

    it('should generate progress bar for 50%', () => {
      const bar = generateProgressBar(50, 10);
      expect(bar).toBe('[=====-----] 50%');
    });

    it('should generate progress bar for 100%', () => {
      const bar = generateProgressBar(100, 10);
      expect(bar).toBe('[==========] 100%');
    });

    it('should generate progress bar with default length', () => {
      const bar = generateProgressBar(75);
      expect(bar.includes('[')).toBeTruthy();
      expect(bar.includes(']')).toBeTruthy();
      expect(bar.includes('75%')).toBeTruthy();
    });
  });

  describe('getSubEpicBreakdown', () => {
    it('should get breakdown of sub-epics', () => {
      // Create structure with sub-epics
      const epic = path.join(tempDir, 'epic1');
      fs.mkdirSync(epic);
      fs.mkdirSync(path.join(epic, 'auth'));
      fs.mkdirSync(path.join(epic, 'api'));

      // Auth tasks
      fs.writeFileSync(path.join(epic, 'auth', '001.md'), `---
status: completed
---
Auth task 1`);
      fs.writeFileSync(path.join(epic, 'auth', '002.md'), `---
status: pending
---
Auth task 2`);

      // API tasks
      fs.writeFileSync(path.join(epic, 'api', '001.md'), `---
status: completed
---
API task 1`);

      const breakdown = getSubEpicBreakdown(epic);

      expect(breakdown.length).toBe(2);

      const auth = breakdown.find(s => s.name === 'auth');
      expect(auth.total).toBe(2);
      expect(auth.completed).toBe(1);

      const api = breakdown.find(s => s.name === 'api');
      expect(api.total).toBe(1);
      expect(api.completed).toBe(1);
    });

    it('should return empty array for non-existent directory', () => {
      const breakdown = getSubEpicBreakdown('/non/existent');
      expect(breakdown).toEqual([]);
    });

    it('should skip subdirectories without task files', () => {
      const epic = path.join(tempDir, 'epic1');
      fs.mkdirSync(epic);
      fs.mkdirSync(path.join(epic, 'empty-sub'));

      const breakdown = getSubEpicBreakdown(epic);
      expect(breakdown.length).toBe(0);
    });
  });

  describe('formatEpicStatus', () => {
    it('should format complete epic status report', () => {
      const epic = path.join(tempDir, 'test-epic');
      fs.mkdirSync(epic);

      fs.writeFileSync(path.join(epic, '001.md'), `---
status: completed
---
Task 1`);
      fs.writeFileSync(path.join(epic, '002.md'), `---
status: in-progress
---
Task 2`);

      const status = formatEpicStatus('test-epic', epic);

      expect(status.includes('Epic: test-epic')).toBeTruthy();
      expect(status.includes('Total tasks:     2')).toBeTruthy();
      expect(status.includes('Completed:       1 (50%)')).toBeTruthy();
      expect(status.includes('In Progress:     1')).toBeTruthy();
      expect(status.includes('Pending:         0')).toBeTruthy();
      expect(status.includes('Progress:')).toBeTruthy();
      expect(status.includes('50%')).toBeTruthy();
    });

    it('should include sub-epic breakdown when present', () => {
      const epic = path.join(tempDir, 'test-epic');
      fs.mkdirSync(epic);
      fs.mkdirSync(path.join(epic, 'backend'));

      fs.writeFileSync(path.join(epic, 'backend', '001.md'), `---
status: completed
---
Backend task`);

      const status = formatEpicStatus('test-epic', epic);

      expect(status.includes('Sub-Epic Breakdown:')).toBeTruthy();
      expect(status.includes('backend')).toBeTruthy();
    });

    it('should handle epic with no tasks', () => {
      const epic = path.join(tempDir, 'empty-epic');
      fs.mkdirSync(epic);

      const status = formatEpicStatus('empty-epic', epic);

      expect(status.includes('Total tasks:     0')).toBeTruthy();
      expect(status.includes('Completed:       0 (0%)')).toBeTruthy();
    });
  });

  describe('listAvailableEpics', () => {
    it('should list all epic directories', () => {
      const epicsDir = path.join(tempDir, 'epics');
      fs.mkdirSync(epicsDir);
      fs.mkdirSync(path.join(epicsDir, 'epic1'));
      fs.mkdirSync(path.join(epicsDir, 'epic2'));
      fs.writeFileSync(path.join(epicsDir, 'not-a-dir.txt'), 'file');

      const epics = listAvailableEpics(epicsDir);

      expect(epics.length).toBe(2);
      expect(epics.includes('epic1')).toBeTruthy();
      expect(epics.includes('epic2')).toBeTruthy();
      expect(epics.includes('not-a-dir.txt')).toBeFalsy();
    });

    it('should return empty array for non-existent directory', () => {
      const epics = listAvailableEpics('/non/existent');
      expect(epics).toEqual([]);
    });
  });
});
