/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart2,
  Bell,
  BookOpen,
  BrainCircuit,
  Briefcase,
  Calendar,
  CheckSquare,
  Clock,
  Compass,
  CreditCard,
  DollarSign,
  Dumbbell,
  FileText,
  Flame,
  Gift,
  GraduationCap,
  Grid,
  Heart,
  History,
  Home,
  Hourglass,
  ListOrdered,
  MapPin,
  PiggyBank,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sunrise,
  Target,
  Timer,
  Utensils,
  X,
  Scale,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActiveView } from '../../types';
import { calculateBirthdayInfo, formatReadableDate } from '../../utils/helpers';
import { formatShortcut } from '../../utils/shortcuts';

interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  icon: LucideIcon;
  action: () => void;
}

interface NavigationCommand {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  view: ActiveView;
}

function getSearchableText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(getSearchableText).join(' ');
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([key]) => !['id', 'isDemo', 'attachments', 'dataUrl'].includes(key))
      .map(([, item]) => getSearchableText(item))
      .join(' ');
  }
  return '';
}

const NAVIGATION_COMMANDS: NavigationCommand[] = [
  { id: 'day', title: 'My Day', subtitle: 'Your dashboard and daily overview', icon: Sunrise, view: 'day' },
  { id: 'tasks', title: 'Tasks & Projects', subtitle: 'Task lists and project board', icon: CheckSquare, view: 'tasks' },
  { id: 'calendar', title: 'Calendar', subtitle: 'Events and schedule', icon: Calendar, view: 'calendar' },
  { id: 'habits', title: 'Habits', subtitle: 'Habit tracking and check-ins', icon: Flame, view: 'habits' },
  { id: 'notes', title: 'Notes', subtitle: 'Notes, ideas, and journal', icon: FileText, view: 'notes' },
  { id: 'focus', title: 'Focus', subtitle: 'Focus timer and sessions', icon: Timer, view: 'focus' },
  { id: 'finances', title: 'Finance', subtitle: 'Expenses and cash flow', icon: DollarSign, view: 'finances' },
  { id: 'briefing', title: 'Daily Briefing', subtitle: 'Priorities, schedule, and habits', icon: Sunrise, view: 'briefing' },
  { id: 'routines', title: 'Routines', subtitle: 'Morning and evening routines', icon: Sparkles, view: 'routines' },
  { id: 'eisenhower', title: 'Eisenhower Matrix', subtitle: 'Urgency and importance matrix', icon: Grid, view: 'eisenhower' },
  { id: 'timeblocking', title: 'Time Blocking', subtitle: 'Plan time for focused work', icon: Clock, view: 'timeblocking' },
  { id: 'reviews', title: 'Weekly & Monthly Reviews', subtitle: 'Review progress and reflect', icon: Compass, view: 'reviews' },
  { id: 'countdowns', title: 'Countdown Center', subtitle: 'Upcoming milestones and dates', icon: Hourglass, view: 'countdowns' },
  { id: 'birthdays', title: 'Birthdays', subtitle: 'People and birthday reminders', icon: Gift, view: 'birthdays' },
  { id: 'special_dates', title: 'Special Dates', subtitle: 'Important relationship dates', icon: Heart, view: 'special_dates' },
  { id: 'goals', title: 'Goals & Milestones', subtitle: 'Long-term goals and progress', icon: Target, view: 'goals' },
  { id: 'bucket_list', title: 'Bucket List', subtitle: 'Experiences you want to pursue', icon: ListOrdered, view: 'bucket_list' },
  { id: 'timeline', title: 'Life Timeline', subtitle: 'Memories and milestones', icon: History, view: 'timeline' },
  { id: 'decisions', title: 'Decision Journal', subtitle: 'Decisions and reflections', icon: Scale, view: 'decisions' },
  { id: 'savings', title: 'Savings Goals', subtitle: 'Track savings progress', icon: PiggyBank, view: 'savings' },
  { id: 'wishlist', title: 'Wishlist & Purchases', subtitle: 'Plan future purchases', icon: ShoppingBag, view: 'wishlist' },
  { id: 'subscriptions', title: 'Subscriptions', subtitle: 'Manage recurring subscriptions', icon: CreditCard, view: 'subscriptions' },
  { id: 'fitness', title: 'Workouts & Fitness', subtitle: 'Workout logs and fitness goals', icon: Dumbbell, view: 'fitness' },
  { id: 'wellness', title: 'Wellness & Sleep', subtitle: 'Wellness logs and sleep', icon: Heart, view: 'wellness' },
  { id: 'reading', title: 'Reading Tracker', subtitle: 'Books and reading progress', icon: BookOpen, view: 'reading' },
  { id: 'meals', title: 'Meal Planner', subtitle: 'Meals and nutrition tracking', icon: Utensils, view: 'meals' },
  { id: 'chores', title: 'Household Chores', subtitle: 'Recurring home tasks', icon: Home, view: 'chores' },
  { id: 'student', title: 'Student Dashboard', subtitle: 'Courses and assignments', icon: GraduationCap, view: 'student' },
  { id: 'skills', title: 'Skills & Certifications', subtitle: 'Skills and credentials', icon: Award, view: 'skills' },
  { id: 'career', title: 'Career & Jobs', subtitle: 'Job applications and pipeline', icon: Briefcase, view: 'career' },
  { id: 'knowledge', title: 'Knowledge Hub', subtitle: 'Saved resources and concepts', icon: BrainCircuit, view: 'knowledge' },
  { id: 'travel', title: 'Travel Planner', subtitle: 'Trips, itineraries, and packing', icon: MapPin, view: 'travel' },
  { id: 'vault', title: 'Document Vault', subtitle: 'Important personal documents', icon: ShieldCheck, view: 'vault' },
  { id: 'analytics', title: 'Analytics', subtitle: 'Activity and progress insights', icon: BarChart2, view: 'analytics' },
  { id: 'settings', title: 'Settings & Backup', subtitle: 'Preferences and account data', icon: Settings, view: 'settings' },
];

