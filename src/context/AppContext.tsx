/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  Task,
  CalendarEvent,
  Birthday,
  Habit,
  HabitCheckin,
  Note,
  FocusSession,
  AppNotification,
  UserSettings,
  ActiveView,
  ThemeMode,
  AccentColor,
  FocusSessionType,
  BackupData,
  LifeGoal,
  BucketListItem,
  TimelineMemory,
  SpecialDate,
  StudentCourse,
  SkillCert,
  JobApplication,
  KnowledgeItem,
  ExpenseTransaction,
  SavingsGoal,
  WishlistItem,
  Subscription,
  WorkoutLog,
  WellnessLog,
  ReadingBook,
  TripPlan,
  MealPlanItem,
  HouseholdChore,
  VaultDocument,
  DecisionItem,
  ReviewRecord,
  JobStatus,
} from '../types';
import { db, STORES, StoreName } from '../db/indexedDB';
import type { Json } from '../auth/database.types';
import { supabaseClient } from '../auth/supabase';
import { DEFAULT_SETTINGS, generateSampleData } from '../db/sampleData';
import {
  getTodayDateString,
  getNextRecurringDate,
  triggerCelebration,
  calculateBirthdayInfo,
} from '../utils/helpers';
import { soundService } from '../utils/audio';
import { dispatchQuickAction, QuickActionTarget } from '../utils/shortcuts';
import { useAuth } from '../auth/AuthContext';
import {
  applyRealtimeChange,
  isStaleRealtimeVersion,
  parseRealtimeTimestamp,
  uniqueRecords,
} from './realtimeSync';
import {
  fetchStreakSnapshot,
  saveStreakActivity,
} from '../streaks/streakService';
import type { StreakActivityType, StreakSnapshot } from '../streaks/streakService';
import { prepareTaskDeadline } from '../tasks/taskReminders';
import { subscribeToTaskPushNotifications } from '../tasks/pushNotifications';
import { WALLPAPER_THEMES } from '../theme/wallpapers';

const QUICK_ACTION_TARGETS: Partial<Record<ActiveView, QuickActionTarget>> = {
  timeline: 'timeline',
  meals: 'meals',
  finances: 'finances',
  notes: 'notes',
  tasks: 'tasks',
  skills: 'skills',
};

type RealtimeRecord = {
  owner_id: string;
  store_name: string;
  record_id: string;
  data: Json;
  updated_at: string;
};

type RealtimePayload = {
  eventType: string;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
  commit_timestamp?: string;
};

type RealtimeCollectionAdapter = {
  apply: (recordId: string, record: Json | null) => void;
  replace: (records: Json[]) => void;
};

function createRealtimeCollectionAdapter<T extends { id: string }>(
  setRecords: React.Dispatch<React.SetStateAction<T[]>>
): RealtimeCollectionAdapter {
  return {
    apply: (recordId, record) => {
      setRecords((previous) =>
        applyRealtimeChange(previous, recordId, record as unknown as T | null)
      );
    },
    replace: (records) => setRecords(uniqueRecords(records as unknown as T[])),
  };
}

function getRealtimeRecordId(storeName: StoreName, data: Json): string | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const recordId = storeName === STORES.SETTINGS ? data.key : data.id;
  return typeof recordId === 'string' ? recordId : null;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || target.closest('input, textarea, select') !== null);
}

interface AppContextType {
  // Core Data
  tasks: Task[];
  events: CalendarEvent[];
  birthdays: Birthday[];
  habits: Habit[];
  habitCheckins: HabitCheckin[];
  notes: Note[];
  focusSessions: FocusSession[];
  notifications: AppNotification[];
  settings: UserSettings;
  isLoading: boolean;
  storageError: string | null;
  streak: StreakSnapshot | null;
  streakLoading: boolean;
  streakError: string | null;

  // Expansion Data
  goals: LifeGoal[];
  bucketList: BucketListItem[];
  timelineMemories: TimelineMemory[];
  specialDates: SpecialDate[];
  studentCourses: StudentCourse[];
  skillsCerts: SkillCert[];
  jobApplications: JobApplication[];
  knowledgeItems: KnowledgeItem[];
  expenses: ExpenseTransaction[];
  savingsGoals: SavingsGoal[];
  wishlist: WishlistItem[];
  subscriptions: Subscription[];
  workouts: WorkoutLog[];
  wellnessLogs: WellnessLog[];
  readingBooks: ReadingBook[];
  tripPlans: TripPlan[];
  mealPlans: MealPlanItem[];
  householdChores: HouseholdChore[];
  vaultDocuments: VaultDocument[];
  decisionItems: DecisionItem[];
  reviewRecords: ReviewRecord[];

