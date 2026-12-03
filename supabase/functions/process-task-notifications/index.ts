import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type Job = {
  id: string;
  owner_id: string;
  task_id: string;
  notification_type: 'reminder' | 'alarm' | 'overdue';
  due_at: string;
  deadline_at: string;
  task_title: string;
  reminder_minutes: number | null;
  attempts: number;
};

type TaskRecord = {
  id: string;
  title: string;
  status: string;
  dueDate: string;
  dueTime?: string;
  dueTimezone?: string;
  deadlineAt?: string;
  reminder?: boolean;
  reminderMode?: 'none' | 'reminder' | 'alarm' | 'both';
  reminderMinutesBefore?: number;
  isDemo?: boolean;
};

type SubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

type DeliveryRow = {
  subscription_id: string;
  status: 'pending' | 'delivered' | 'expired';
  attempts: number;
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (request) => {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const cronSecret = Deno.env.get('DAYFLOW_CRON_SECRET');
  const suppliedSecret = request.headers.get('x-dayflow-cron-secret');
  if (!cronSecret || suppliedSecret !== cronSecret) return jsonResponse({ error: 'Unauthorized' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT');
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    console.error('Task notification worker is missing required Supabase or VAPID secrets.');
    return jsonResponse({ error: 'Notification delivery is not configured.' }, 500);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: jobs, error: claimError } = await supabase.rpc(
    'claim_dayflow_task_notification_jobs',
    { p_limit: 100 },
  );
  if (claimError) {
    console.error('Unable to claim DayFlow task notification jobs:', claimError.message);
    return jsonResponse({ error: 'Unable to claim notification jobs.' }, 500);
  }

  let delivered = 0;
  let skipped = 0;
  for (const job of (jobs ?? []) as Job[]) {
    const { data: taskRow, error: taskError } = await supabase
      .from('dayflow_records')
      .select('data')
      .eq('owner_id', job.owner_id)
      .eq('store_name', 'tasks')
      .eq('record_id', job.task_id)
      .maybeSingle();
    if (taskError) throw taskError;

    const task = taskRow?.data as unknown as TaskRecord | null;
    const taskDeadline = task?.deadlineAt ? new Date(task.deadlineAt).getTime() : NaN;
    const expectedDeadline = new Date(job.deadline_at).getTime();
    const isCurrent = task
      && task.isDemo !== true
      && task.status !== 'completed'
      && Number.isFinite(taskDeadline)
      && taskDeadline === expectedDeadline;
    const mode = task?.reminderMode ?? (task?.reminder ? 'reminder' : 'none');
    const notificationStillEnabled = job.notification_type === 'overdue'
      || (job.notification_type === 'reminder' && (mode === 'reminder' || mode === 'both'))
      || (job.notification_type === 'alarm' && (mode === 'alarm' || mode === 'both'));

    if (!isCurrent || !notificationStillEnabled) {
      const { error } = await supabase
        .from('dayflow_task_notification_jobs')
        .update({ status: 'cancelled', locked_at: null })
        .eq('id', job.id);
      if (error) throw error;
      skipped += 1;
      continue;
    }

    const { data: subscriptions, error: subscriptionsError } = await supabase
      .from('dayflow_push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', job.owner_id);
    if (subscriptionsError) throw subscriptionsError;
    if (!subscriptions?.length) {
      const { error } = await supabase
        .from('dayflow_task_notification_jobs')
        .update({ status: 'skipped', locked_at: null, last_error: 'No opted-in push devices.' })
        .eq('id', job.id);
      if (error) throw error;
      skipped += 1;
      continue;
    }

    const { data: priorDeliveries, error: deliveryReadError } = await supabase
      .from('dayflow_task_notification_deliveries')
      .select('subscription_id, status, attempts')
      .eq('job_id', job.id);
    if (deliveryReadError) throw deliveryReadError;
    const deliveryBySubscription = new Map(
      ((priorDeliveries ?? []) as DeliveryRow[]).map((delivery) => [delivery.subscription_id, delivery]),
    );
    const deadline = new Date(job.deadline_at);
    const timeZone = task.dueTimezone || 'UTC';
    const deadlineLabel = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone,
    }).format(deadline);
    const title = job.notification_type === 'alarm'
      ? 'Task deadline'
      : job.notification_type === 'overdue'
        ? 'Task overdue'
        : 'Task reminder';
    const reminderMinutes = job.reminder_minutes ?? task.reminderMinutesBefore ?? 15;
    const body = job.notification_type === 'reminder'
      ? `${task.title} is due in ${reminderMinutes} minutes.`
      : job.notification_type === 'alarm'
        ? `${task.title} is due now (${deadlineLabel}).`
        : `${task.title} is overdue. Open DayFlow to reschedule or complete it.`;
    const query = new URLSearchParams({
      view: 'tasks',
      taskId: task.id,
      accountability: '1',
    });
    const payload = JSON.stringify({
      title,
      body,
      type: job.notification_type,
      tag: `dayflow-task-${task.id}-${expectedDeadline}-${job.notification_type}`,
      url: `/?${query.toString()}`,
    });
    let hasTransientFailure = false;

    for (const subscription of subscriptions as SubscriptionRow[]) {
      const previous = deliveryBySubscription.get(subscription.id);
      if (previous?.status === 'delivered' || previous?.status === 'expired') continue;

      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
          { TTL: 60 * 60, urgency: job.notification_type === 'reminder' ? 'normal' : 'high' },
        );
        const { error } = await supabase
          .from('dayflow_task_notification_deliveries')
          .upsert({
            job_id: job.id,
            subscription_id: subscription.id,
            status: 'delivered',
            attempts: (previous?.attempts ?? 0) + 1,
            delivered_at: new Date().toISOString(),
            last_error: null,
          }, { onConflict: 'job_id,subscription_id' });
        if (error) throw error;
      } catch (error) {
        const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
          ? Number(error.statusCode)
          : 0;
        if (statusCode === 404 || statusCode === 410) {
          const { error: deleteError } = await supabase
            .from('dayflow_push_subscriptions')
            .delete()
            .eq('id', subscription.id);
          if (deleteError) throw deleteError;
          const { error: deliveryError } = await supabase
            .from('dayflow_task_notification_deliveries')
            .upsert({
              job_id: job.id,
              subscription_id: subscription.id,
              status: 'expired',
              attempts: (previous?.attempts ?? 0) + 1,
              last_error: 'Push subscription expired.',
            }, { onConflict: 'job_id,subscription_id' });
          if (deliveryError) throw deliveryError;
          continue;
        }

        hasTransientFailure = true;
        const detail = error instanceof Error ? error.message.slice(0, 500) : 'Push delivery failed.';
        const { error: deliveryError } = await supabase
          .from('dayflow_task_notification_deliveries')
          .upsert({
            job_id: job.id,
            subscription_id: subscription.id,
            status: 'pending',
            attempts: (previous?.attempts ?? 0) + 1,
            last_error: detail,
          }, { onConflict: 'job_id,subscription_id' });
        if (deliveryError) throw deliveryError;
      }
    }

    const exhausted = job.attempts >= 3;
    const nextState = hasTransientFailure ? (exhausted ? 'failed' : 'pending') : 'sent';
    const { error: updateError } = await supabase
      .from('dayflow_task_notification_jobs')
      .update({
        status: nextState,
        due_at: hasTransientFailure && !exhausted
          ? new Date(Date.now() + 60_000).toISOString()
          : job.due_at,
        locked_at: null,
        sent_at: nextState === 'sent' ? new Date().toISOString() : null,
        last_error: hasTransientFailure ? 'One or more device deliveries will be retried.' : null,
      })
      .eq('id', job.id);
    if (updateError) throw updateError;
    if (nextState === 'sent') delivered += 1;
  }

  return jsonResponse({ claimed: jobs?.length ?? 0, delivered, skipped });
});
