// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../db/sampleData';
import { AuthProvider } from '../auth/AuthContext';
import { SettingsView } from './SettingsView';

const { mockUseApp, mockUpdateSettings } = vi.hoisted(() => ({
  mockUseApp: vi.fn(),
  mockUpdateSettings: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: mockUseApp,
}));

describe('SettingsView demo data controls', () => {
  beforeEach(() => {
    mockUpdateSettings.mockReset();
    mockUseApp.mockReturnValue({
      settings: DEFAULT_SETTINGS,
      updateSettings: mockUpdateSettings,
      toggleModuleEnabled: vi.fn(),
      setThemeMode: vi.fn(),
      setAccentColor: vi.fn(),
      tasks: [],
      events: [],
      birthdays: [],
      resetAllData: vi.fn(),
      exportBackup: vi.fn(),
      importBackup: vi.fn(),
      requestNotificationPermission: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('does not expose manual sample load or purge controls', () => {
    render(
      <AuthProvider>
        <SettingsView />
      </AuthProvider>
    );

    expect(screen.queryByText('Sample Demo Data Controls')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Load Sample Demo Records' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Purge Only Demo Records' })).toBeNull();
  });

  it('offers all ten wallpaper themes and saves the selected theme', () => {
    render(
      <AuthProvider>
        <SettingsView />
      </AuthProvider>
    );

    const themes = [
      'Midnight', 'Aurora', 'Ocean', 'Forest', 'Sandstone',
      'Lavender', 'Sakura', 'Sunset', 'Himalaya', 'Obsidian',
    ];
    themes.forEach((theme) => {
      expect(screen.getByRole('button', { name: new RegExp(theme) })).toBeTruthy();
    });

    screen.getByRole('button', { name: /Ocean/ }).click();
    expect(mockUpdateSettings).toHaveBeenCalledWith({ wallpaperTheme: 'ocean' });
  });

  it('saves the selected wallpaper display mode', () => {
    render(
      <AuthProvider>
        <SettingsView />
      </AuthProvider>
    );

    screen.getByRole('button', { name: /Full wallpaper/ }).click();
    expect(mockUpdateSettings).toHaveBeenCalledWith({ wallpaperMode: 'full' });
  });

  it('saves the advanced dashboard preference', () => {
    render(
      <AuthProvider>
        <SettingsView />
      </AuthProvider>
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'Advanced dashboard' }));
    expect(mockUpdateSettings).toHaveBeenCalledWith({ dashboardMode: 'advanced' });
  });
});
