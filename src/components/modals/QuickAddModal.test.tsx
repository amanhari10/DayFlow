// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickAddModal } from './QuickAddModal';

const appContext = vi.hoisted(() => ({
  isQuickAddOpen: true,
  setIsQuickAddOpen: vi.fn(),
  quickAddTab: 'task' as string,
  addTask: vi.fn(),
  addEvent: vi.fn(),
  addBirthday: vi.fn(),
  addHabit: vi.fn(),
  addNote: vi.fn(),
}));

vi.mock('../../context/AppContext', () => ({ useApp: () => appContext }));

afterEach(cleanup);

describe('QuickAddModal capture actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appContext.addTask.mockResolvedValue(undefined);
    appContext.addNote.mockResolvedValue(undefined);
  });

  it('saves reminders through task persistence with an enabled reminder deadline', async () => {
    appContext.quickAddTab = 'reminder';
    render(<QuickAddModal />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Reminder title' }), {
      target: { value: 'Call the dentist' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Reminder' }));

    await waitFor(() => expect(appContext.addTask).toHaveBeenCalledTimes(1));
    expect(appContext.addTask).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Call the dentist',
      dueTime: '09:00',
      reminder: true,
      reminderMode: 'reminder',
      reminderMinutesBefore: 15,
    }));
    expect(appContext.setIsQuickAddOpen).toHaveBeenCalledWith(false);
  });

  it('stores captured ideas as ideas-category notes', async () => {
    appContext.quickAddTab = 'idea';
    render(<QuickAddModal />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Idea title' }), {
      target: { value: 'A better weekly review' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Idea details' }), {
      target: { value: 'Summarize unfinished tasks automatically.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Idea' }));

    await waitFor(() => expect(appContext.addNote).toHaveBeenCalledTimes(1));
    expect(appContext.addNote).toHaveBeenCalledWith(expect.objectContaining({
      title: 'A better weekly review',
      content: 'Summarize unfinished tasks automatically.',
      category: 'ideas',
    }));
    expect(appContext.setIsQuickAddOpen).toHaveBeenCalledWith(false);
  });

  it('keeps a reminder draft open and displays persistence errors', async () => {
    appContext.quickAddTab = 'reminder';
    appContext.addTask.mockRejectedValue(new Error('Connection unavailable'));
    render(<QuickAddModal />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Reminder title' }), {
      target: { value: 'Submit the form' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Reminder' }));

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Connection unavailable');
    expect(appContext.setIsQuickAddOpen).not.toHaveBeenCalled();
  });
});
