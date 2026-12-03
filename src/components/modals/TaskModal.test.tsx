// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Task } from '../../types';

const appContext = vi.hoisted(() => ({
  addTask: vi.fn(),
  updateTask: vi.fn(),
  settings: { defaultTaskPriority: 'medium' as const },
}));

vi.mock('../../context/AppContext', () => ({ useApp: () => appContext }));

import { TaskModal } from './TaskModal';

afterEach(cleanup);

const overdueTask: Task = {
  id: 'missed-task',
  title: 'Send the report',
  description: '',
  dueDate: '2000-01-01',
  dueTime: '09:00',
  priority: 'low',
  status: 'todo',
  category: 'Work',
  tags: [],
  subtasks: [],
  recurrence: 'none',
  reminder: true,
  createdAt: '1999-12-01T00:00:00.000Z',
};

describe('TaskModal reminders and accountability', () => {
  beforeEach(() => {
    appContext.addTask.mockReset().mockResolvedValue(overdueTask);
    appContext.updateTask.mockReset().mockResolvedValue(undefined);
  });

  it('submits the missed reason and optional explanation once, then allows task editing', async () => {
    render(<TaskModal isOpen onClose={vi.fn()} task={overdueTask} />);

    expect(screen.getByRole('dialog', { name: /Why couldn't you complete this task/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Forgot about it' }));
    fireEvent.change(screen.getByLabelText('Optional explanation'), { target: { value: 'A customer escalation' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & continue' }));

    await waitFor(() => expect(appContext.updateTask).toHaveBeenCalledTimes(1));
    const savedTask = appContext.updateTask.mock.calls[0][0] as Task;
    expect(savedTask.accountability?.reason).toBe('forgot');
    expect(savedTask.accountability?.explanation).toBe('A customer escalation');
    expect(savedTask.accountability?.originalDeadlineAt).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /Why couldn't you complete this task/ })).toBeNull();
    expect(screen.getByText('Edit Task')).toBeTruthy();
  });

  it('preserves legacy reminders when editing and defaults new tasks to no notifications', () => {
    const { rerender } = render(<TaskModal isOpen onClose={vi.fn()} task={{ ...overdueTask, accountability: {
      originalDeadlineAt: '2000-01-01T09:00:00.000Z',
      missedAt: '2000-01-01T09:00:00.000Z',
      reason: 'forgot',
      submittedAt: '2000-01-01T10:00:00.000Z',
    } }} />);
    expect(screen.getByLabelText('Notification')).toHaveProperty('value', 'reminder');
    expect(screen.getByLabelText('Reminder timing')).toHaveProperty('value', '15');

    rerender(<TaskModal isOpen onClose={vi.fn()} />);
    expect(screen.getByLabelText('Notification')).toHaveProperty('value', 'none');
  });
});
