// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StreakPopover } from './StreakPopover';
import type { StreakSnapshot } from '../streaks/streakService';

afterEach(cleanup);

const streak: StreakSnapshot = {
  currentStreak: 7,
  freezeCount: 3,
  rewardProgress: 7,
  localDate: '2026-11-30',
  week: [
    { date: '2026-11-30', status: 'active' },
    { date: '2026-12-01', status: 'future' },
    { date: '2026-12-02', status: 'future' },
    { date: '2026-12-03', status: 'future' },
    { date: '2026-12-04', status: 'future' },
    { date: '2026-12-05', status: 'future' },
    { date: '2026-12-06', status: 'future' },
  ],
};

describe('StreakPopover', () => {
  it('opens the current streak details and displays the weekly progress without a dropdown icon', () => {
    render(
      <header style={{ backdropFilter: 'blur(8px)', filter: 'blur(0)', transform: 'translateZ(0)', contain: 'paint' }}>
        <StreakPopover streak={streak} loading={false} error={null} />
      </header>
    );

    const trigger = screen.getByRole('button', { name: /streak: 7 days/i });
    expect(trigger.querySelectorAll('svg')).toHaveLength(1);
    expect(trigger.querySelector('.streak-star--active')).toBeTruthy();
    expect(trigger.querySelector('.streak-star--celebration-milestone')).toBeNull();
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Your streak' });
    expect(dialog).toBeTruthy();
    expect(dialog.parentElement).toBe(document.body);
    expect(screen.getByText('7 days')).toBeTruthy();
    expect(screen.getByText('Current Streak')).toBeTruthy();
    expect(screen.getByText('3 / 5')).toBeTruthy();
    expect(screen.getByText('7 / 14 days')).toBeTruthy();
    expect(screen.getByLabelText(/Monday, .*: active/i)).toBeTruthy();
    expect(screen.getAllByText('Mon')).toHaveLength(1);
    expect(screen.getByText('Your streak is alive!')).toBeTruthy();
  });

  it('marks a freeze day and keeps error states visible without hiding the popover', () => {
    const withFreeze = {
      ...streak,
      localDate: '2026-12-01',
      week: streak.week.map((day, index) => index === 1 ? { ...day, status: 'freeze' as const } : day),
    };
    render(<StreakPopover streak={withFreeze} loading={false} error="Live sync is interrupted." />);

    fireEvent.click(screen.getByRole('button', { name: /streak: 7 days/i }));

    expect(screen.getByLabelText(/Tuesday, .*: freeze used/i)).toBeTruthy();
    expect(screen.getByText('A frozen star protected your streak.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Live sync is interrupted.');
  });

  it('uses the frozen, broken, and neutral stars only for their matching states', () => {
    const frozenStreak = {
      ...streak,
      localDate: '2026-12-01',
      week: streak.week.map((day, index) => index === 1 ? { ...day, status: 'freeze' as const } : day),
    };
    const frozenView = render(<StreakPopover streak={frozenStreak} loading={false} error={null} />);
    expect(frozenView.container.querySelector('.streak-trigger .streak-star--frozen')).toBeTruthy();
    expect(frozenView.container.querySelector('.streak-star__frost')).toBeTruthy();
    frozenView.unmount();

    const brokenStreak = {
      ...streak,
      currentStreak: 0,
      week: streak.week.map((day, index) => index === 0 ? { ...day, status: 'missed' as const } : day),
    };
    const brokenView = render(<StreakPopover streak={brokenStreak} loading={false} error={null} />);
    expect(brokenView.container.querySelector('.streak-trigger .streak-star--broken')).toBeTruthy();
    expect(brokenView.container.querySelector('.streak-star__crack')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /streak: 0 days/i }));
    expect(screen.getByText('Your streak has broken. Start a new one!')).toBeTruthy();
    brokenView.unmount();

    const neutralView = render(<StreakPopover streak={null} loading={false} error={null} />);
    expect(neutralView.container.querySelector('.streak-trigger .streak-star--muted')).toBeTruthy();
    expect(neutralView.container.querySelector('.streak-trigger .streak-star--broken')).toBeNull();
  });

  it('derives milestone visuals from streak count and celebrates only an observed milestone transition', async () => {
    const atSix = {
      ...streak,
      currentStreak: 6,
      rewardProgress: 6,
      week: streak.week.map((day, index) => index === 0 ? { ...day, status: 'pending' as const } : day),
    };
    const { container, rerender } = render(<StreakPopover streak={atSix} loading={false} error={null} />);
    expect(container.querySelector('.streak-star--milestone-3')).toBeTruthy();
    expect(container.querySelector('.streak-star--celebration-milestone')).toBeNull();

    const atSeven = {
      ...streak,
      week: streak.week.map((day, index) => index === 0 ? { ...day, status: 'active' as const } : day),
    };
    rerender(<StreakPopover streak={atSeven} loading={false} error={null} />);
    await waitFor(() => {
      expect(container.querySelector('.streak-star--milestone-7')).toBeTruthy();
      expect(container.querySelector('.streak-star--celebration-milestone')).toBeTruthy();
    });

    await new Promise((resolve) => window.setTimeout(resolve, 1200));
    rerender(<StreakPopover streak={{ ...atSeven, currentStreak: 8 }} loading={false} error={null} />);
    expect(container.querySelector('.streak-star--celebration-milestone')).toBeNull();
  });

  it('celebrates a newly earned freeze without replaying it on initial load', async () => {
    const earned = { ...streak, currentStreak: 14, freezeCount: 4, rewardProgress: 0 };
    const { container, rerender } = render(<StreakPopover streak={earned} loading={false} error={null} />);
    expect(container.querySelector('.streak-star--celebration-freeze')).toBeNull();

    rerender(<StreakPopover streak={{ ...earned, freezeCount: 5 }} loading={false} error={null} />);
    await waitFor(() => {
      expect(container.querySelector('.streak-star--celebration-freeze')).toBeTruthy();
    });
  });

  it('shows loading and backend errors accessibly', () => {
    const { rerender } = render(<StreakPopover streak={null} loading error={null} />);
    fireEvent.click(screen.getByRole('button', { name: /streak: 0 days/i }));
    expect(screen.getByRole('status').textContent).toContain('Loading this week');

    rerender(<StreakPopover streak={null} loading={false} error="Unable to load streak." />);
    expect(screen.getByRole('alert').textContent).toContain('Unable to load streak.');
  });

  it('closes on outside click and Escape with an exit transition, but stays open inside', async () => {
    render(
      <div>
        <StreakPopover streak={streak} loading={false} error={null} />
        <button type="button">Outside</button>
      </div>
    );
    const trigger = screen.getByRole('button', { name: /streak: 7 days/i });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByText('This Week'));
    expect(screen.getByRole('dialog', { name: 'Your streak' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Your streak' }).className).toContain('streak-popover-exit');
    expect(document.activeElement).toBe(trigger);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Your streak' })).toBeNull();
    });

    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.getByRole('dialog', { name: 'Your streak' }).className).toContain('streak-popover-exit');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Your streak' })).toBeNull();
    });
  });

  it('uses the opening animation and right-aligns the desktop popover to the trigger', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    const { container } = render(<StreakPopover streak={streak} loading={false} error={null} />);
    const trigger = screen.getByRole('button', { name: /streak: 7 days/i });
    trigger.getBoundingClientRect = () => ({
      x: 900,
      y: 20,
      left: 900,
      top: 20,
      right: 952,
      bottom: 64,
      width: 52,
      height: 44,
      toJSON: () => ({}),
    });
    fireEvent.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Your streak' });
    expect(dialog.className).toContain('streak-popover-enter');
    expect(dialog.style.left).toBe('568px');
    expect(dialog.style.top).toBe('72px');
    expect(container.querySelector('.streak-trigger')).toBeTruthy();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
  });

  it.each([
    [320, 400],
    [375, 667],
    [430, 480],
  ])('keeps the mobile sheet within a %spx by %spx viewport', (width, height) => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    render(<StreakPopover streak={streak} loading={false} error={null} />);
    fireEvent.click(screen.getByRole('button', { name: /streak: 7 days/i }));

    const dialog = screen.getByRole('dialog', { name: 'Your streak' });
    expect(dialog.className).toContain('streak-popover-mobile');
    expect(dialog.style.position).toBe('fixed');
    expect(dialog.style.top).toBe('auto');
    expect(dialog.style.left).toBe('8px');
    expect(dialog.style.right).toBe('8px');
    expect(dialog.style.bottom).toBe('calc(8px + env(safe-area-inset-bottom))');
    expect(dialog.style.maxHeight).toContain('80dvh');
    expect(dialog.className).toContain('streak-popover-enter');
    expect(dialog.className).toContain('overflow-x-hidden');
    expect(dialog.className).toContain('z-[60]');
    expect(dialog.parentElement).toBe(document.body);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight });
  });

  it('recomputes mobile sheet bounds when the visual viewport resizes', () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    const originalVisualViewport = window.visualViewport;
    const viewport = new EventTarget() as VisualViewport;
    Object.defineProperties(viewport, {
      width: { configurable: true, writable: true, value: 375 },
      height: { configurable: true, writable: true, value: 600 },
      offsetTop: { configurable: true, writable: true, value: 0 },
    });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });

    render(<StreakPopover streak={streak} loading={false} error={null} />);
    fireEvent.click(screen.getByRole('button', { name: /streak: 7 days/i }));
    const dialog = screen.getByRole('dialog', { name: 'Your streak' });
    expect(dialog.style.bottom).toBe('calc(8px + env(safe-area-inset-bottom))');
    expect(dialog.style.maxHeight).toContain('80dvh');

    Object.defineProperty(viewport, 'height', { configurable: true, writable: true, value: 360 });
    Object.defineProperty(viewport, 'offsetTop', { configurable: true, writable: true, value: 40 });
    act(() => viewport.dispatchEvent(new Event('resize')));
    expect(dialog.style.bottom).toBe('calc(8px + env(safe-area-inset-bottom))');
    expect(dialog.style.maxHeight).toContain('80dvh');

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: originalVisualViewport });
  });
});
