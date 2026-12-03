import type { MissedTaskReason, Priority, Task, TaskAccountability, TaskReminderMode } from '../types';

const PRIORITY_ORDER: Priority[] = ['low', 'medium', 'high', 'urgent'];

export interface ScheduledTaskNotification {
  id: string;
  type: 'reminder' | 'alarm' | 'overdue';
  dueAt: string;
  deadlineAt: string;
}

export function getTaskReminderMode(task: Pick<Task, 'reminder' | 'reminderMode'>): TaskReminderMode {
  return task.reminderMode ?? (task.reminder ? 'reminder' : 'none');
}

export function getTaskDeadline(task: Pick<Task, 'dueDate' | 'dueTime' | 'deadlineAt'>): Date | null {
  if (task.deadlineAt) {
    const deadline = new Date(task.deadlineAt);
    if (!Number.isNaN(deadline.getTime())) return deadline;
  }

  const deadline = new Date(`${task.dueDate}T${task.dueTime || '23:59'}:00`);
  return Number.isNaN(deadline.getTime()) ? null : deadline;
}

function localDateTimeToUtc(date: string, time: string, timezone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match || !timeMatch) throw new Error('Task deadline must have a valid date and time.');

  const [, year, month, day] = match.map(Number);
  const [, hours, minutes] = timeMatch.map(Number);
  const desiredUtc = Date.UTC(year, month - 1, day, hours, minutes);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  let candidate = desiredUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(candidate));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute)
    );
    const difference = desiredUtc - representedUtc;
    if (difference === 0) return new Date(candidate);
    candidate += difference;
  }

  throw new Error(`The selected time does not exist in ${timezone} because of a daylight-saving change.`);
}

export function prepareTaskDeadline<T extends Pick<Task, 'dueDate' | 'dueTime' | 'dueTimezone'>>(
  task: T
): T & Pick<Task, 'dueTimezone' | 'deadlineAt'> {
  const dueTimezone = task.dueTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const deadline = localDateTimeToUtc(task.dueDate, task.dueTime || '23:59', dueTimezone);
  return { ...task, dueTimezone, deadlineAt: deadline.toISOString() };
}

export function isTaskOverdue(task: Task, now = new Date()): boolean {
  if (task.status === 'completed') return false;
  const deadline = getTaskDeadline(task);
  return deadline !== null && deadline.getTime() < now.getTime();
}

export function getEffectiveTaskPriority(task: Task, now = new Date()): Priority {
  if (!isTaskOverdue(task, now)) return task.priority;
  const index = PRIORITY_ORDER.indexOf(task.priority);
  return PRIORITY_ORDER[Math.min(index + 1, PRIORITY_ORDER.length - 1)];
}

export function getTaskNotificationSchedule(
  task: Task,
  now = new Date()
): ScheduledTaskNotification[] {
  if (task.status === 'completed') return [];
  const deadline = getTaskDeadline(task);
  if (!deadline) return [];

  const deadlineAt = deadline.toISOString();
  const mode = getTaskReminderMode(task);
  const schedule: ScheduledTaskNotification[] = [];
  const add = (type: ScheduledTaskNotification['type'], dueAt: Date) => {
    schedule.push({
      id: `${task.id}:${type}:${deadlineAt}`,
      type,
      dueAt: dueAt.toISOString(),
      deadlineAt,
    });
  };

  if ((mode === 'reminder' || mode === 'both') && task.reminderMinutesBefore) {
    const reminderAt = new Date(deadline.getTime() - task.reminderMinutesBefore * 60_000);
    if (reminderAt > now) add('reminder', reminderAt);
  }
  if ((mode === 'alarm' || mode === 'both') && deadline > now) add('alarm', deadline);
  add('overdue', deadline > now ? deadline : now);

  return schedule;
}

export function createTaskAccountability(
  task: Task,
  reason: MissedTaskReason,
  explanation: string,
  submittedAt = new Date()
): TaskAccountability | null {
  const deadline = getTaskDeadline(task);
  if (!deadline) return null;
  return {
    originalDeadlineAt: deadline.toISOString(),
    missedAt: deadline.toISOString(),
    reason,
    explanation: explanation.trim() || undefined,
    submittedAt: submittedAt.toISOString(),
  };
}
