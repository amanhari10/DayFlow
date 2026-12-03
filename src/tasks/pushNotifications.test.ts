// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  upsert: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('../auth/supabase', () => ({
  supabaseClient: {
    auth: { getSession: mocks.getSession },
    from: () => ({ upsert: mocks.upsert }),
    functions: { invoke: mocks.invoke },
  },
}));

import { sendTaskPushTestNotification } from './pushNotifications';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('background push test action', () => {
  it('registers the current device and requests a test push for its own endpoint', async () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'AQIDBA');
    Object.defineProperty(window, 'PushManager', { configurable: true, value: class PushManager {} });

    const subscription = {
      endpoint: 'https://push.example.test/device',
      toJSON: () => ({
        endpoint: 'https://push.example.test/device',
        keys: { p256dh: 'public-key', auth: 'auth-secret' },
      }),
    };
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) },
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve(registration) },
    });

    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
      error: null,
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.invoke.mockResolvedValue({ data: { accepted: true }, error: null });

    await sendTaskPushTestNotification();

    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        endpoint: 'https://push.example.test/device',
      }),
      { onConflict: 'endpoint' },
    );
    expect(mocks.invoke).toHaveBeenCalledWith('process-task-notifications', {
      body: { action: 'test', endpoint: 'https://push.example.test/device' },
    });
  });
});
