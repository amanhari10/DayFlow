// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GlobalSearchModal } from './GlobalSearchModal';

const appContext = vi.hoisted(() => ({
  isSearchOpen: true,
  setIsSearchOpen: vi.fn(),
  tasks: [{
    id: 'task-1',
    title: 'Prepare weekly report',
    description: 'Send the draft to the team',
    dueDate: '2026-12-31',
    dueTime: undefined,
    priority: 'medium',
    status: 'todo',
    category: 'Work',
    tags: [],
    subtasks: [],
    recurrence: 'none',
    reminder: false,
    createdAt: '2026-12-01T00:00:00.000Z',
  }],
  events: [],
  birthdays: [],
  notes: [],
  habits: [],
  habitCheckins: [],
  focusSessions: [],
  notifications: [],
  goals: [],
  bucketList: [],
  timelineMemories: [],
  specialDates: [],
  studentCourses: [],
  skillsCerts: [],
  jobApplications: [],
  knowledgeItems: [{
    id: 'knowledge-1',
    title: 'Design systems handbook',
    sourceUrl: '',
    category: 'article',
    summary: 'Patterns for building consistent interfaces',
    tags: [],
    keyTakeaways: [],
    createdAt: '2026-12-01T00:00:00.000Z',
  }],
  expenses: [],
  savingsGoals: [],
  wishlist: [],
  subscriptions: [],
  workouts: [],
  wellnessLogs: [],
  readingBooks: [],
  tripPlans: [],
  mealPlans: [],
  householdChores: [],
  vaultDocuments: [],
  decisionItems: [],
  reviewRecords: [],
  setActiveView: vi.fn(),
  setEditingTask: vi.fn(),
  setEditingEvent: vi.fn(),
  setEditingBirthday: vi.fn(),
  setEditingNote: vi.fn(),
  setEditingHabit: vi.fn(),
  startTimer: vi.fn(),
}));

vi.mock('../../context/AppContext', () => ({ useApp: () => appContext }));

afterEach(cleanup);

describe('GlobalSearchModal command centre', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('offers navigation to major sections and opens the selected section', () => {
    render(<GlobalSearchModal />);

    fireEvent.click(screen.getByRole('option', { name: /Finance/ }));

    expect(appContext.setActiveView).toHaveBeenCalledWith('finances');
    expect(appContext.setIsSearchOpen).toHaveBeenCalledWith(false);
  });

  it('searches records in other modules and selects results with the keyboard', () => {
    render(<GlobalSearchModal />);
    const input = screen.getByRole('textbox', { name: 'Search DayFlow' });

    fireEvent.change(input, { target: { value: 'design systems' } });
    expect(screen.getByRole('option', { name: /Design systems handbook/ })).toBeTruthy();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(appContext.setActiveView).toHaveBeenCalledWith('knowledge');
    expect(appContext.setIsSearchOpen).toHaveBeenCalledWith(false);
  });

  it('opens matching tasks in the existing editor and closes with Escape', () => {
    render(<GlobalSearchModal />);
    const input = screen.getByRole('textbox', { name: 'Search DayFlow' });

    fireEvent.change(input, { target: { value: 'weekly report' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(appContext.setActiveView).toHaveBeenCalledWith('tasks');
    expect(appContext.setEditingTask).toHaveBeenCalledWith(appContext.tasks[0]);
    expect(appContext.setIsSearchOpen).toHaveBeenCalledWith(false);

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(appContext.setIsSearchOpen).toHaveBeenCalledTimes(2);
  });
});