  // Navigation & UI
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean | ((prev: boolean) => boolean)) => void;

  // Modals
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  isQuickAddOpen: boolean;
  setIsQuickAddOpen: (open: boolean) => void;
  quickAddTab: 'task' | 'event' | 'birthday' | 'habit' | 'note' | 'idea' | 'reminder' | 'goal' | 'expense' | 'reading';
  openQuickAddWithTab: (tab: 'task' | 'event' | 'birthday' | 'habit' | 'note' | 'idea' | 'reminder' | 'goal' | 'expense' | 'reading') => void;

  // Editing state for modals
  editingTask: Task | null;
  setEditingTask: (t: Task | null) => void;
  editingEvent: CalendarEvent | null;
  setEditingEvent: (e: CalendarEvent | null) => void;
  editingBirthday: Birthday | null;
  setEditingBirthday: (b: Birthday | null) => void;
  editingHabit: Habit | null;
  setEditingHabit: (h: Habit | null) => void;
  editingNote: Note | null;
  setEditingNote: (n: Note | null) => void;

  // Focus Timer
  timerMode: FocusSessionType;
  timeLeft: number;
  isTimerRunning: boolean;
  linkedTaskId: string | null;
  ambientSound: 'none' | 'rain' | 'white_noise';
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  skipTimer: () => void;
  changeTimerMode: (mode: FocusSessionType) => void;
  setLinkedTaskId: (id: string | null) => void;
  setAmbientSound: (sound: 'none' | 'rain' | 'white_noise') => void;

  // Core CRUD
  addTask: (task: Omit<Task, 'id' | 'createdAt'>) => Promise<Task>;
  updateTask: (task: Task) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  toggleTaskComplete: (id: string) => Promise<void>;
  moveTaskStatus: (id: string, status: Task['status']) => Promise<void>;

  addEvent: (event: Omit<CalendarEvent, 'id'>) => Promise<CalendarEvent>;
  updateEvent: (event: CalendarEvent) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;

  addBirthday: (bday: Omit<Birthday, 'id'>) => Promise<Birthday>;
  updateBirthday: (bday: Birthday) => Promise<void>;
  deleteBirthday: (id: string) => Promise<void>;

  addHabit: (habit: Omit<Habit, 'id' | 'createdAt'>) => Promise<Habit>;
  updateHabit: (habit: Habit) => Promise<void>;
  deleteHabit: (id: string) => Promise<void>;
  toggleHabitCheckin: (habitId: string, dateStr?: string) => Promise<void>;

  addNote: (note: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Note>;
  updateNote: (note: Note) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  togglePinNote: (id: string) => Promise<void>;

  // Expansion CRUD
  addGoal: (goal: Omit<LifeGoal, 'id'>) => Promise<LifeGoal>;
  updateGoal: (goal: LifeGoal) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;

  addBucketItem: (item: Omit<BucketListItem, 'id'>) => Promise<BucketListItem>;
  updateBucketItem: (item: BucketListItem) => Promise<void>;
  deleteBucketItem: (id: string) => Promise<void>;

  addMemory: (memory: Omit<TimelineMemory, 'id'>) => Promise<TimelineMemory>;
  updateMemory: (memory: TimelineMemory) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;

  addSpecialDate: (item: Omit<SpecialDate, 'id'>) => Promise<SpecialDate>;
  updateSpecialDate: (item: SpecialDate) => Promise<void>;
  deleteSpecialDate: (id: string) => Promise<void>;

  addCourse: (course: Omit<StudentCourse, 'id'>) => Promise<StudentCourse>;
  updateCourse: (course: StudentCourse) => Promise<void>;
  deleteCourse: (id: string) => Promise<void>;

  addSkillCert: (item: Omit<SkillCert, 'id'>) => Promise<SkillCert>;
  updateSkillCert: (item: SkillCert) => Promise<void>;
  deleteSkillCert: (id: string) => Promise<void>;

  addJob: (job: Omit<JobApplication, 'id'>) => Promise<JobApplication>;
  updateJob: (job: JobApplication) => Promise<void>;
  deleteJob: (id: string) => Promise<void>;
  updateJobStatus: (id: string, status: JobStatus) => Promise<void>;

  addKnowledge: (item: Omit<KnowledgeItem, 'id' | 'createdAt'>) => Promise<KnowledgeItem>;
  updateKnowledge: (item: KnowledgeItem) => Promise<void>;
  deleteKnowledge: (id: string) => Promise<void>;

  addExpense: (expense: Omit<ExpenseTransaction, 'id'>) => Promise<ExpenseTransaction>;
  updateExpense: (expense: ExpenseTransaction) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  addSavingsGoal: (goal: Omit<SavingsGoal, 'id'>) => Promise<SavingsGoal>;
  updateSavingsGoal: (goal: SavingsGoal) => Promise<void>;
  deleteSavingsGoal: (id: string) => Promise<void>;

  addWishlistItem: (item: Omit<WishlistItem, 'id'>) => Promise<WishlistItem>;
  updateWishlistItem: (item: WishlistItem) => Promise<void>;
  deleteWishlistItem: (id: string) => Promise<void>;

  addSubscription: (sub: Omit<Subscription, 'id'>) => Promise<Subscription>;
  updateSubscription: (sub: Subscription) => Promise<void>;
  deleteSubscription: (id: string) => Promise<void>;

  addWorkout: (wo: Omit<WorkoutLog, 'id'>) => Promise<WorkoutLog>;
  updateWorkout: (wo: WorkoutLog) => Promise<void>;
  deleteWorkout: (id: string) => Promise<void>;

  addWellnessLog: (log: Omit<WellnessLog, 'id'>) => Promise<WellnessLog>;
  updateWellnessLog: (log: WellnessLog) => Promise<void>;
  deleteWellnessLog: (id: string) => Promise<void>;

  addBook: (book: Omit<ReadingBook, 'id'>) => Promise<ReadingBook>;
  updateBook: (book: ReadingBook) => Promise<void>;
  deleteBook: (id: string) => Promise<void>;

  addTrip: (trip: Omit<TripPlan, 'id'>) => Promise<TripPlan>;
  updateTrip: (trip: TripPlan) => Promise<void>;
  deleteTrip: (id: string) => Promise<void>;

  addMeal: (meal: Omit<MealPlanItem, 'id'>) => Promise<MealPlanItem>;
  updateMeal: (meal: MealPlanItem) => Promise<void>;
  deleteMeal: (id: string) => Promise<void>;

  addChore: (chore: Omit<HouseholdChore, 'id'>) => Promise<HouseholdChore>;
  updateChore: (chore: HouseholdChore) => Promise<void>;
  deleteChore: (id: string) => Promise<void>;
  toggleChoreDone: (id: string) => Promise<void>;

  addVaultDoc: (doc: Omit<VaultDocument, 'id'>) => Promise<VaultDocument>;
  updateVaultDoc: (doc: VaultDocument) => Promise<void>;
  deleteVaultDoc: (id: string) => Promise<void>;

  addDecision: (dec: Omit<DecisionItem, 'id'>) => Promise<DecisionItem>;
  updateDecision: (dec: DecisionItem) => Promise<void>;
  deleteDecision: (id: string) => Promise<void>;

  addReview: (rev: Omit<ReviewRecord, 'id'>) => Promise<ReviewRecord>;
  updateReview: (rev: ReviewRecord) => Promise<void>;
  deleteReview: (id: string) => Promise<void>;

  // Routines & Preferences
  toggleMorningRoutineItem: (id: string) => Promise<void>;
  toggleEveningRoutineItem: (id: string) => Promise<void>;
  toggleModuleEnabled: (moduleKey: string) => Promise<void>;

  // Settings & Theme
  updateSettings: (newSettings: Partial<UserSettings>) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setAccentColor: (color: AccentColor) => Promise<void>;

  // Notifications
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  clearNotifications: () => Promise<void>;
  requestNotificationPermission: () => Promise<boolean>;

  // Backup & sample data
  loadSampleData: () => Promise<void>;
  purgeDemoData: () => Promise<Record<string, number>>;
  resetAllData: () => Promise<void>;
  exportBackup: () => Promise<BackupData>;
  importBackup: (backup: BackupData, mode?: 'replace' | 'merge') => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, user } = useAuth();
  const accountNameRef = useRef(profile?.full_name);
  // Base State
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [birthdays, setBirthdays] = useState<Birthday[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitCheckins, setHabitCheckins] = useState<HabitCheckin[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef(settings);
  const settingsWriteQueueRef = useRef(Promise.resolve());
  const realtimeVersionsRef = useRef(new Map<string, number>());

  // Expansion State
  const [goals, setGoals] = useState<LifeGoal[]>([]);
  const [bucketList, setBucketList] = useState<BucketListItem[]>([]);
  const [timelineMemories, setTimelineMemories] = useState<TimelineMemory[]>([]);
  const [specialDates, setSpecialDates] = useState<SpecialDate[]>([]);
  const [studentCourses, setStudentCourses] = useState<StudentCourse[]>([]);
  const [skillsCerts, setSkillsCerts] = useState<SkillCert[]>([]);
  const [jobApplications, setJobApplications] = useState<JobApplication[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseTransaction[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutLog[]>([]);
  const [wellnessLogs, setWellnessLogs] = useState<WellnessLog[]>([]);
  const [readingBooks, setReadingBooks] = useState<ReadingBook[]>([]);
  const [tripPlans, setTripPlans] = useState<TripPlan[]>([]);
  const [mealPlans, setMealPlans] = useState<MealPlanItem[]>([]);
  const [householdChores, setHouseholdChores] = useState<HouseholdChore[]>([]);
  const [vaultDocuments, setVaultDocuments] = useState<VaultDocument[]>([]);
  const [decisionItems, setDecisionItems] = useState<DecisionItem[]>([]);
  const [reviewRecords, setReviewRecords] = useState<ReviewRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakSnapshot | null>(null);
  const [streakLoading, setStreakLoading] = useState(true);
  const [streakError, setStreakError] = useState<string | null>(null);

  // Navigation & UI
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    return (localStorage.getItem('dayflow_active_view') as ActiveView) || 'day';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('dayflow_sidebar_collapsed') === 'true';
  });

  // Modals
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [quickAddTab, setQuickAddTab] = useState<'task' | 'event' | 'birthday' | 'habit' | 'note' | 'idea' | 'reminder' | 'goal' | 'expense' | 'reading'>('task');

  // Editing state
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [editingBirthday, setEditingBirthday] = useState<Birthday | null>(null);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  // Focus Timer state
  const [timerMode, setTimerMode] = useState<FocusSessionType>('focus');
  const [timeLeft, setTimeLeft] = useState<number>(settings.pomodoro.focusDuration * 60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [ambientSound, setAmbientSound] = useState<'none' | 'rain' | 'white_noise'>('none');
  const timerEndTimeRef = useRef<number | null>(null);
  const processedReminderIdsRef = useRef(new Set<string>());

  // Save active view & sidebar collapse
  useEffect(() => {
    try {
      localStorage.setItem('dayflow_active_view', activeView);
    } catch {}
  }, [activeView]);

  useEffect(() => {
    if (isLoading || !user?.id) return;
    const params = new URLSearchParams(window.location.search);
    const taskId = params.get('taskId');
    if (!taskId) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;

    setActiveView('tasks');
    setEditingTask(task);
    params.delete('taskId');
    params.delete('accountability');
    params.delete('view');
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
  }, [isLoading, tasks, user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem('dayflow_sidebar_collapsed', String(sidebarCollapsed));
    } catch {}
  }, [sidebarCollapsed]);

  // Apply Theme Mode & Accent to root element
  useEffect(() => {
    const root = document.documentElement;

    const applyTheme = () => {
      const mode = settings.themeMode;
      const isDark =
        mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };

    applyTheme();

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      if (settings.themeMode === 'system') applyTheme();
    };
    mediaQuery.addEventListener('change', listener);

    const accentClasses = ['accent-blue', 'accent-purple', 'accent-green', 'accent-orange', 'accent-rose'];
    accentClasses.forEach((cls) => root.classList.remove(cls));
    root.classList.add(`accent-${settings.accentColor}`);
    const wallpaper = WALLPAPER_THEMES.find((theme) => theme.id === settings.wallpaperTheme)
      ?? WALLPAPER_THEMES[0];
    root.dataset.wallpaperMode = settings.wallpaperMode;
    root.style.setProperty('--wallpaper-background', wallpaper.background);

    return () => mediaQuery.removeEventListener('change', listener);
  }, [settings.themeMode, settings.accentColor, settings.wallpaperTheme, settings.wallpaperMode]);

  // Persist settings
  const updateSettings = useCallback(
    async (newSettings: Partial<UserSettings>) => {
      const operation = settingsWriteQueueRef.current.then(async () => {
        const updated = { ...settingsRef.current, ...newSettings };
        await db.put(STORES.SETTINGS, { key: 'user_settings', value: updated });
        settingsRef.current = updated;
        setSettings(updated);
      });
      settingsWriteQueueRef.current = operation.catch(() => undefined);
      try {
        await operation;
        setStorageError(null);
      } catch (error) {
        console.error('Unable to save account settings:', error);
        setStorageError('Unable to save your account settings to Supabase. Check your connection and try again.');
        throw error;
      }
    },
    []
  );

  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      await updateSettings({ themeMode: mode });
    },
    [updateSettings]
  );

  const setAccentColor = useCallback(
    async (color: AccentColor) => {
      await updateSettings({ accentColor: color });
    },
    [updateSettings]
  );

  const persistStreakActivity = useCallback(
    async (activityType: StreakActivityType, storeName: StoreName, record: { id: string }): Promise<void> => {
      try {
        const updatedStreak = await saveStreakActivity(activityType, storeName, record);
        setStreak(updatedStreak);
        setStreakError(null);
        setStorageError((current) => current?.startsWith('Streak sync:') ? null : current);
      } catch (error) {
        console.error('Unable to save streak activity:', error);
        setStreakError('Unable to update your streak. Check your connection and try again.');
        setStorageError('Streak sync: Unable to save the qualifying activity and update your streak.');
        throw error;
      }
    },
    []
  );

  const openQuickAddWithTab = useCallback((tab: 'task' | 'event' | 'birthday' | 'habit' | 'note' | 'idea' | 'reminder' | 'goal' | 'expense' | 'reading') => {
    setQuickAddTab(tab);
    setIsQuickAddOpen(true);
  }, []);

  // Keyboard shortcuts (Cmd/Ctrl + K, Alt+Shift + N, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n') {
        if (isEditableTarget(e.target)) return;
        const target = QUICK_ACTION_TARGETS[activeView];
        e.preventDefault();
        if (target) dispatchQuickAction(target);
        else setIsQuickAddOpen(true);
        return;
      }

      const hasPrimaryModifier = e.metaKey || e.ctrlKey;
      if (hasPrimaryModifier && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsQuickAddOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeView]);

  // Load all data on mount
  useEffect(() => {
    let isMounted = true;
    const initializeData = async () => {
      try {
        setIsLoading(true);
        const [
          savedTasks,
          savedEvents,
          savedBirthdays,
          savedHabits,
          savedCheckins,
          savedNotes,
          savedSessions,
          savedNotifs,
          savedSettingsRecord,
          savedGoals,
          savedBucket,
          savedMemories,
          savedSpecialDates,
          savedCourses,
          savedSkills,
          savedJobs,
          savedKnowledge,
          savedExpenses,
          savedSavings,
          savedWishlist,
          savedSubs,
          savedWorkouts,
          savedWellness,
          savedBooks,
          savedTrips,
          savedMeals,
          savedChores,
          savedVault,
          savedDecisions,
          savedReviews,
        ] = await Promise.all([
          db.getAll<Task>(STORES.TASKS),
          db.getAll<CalendarEvent>(STORES.EVENTS),
          db.getAll<Birthday>(STORES.BIRTHDAYS),
          db.getAll<Habit>(STORES.HABITS),
          db.getAll<HabitCheckin>(STORES.HABIT_CHECKINS),
          db.getAll<Note>(STORES.NOTES),
          db.getAll<FocusSession>(STORES.FOCUS_SESSIONS),
          db.getAll<AppNotification>(STORES.NOTIFICATIONS),
          db.getById<{ key: string; value: UserSettings }>(STORES.SETTINGS, 'user_settings'),
          db.getAll<LifeGoal>(STORES.GOALS),
          db.getAll<BucketListItem>(STORES.BUCKET_LIST),
          db.getAll<TimelineMemory>(STORES.TIMELINE_MEMORIES),
          db.getAll<SpecialDate>(STORES.SPECIAL_DATES),
          db.getAll<StudentCourse>(STORES.STUDENT_COURSES),
          db.getAll<SkillCert>(STORES.SKILLS_CERTS),
          db.getAll<JobApplication>(STORES.JOB_APPLICATIONS),
          db.getAll<KnowledgeItem>(STORES.KNOWLEDGE_ITEMS),
          db.getAll<ExpenseTransaction>(STORES.EXPENSES),
          db.getAll<SavingsGoal>(STORES.SAVINGS_GOALS),
          db.getAll<WishlistItem>(STORES.WISHLIST),
          db.getAll<Subscription>(STORES.SUBSCRIPTIONS),
          db.getAll<WorkoutLog>(STORES.WORKOUTS),
          db.getAll<WellnessLog>(STORES.WELLNESS_LOGS),
          db.getAll<ReadingBook>(STORES.READING_BOOKS),
          db.getAll<TripPlan>(STORES.TRIP_PLANS),
          db.getAll<MealPlanItem>(STORES.MEAL_PLANS),
          db.getAll<HouseholdChore>(STORES.HOUSEHOLD_CHORES),
          db.getAll<VaultDocument>(STORES.VAULT_DOCUMENTS),
          db.getAll<DecisionItem>(STORES.DECISION_ITEMS),
          db.getAll<ReviewRecord>(STORES.REVIEW_RECORDS),
        ]);

        if (!isMounted) return;

        // If completely empty first launch, populate sample demo data
        if (savedTasks.length === 0 && savedGoals.length === 0 && savedHabits.length === 0) {
          const sample = generateSampleData();
          await Promise.all([
            db.putMany(STORES.TASKS, sample.tasks),
            db.putMany(STORES.EVENTS, sample.events),
            db.putMany(STORES.BIRTHDAYS, sample.birthdays),
            db.putMany(STORES.HABITS, sample.habits),
            db.putMany(STORES.HABIT_CHECKINS, sample.habitCheckins),
            db.putMany(STORES.NOTES, sample.notes),
            db.putMany(STORES.FOCUS_SESSIONS, sample.focusSessions),
            db.putMany(STORES.GOALS, sample.goals),
            db.putMany(STORES.BUCKET_LIST, sample.bucketList),
            db.putMany(STORES.TIMELINE_MEMORIES, sample.timelineMemories),
            db.putMany(STORES.SPECIAL_DATES, sample.specialDates),
            db.putMany(STORES.STUDENT_COURSES, sample.studentCourses),
            db.putMany(STORES.SKILLS_CERTS, sample.skillsCerts),
            db.putMany(STORES.JOB_APPLICATIONS, sample.jobApplications),
            db.putMany(STORES.KNOWLEDGE_ITEMS, sample.knowledgeItems),
            db.putMany(STORES.EXPENSES, sample.expenses),
            db.putMany(STORES.SAVINGS_GOALS, sample.savingsGoals),
            db.putMany(STORES.WISHLIST, sample.wishlist),
            db.putMany(STORES.SUBSCRIPTIONS, sample.subscriptions),
            db.putMany(STORES.WORKOUTS, sample.workouts),
            db.putMany(STORES.WELLNESS_LOGS, sample.wellnessLogs),
            db.putMany(STORES.READING_BOOKS, sample.readingBooks),
            db.putMany(STORES.TRIP_PLANS, sample.tripPlans),
            db.putMany(STORES.MEAL_PLANS, sample.mealPlans),
            db.putMany(STORES.HOUSEHOLD_CHORES, sample.householdChores),
            db.putMany(STORES.VAULT_DOCUMENTS, sample.vaultDocuments),
            db.putMany(STORES.DECISION_ITEMS, sample.decisionItems),
            db.putMany(STORES.REVIEW_RECORDS, sample.reviewRecords),
          ]);
          setTasks(sample.tasks);
          setEvents(sample.events);
          setBirthdays(sample.birthdays);
          setHabits(sample.habits);
          setHabitCheckins(sample.habitCheckins);
          setNotes(sample.notes);
          setFocusSessions(sample.focusSessions);
          setGoals(sample.goals);
          setBucketList(sample.bucketList);
          setTimelineMemories(sample.timelineMemories);
          setSpecialDates(sample.specialDates);
          setStudentCourses(sample.studentCourses);
          setSkillsCerts(sample.skillsCerts);
          setJobApplications(sample.jobApplications);
          setKnowledgeItems(sample.knowledgeItems);
          setExpenses(sample.expenses);
          setSavingsGoals(sample.savingsGoals);
          setWishlist(sample.wishlist);
          setSubscriptions(sample.subscriptions);
          setWorkouts(sample.workouts);
          setWellnessLogs(sample.wellnessLogs);
          setReadingBooks(sample.readingBooks);
          setTripPlans(sample.tripPlans);
          setMealPlans(sample.mealPlans);
          setHouseholdChores(sample.householdChores);
          setVaultDocuments(sample.vaultDocuments);
          setDecisionItems(sample.decisionItems);
          setReviewRecords(sample.reviewRecords);
        } else {
          setTasks(savedTasks);
          setEvents(savedEvents);
          setBirthdays(savedBirthdays);
          setHabits(savedHabits);
          setHabitCheckins(savedCheckins);
          setNotes(savedNotes);
          setFocusSessions(savedSessions);
          setGoals(savedGoals);
          setBucketList(savedBucket);
          setTimelineMemories(savedMemories);
          setSpecialDates(savedSpecialDates);
          setStudentCourses(savedCourses);
          setSkillsCerts(savedSkills);
          setJobApplications(savedJobs);
          setKnowledgeItems(savedKnowledge);
          setExpenses(savedExpenses);
          setSavingsGoals(savedSavings);
          setWishlist(savedWishlist);
          setSubscriptions(savedSubs);
          setWorkouts(savedWorkouts);
          setWellnessLogs(savedWellness);
          setReadingBooks(savedBooks);
          setTripPlans(savedTrips);
          setMealPlans(savedMeals);
          setHouseholdChores(savedChores);
          setVaultDocuments(savedVault);
          setDecisionItems(savedDecisions);
          setReviewRecords(savedReviews);
        }

        setNotifications(savedNotifs);
        const loadedSettings = {
          ...DEFAULT_SETTINGS,
          ...(savedSettingsRecord?.value ?? {}),
          ...(!savedSettingsRecord?.value && accountNameRef.current ? { name: accountNameRef.current } : {}),
        };
        settingsRef.current = loadedSettings;
        setSettings(loadedSettings);
      } catch (err) {
        console.error('Error initializing DayFlow data:', err);
        if (isMounted) {
          setStorageError(
            'Unable to load your account data from Supabase. Check your connection and account configuration, then reload.'
          );
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    initializeData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Keep this session's in-memory records aligned with its Supabase account.
  useEffect(() => {
    const client = supabaseClient;
    const userId = user?.id;
    if (!client || !userId || isLoading) return;

    let active = true;
    let refreshing = false;
    const pendingPayloads: RealtimePayload[] = [];
    realtimeVersionsRef.current.clear();

    const adapters: Partial<Record<StoreName, RealtimeCollectionAdapter>> = {
      [STORES.TASKS]: createRealtimeCollectionAdapter(setTasks),
      [STORES.EVENTS]: createRealtimeCollectionAdapter(setEvents),
      [STORES.BIRTHDAYS]: createRealtimeCollectionAdapter(setBirthdays),
      [STORES.HABITS]: createRealtimeCollectionAdapter(setHabits),
      [STORES.HABIT_CHECKINS]: createRealtimeCollectionAdapter(setHabitCheckins),
      [STORES.NOTES]: createRealtimeCollectionAdapter(setNotes),
      [STORES.FOCUS_SESSIONS]: createRealtimeCollectionAdapter(setFocusSessions),
      [STORES.NOTIFICATIONS]: createRealtimeCollectionAdapter(setNotifications),
      [STORES.GOALS]: createRealtimeCollectionAdapter(setGoals),
      [STORES.BUCKET_LIST]: createRealtimeCollectionAdapter(setBucketList),
      [STORES.TIMELINE_MEMORIES]: createRealtimeCollectionAdapter(setTimelineMemories),
      [STORES.SPECIAL_DATES]: createRealtimeCollectionAdapter(setSpecialDates),
      [STORES.STUDENT_COURSES]: createRealtimeCollectionAdapter(setStudentCourses),
      [STORES.SKILLS_CERTS]: createRealtimeCollectionAdapter(setSkillsCerts),
      [STORES.JOB_APPLICATIONS]: createRealtimeCollectionAdapter(setJobApplications),
      [STORES.KNOWLEDGE_ITEMS]: createRealtimeCollectionAdapter(setKnowledgeItems),
      [STORES.EXPENSES]: createRealtimeCollectionAdapter(setExpenses),
      [STORES.SAVINGS_GOALS]: createRealtimeCollectionAdapter(setSavingsGoals),
      [STORES.WISHLIST]: createRealtimeCollectionAdapter(setWishlist),
      [STORES.SUBSCRIPTIONS]: createRealtimeCollectionAdapter(setSubscriptions),
      [STORES.WORKOUTS]: createRealtimeCollectionAdapter(setWorkouts),
      [STORES.WELLNESS_LOGS]: createRealtimeCollectionAdapter(setWellnessLogs),
      [STORES.READING_BOOKS]: createRealtimeCollectionAdapter(setReadingBooks),
      [STORES.TRIP_PLANS]: createRealtimeCollectionAdapter(setTripPlans),
      [STORES.MEAL_PLANS]: createRealtimeCollectionAdapter(setMealPlans),
      [STORES.HOUSEHOLD_CHORES]: createRealtimeCollectionAdapter(setHouseholdChores),
      [STORES.VAULT_DOCUMENTS]: createRealtimeCollectionAdapter(setVaultDocuments),
      [STORES.DECISION_ITEMS]: createRealtimeCollectionAdapter(setDecisionItems),
      [STORES.REVIEW_RECORDS]: createRealtimeCollectionAdapter(setReviewRecords),
    };

    const setSettingsFromRecord = (record: Json | null) => {
      const value =
        record && typeof record === 'object' && !Array.isArray(record)
          ? record.value
          : null;
      const settingsValue =
        value && typeof value === 'object' && !Array.isArray(value)
          ? value
          : {};
      const loadedSettings: UserSettings = {
        ...DEFAULT_SETTINGS,
        ...settingsValue,
        ...(!record && accountNameRef.current ? { name: accountNameRef.current } : {}),
      };
      settingsRef.current = loadedSettings;
      setSettings(loadedSettings);
    };

    const recordVersionKey = (storeName: StoreName, recordId: string) =>
      JSON.stringify([userId, storeName, recordId]);

    const applyPayload = (payload: RealtimePayload) => {
      const isDelete = payload.eventType === 'DELETE';
      const row = isDelete ? payload.old : payload.new;
      if (row.owner_id !== userId) return;

      const storeName = row.store_name;
      if (
        typeof storeName !== 'string'
        || !(Object.values(STORES) as string[]).includes(storeName)
        || typeof row.record_id !== 'string'
      ) {
        return;
      }

      const typedStoreName = storeName as StoreName;
      const recordId = row.record_id;
      const timestamp =
        typeof payload.commit_timestamp === 'string'
          ? parseRealtimeTimestamp(payload.commit_timestamp)
          : typeof row.updated_at === 'string'
            ? parseRealtimeTimestamp(row.updated_at)
            : Number.NaN;
      const versionKey = recordVersionKey(typedStoreName, recordId);
      const previousVersion = realtimeVersionsRef.current.get(versionKey);
      if (isStaleRealtimeVersion(timestamp, previousVersion)) return;
      if (Number.isFinite(timestamp)) realtimeVersionsRef.current.set(versionKey, timestamp);

      if (typedStoreName === STORES.SETTINGS) {
        if (recordId !== 'user_settings') return;
        if (isDelete) {
          setSettingsFromRecord(null);
          return;
        }
        const data = row.data as Json;
        if (getRealtimeRecordId(typedStoreName, data) === recordId) {
          setSettingsFromRecord(data);
        }
        return;
      }

      const adapter = adapters[typedStoreName];
      if (!adapter) return;
      if (isDelete) {
        adapter.apply(recordId, null);
        return;
      }

      const data = row.data as Json;
      if (getRealtimeRecordId(typedStoreName, data) === recordId) {
        adapter.apply(recordId, data);
      }
    };

    const refreshSnapshot = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const { data, error } = await client
          .from('dayflow_records')
          .select('owner_id, store_name, record_id, data, updated_at')
          .eq('owner_id', userId);
        if (error) throw error;
        if (!active) return;

        const rows = (data ?? []) as RealtimeRecord[];
        const recordsByStore = new Map<StoreName, Json[]>();
        let settingsRecord: Json | null = null;
        realtimeVersionsRef.current.clear();

        for (const row of rows) {
          if (row.owner_id !== userId) continue;
          if (!(Object.values(STORES) as string[]).includes(row.store_name)) continue;

          const storeName = row.store_name as StoreName;
          if (getRealtimeRecordId(storeName, row.data) !== row.record_id) continue;

          const version = parseRealtimeTimestamp(row.updated_at);
          if (Number.isFinite(version)) {
            realtimeVersionsRef.current.set(recordVersionKey(storeName, row.record_id), version);
          }

          if (storeName === STORES.SETTINGS) {
            if (row.record_id === 'user_settings') settingsRecord = row.data;
            continue;
          }

          const storeRecords = recordsByStore.get(storeName) ?? [];
          storeRecords.push(row.data);
          recordsByStore.set(storeName, storeRecords);
        }

        for (const storeName of Object.values(STORES) as StoreName[]) {
          if (storeName === STORES.SETTINGS) continue;
          adapters[storeName]?.replace(recordsByStore.get(storeName) ?? []);
        }
        setSettingsFromRecord(settingsRecord);
        setStorageError((current) => current?.startsWith('Live sync:') ? null : current);
      } catch (error) {
        console.error('Unable to refresh DayFlow Realtime snapshot:', error);
        if (active) {
          setStorageError(
            'Live sync: Unable to refresh account records. Changes may not appear on other devices until the connection recovers.'
          );
        }
      } finally {
        refreshing = false;
        if (active) {
          const queued = pendingPayloads.splice(0);
          queued.forEach(applyPayload);
        }
      }
    };

    const channel = client
      .channel(`dayflow_records:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'dayflow_records',
          filter: `owner_id=eq.${userId}`,
        },
        (payload) => {
          const realtimePayload: RealtimePayload = {
            eventType: payload.eventType,
            new: payload.new,
            old: payload.old,
            commit_timestamp: payload.commit_timestamp,
          };
          if (refreshing) pendingPayloads.push(realtimePayload);
          else applyPayload(realtimePayload);
        }
      )
      .subscribe((status, error) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          void refreshSnapshot();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('DayFlow Realtime subscription error:', error ?? status);
          setStorageError(
            `Live sync: ${error?.message ?? 'The connection was interrupted.'} Changes may not appear on other devices until it recovers.`
          );
        }
      });

    return () => {
      active = false;
      pendingPayloads.length = 0;
      void channel.unsubscribe();
    };
  }, [isLoading, user?.id]);

  useEffect(() => {
    const client = supabaseClient;
    const userId = user?.id;
    if (!userId) {
      setStreak(null);
      setStreakLoading(false);
      setStreakError(null);
      return;
    }
    if (!client || isLoading) return;

    let active = true;
    let refreshPromise: Promise<void> | null = null;
    let midnightTimer: number | undefined;

    const refresh = (): Promise<void> => {
      if (refreshPromise) return refreshPromise;
      refreshPromise = (async () => {
        try {
          const updatedStreak = await fetchStreakSnapshot();
          if (!active) return;
          setStreak(updatedStreak);
          setStreakError(null);
        } catch (error) {
          console.error('Unable to load DayFlow streak:', error);
          if (active) setStreakError('Unable to load your streak. Check your connection and Supabase setup.');
        } finally {
          if (active) setStreakLoading(false);
          refreshPromise = null;
        }
      })();
      return refreshPromise;
    };

    const scheduleMidnightRefresh = () => {
      const now = new Date();
      const nextLocalMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
      midnightTimer = window.setTimeout(() => {
        void refresh();
        scheduleMidnightRefresh();
      }, Math.max(1000, nextLocalMidnight.getTime() - now.getTime()));
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    setStreak(null);
    setStreakLoading(true);
    void refresh();
    scheduleMidnightRefresh();
    document.addEventListener('visibilitychange', onVisibilityChange);

    const channel = client
      .channel(`dayflow_streaks:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'dayflow_streaks',
          filter: `user_id=eq.${userId}`,
        },
        () => void refresh()
      )
      .subscribe((status, error) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') void refresh();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('DayFlow streak Realtime subscription error:', error ?? status);
          setStreakError('Live streak sync is interrupted. Changes will refresh when the connection recovers.');
        }
      });

    return () => {
      active = false;
      if (midnightTimer !== undefined) window.clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void channel.unsubscribe();
    };
  }, [isLoading, user?.id]);

  // Persist due reminders so the notification panel has a useful history as well as live alerts.
  useEffect(() => {
    if (isLoading) return;

    notifications.forEach((notification) => processedReminderIdsRef.current.add(notification.id));

    const createDueReminders = () => {
      const today = getTodayDateString();
      const dueReminders: AppNotification[] = [
        ...events
          .filter((event) => event.reminder && event.date === today)
          .map((event) => ({
            id: `event-reminder:${event.id}:${event.date}`,
            title: 'Event scheduled today',
            message: `${event.startTime ? `${event.startTime} · ` : ''}${event.title}`,
            type: 'event' as const,
            timestamp: new Date().toISOString(),
            read: false,
            linkView: 'calendar' as const,
            entityId: event.id,
          })),
        ...birthdays
          .filter((birthday) => {
            const reminderDays: Record<string, number> = {
              day_of: 0,
              '1_day_before': 1,
              '3_days_before': 3,
              '1_week_before': 7,
            };
            const daysBefore = reminderDays[birthday.reminder];
            return daysBefore !== undefined && calculateBirthdayInfo(birthday).daysUntil === daysBefore;
          })
          .map((birthday) => {
            const info = calculateBirthdayInfo(birthday);
            return {
              id: `birthday-reminder:${birthday.id}:${today}`,
              title: info.isToday ? 'Birthday today' : 'Upcoming birthday',
              message: `${birthday.name}: ${info.displayText}`,
              type: 'birthday' as const,
              timestamp: new Date().toISOString(),
              read: false,
              linkView: 'birthdays' as const,
              entityId: birthday.id,
            };
          }),
      ];

      dueReminders.forEach((notification) => {
        if (processedReminderIdsRef.current.has(notification.id)) return;
        processedReminderIdsRef.current.add(notification.id);

        db.put(STORES.NOTIFICATIONS, notification)
          .then(() => {
            setNotifications((previous) =>
              [notification, ...previous].sort((a, b) => b.timestamp.localeCompare(a.timestamp))
            );
            if (
              settings.browserNotifications &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              new Notification(notification.title, { body: notification.message, icon: '/favicon.ico' });
            }
          })
          .catch((error) => {
            processedReminderIdsRef.current.delete(notification.id);
            console.error('Unable to save reminder notification:', error);
          });
      });
    };

    createDueReminders();
    const interval = window.setInterval(createDueReminders, 60_000);
    return () => window.clearInterval(interval);
  }, [isLoading, events, birthdays, notifications, settings.browserNotifications]);

  // Ambient sound controller
  useEffect(() => {
    if (ambientSound === 'none') {
      soundService.stopAmbient();
    } else {
      soundService.startAmbient(ambientSound);
    }
    return () => {
      soundService.stopAmbient();
    };
  }, [ambientSound]);

  // Pomodoro interval drift-proof timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isTimerRunning) {
      if (!timerEndTimeRef.current) {
        timerEndTimeRef.current = Date.now() + timeLeft * 1000;
      }

      interval = setInterval(() => {
        if (!timerEndTimeRef.current) return;
        const remaining = Math.round((timerEndTimeRef.current - Date.now()) / 1000);

        if (remaining <= 0) {
          setTimeLeft(0);
          setIsTimerRunning(false);
          timerEndTimeRef.current = null;

          if (settings.soundEnabled) {
            soundService.playChime(timerMode === 'focus' ? 'complete' : 'break');
          }
          triggerCelebration();

          const duration =
            timerMode === 'focus'
              ? settings.pomodoro.focusDuration
              : timerMode === 'short_break'
              ? settings.pomodoro.shortBreak
              : settings.pomodoro.longBreak;

          const linkedTask = tasks.find((t) => t.id === linkedTaskId);

          const newSession: FocusSession = {
            id: `focus-${Date.now()}`,
            duration,
            type: timerMode,
            completed: true,
            taskId: linkedTaskId || undefined,
            taskTitle: linkedTask ? linkedTask.title : undefined,
            timestamp: new Date().toISOString(),
          };

          const saveSession = timerMode === 'focus'
            ? persistStreakActivity('focus', STORES.FOCUS_SESSIONS, newSession)
            : db.put(STORES.FOCUS_SESSIONS, newSession).then(() => undefined);
          void saveSession
            .then(() => setFocusSessions((prev) => [newSession, ...prev]))
            .catch((error: unknown) => {
              console.error('Unable to save completed focus session:', error);
              setStorageError('Unable to save a completed focus session and update your streak.');
            });

          if (settings.browserNotifications && 'Notification' in window && Notification.permission === 'granted') {
            new Notification('DayFlow Focus Session Finished! ⏱️', {
              body:
                timerMode === 'focus'
                  ? 'Great focus session completed! Time for a refreshing break.'
                  : 'Break completed. Ready to get back into flow?',
              icon: '/favicon.ico',
            });
          }

          if (timerMode === 'focus') {
            setTimerMode('short_break');
            setTimeLeft(settings.pomodoro.shortBreak * 60);
          } else {
            setTimerMode('focus');
            setTimeLeft(settings.pomodoro.focusDuration * 60);
          }
        } else {
          setTimeLeft(remaining);
        }
      }, 1000);
    } else {
      timerEndTimeRef.current = null;
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, timerMode, settings, linkedTaskId, tasks, persistStreakActivity]);

  // Pomodoro timer document title
  useEffect(() => {
    if (isTimerRunning) {
      const minutes = Math.floor(timeLeft / 60);
      const seconds = timeLeft % 60;
      const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      document.title = `(${formatted}) DayFlow Focus`;
    } else {
      document.title = 'DayFlow – Personal Productivity & Life Management';
    }
  }, [isTimerRunning, timeLeft]);

  // Timer controls
  const startTimer = useCallback(() => {
    timerEndTimeRef.current = Date.now() + timeLeft * 1000;
    setIsTimerRunning(true);
    if (settings.soundEnabled) {
      soundService.playChime('start');
    }
  }, [timeLeft, settings.soundEnabled]);

  const pauseTimer = useCallback(() => {
    setIsTimerRunning(false);
    timerEndTimeRef.current = null;
  }, []);

  const resetTimer = useCallback(() => {
    setIsTimerRunning(false);
    timerEndTimeRef.current = null;
    const duration =
      timerMode === 'focus'
        ? settings.pomodoro.focusDuration
        : timerMode === 'short_break'
        ? settings.pomodoro.shortBreak
        : settings.pomodoro.longBreak;
    setTimeLeft(duration * 60);
  }, [timerMode, settings.pomodoro]);

  const skipTimer = useCallback(() => {
    pauseTimer();
    if (timerMode === 'focus') {
      setTimerMode('short_break');
      setTimeLeft(settings.pomodoro.shortBreak * 60);
    } else {
      setTimerMode('focus');
      setTimeLeft(settings.pomodoro.focusDuration * 60);
    }
  }, [pauseTimer, timerMode, settings.pomodoro]);

  const changeTimerMode = useCallback(
    (mode: FocusSessionType) => {
      pauseTimer();
      setTimerMode(mode);
      const duration =
        mode === 'focus'
          ? settings.pomodoro.focusDuration
          : mode === 'short_break'
          ? settings.pomodoro.shortBreak
          : settings.pomodoro.longBreak;
      setTimeLeft(duration * 60);
    },
    [pauseTimer, settings.pomodoro]
  );

  // Generic generic entity generator helper
  const createEntity = <T extends { id: string }>(data: any, prefix: string): T => ({
    ...data,
    id: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  });

  // Base Tasks CRUD
  const addTask = useCallback(async (taskData: Omit<Task, 'id' | 'createdAt'>): Promise<Task> => {
    const newTask: Task = prepareTaskDeadline({
      ...taskData,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    });
    await db.put(STORES.TASKS, newTask);
    setTasks((prev) => [newTask, ...prev]);
    return newTask;
  }, []);

  const updateTask = useCallback(async (updated: Task): Promise<void> => {
    const existing = tasks.find((task) => task.id === updated.id);
    const becameCompleted = Boolean(existing && existing.status !== 'completed' && updated.status === 'completed');
    const withDeadline = prepareTaskDeadline(updated);
    const toSave = becameCompleted
      ? { ...withDeadline, completedAt: new Date().toISOString() }
      : withDeadline;

    if (becameCompleted) {
      await persistStreakActivity('task', STORES.TASKS, toSave);
    } else {
      await db.put(STORES.TASKS, toSave);
    }
    setTasks((prev) => prev.map((t) => (t.id === toSave.id ? toSave : t)));
  }, [tasks, persistStreakActivity]);

  const deleteTask = useCallback(async (id: string): Promise<void> => {
    await db.delete(STORES.TASKS, id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleTaskComplete = useCallback(
    async (id: string): Promise<void> => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;

      const isNowCompleted = target.status !== 'completed';
      const updated: Task = {
        ...target,
        status: isNowCompleted ? 'completed' : 'todo',
        completedAt: isNowCompleted ? new Date().toISOString() : undefined,
      };
      const taskWithDeadline = target.deadlineAt ? updated : prepareTaskDeadline(updated);

      if (isNowCompleted) {
        await persistStreakActivity('task', STORES.TASKS, taskWithDeadline);
      } else {
        await db.put(STORES.TASKS, taskWithDeadline);
      }

      if (isNowCompleted) {
        triggerCelebration();
        if (target.recurrence && target.recurrence !== 'none') {
          const nextDueDate = getNextRecurringDate(target.dueDate, target.recurrence);
          const nextTask: Task = prepareTaskDeadline({
            ...target,
            id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            dueDate: nextDueDate,
            deadlineAt: undefined,
            status: 'todo',
            completedAt: undefined,
            createdAt: new Date().toISOString(),
            subtasks: target.subtasks.map((s) => ({ ...s, completed: false })),
          });
          await db.put(STORES.TASKS, nextTask);
          setTasks((prev) => [nextTask, ...prev.map((t) => (t.id === id ? taskWithDeadline : t))]);
          return;
        }
      }

      setTasks((prev) => prev.map((t) => (t.id === id ? taskWithDeadline : t)));
    },
    [tasks, persistStreakActivity]
  );

  const moveTaskStatus = useCallback(
    async (id: string, status: Task['status']): Promise<void> => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;
      const becameCompleted = status === 'completed' && target.status !== 'completed';
      const updated: Task = {
        ...target,
        status,
        completedAt: status === 'completed' ? new Date().toISOString() : undefined,
      };
      const taskWithDeadline = target.deadlineAt ? updated : prepareTaskDeadline(updated);
      if (becameCompleted) {
        await persistStreakActivity('task', STORES.TASKS, taskWithDeadline);
      } else {
        await db.put(STORES.TASKS, taskWithDeadline);
      }
      if (status === 'completed') triggerCelebration();
      setTasks((prev) => prev.map((t) => (t.id === id ? taskWithDeadline : t)));
    },
    [tasks, persistStreakActivity]
  );

  // Calendar Events CRUD
  const addEvent = useCallback(async (eventData: Omit<CalendarEvent, 'id'>): Promise<CalendarEvent> => {
    const newEvent: CalendarEvent = createEntity(eventData, 'event');
    await db.put(STORES.EVENTS, newEvent);
    setEvents((prev) => [...prev, newEvent]);
    return newEvent;
  }, []);

  const updateEvent = useCallback(async (updated: CalendarEvent): Promise<void> => {
    await db.put(STORES.EVENTS, updated);
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }, []);

  const deleteEvent = useCallback(async (id: string): Promise<void> => {
    await db.delete(STORES.EVENTS, id);
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }, []);

  // Birthdays CRUD
  const addBirthday = useCallback(async (bdayData: Omit<Birthday, 'id'>): Promise<Birthday> => {
    const newBirthday: Birthday = createEntity(bdayData, 'bday');
    await db.put(STORES.BIRTHDAYS, newBirthday);
    setBirthdays((prev) => [...prev, newBirthday]);
    return newBirthday;
  }, []);

  const updateBirthday = useCallback(async (updated: Birthday): Promise<void> => {
    await db.put(STORES.BIRTHDAYS, updated);
    setBirthdays((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const deleteBirthday = useCallback(async (id: string): Promise<void> => {
    await db.delete(STORES.BIRTHDAYS, id);
    setBirthdays((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Habits CRUD
  const addHabit = useCallback(async (habitData: Omit<Habit, 'id' | 'createdAt'>): Promise<Habit> => {
    const newHabit: Habit = {
      ...habitData,
      id: `habit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    await db.put(STORES.HABITS, newHabit);
    setHabits((prev) => [...prev, newHabit]);
    return newHabit;
  }, []);

  const updateHabit = useCallback(async (updated: Habit): Promise<void> => {
    await db.put(STORES.HABITS, updated);
    setHabits((prev) => prev.map((h) => (h.id === updated.id ? updated : h)));
  }, []);

  const deleteHabit = useCallback(async (id: string): Promise<void> => {
    await db.delete(STORES.HABITS, id);
    setHabits((prev) => prev.filter((h) => h.id !== id));
    setHabitCheckins((prev) => prev.filter((c) => c.habitId !== id));
  }, []);

  const toggleHabitCheckin = useCallback(
    async (habitId: string, dateStr?: string): Promise<void> => {
      const targetDate = dateStr || getTodayDateString();
      const existing = habitCheckins.find((c) => c.habitId === habitId && c.date === targetDate);
      const habit = habits.find((item) => item.id === habitId);
      const countsForStreak = targetDate === getTodayDateString() && Boolean(habit);

      if (existing) {
        if (existing.completed) {
          await db.delete(STORES.HABIT_CHECKINS, existing.id);
          setHabitCheckins((prev) => prev.filter((c) => c.id !== existing.id));
        } else {
          const updated: HabitCheckin = { ...existing, completed: true };
          if (countsForStreak) {
            await persistStreakActivity('habit', STORES.HABIT_CHECKINS, updated);
          } else {
            await db.put(STORES.HABIT_CHECKINS, updated);
          }
          triggerCelebration();
          setHabitCheckins((prev) => prev.map((c) => (c.id === existing.id ? updated : c)));
        }
      } else {
        const newCheckin: HabitCheckin = {
          id: `checkin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          habitId,
          date: targetDate,
          completed: true,
        };
        if (countsForStreak) {
          await persistStreakActivity('habit', STORES.HABIT_CHECKINS, newCheckin);
        } else {
          await db.put(STORES.HABIT_CHECKINS, newCheckin);
        }
        triggerCelebration();
        setHabitCheckins((prev) => [...prev, newCheckin]);
      }
    },
    [habitCheckins, habits, persistStreakActivity]
  );

  // Notes CRUD
  const addNote = useCallback(async (noteData: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<Note> => {
    const nowStr = new Date().toISOString();
    const newNote: Note = {
      ...noteData,
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: nowStr,
      updatedAt: nowStr,
    };
    if (newNote.category === 'journal') {
      await persistStreakActivity('journal', STORES.NOTES, newNote);
    } else {
      await db.put(STORES.NOTES, newNote);
    }
    setNotes((prev) => [newNote, ...prev]);
    return newNote;
  }, [persistStreakActivity]);

  const updateNote = useCallback(async (updated: Note): Promise<void> => {
    const toSave: Note = { ...updated, updatedAt: new Date().toISOString() };
    await db.put(STORES.NOTES, toSave);
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? toSave : n)));
  }, []);

  const deleteNote = useCallback(async (id: string): Promise<void> => {
    await db.delete(STORES.NOTES, id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const togglePinNote = useCallback(async (id: string): Promise<void> => {
    const target = notes.find((note) => note.id === id);
    if (!target) return;
    const updated = { ...target, pinned: !target.pinned, updatedAt: new Date().toISOString() };
    await db.put(STORES.NOTES, updated);
    setNotes((prev) => prev.map((note) => (note.id === id ? updated : note)));
  }, [notes]);

  // ---------------------------------------------------------------------------
  // EXPANSION MODULES CRUD
  // ---------------------------------------------------------------------------

  // Goals
  const addGoal = useCallback(async (goalData: Omit<LifeGoal, 'id'>): Promise<LifeGoal> => {
    const item: LifeGoal = createEntity(goalData, 'goal');
    await db.put(STORES.GOALS, item);
    setGoals((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateGoal = useCallback(async (updated: LifeGoal) => {
    await db.put(STORES.GOALS, updated);
    setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
  }, []);
  const deleteGoal = useCallback(async (id: string) => {
    await db.delete(STORES.GOALS, id);
    setGoals((prev) => prev.filter((g) => g.id !== id));
  }, []);

  // Bucket List
  const addBucketItem = useCallback(async (data: Omit<BucketListItem, 'id'>): Promise<BucketListItem> => {
    const item: BucketListItem = createEntity(data, 'bucket');
    await db.put(STORES.BUCKET_LIST, item);
    setBucketList((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateBucketItem = useCallback(async (updated: BucketListItem) => {
    await db.put(STORES.BUCKET_LIST, updated);
    setBucketList((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);
  const deleteBucketItem = useCallback(async (id: string) => {
    await db.delete(STORES.BUCKET_LIST, id);
    setBucketList((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Memories
  const addMemory = useCallback(async (data: Omit<TimelineMemory, 'id'>): Promise<TimelineMemory> => {
    const item: TimelineMemory = createEntity(data, 'mem');
    await db.put(STORES.TIMELINE_MEMORIES, item);
    setTimelineMemories((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateMemory = useCallback(async (updated: TimelineMemory) => {
    await db.put(STORES.TIMELINE_MEMORIES, updated);
    setTimelineMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  }, []);
  const deleteMemory = useCallback(async (id: string) => {
    await db.delete(STORES.TIMELINE_MEMORIES, id);
    setTimelineMemories((prev) => prev.filter((m) => m.id !== id));
  }, []);

  // Special Dates
  const addSpecialDate = useCallback(async (data: Omit<SpecialDate, 'id'>): Promise<SpecialDate> => {
    const item: SpecialDate = createEntity(data, 'sd');
    await db.put(STORES.SPECIAL_DATES, item);
    setSpecialDates((prev) => [...prev, item]);
    return item;
  }, []);
  const updateSpecialDate = useCallback(async (updated: SpecialDate) => {
    await db.put(STORES.SPECIAL_DATES, updated);
    setSpecialDates((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);
  const deleteSpecialDate = useCallback(async (id: string) => {
    await db.delete(STORES.SPECIAL_DATES, id);
    setSpecialDates((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // Student Courses
  const addCourse = useCallback(async (data: Omit<StudentCourse, 'id'>): Promise<StudentCourse> => {
    const item: StudentCourse = createEntity(data, 'course');
    await db.put(STORES.STUDENT_COURSES, item);
    setStudentCourses((prev) => [...prev, item]);
    return item;
  }, []);
  const updateCourse = useCallback(async (updated: StudentCourse) => {
    await db.put(STORES.STUDENT_COURSES, updated);
    setStudentCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }, []);
  const deleteCourse = useCallback(async (id: string) => {
    await db.delete(STORES.STUDENT_COURSES, id);
    setStudentCourses((prev) => prev.filter((c) => c.id !== id));
  }, []);

  // Skills & Certs
  const addSkillCert = useCallback(async (data: Omit<SkillCert, 'id'>): Promise<SkillCert> => {
    const item: SkillCert = createEntity(data, 'sc');
    await db.put(STORES.SKILLS_CERTS, item);
    setSkillsCerts((prev) => [...prev, item]);
    return item;
  }, []);
  const updateSkillCert = useCallback(async (updated: SkillCert) => {
    await db.put(STORES.SKILLS_CERTS, updated);
    setSkillsCerts((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);
  const deleteSkillCert = useCallback(async (id: string) => {
    await db.delete(STORES.SKILLS_CERTS, id);
    setSkillsCerts((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // Job Applications
  const addJob = useCallback(async (data: Omit<JobApplication, 'id'>): Promise<JobApplication> => {
    const item: JobApplication = createEntity(data, 'job');
    await db.put(STORES.JOB_APPLICATIONS, item);
    setJobApplications((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateJob = useCallback(async (updated: JobApplication) => {
    await db.put(STORES.JOB_APPLICATIONS, updated);
    setJobApplications((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
  }, []);
  const deleteJob = useCallback(async (id: string) => {
    await db.delete(STORES.JOB_APPLICATIONS, id);
    setJobApplications((prev) => prev.filter((j) => j.id !== id));
  }, []);
  const updateJobStatus = useCallback(async (id: string, status: JobStatus) => {
    const target = jobApplications.find((job) => job.id === id);
    if (!target) return;
    const updated = { ...target, status };
    await db.put(STORES.JOB_APPLICATIONS, updated);
    setJobApplications((prev) => prev.map((job) => (job.id === id ? updated : job)));
  }, [jobApplications]);

  // Knowledge Items
  const addKnowledge = useCallback(async (data: Omit<KnowledgeItem, 'id' | 'createdAt'>): Promise<KnowledgeItem> => {
    const item: KnowledgeItem = {
      ...data,
      id: `kn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    await db.put(STORES.KNOWLEDGE_ITEMS, item);
    setKnowledgeItems((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateKnowledge = useCallback(async (updated: KnowledgeItem) => {
    await db.put(STORES.KNOWLEDGE_ITEMS, updated);
    setKnowledgeItems((prev) => prev.map((k) => (k.id === updated.id ? updated : k)));
  }, []);
  const deleteKnowledge = useCallback(async (id: string) => {
    await db.delete(STORES.KNOWLEDGE_ITEMS, id);
    setKnowledgeItems((prev) => prev.filter((k) => k.id !== id));
  }, []);

  // Expenses & Budget
  const addExpense = useCallback(async (data: Omit<ExpenseTransaction, 'id'>): Promise<ExpenseTransaction> => {
    const item: ExpenseTransaction = createEntity({ ...data, createdAt: new Date().toISOString() }, 'exp');
    await persistStreakActivity('expense', STORES.EXPENSES, item);
    setExpenses((prev) => [item, ...prev]);
    return item;
  }, [persistStreakActivity]);
  const updateExpense = useCallback(async (updated: ExpenseTransaction) => {
    await db.put(STORES.EXPENSES, updated);
    setExpenses((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
  }, []);
  const deleteExpense = useCallback(async (id: string) => {
    await db.delete(STORES.EXPENSES, id);
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  }, []);

  // Savings Goals
  const addSavingsGoal = useCallback(async (data: Omit<SavingsGoal, 'id'>): Promise<SavingsGoal> => {
    const item: SavingsGoal = createEntity(data, 'sav');
    await db.put(STORES.SAVINGS_GOALS, item);
    setSavingsGoals((prev) => [...prev, item]);
    return item;
  }, []);
  const updateSavingsGoal = useCallback(async (updated: SavingsGoal) => {
    await db.put(STORES.SAVINGS_GOALS, updated);
    setSavingsGoals((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);
  const deleteSavingsGoal = useCallback(async (id: string) => {
    await db.delete(STORES.SAVINGS_GOALS, id);
    setSavingsGoals((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // Wishlist
  const addWishlistItem = useCallback(async (data: Omit<WishlistItem, 'id'>): Promise<WishlistItem> => {
    const item: WishlistItem = createEntity(data, 'wish');
    await db.put(STORES.WISHLIST, item);
    setWishlist((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateWishlistItem = useCallback(async (updated: WishlistItem) => {
    await db.put(STORES.WISHLIST, updated);
    setWishlist((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  }, []);
  const deleteWishlistItem = useCallback(async (id: string) => {
    await db.delete(STORES.WISHLIST, id);
    setWishlist((prev) => prev.filter((w) => w.id !== id));
  }, []);

  // Subscriptions
  const addSubscription = useCallback(async (data: Omit<Subscription, 'id'>): Promise<Subscription> => {
    const item: Subscription = createEntity(data, 'sub');
    await db.put(STORES.SUBSCRIPTIONS, item);
    setSubscriptions((prev) => [...prev, item]);
    return item;
  }, []);
  const updateSubscription = useCallback(async (updated: Subscription) => {
    await db.put(STORES.SUBSCRIPTIONS, updated);
    setSubscriptions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);
  const deleteSubscription = useCallback(async (id: string) => {
    await db.delete(STORES.SUBSCRIPTIONS, id);
    setSubscriptions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // Workouts
  const addWorkout = useCallback(async (data: Omit<WorkoutLog, 'id'>): Promise<WorkoutLog> => {
    const item: WorkoutLog = createEntity(data, 'wo');
    await db.put(STORES.WORKOUTS, item);
    setWorkouts((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateWorkout = useCallback(async (updated: WorkoutLog) => {
    await db.put(STORES.WORKOUTS, updated);
    setWorkouts((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  }, []);
  const deleteWorkout = useCallback(async (id: string) => {
    await db.delete(STORES.WORKOUTS, id);
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
  }, []);

  // Wellness Logs
  const addWellnessLog = useCallback(async (data: Omit<WellnessLog, 'id'>): Promise<WellnessLog> => {
    const item: WellnessLog = createEntity(data, 'well');
    await db.put(STORES.WELLNESS_LOGS, item);
    setWellnessLogs((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateWellnessLog = useCallback(async (updated: WellnessLog) => {
    await db.put(STORES.WELLNESS_LOGS, updated);
    setWellnessLogs((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
  }, []);
  const deleteWellnessLog = useCallback(async (id: string) => {
    await db.delete(STORES.WELLNESS_LOGS, id);
    setWellnessLogs((prev) => prev.filter((w) => w.id !== id));
  }, []);

  // Reading Books
  const addBook = useCallback(async (data: Omit<ReadingBook, 'id'>): Promise<ReadingBook> => {
    const item: ReadingBook = createEntity(data, 'book');
    await db.put(STORES.READING_BOOKS, item);
    setReadingBooks((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateBook = useCallback(async (updated: ReadingBook) => {
    await db.put(STORES.READING_BOOKS, updated);
    setReadingBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);
  const deleteBook = useCallback(async (id: string) => {
    await db.delete(STORES.READING_BOOKS, id);
    setReadingBooks((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Trip Plans
  const addTrip = useCallback(async (data: Omit<TripPlan, 'id'>): Promise<TripPlan> => {
    const item: TripPlan = createEntity(data, 'trip');
    await db.put(STORES.TRIP_PLANS, item);
    setTripPlans((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateTrip = useCallback(async (updated: TripPlan) => {
    await db.put(STORES.TRIP_PLANS, updated);
    setTripPlans((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);
  const deleteTrip = useCallback(async (id: string) => {
    await db.delete(STORES.TRIP_PLANS, id);
    setTripPlans((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Meal Plans
  const addMeal = useCallback(async (data: Omit<MealPlanItem, 'id'>): Promise<MealPlanItem> => {
    const item: MealPlanItem = createEntity(data, 'meal');
    await db.put(STORES.MEAL_PLANS, item);
    setMealPlans((prev) => [...prev, item]);
    return item;
  }, []);
  const updateMeal = useCallback(async (updated: MealPlanItem) => {
    await db.put(STORES.MEAL_PLANS, updated);
    setMealPlans((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  }, []);
  const deleteMeal = useCallback(async (id: string) => {
    await db.delete(STORES.MEAL_PLANS, id);
    setMealPlans((prev) => prev.filter((m) => m.id !== id));
  }, []);

  // Household Chores
  const addChore = useCallback(async (data: Omit<HouseholdChore, 'id'>): Promise<HouseholdChore> => {
    const item: HouseholdChore = createEntity(data, 'chore');
    await db.put(STORES.HOUSEHOLD_CHORES, item);
    setHouseholdChores((prev) => [...prev, item]);
    return item;
  }, []);
  const updateChore = useCallback(async (updated: HouseholdChore) => {
    await db.put(STORES.HOUSEHOLD_CHORES, updated);
    setHouseholdChores((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }, []);
  const deleteChore = useCallback(async (id: string) => {
    await db.delete(STORES.HOUSEHOLD_CHORES, id);
    setHouseholdChores((prev) => prev.filter((c) => c.id !== id));
  }, []);
  const toggleChoreDone = useCallback(async (id: string) => {
    const target = householdChores.find((chore) => chore.id === id);
    if (!target) return;
    const today = getTodayDateString();
    const updated: HouseholdChore = {
      ...target,
      lastCompleted: today,
      nextDue: getNextRecurringDate(today, target.frequency === 'daily' ? 'daily' : target.frequency === 'weekly' ? 'weekly' : 'monthly'),
    };
    await db.put(STORES.HOUSEHOLD_CHORES, updated);
    setHouseholdChores((prev) => prev.map((chore) => (chore.id === id ? updated : chore)));
    triggerCelebration();
  }, [householdChores]);

  // Vault Documents
  const addVaultDoc = useCallback(async (data: Omit<VaultDocument, 'id'>): Promise<VaultDocument> => {
    const item: VaultDocument = createEntity(data, 'doc');
    await db.put(STORES.VAULT_DOCUMENTS, item);
    setVaultDocuments((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateVaultDoc = useCallback(async (updated: VaultDocument) => {
    await db.put(STORES.VAULT_DOCUMENTS, updated);
    setVaultDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }, []);
  const deleteVaultDoc = useCallback(async (id: string) => {
    await db.delete(STORES.VAULT_DOCUMENTS, id);
    setVaultDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  // Decision Items
  const addDecision = useCallback(async (data: Omit<DecisionItem, 'id'>): Promise<DecisionItem> => {
    const item: DecisionItem = createEntity(data, 'dec');
    await db.put(STORES.DECISION_ITEMS, item);
    setDecisionItems((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateDecision = useCallback(async (updated: DecisionItem) => {
    await db.put(STORES.DECISION_ITEMS, updated);
    setDecisionItems((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }, []);
  const deleteDecision = useCallback(async (id: string) => {
    await db.delete(STORES.DECISION_ITEMS, id);
    setDecisionItems((prev) => prev.filter((d) => d.id !== id));
  }, []);

  // Review Records
  const addReview = useCallback(async (data: Omit<ReviewRecord, 'id'>): Promise<ReviewRecord> => {
    const item: ReviewRecord = createEntity(data, 'rev');
    await db.put(STORES.REVIEW_RECORDS, item);
    setReviewRecords((prev) => [item, ...prev]);
    return item;
  }, []);
  const updateReview = useCallback(async (updated: ReviewRecord) => {
    await db.put(STORES.REVIEW_RECORDS, updated);
    setReviewRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }, []);
  const deleteReview = useCallback(async (id: string) => {
    await db.delete(STORES.REVIEW_RECORDS, id);
    setReviewRecords((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Routines & Preferences
  const toggleMorningRoutineItem = useCallback(async (id: string) => {
    const updated = settings.morningRoutine.map((item) =>
      item.id === id ? { ...item, completed: !item.completed } : item
    );
    await updateSettings({ morningRoutine: updated });
    triggerCelebration();
  }, [settings.morningRoutine, updateSettings]);

  const toggleEveningRoutineItem = useCallback(async (id: string) => {
    const updated = settings.eveningRoutine.map((item) =>
      item.id === id ? { ...item, completed: !item.completed } : item
    );
    await updateSettings({ eveningRoutine: updated });
    triggerCelebration();
  }, [settings.eveningRoutine, updateSettings]);

  const toggleModuleEnabled = useCallback(async (moduleKey: string) => {
    const current = settings.enabledModules[moduleKey] !== false;
    const updated = { ...settings.enabledModules, [moduleKey]: !current };
    await updateSettings({ enabledModules: updated });
  }, [settings.enabledModules, updateSettings]);

  // Notifications
  const markNotificationRead = useCallback(async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (!target) return;
    const updated = { ...target, read: true };
    await db.put(STORES.NOTIFICATIONS, updated);
    setNotifications((prev) => prev.map((n) => (n.id === id ? updated : n)));
  }, [notifications]);

  const markAllNotificationsRead = useCallback(async () => {
    const updated = notifications.map((n) => ({ ...n, read: true }));
    await db.putMany(STORES.NOTIFICATIONS, updated);
    setNotifications(updated);
  }, [notifications]);

  const clearNotifications = useCallback(async () => {
    await db.clear(STORES.NOTIFICATIONS);
    setNotifications([]);
  }, []);

  const requestNotificationPermission = useCallback(async (): Promise<boolean> => {
    if (!('Notification' in window)) return false;
    const permission = Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
    const granted = permission === 'granted';
    await updateSettings({ browserNotifications: granted });
    if (granted) await subscribeToTaskPushNotifications();
    return granted;
  }, [updateSettings]);

  // Demo data and Backup operations
  const loadSampleData = useCallback(async () => {
    const sample = generateSampleData();
    await Promise.all([
      db.putMany(STORES.TASKS, sample.tasks),
      db.putMany(STORES.EVENTS, sample.events),
      db.putMany(STORES.BIRTHDAYS, sample.birthdays),
      db.putMany(STORES.HABITS, sample.habits),
      db.putMany(STORES.HABIT_CHECKINS, sample.habitCheckins),
      db.putMany(STORES.NOTES, sample.notes),
      db.putMany(STORES.FOCUS_SESSIONS, sample.focusSessions),
      db.putMany(STORES.GOALS, sample.goals),
      db.putMany(STORES.BUCKET_LIST, sample.bucketList),
      db.putMany(STORES.TIMELINE_MEMORIES, sample.timelineMemories),
      db.putMany(STORES.SPECIAL_DATES, sample.specialDates),
      db.putMany(STORES.STUDENT_COURSES, sample.studentCourses),
      db.putMany(STORES.SKILLS_CERTS, sample.skillsCerts),
      db.putMany(STORES.JOB_APPLICATIONS, sample.jobApplications),
      db.putMany(STORES.KNOWLEDGE_ITEMS, sample.knowledgeItems),
      db.putMany(STORES.EXPENSES, sample.expenses),
      db.putMany(STORES.SAVINGS_GOALS, sample.savingsGoals),
      db.putMany(STORES.WISHLIST, sample.wishlist),
      db.putMany(STORES.SUBSCRIPTIONS, sample.subscriptions),
      db.putMany(STORES.WORKOUTS, sample.workouts),
      db.putMany(STORES.WELLNESS_LOGS, sample.wellnessLogs),
      db.putMany(STORES.READING_BOOKS, sample.readingBooks),
      db.putMany(STORES.TRIP_PLANS, sample.tripPlans),
      db.putMany(STORES.MEAL_PLANS, sample.mealPlans),
      db.putMany(STORES.HOUSEHOLD_CHORES, sample.householdChores),
      db.putMany(STORES.VAULT_DOCUMENTS, sample.vaultDocuments),
      db.putMany(STORES.DECISION_ITEMS, sample.decisionItems),
      db.putMany(STORES.REVIEW_RECORDS, sample.reviewRecords),
    ]);

    setTasks(sample.tasks);
    setEvents(sample.events);
    setBirthdays(sample.birthdays);
    setHabits(sample.habits);
    setHabitCheckins(sample.habitCheckins);
    setNotes(sample.notes);
    setFocusSessions(sample.focusSessions);
    setGoals(sample.goals);
    setBucketList(sample.bucketList);
    setTimelineMemories(sample.timelineMemories);
    setSpecialDates(sample.specialDates);
    setStudentCourses(sample.studentCourses);
    setSkillsCerts(sample.skillsCerts);
    setJobApplications(sample.jobApplications);
    setKnowledgeItems(sample.knowledgeItems);
    setExpenses(sample.expenses);
    setSavingsGoals(sample.savingsGoals);
    setWishlist(sample.wishlist);
    setSubscriptions(sample.subscriptions);
    setWorkouts(sample.workouts);
    setWellnessLogs(sample.wellnessLogs);
    setReadingBooks(sample.readingBooks);
    setTripPlans(sample.tripPlans);
    setMealPlans(sample.mealPlans);
    setHouseholdChores(sample.householdChores);
    setVaultDocuments(sample.vaultDocuments);
    setDecisionItems(sample.decisionItems);
    setReviewRecords(sample.reviewRecords);
  }, []);

  const purgeDemoData = useCallback(async () => {
    const stats = await db.purgeDemoData();
    // Filter local memory states
    setTasks((p) => p.filter((x) => !x.isDemo));
    setEvents((p) => p.filter((x) => !x.isDemo));
    setBirthdays((p) => p.filter((x) => !x.isDemo));
    setHabits((p) => p.filter((x) => !x.isDemo));
    setNotes((p) => p.filter((x) => !x.isDemo));
    setGoals((p) => p.filter((x) => !x.isDemo));
    setBucketList((p) => p.filter((x) => !x.isDemo));
    setTimelineMemories((p) => p.filter((x) => !x.isDemo));
    setSpecialDates((p) => p.filter((x) => !x.isDemo));
    setStudentCourses((p) => p.filter((x) => !x.isDemo));
    setSkillsCerts((p) => p.filter((x) => !x.isDemo));
    setJobApplications((p) => p.filter((x) => !x.isDemo));
    setKnowledgeItems((p) => p.filter((x) => !x.isDemo));
    setExpenses((p) => p.filter((x) => !x.isDemo));
    setSavingsGoals((p) => p.filter((x) => !x.isDemo));
    setWishlist((p) => p.filter((x) => !x.isDemo));
    setSubscriptions((p) => p.filter((x) => !x.isDemo));
    setWorkouts((p) => p.filter((x) => !x.isDemo));
    setWellnessLogs((p) => p.filter((x) => !x.isDemo));
    setReadingBooks((p) => p.filter((x) => !x.isDemo));
    setTripPlans((p) => p.filter((x) => !x.isDemo));
    setMealPlans((p) => p.filter((x) => !x.isDemo));
    setHouseholdChores((p) => p.filter((x) => !x.isDemo));
    setVaultDocuments((p) => p.filter((x) => !x.isDemo));
    setDecisionItems((p) => p.filter((x) => !x.isDemo));
    setReviewRecords((p) => p.filter((x) => !x.isDemo));
    return stats;
  }, []);

  const resetAllData = useCallback(async () => {
    await db.clearAllData();
    setTasks([]);
    setEvents([]);
    setBirthdays([]);
    setHabits([]);
    setHabitCheckins([]);
    setNotes([]);
    setFocusSessions([]);
    setNotifications([]);
    setGoals([]);
    setBucketList([]);
    setTimelineMemories([]);
    setSpecialDates([]);
    setStudentCourses([]);
    setSkillsCerts([]);
    setJobApplications([]);
    setKnowledgeItems([]);
    setExpenses([]);
    setSavingsGoals([]);
    setWishlist([]);
    setSubscriptions([]);
    setWorkouts([]);
    setWellnessLogs([]);
    setReadingBooks([]);
    setTripPlans([]);
    setMealPlans([]);
    setHouseholdChores([]);
    setVaultDocuments([]);
    setDecisionItems([]);
    setReviewRecords([]);
    settingsRef.current = DEFAULT_SETTINGS;
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const exportBackup = useCallback(async (): Promise<BackupData> => {
    return await db.exportFullBackup(settings);
  }, [settings]);

  const importBackup = useCallback(
    async (backup: BackupData, mode: 'replace' | 'merge' = 'replace') => {
      await db.restoreFullBackup(backup, mode);
      const [
        t, e, b, h, hc, n, f, notifs,
        g, bl, tm, sd, sc, sk, ja, ki, exp, sav, wish, sub, wo, wel, rb, tp, mp, hcCh, vd, di, rev
      ] = await Promise.all([
        db.getAll<Task>(STORES.TASKS),
        db.getAll<CalendarEvent>(STORES.EVENTS),
        db.getAll<Birthday>(STORES.BIRTHDAYS),
        db.getAll<Habit>(STORES.HABITS),
        db.getAll<HabitCheckin>(STORES.HABIT_CHECKINS),
        db.getAll<Note>(STORES.NOTES),
        db.getAll<FocusSession>(STORES.FOCUS_SESSIONS),
        db.getAll<AppNotification>(STORES.NOTIFICATIONS),
        db.getAll<LifeGoal>(STORES.GOALS),
        db.getAll<BucketListItem>(STORES.BUCKET_LIST),
        db.getAll<TimelineMemory>(STORES.TIMELINE_MEMORIES),
        db.getAll<SpecialDate>(STORES.SPECIAL_DATES),
        db.getAll<StudentCourse>(STORES.STUDENT_COURSES),
        db.getAll<SkillCert>(STORES.SKILLS_CERTS),
        db.getAll<JobApplication>(STORES.JOB_APPLICATIONS),
        db.getAll<KnowledgeItem>(STORES.KNOWLEDGE_ITEMS),
        db.getAll<ExpenseTransaction>(STORES.EXPENSES),
        db.getAll<SavingsGoal>(STORES.SAVINGS_GOALS),
        db.getAll<WishlistItem>(STORES.WISHLIST),
        db.getAll<Subscription>(STORES.SUBSCRIPTIONS),
        db.getAll<WorkoutLog>(STORES.WORKOUTS),
        db.getAll<WellnessLog>(STORES.WELLNESS_LOGS),
        db.getAll<ReadingBook>(STORES.READING_BOOKS),
        db.getAll<TripPlan>(STORES.TRIP_PLANS),
        db.getAll<MealPlanItem>(STORES.MEAL_PLANS),
        db.getAll<HouseholdChore>(STORES.HOUSEHOLD_CHORES),
        db.getAll<VaultDocument>(STORES.VAULT_DOCUMENTS),
        db.getAll<DecisionItem>(STORES.DECISION_ITEMS),
        db.getAll<ReviewRecord>(STORES.REVIEW_RECORDS),
      ]);

      setTasks(t);
      setEvents(e);
      setBirthdays(b);
      setHabits(h);
      setHabitCheckins(hc);
      setNotes(n);
      setFocusSessions(f);
      setNotifications(notifs);
      setGoals(g);
      setBucketList(bl);
      setTimelineMemories(tm);
      setSpecialDates(sd);
      setStudentCourses(sc);
      setSkillsCerts(sk);
      setJobApplications(ja);
      setKnowledgeItems(ki);
      setExpenses(exp);
      setSavingsGoals(sav);
      setWishlist(wish);
      setSubscriptions(sub);
      setWorkouts(wo);
      setWellnessLogs(wel);
      setReadingBooks(rb);
      setTripPlans(tp);
      setMealPlans(mp);
      setHouseholdChores(hcCh);
      setVaultDocuments(vd);
      setDecisionItems(di);
      setReviewRecords(rev);

      if (backup.settings) {
        await updateSettings(backup.settings);
      }
    },
    [updateSettings]
  );

  return (
    <AppContext.Provider
      value={{
        tasks,
        events,
        birthdays,
        habits,
        habitCheckins,
        notes,
        focusSessions,
        notifications,
        settings,
        isLoading,
        storageError,
        streak,
        streakLoading,
        streakError,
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
        activeView,
        setActiveView,
        sidebarCollapsed,
        setSidebarCollapsed,
        isSearchOpen,
        setIsSearchOpen,
        isQuickAddOpen,
        setIsQuickAddOpen,
        quickAddTab,
        openQuickAddWithTab,
        editingTask,
        setEditingTask,
        editingEvent,
        setEditingEvent,
        editingBirthday,
        setEditingBirthday,
        editingHabit,
        setEditingHabit,
        editingNote,
        setEditingNote,
        timerMode,
        timeLeft,
        isTimerRunning,
        linkedTaskId,
        ambientSound,
        startTimer,
        pauseTimer,
        resetTimer,
        skipTimer,
        changeTimerMode,
        setLinkedTaskId,
        setAmbientSound,
        addTask,
        updateTask,
        deleteTask,
        toggleTaskComplete,
        moveTaskStatus,
        addEvent,
        updateEvent,
        deleteEvent,
        addBirthday,
        updateBirthday,
        deleteBirthday,
        addHabit,
        updateHabit,
        deleteHabit,
        toggleHabitCheckin,
        addNote,
        updateNote,
        deleteNote,
        togglePinNote,
        addGoal,
        updateGoal,
        deleteGoal,
        addBucketItem,
        updateBucketItem,
        deleteBucketItem,
        addMemory,
        updateMemory,
        deleteMemory,
        addSpecialDate,
        updateSpecialDate,
        deleteSpecialDate,
        addCourse,
        updateCourse,
        deleteCourse,
        addSkillCert,
        updateSkillCert,
        deleteSkillCert,
        addJob,
        updateJob,
        deleteJob,
        updateJobStatus,
        addKnowledge,
        updateKnowledge,
        deleteKnowledge,
        addExpense,
        updateExpense,
        deleteExpense,
        addSavingsGoal,
        updateSavingsGoal,
        deleteSavingsGoal,
        addWishlistItem,
        updateWishlistItem,
        deleteWishlistItem,
        addSubscription,
        updateSubscription,
        deleteSubscription,
        addWorkout,
        updateWorkout,
        deleteWorkout,
        addWellnessLog,
        updateWellnessLog,
        deleteWellnessLog,
        addBook,
        updateBook,
        deleteBook,
        addTrip,
        updateTrip,
        deleteTrip,
        addMeal,
        updateMeal,
        deleteMeal,
        addChore,
        updateChore,
        deleteChore,
        toggleChoreDone,
        addVaultDoc,
        updateVaultDoc,
        deleteVaultDoc,
        addDecision,
        updateDecision,
        deleteDecision,
        addReview,
        updateReview,
        deleteReview,
        toggleMorningRoutineItem,
        toggleEveningRoutineItem,
        toggleModuleEnabled,
        updateSettings,
        setThemeMode,
        setAccentColor,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        requestNotificationPermission,
        loadSampleData,
        purgeDemoData,
        resetAllData,
        exportBackup,
        importBackup,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
