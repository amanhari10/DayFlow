import { supabaseClient } from '../auth/supabase';

function decodeBase64Url(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(window.atob(base64), (character) => character.charCodeAt(0));
}

export async function subscribeToTaskPushNotifications(): Promise<boolean> {
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim();
  if (!vapidPublicKey || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  if (!supabaseClient) throw new Error('Supabase is not configured for push notifications.');

  const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session?.user.id) throw new Error('Sign in before enabling background notifications.');

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeBase64Url(vapidPublicKey) as BufferSource,
    });
  }

  const value = subscription.toJSON();
  const p256dh = value.keys?.p256dh;
  const auth = value.keys?.auth;
  if (!value.endpoint || !p256dh || !auth) {
    throw new Error('The browser returned an incomplete push subscription.');
  }

  const { error } = await supabaseClient.from('dayflow_push_subscriptions').upsert(
    {
      user_id: sessionData.session.user.id,
      endpoint: value.endpoint,
      p256dh,
      auth,
    },
    { onConflict: 'endpoint' }
  );
  if (error) throw error;
  return true;
}

export async function sendTaskPushTestNotification(): Promise<void> {
  const registered = await subscribeToTaskPushNotifications();
  if (!registered) {
    throw new Error('Background notifications are not configured for this build or browser.');
  }
  if (!supabaseClient) throw new Error('Supabase is not configured for push notifications.');

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    throw new Error('This browser does not have an active push subscription.');
  }

  const { error } = await supabaseClient.functions.invoke('process-task-notifications', {
    body: { action: 'test', endpoint: subscription.endpoint },
  });
  if (error) throw error;
}

export async function unsubscribeFromTaskPushNotifications(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;

  const endpoint = subscription.endpoint;
  if (!await subscription.unsubscribe()) {
    throw new Error('The browser could not unsubscribe this device from push notifications.');
  }

  if (supabaseClient) {
    const { data: sessionData, error: sessionError } = await supabaseClient.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session?.user.id) {
      const { error } = await supabaseClient
        .from('dayflow_push_subscriptions')
        .delete()
        .eq('endpoint', endpoint);
      if (error) throw error;
    }
  }
}
