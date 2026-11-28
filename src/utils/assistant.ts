import type {
  CalendarEvent,
  CurrencyCode,
  EventCategory,
  ExpenseTransaction,
  MealPlanItem,
  Priority,
  Task,
} from '../types';
import { formatCurrency } from './currency';
import { formatReadableDate, formatTime12h, getTodayDateString } from './helpers';

export type AssistantCommand =
  | { type: 'task'; title: string; dueDate: string; priority: Priority }
  | {
      type: 'event';
      title: string;
      date: string;
      startTime: string;
      endTime: string;
      endDate?: string;
      category: EventCategory;
    }
  | {
      type: 'meal';
      dishName: string;
      date: string;
      mealType: MealPlanItem['mealType'];
      calories?: number;
    }
  | {
      type: 'expense';
      description: string;
      amount: number;
      date: string;
      category: ExpenseTransaction['category'];
    };

export type AssistantParseResult =
  | { type: 'command'; command: AssistantCommand }
  | { type: 'clarification'; message: string }
  | null;

export interface AssistantQueryData {
  tasks: Task[];
  events: CalendarEvent[];
  mealPlans: MealPlanItem[];
  expenses: ExpenseTransaction[];
  currency: CurrencyCode;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shiftDate(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return formatLocalDate(date);
}

export function getAssistantDate(text: string, today = getTodayDateString()): string {
  const normalized = text.toLowerCase();
  if (/\b(tomorrow|tonight)\b/.test(normalized)) {
    return shiftDate(today, normalized.includes('tomorrow') ? 1 : 0);
  }

  const isoDate = normalized.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (isoDate) {
    const date = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]));
    if (
      date.getFullYear() === Number(isoDate[1]) &&
      date.getMonth() === Number(isoDate[2]) - 1 &&
      date.getDate() === Number(isoDate[3])
    ) {
      return formatLocalDate(date);
    }
  }

  const shortDate = normalized.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (shortDate) {
    const year = shortDate[3] ? Number(shortDate[3].length === 2 ? `20${shortDate[3]}` : shortDate[3]) : Number(today.slice(0, 4));
    const date = new Date(year, Number(shortDate[1]) - 1, Number(shortDate[2]));
    if (date.getFullYear() === year && date.getMonth() === Number(shortDate[1]) - 1 && date.getDate() === Number(shortDate[2])) {
      return formatLocalDate(date);
    }
  }

  const weekday = normalized.match(/\b(?:(next|this)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (weekday) {
    const todayDate = new Date(`${today}T00:00:00`);
    const targetDay = WEEKDAYS[weekday[2]];
    let daysAhead = (targetDay - todayDate.getDay() + 7) % 7;
    if (daysAhead === 0 && weekday[1] !== 'this') daysAhead = 7;
    if (weekday[1] === 'next' && daysAhead < 7) daysAhead += 7;
    return shiftDate(today, daysAhead);
  }

  return today;
}

function removeDateAndTime(text: string): string {
  return text
    .replace(/\b20\d{2}-\d{1,2}-\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b(?:today|tomorrow|tonight|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|this\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi, ' ')
    .replace(/\b(?:at\s*)?\d{1,2}(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\b/gi, ' ')
    .replace(/\b(?:at\s*)?(?:[01]?\d|2[0-3]):[0-5]\d\b/g, ' ');
}

function cleanTitle(text: string, removableWords: string[]): string {
  const removablePattern = new RegExp(`\\b(?:${removableWords.join('|')})\\b`, 'gi');
  return removeDateAndTime(text)
    .replace(/^(?:please\s+)?(?:(?:i(?:'d| would)? like to|can you)\s+)?(?:add|create|schedule|make|plan|book|log|record|remind me to|i ate|i had)\s+/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
    .replace(/\b(?:urgent|high|medium|low)\s+priority\b/gi, ' ')
    .replace(/\bpriority\s+(?:urgent|high|medium|low)\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:kcal|calories?|cal)\b/gi, ' ')
    .replace(/(?:[$€£₹]\s*)\d+(?:[.,]\d{1,2})?/g, ' ')
    .replace(removablePattern, ' ')
    .replace(/\b(?:for|on|at|with)\b/gi, ' ')
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePriority(text: string, defaultPriority: Priority): Priority {
  const match = text.toLowerCase().match(/\b(urgent|high|medium|low)(?:\s+priority)?\b|\bpriority\s+(urgent|high|medium|low)\b/);
  return (match?.[1] || match?.[2] || defaultPriority) as Priority;
}

function parseTime(text: string): string | null {
  const normalized = text.toLowerCase();
  const twelveHour = normalized.match(/\b(?:at\s*)?(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)\b/);
  if (twelveHour) {
    let hours = Number(twelveHour[1]) % 12;
    if (twelveHour[3].startsWith('p')) hours += 12;
    return `${String(hours).padStart(2, '0')}:${twelveHour[2] || '00'}`;
  }

  const twentyFourHour = normalized.match(/\b(?:at\s*)?([01]?\d|2[0-3]):([0-5]\d)\b/);
  return twentyFourHour ? `${String(Number(twentyFourHour[1])).padStart(2, '0')}:${twentyFourHour[2]}` : null;
}

function addOneHour(time: string): { endTime: string; nextDay: boolean } {
  const [hours, minutes] = time.split(':').map(Number);
  const totalMinutes = hours * 60 + minutes + 60;
  return {
    endTime: `${String(Math.floor(totalMinutes % 1440 / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`,
    nextDay: totalMinutes >= 1440,
  };
}

function parseExpenseAmount(text: string): number | null {
  const withoutDateTime = removeDateAndTime(text);
  const amountMatch =
    withoutDateTime.match(/[$€£₹]\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/) ||
    withoutDateTime.match(/\b(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:dollars?|rupees?|usd|inr)\b/i) ||
    withoutDateTime.match(/\b(?:for|amount|of)\s+(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/i) ||
    withoutDateTime.match(/\b(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\b/);
  if (!amountMatch) return null;
  const amount = Number(amountMatch[1].replace(/,/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function getExpenseCategory(text: string): ExpenseTransaction['category'] {
  const normalized = text.toLowerCase();
  if (/\b(rent|housing|mortgage)\b/.test(normalized)) return 'Housing';
  if (/\b(food|meal|grocery|groceries|restaurant|lunch|dinner|breakfast)\b/.test(normalized)) return 'Food';
  if (/\b(uber|taxi|transport|fuel|gas|bus|train)\b/.test(normalized)) return 'Transport';
  if (/\b(shop|shopping|clothes|purchase)\b/.test(normalized)) return 'Shopping';
  if (/\b(electric|electricity|utility|utilities|internet|water bill)\b/.test(normalized)) return 'Utilities';
  if (/\b(health|doctor|medicine|medical)\b/.test(normalized)) return 'Health';
  if (/\b(movie|cinema|entertainment|concert)\b/.test(normalized)) return 'Entertainment';
  return 'Other';
}

export function parseAssistantCommand(text: string, defaultPriority: Priority): AssistantParseResult {
  const normalized = text.trim();
  const lower = normalized.toLowerCase();
  if (!normalized) return null;

  const date = getAssistantDate(normalized);

  if (/\b(meeting|appointment|event)\b/.test(lower)) {
    const title = cleanTitle(normalized, ['meeting', 'appointment', 'event', 'schedule', 'calendar', 'a', 'an', 'the']);
    if (!title) {
      return { type: 'clarification', message: 'What should I call the meeting or event? Include its title in your message.' };
    }
    const startTime = parseTime(normalized);
    if (!startTime) {
      return { type: 'clarification', message: `What time is “${title}”? Try: “Schedule meeting with Sam tomorrow at 2 PM.”` };
    }
    const { endTime, nextDay } = addOneHour(startTime);
    const category: EventCategory = /\bmeeting\b/.test(lower) ? 'meeting' : /\bwork\b/.test(lower) ? 'work' : 'personal';
    return {
      type: 'command',
      command: {
        type: 'event',
        title,
        date,
        startTime,
        endTime,
        endDate: nextDay ? shiftDate(date, 1) : undefined,
        category,
      },
    };
  }

  if (/\b(task|to-?do|remind me to)\b/.test(lower) || /\bremind me to\b/.test(lower)) {
    const title = cleanTitle(normalized, ['task', 'to-do', 'todo', 'remind', 'me', 'to', 'a', 'an', 'the']);
    if (!title) {
      return { type: 'clarification', message: 'What needs to be done? Include the task title in your message.' };
    }
    return {
      type: 'command',
      command: { type: 'task', title, dueDate: date, priority: parsePriority(normalized, defaultPriority) },
    };
  }

  if (/\b(expense|spent|paid|bought)\b/.test(lower)) {
    const description = cleanTitle(normalized, ['expense', 'spent', 'paid', 'bought', 'add', 'record', 'log', 'a', 'an', 'the']);
    const amount = parseExpenseAmount(normalized);
    if (!description || amount === null) {
      return {
        type: 'clarification',
        message: 'Include what you spent and the amount, for example: “Add expense groceries ₹500 today.”',
      };
    }
    return {
      type: 'command',
      command: { type: 'expense', description, amount, date, category: getExpenseCategory(normalized) },
    };
  }

  if (/\b(meal|breakfast|lunch|dinner|snack)\b/.test(lower) && /\b(add|create|make|plan|log|record|ate|had)\b/.test(lower)) {
    const mealType: MealPlanItem['mealType'] =
      /\bbreakfast\b/.test(lower) ? 'breakfast'
        : /\blunch\b/.test(lower) ? 'lunch'
          : /\bsnack\b/.test(lower) ? 'snack'
            : /\bdinner\b/.test(lower) ? 'dinner'
              : 'dinner';
    const caloriesMatch = lower.match(/\b(\d+)\s*(?:kcal|calories?|cal)\b/);
    const dishName = cleanTitle(normalized, ['meal', 'breakfast', 'lunch', 'dinner', 'snack', 'add', 'create', 'make', 'plan', 'log', 'record', 'ate', 'had', 'a', 'an', 'the']);
    if (!dishName) {
      return { type: 'clarification', message: 'What did you eat or plan to eat? Include the dish name.' };
    }
    return {
      type: 'command',
      command: {
        type: 'meal',
        dishName,
        date,
        mealType,
        calories: caloriesMatch ? Number(caloriesMatch[1]) : undefined,
      },
    };
  }

  return null;
}

export function answerAssistantQuestion(text: string, data: AssistantQueryData): string | null {
  const lower = text.toLowerCase();
  const asksQuestion =
    /[?]/.test(text) ||
    /\b(what|what's|whats|show|list|tell me|how much|how many|do i have|is there|any)\b/.test(lower) ||
    /^(today|today's|tomorrow|tomorrow's)\b/.test(lower);
  if (!asksQuestion) return null;

  const date = getAssistantDate(text);
  const dateLabel = date === getTodayDateString() ? 'today' : formatReadableDate(date);

  if (/\b(meal|meals|eat|eating|food|breakfast|lunch|dinner|snack)\b/.test(lower)) {
    const requestedType = (['breakfast', 'lunch', 'dinner', 'snack'] as const).find((type) => lower.includes(type));
    const meals = data.mealPlans
      .filter((meal) => meal.date === date && (!requestedType || meal.mealType === requestedType))
      .sort((a, b) => ['breakfast', 'lunch', 'dinner', 'snack'].indexOf(a.mealType) - ['breakfast', 'lunch', 'dinner', 'snack'].indexOf(b.mealType));
    if (meals.length === 0) return `You don't have ${requestedType ? `a ${requestedType} ` : 'any meals '}planned for ${dateLabel}.`;
    return `Your meals for ${dateLabel}:\n${meals.map((meal) => `• ${meal.mealType[0].toUpperCase()}${meal.mealType.slice(1)}: ${meal.dishName}${meal.calories ? ` (${meal.calories} kcal)` : ''}`).join('\n')}`;
  }

  if (/\b(meeting|meetings|event|events|schedule|calendar|appointment)\b/.test(lower)) {
    const events = data.events
      .filter((event) => event.date <= date && (event.endDate || event.date) >= date)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (events.length === 0) return `You have no calendar events for ${dateLabel}.`;
    return `Your schedule for ${dateLabel}:\n${events.map((event) => `• ${formatTime12h(event.startTime)} — ${event.title}`).join('\n')}`;
  }

  if (/\b(task|tasks|to-do|todo)\b/.test(lower)) {
    const tasks = data.tasks.filter((task) => task.dueDate === date && task.status !== 'completed');
    if (tasks.length === 0) return `You have no open tasks due ${dateLabel}.`;
    return `Your tasks for ${dateLabel}:\n${tasks.map((task) => `• ${task.title} (${task.priority} priority)`).join('\n')}`;
  }

  if (/\b(expense|expenses|spent|spending|transactions)\b/.test(lower)) {
    const expenses = data.expenses.filter((expense) => expense.date === date && expense.type === 'expense');
    const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
    if (expenses.length === 0) return `You haven't recorded any expenses for ${dateLabel}.`;
    return `You spent ${formatCurrency(total, data.currency)} ${dateLabel} across ${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'}.`;
  }

  return null;
}

export function summarizeAssistantCommand(command: AssistantCommand, currency: AssistantQueryData['currency']): string {
  switch (command.type) {
    case 'task':
      return `Create task “${command.title}” due ${formatReadableDate(command.dueDate)} (${command.priority} priority)?`;
    case 'event':
      return `Schedule “${command.title}” on ${formatReadableDate(command.date)} at ${formatTime12h(command.startTime)}?`;
    case 'meal':
      return `Add ${command.dishName} for ${command.mealType} on ${formatReadableDate(command.date)}${command.calories ? ` (${command.calories} kcal)` : ''}?`;
    case 'expense':
      return `Record ${formatCurrency(command.amount, currency)} for ${command.description} on ${formatReadableDate(command.date)}?`;
  }
}

export function isAssistantConfirmation(text: string): boolean | null {
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (/^(yes|y|confirm|save|create it|go ahead|sure|okay|ok)$/.test(normalized)) return true;
  if (/^(no|n|cancel|never mind|nevermind|don't|do not)$/.test(normalized)) return false;
  return null;
}
