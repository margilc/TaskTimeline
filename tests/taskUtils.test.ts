import { readFileSync } from 'fs';
import { join } from 'path';
import { parseTaskFromContent, validateTaskFrontmatter } from '../src/core/utils/taskUtils';

const testDataPath = join(__dirname, 'data');

function readTestFile(filename: string): string {
    return readFileSync(join(testDataPath, filename), 'utf-8');
}

describe('parseTaskFromContent', () => {
    test('parses valid basic task', () => {
        const content = readTestFile('valid_task_basic.md');
        const task = parseTaskFromContent(content, 'test.md');
        
        expect(task.name).toBe('Basic Task');
        expect(task.start).toBe('2024-01-15');
        expect(task.end).toBe('');
        expect(task.category).toBe('default');
        expect(task.status).toBe('planned');
        expect(task.priority).toBe(5);
        expect(task.filePath).toBe('test.md');
        expect(task.totalSubtasks).toBe(0);
        expect(task.completedSubtasks).toBe(0);
    });

    test('parses valid complete task', () => {
        const content = readTestFile('valid_task_complete.md');
        const task = parseTaskFromContent(content, 'test.md');
        
        expect(task.name).toBe('Complete Task');
        expect(task.start).toBe('2024-01-15');
        expect(task.end).toBe('2024-01-20');
        expect(task.category).toBe('development');
        expect(task.status).toBe('in-progress');
        expect(task.priority).toBe(5);
    });

    test('parses task with subtasks', () => {
        const content = readTestFile('valid_task_subtasks.md');
        const task = parseTaskFromContent(content, 'test.md');
        
        expect(task.name).toBe('Task with Subtasks');
        expect(task.category).toBe('testing');
        expect(task.totalSubtasks).toBe(4);
        expect(task.completedSubtasks).toBe(2);
    });

    test('parses horizontal mode flag', () => {
        const content = `---
name: Horizontal Task
start: 2024-01-15
horizontal_mode: true
---
# Notes
Content`;
        const task = parseTaskFromContent(content, 'test.md');

        expect(task.horizontalMode).toBe(true);
    });

    test('defaults horizontal mode to false', () => {
        const content = readTestFile('valid_task_basic.md');
        const task = parseTaskFromContent(content, 'test.md');

        expect(task.horizontalMode).toBe(false);
    });

    test('strips surrounding quotes from frontmatter values', () => {
        // Obsidian writes some manually-typed property values quoted; without
        // stripping, `category: "Foo"` and `category: Foo` produce different
        // group keys and the layout shows duplicate group headers.
        const doubleQuoted = `---
name: "Quoted Task"
start: "2024-01-15"
category: "Marketing"
status: 'in-progress'
---
Body`;
        const task = parseTaskFromContent(doubleQuoted, 'test.md');
        expect(task.name).toBe('Quoted Task');
        expect(task.start).toBe('2024-01-15');
        expect(task.category).toBe('Marketing');
        expect(task.status).toBe('in-progress');
    });

    test('reads progress_status, and status where that is all a file has', () => {
        const status = (front: string) =>
            parseTaskFromContent(`---\nname: T\nstart: 2024-01-15\n${front}---\nBody`, 'test.md').status;
        expect(status('progress_status: in-progress\n')).toBe('in-progress');
        expect(status('status: in-progress\n')).toBe('in-progress');
        // A file with both keeps `status` for OKF.
        expect(status('status: stable\nprogress_status: Done\n')).toBe('Done');
        // A key without a value is none.
        expect(status('progress_status:\nstatus: Old\n')).toBe('Old');
        expect(status('')).toBe('planned');
        // OKF's values of `status` are never a task's progress.
        expect(status('status: stable\n')).toBe('planned');
        expect(status('status: Draft\n')).toBe('planned');
        expect(status('status: deprecated\n')).toBe('planned');
    });

    test('throws error for missing name', () => {
        const content = readTestFile('invalid_task_no_name.md');
        expect(() => parseTaskFromContent(content, 'test.md')).toThrow('Task must have a valid name field');
    });

    test('throws error for missing start', () => {
        const content = readTestFile('invalid_task_no_start.md');
        expect(() => parseTaskFromContent(content, 'test.md')).toThrow('Task must have a valid start date field');
    });

    test('throws error for bad date order', () => {
        const content = readTestFile('invalid_task_bad_dates.md');
        expect(() => parseTaskFromContent(content, 'test.md')).toThrow('Start date (2024-01-20) cannot be after end date (2024-01-15)');
    });
});

describe('validateTaskFrontmatter', () => {
    test('validates required fields', () => {
        expect(() => validateTaskFrontmatter({})).toThrow('Task must have a valid name field');
        expect(() => validateTaskFrontmatter({ name: 'Test' })).toThrow('Task must have a valid start date field');
    });

    test('validates date formats', () => {
        expect(() => validateTaskFrontmatter({ name: 'Test', start: 'invalid-date' })).toThrow('Start date must be in YYYY-MM-DD format');
        expect(() => validateTaskFrontmatter({ name: 'Test', start: '2024-01-15', end: 'invalid-date' })).toThrow('End date must be in YYYY-MM-DD format');
    });

    test('passes valid frontmatter', () => {
        expect(() => validateTaskFrontmatter({ name: 'Test', start: '2024-01-15' })).not.toThrow();
        expect(() => validateTaskFrontmatter({ name: 'Test', start: '2024-01-15', end: '2024-01-20' })).not.toThrow();
    });
});
describe('checkbox line helpers', () => {
    const { parseCheckboxLine, toggleCheckboxLine, isFenceLine } = require('../src/core/utils/taskUtils');

    it('recognizes all bullet syntaxes Obsidian renders as tasks', () => {
        expect(parseCheckboxLine('- [ ] a')).toEqual({ checked: false });
        expect(parseCheckboxLine('* [x] b')).toEqual({ checked: true });
        expect(parseCheckboxLine('+ [X] c')).toEqual({ checked: true });
        expect(parseCheckboxLine('1. [ ] d')).toEqual({ checked: false });
        expect(parseCheckboxLine('2) [x] e')).toEqual({ checked: true });
        expect(parseCheckboxLine('plain text')).toBeNull();
        expect(parseCheckboxLine('-[ ] no space')).toBeNull();
    });

    it('toggles checkbox state in place', () => {
        expect(toggleCheckboxLine('- [ ] task')).toBe('- [x] task');
        expect(toggleCheckboxLine('  * [X] task')).toBe('  * [ ] task');
        expect(toggleCheckboxLine('not a checkbox')).toBe('not a checkbox');
    });

    it('subtask counting skips fenced code blocks', () => {
        const content = ['- [ ] real', '```', '- [x] fake in fence', '```', '- [x] real done'].join('\n');
        const { parseTaskFromContent } = require('../src/core/utils/taskUtils');
        const task = parseTaskFromContent('---\nname: T\nstart: 2026-01-01\n---\n' + content, 'p/20260101_T.md');
        expect(task.totalSubtasks).toBe(2);
        expect(task.completedSubtasks).toBe(1);
        expect(isFenceLine('```')).toBe(true);
    });
});
