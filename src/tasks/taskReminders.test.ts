import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import {
  createTaskAccountability,
  getEffectiveTaskPriority,
  getTaskNotificationSchedule,
  isTaskOverdue,
  prepareTaskDeadline,
} from './taskReminders';

const createTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  title: 'Buy groceries',
  description: '',
  dueDate: '2026-12-04',
  dueTime: '18:00',
  priority: 'low',
  status: 'todo',
  category: 'Personal',
  tags: [],
  subtasks: [],
  recurrence: 'none',
  reminder: false,
  reminderMode: 'none',
  reminderMinutesBefore: 30,
  dueTimezone: 'Asia/Kolkata',
  deadlineAt: '2026-12-04T12:30:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

describe('task reminder and deadline helpers', () => {
  it.each([
    [5, '2026-12-04T12:25:00.000Z'],
    [15, '2026-12-04T12:15:00.000Z'],
    [30, '2026-12-04T12:00:00.000Z'],
    [60, '2026-12-04T11:30:00.000Z'],
  ] as const)('schedules a reminder %s minutes before the deadline', (minutes, dueAt) => {
    const schedule = getTaskNotificationSchedule(
      createTask({ reminder: true, reminderMode: 'both', reminderMinutesBefore: minutes }),
      new Date('2026-12-04T10:00:00.000Z')
    );
    expect(schedule.find((item) => item.type === 'reminder')?.dueAt).toBe(dueAt);
    expect(schedule.map((item) => item.type)).toEqual(['reminder', 'alarm', 'overdue']);
  });

  it('schedules alarms at the deadline, but no reminder when alarms are selected alone', () => {
    const schedule = getTaskNotificationSchedule(
      createTask({ reminder: false, reminderMode: 'alarm' }),
      new Date('2026-12-04T10:00:00.000Z')
    );
    expect(schedule.map(({ type }) => type)).toEqual(['alarm', 'overdue']);
    expect(schedule.find(({ type }) => type === 'alarm')?.dueAt).toBe('2026-12-04T12:30:00.000Z');
  });

  it('uses stable per-task and per-deadline notification identifiers to prevent duplicate jobs', () => {
    const task = createTask({ reminderMode: 'both' });
    const now = new Date('2026-12-04T10:00:00.000Z');
    const first = getTaskNotificationSchedule(task, now);
    const repeated = getTaskNotificationSchedule(task, now);
    expect(first.map(({ id }) => id)).toEqual(repeated.map(({ id }) => id));
    expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);

    const moved = getTaskNotificationSchedule(
      createTask({ ...task, dueTime: '19:00', deadlineAt: '2026-12-04T13:30:00.000Z' }),
      now
    );
    expect(moved[0].id).not.toBe(first[0].id);
  });

  it('does not send notifications after completion and creates overdue work once the deadline passes', () => {
    expect(getTaskNotificationSchedule(createTask({ status: 'completed' }), new Date('2026-12-05'))).toEqual([]);
    const overdueTask = createTask({ reminderMode: 'both' });
    const now = new Date('2026-12-04T12:31:00.000Z');
    expect(isTaskOverdue(overdueTask, now)).toBe(true);
    expect(getTaskNotificationSchedule(overdueTask, now).map(({ type }) => type)).toEqual(['overdue']);
  });

  it('escalates effective priority only while overdue without changing the saved priority', () => {
    const overdue = createTask({ priority: 'low' });
    const now = new Date('2026-12-04T12:31:00.000Z');
    expect(getEffectiveTaskPriority(overdue, now)).toBe('medium');
    expect(overdue.priority).toBe('low');
    expect(getEffectiveTaskPriority(createTask({ ...overdue, priority: 'urgent' }), now)).toBe('urgent');
    expect(getEffectiveTaskPriority(createTask({ ...overdue, status: 'completed' }), now)).toBe('low');
  });

  it('stores the deadline as an absolute timestamp using the task timezone', () => {
    const task = prepareTaskDeadline({
      dueDate: '2026-12-04',
      dueTime: '18:00',
      dueTimezone: 'Asia/Kolkata',
    });
    expect(task.deadlineAt).toBe('2026-12-04T12:30:00.000Z');
    expect(task.dueTimezone).toBe('Asia/Kolkata');
  });

  it('records an accountability reason against the original deadline', () => {
    const savedAt = new Date('2026-12-04T13:00:00.000Z');
    expect(createTaskAccountability(createTask(), 'unexpected_work', '  A production issue  ', savedAt)).toEqual({
      originalDeadlineAt: '2026-12-04T12:30:00.000Z',
      missedAt: '2026-12-04T12:30:00.000Z',
      reason: 'unexpected_work',
      explanation: 'A production issue',
      submittedAt: '2026-12-04T13:00:00.000Z',
    });
    expect(createTaskAccountability(createTask(), 'other', '  ', savedAt)?.explanation).toBeUndefined();
  });
});