export const GlobalSearchModal: React.FC = () => {
  const {
    isSearchOpen,
    setIsSearchOpen,
    tasks,
    events,
    birthdays,
    notes,
    habits,
    habitCheckins,
    focusSessions,
    notifications,
    goals,
    bucketList,
    timelineMemories,
    specialDates,
    studentCourses,
    skillsCerts,
    jobApplications,
    knowledgeItems,
    expenses,
    savingsGoals,
    wishlist,
    subscriptions,
    workouts,
    wellnessLogs,
    readingBooks,
    tripPlans,
    mealPlans,
    householdChores,
    vaultDocuments,
    decisionItems,
    reviewRecords,
    setActiveView,
    setEditingTask,
    setEditingEvent,
    setEditingBirthday,
    setEditingNote,
    setEditingHabit,
    startTimer,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const normalizedQuery = query.trim().toLowerCase();

  const commands = useMemo<SearchItem[]>(() => {
    const items = NAVIGATION_COMMANDS.map((command) => ({
      id: command.id,
      title: command.title,
      subtitle: command.subtitle,
      icon: command.icon,
      type: 'section',
      action: () => setActiveView(command.view),
    }));

    items.push({
      id: 'start-focus-session',
      title: 'Start a focus session',
      subtitle: 'Start the Pomodoro timer and open Focus',
      icon: Timer,
      type: 'action',
      action: () => {
        startTimer();
        setActiveView('focus');
      },
    });

    return items;
  }, [setActiveView, startTimer]);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];

    const results: SearchItem[] = commands
      .filter((command) =>
        `${command.title} ${command.subtitle}`.toLowerCase().includes(normalizedQuery)
      );

    const addRecords = <T extends { id: string },>(
      records: T[],
      type: string,
      view: ActiveView | ((record: T) => ActiveView),
      icon: LucideIcon,
      title: (record: T) => string,
      subtitle: (record: T) => string,
      openRecord?: (record: T) => void
    ) => {
      records.forEach((record) => {
        if (!getSearchableText(record).toLowerCase().includes(normalizedQuery)) return;
        results.push({
          id: `${type}:${record.id}`,
          title: title(record),
          subtitle: `${type} • ${subtitle(record)}`,
          type,
          icon,
          action: () => {
            setActiveView(typeof view === 'function' ? view(record) : view);
            openRecord?.(record);
          },
        });
      });
    };

    addRecords(tasks, 'Task', 'tasks', CheckSquare, (task) => task.title,
      (task) => `Due ${formatReadableDate(task.dueDate)} • ${task.status}`,
      setEditingTask);
    addRecords(events, 'Event', 'calendar', Calendar, (event) => event.title,
      (event) => `${event.date} ${event.startTime || ''}`.trim(),
      setEditingEvent);
    addRecords(birthdays, 'Birthday', 'birthdays', Gift, (birthday) => birthday.name,
      (birthday) => {
        const info = calculateBirthdayInfo(birthday);
        return `In ${info.daysUntil} days • ${info.formattedDate}`;
      },
      setEditingBirthday);
    addRecords(notes, 'Note', 'notes', FileText, (note) => note.title || 'Untitled note',
      (note) => note.content.slice(0, 70),
      setEditingNote);
    addRecords(habits, 'Habit', 'habits', Flame, (habit) => habit.title,
      (habit) => `${habit.frequency} • ${habit.category}`,
      setEditingHabit);
    addRecords(habitCheckins, 'Habit check-in', 'habits', Flame,
      (checkin) => habits.find((habit) => habit.id === checkin.habitId)?.title ?? 'Habit check-in',
      (checkin) => `${checkin.date} • ${checkin.completed ? 'completed' : 'not completed'}`);
    addRecords(focusSessions, 'Focus session', 'focus', Timer,
      (session) => session.taskTitle || 'Focus session',
      (session) => `${session.timestamp.slice(0, 10)} • ${session.duration} min • ${session.type}`);
    addRecords(notifications, 'Notification', (notification) => notification.linkView ?? 'day', Bell,
      (notification) => notification.title,
      (notification) => notification.message);
    addRecords(goals, 'Goal', 'goals', Target, (goal) => goal.title,
      (goal) => `${goal.progress}% • ${goal.category}`);
    addRecords(bucketList, 'Bucket list', 'bucket_list', ListOrdered, (item) => item.title,
      (item) => `${item.category}${item.targetYear ? ` • ${item.targetYear}` : ''}`);
    addRecords(timelineMemories, 'Memory', 'timeline', History, (memory) => memory.title,
      (memory) => `${memory.date} • ${memory.category}`);
    addRecords(specialDates, 'Special date', 'special_dates', Heart, (item) => item.personName,
      (item) => `${item.date} • ${item.type}`);
    addRecords(studentCourses, 'Course', 'student', GraduationCap, (course) => course.name,
      (course) => `${course.code} • ${course.semester}`);
    addRecords(skillsCerts, 'Skill or certification', 'skills', Award, (item) => item.name,
      (item) => `${item.type} • ${item.status}`);
    addRecords(jobApplications, 'Job application', 'career', Briefcase,
      (job) => `${job.role} at ${job.company}`,
      (job) => `${job.status} • ${job.appliedDate}`);
    addRecords(knowledgeItems, 'Knowledge', 'knowledge', BrainCircuit, (item) => item.title,
      (item) => `${item.category} • ${item.summary.slice(0, 60)}`);
    addRecords(expenses, 'Transaction', 'finances', DollarSign, (expense) => expense.description,
      (expense) => `${expense.date} • ${expense.category} • ${expense.amount}`);
    addRecords(savingsGoals, 'Savings goal', 'savings', PiggyBank, (goal) => goal.title,
      (goal) => `${goal.currentAmount} of ${goal.targetAmount}`);
    addRecords(wishlist, 'Wishlist item', 'wishlist', ShoppingBag, (item) => item.title,
      (item) => `${item.priority} priority • ${item.estimatedCost}`);
    addRecords(subscriptions, 'Subscription', 'subscriptions', CreditCard, (item) => item.name,
      (item) => `${item.billingCycle} • ${item.amount} • ${item.nextRenewal}`);
    addRecords(workouts, 'Workout', 'fitness', Dumbbell,
      (workout) => workout.workoutType,
      (workout) => `${workout.date} • ${workout.durationMinutes} min`);
    addRecords(wellnessLogs, 'Wellness log', 'wellness', Heart,
      (log) => `Wellness log • ${log.date}`,
      (log) => `${log.sleepHours} hours sleep • mood ${log.mood}`);
    addRecords(readingBooks, 'Book', 'reading', BookOpen, (book) => book.title,
      (book) => `By ${book.author} • ${book.currentPage}/${book.totalPages} pages`);
    addRecords(tripPlans, 'Trip', 'travel', Compass, (trip) => trip.destination,
      (trip) => `${trip.startDate} to ${trip.endDate} • ${trip.status}`);
    addRecords(mealPlans, 'Meal', 'meals', Utensils, (meal) => meal.dishName,
      (meal) => `${meal.date} • ${meal.mealType}`);
    addRecords(householdChores, 'Chore', 'chores', Home, (chore) => chore.title,
      (chore) => `${chore.room} • due ${chore.nextDue}`);
    addRecords(vaultDocuments, 'Vault document', 'vault', ShieldCheck, (document) => document.title,
      (document) => `${document.category}${document.documentNumber ? ` • ${document.documentNumber}` : ''}`);
    addRecords(decisionItems, 'Decision', 'decisions', Scale, (decision) => decision.title,
      (decision) => decision.decisionDate);
    addRecords(reviewRecords, 'Review', 'reviews', Compass,
      (review) => `${review.periodType} review • ${review.periodDate}`,
      (review) => `${review.rating}/5 rating`);

    return results;
  }, [
    normalizedQuery,
    commands,
    tasks,
    events,
    birthdays,
    notes,
    habits,
    habitCheckins,
    focusSessions,
    notifications,
    goals,
    bucketList,
    timelineMemories,
    specialDates,
    studentCourses,
    skillsCerts,
    jobApplications,
    knowledgeItems,
    expenses,
    savingsGoals,
    wishlist,
    subscriptions,
    workouts,
    wellnessLogs,
    readingBooks,
    tripPlans,
    mealPlans,
    householdChores,
    vaultDocuments,
    decisionItems,
    reviewRecords,
    setActiveView,
    setEditingTask,
    setEditingEvent,
    setEditingBirthday,
    setEditingNote,
    setEditingHabit,
  ]);

  const visibleItems = normalizedQuery ? searchResults : commands;
  const activeIndex = visibleItems.length
    ? Math.min(selectedIndex, visibleItems.length - 1)
    : 0;

  useEffect(() => {
    setSelectedIndex(0);
  }, [normalizedQuery, isSearchOpen]);

  const closePalette = () => setIsSearchOpen(false);

  const activateItem = (item: SearchItem) => {
    item.action();
    closePalette();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
    } else if (event.key === 'ArrowDown' && visibleItems.length > 0) {
      event.preventDefault();
      setSelectedIndex((index) => (index + 1) % visibleItems.length);
    } else if (event.key === 'ArrowUp' && visibleItems.length > 0) {
      event.preventDefault();
      setSelectedIndex((index) => (index - 1 + visibleItems.length) % visibleItems.length);
    } else if (event.key === 'Enter' && visibleItems[activeIndex]) {
      event.preventDefault();
      activateItem(visibleItems[activeIndex]);
    }
  };

  if (!isSearchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 backdrop-blur-xs sm:pt-24"
      onClick={closePalette}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global command centre"
        className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-theme bg-card shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-theme p-4">
          <Search className="h-5 w-5 shrink-0 text-secondary-theme" />
          <input
            type="text"
            autoFocus
            aria-label="Search DayFlow"
            aria-controls="global-command-results"
            aria-activedescendant={visibleItems[activeIndex] ? `global-command-option-${activeIndex}` : undefined}
            placeholder="Search records or jump to a section..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="flex-1 bg-transparent text-sm font-medium text-primary-theme placeholder:text-muted-theme focus:outline-hidden sm:text-base"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="rounded-lg p-2 text-secondary-theme hover:bg-card-hover"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <kbd className="rounded-md border border-theme bg-app px-2 py-1 text-[10px] font-mono text-secondary-theme">
              {formatShortcut('K')}
            </kbd>
          )}
        </div>

        <div id="global-command-results" role="listbox" aria-label="Command and search results" className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleItems.length === 0 ? (
            <div className="py-12 text-center text-secondary-theme">
              <Search className="mx-auto mb-2 h-8 w-8 text-secondary-theme/40" />
              <p className="text-sm font-semibold text-primary-theme">No matching records found</p>
              <p className="mt-0.5 text-xs text-secondary-theme">Try another keyword or a section name.</p>
            </div>
          ) : (
            <>
              <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-secondary-theme">
                {normalizedQuery ? 'Search results' : 'Jump to a section'}
              </p>
              {visibleItems.map((item, index) => {
                const Icon = item.icon;
                const selected = index === activeIndex;
                return (
                  <button
                    key={item.id}
                    id={`global-command-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => activateItem(item)}
                    className={`group flex w-full items-center justify-between rounded-2xl p-3 text-left transition-colors ${
                      selected ? 'bg-card-hover' : 'hover:bg-card-hover'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="shrink-0 rounded-xl border border-theme bg-app p-2 text-accent-theme">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-bold text-primary-theme sm:text-sm">{item.title}</span>
                          <span className="shrink-0 rounded-md border border-theme bg-app px-1.5 py-0.5 text-[9px] font-bold uppercase text-secondary-theme">
                            {item.type}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-secondary-theme">{item.subtitle}</p>
                      </div>
                    </div>
                    <ArrowRight className={`h-4 w-4 shrink-0 text-secondary-theme ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />
                  </button>
                );
              })}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-theme bg-app/50 p-3 text-[11px] text-secondary-theme">
          <span>Navigate with ↑ ↓ · Select with Enter · Close with Esc</span>
          <kbd className="rounded border border-theme bg-card px-1.5 py-0.5 font-mono">{formatShortcut('K')}</kbd>
        </div>
      </div>
    </div>
  );
};
