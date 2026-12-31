// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../db/sampleData';
import { Sidebar } from './Sidebar';

const { mockUseApp } = vi.hoisted(() => ({
  mockUseApp: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: mockUseApp,
}));

const renderSidebar = (dashboardMode: 'lite' | 'advanced', pinnedViews: string[] = []) => {
  mockUseApp.mockReturnValue({
    activeView: 'day',
    setActiveView: vi.fn(),
    sidebarCollapsed: false,
    setSidebarCollapsed: vi.fn(),
    tasks: [],
    birthdays: [],
    isTimerRunning: false,
    timeLeft: 0,
    settings: { ...DEFAULT_SETTINGS, dashboardMode, pinnedViews },
    updateSettings: vi.fn(),
    setThemeMode: vi.fn(),
  });

  return render(<Sidebar mobileOpen={false} setMobileOpen={vi.fn()} />);
};

describe('Sidebar dashboard mode', () => {
  afterEach(() => {
    cleanup();
  });

  it('hides Finance, Explore, and pinned advanced views in Lite mode', () => {
    renderSidebar('lite', ['analytics']);

    expect(screen.queryByRole('button', { name: 'Finance' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Explore' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analytics' })).toBeNull();
  });

  it('restores Finance, Explore, and pinned advanced views in Advanced mode', () => {
    renderSidebar('advanced', ['analytics']);

    expect(screen.getByRole('button', { name: 'Finance' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Explore' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Analytics' })).toBeTruthy();
  });
});
