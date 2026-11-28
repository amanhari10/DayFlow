export function getShortcutModifier(): string {
  if (typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform)) {
    return '⌘';
  }
  return 'Ctrl+';
}

export function formatShortcut(key: string, useAltShiftModifier = false): string {
  if (!useAltShiftModifier) return `${getShortcutModifier()}${key}`;
  return getShortcutModifier() === '⌘' ? `⌥⇧${key}` : `Alt+Shift+${key}`;
}

export type QuickActionTarget = 'timeline' | 'meals' | 'finances' | 'notes' | 'tasks' | 'skills';

const QUICK_ACTION_EVENT = 'dayflow:quick-action';

export function dispatchQuickAction(target: QuickActionTarget): void {
  window.dispatchEvent(new CustomEvent<QuickActionTarget>(QUICK_ACTION_EVENT, { detail: target }));
}

export function subscribeToQuickAction(target: QuickActionTarget, handler: () => void): () => void {
  const listener = (event: Event) => {
    if ((event as CustomEvent<QuickActionTarget>).detail === target) handler();
  };
  window.addEventListener(QUICK_ACTION_EVENT, listener);
  return () => window.removeEventListener(QUICK_ACTION_EVENT, listener);
}
