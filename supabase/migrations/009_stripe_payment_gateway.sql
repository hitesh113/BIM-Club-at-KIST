begin;

-- Allow both eSewa and Stripe on paid event registrations
alter table public.event_registrations
  drop constraint if exists event_registrations_payment_fields_consistent;

alter table public.event_registrations
  add constraint event_registrations_payment_fields_consistent
    check (
      (payment_method is null and payment_ref is null and paid_amount is null and paid_at is null)
      or (
        payment_method in ('eSewa', 'Stripe')
        and payment_ref is not null
        and paid_amount is not null
        and paid_amount > 0
        and paid_at is not null
      )
    );

-- Add payment tracking fields to donations (idempotent via unique payment_ref)
alter table public.donations
  add column if not exists payment_method text,
  add column if not exists payment_ref text,
  add column if not exists paid_amount numeric(12, 2),
  add column if not exists paid_at timestamptz;

create unique index if not exists donations_payment_ref_unique_idx
  on public.donations (payment_ref)
  where payment_ref is not null;

-- Update complete_paid_event_registration to accept optional payment method
-- while staying backwards-compatible with existing eSewa callers.
drop function if exists public.complete_paid_event_registration(text, uuid, numeric);

create or replace function public.complete_paid_event_registration(
  target_transaction_uuid text,
  target_member_id uuid,
  target_paid_amount numeric,
  target_payment_method text default 'eSewa'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_intent public.event_payment_intents%rowtype;
  selected_event public.events%rowtype;
  new_registration_id uuid;
  safe_payment_method text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the payment service can confirm paid event registrations';
  end if;

  safe_payment_method := case
    when target_payment_method in ('eSewa', 'Stripe') then target_payment_method
    else 'eSewa'
  end;

  -- Idempotency: if this transaction already created a registration, return it.
  select id into new_registration_id
  from public.event_registrations
  where payment_ref = target_transaction_uuid
  limit 1;
  if found then
    return new_registration_id;
  end if;

  select * into selected_intent
  from public.event_payment_intents
  where transaction_uuid = target_transaction_uuid
    and member_id = target_member_id
    and completed_at is null
    and created_at > now() - interval '30 minutes'
  for update;

  if not found or selected_intent.expected_amount <> target_paid_amount then
    raise exception 'The payment does not match an active event payment intent';
  end if;

  select * into selected_event
  from public.events
  where id = selected_intent.event_id
  for update;

  if not found or not selected_event.is_paid then
    raise exception 'This is not an active paid event';
  end if;

  if exists (
    select 1
    from public.event_registrations
    where event_id = selected_intent.event_id
      and member_id = target_member_id
      and status <> 'cancelled'
  ) then
    raise exception 'You are already registered for this event';
  end if;

  insert into public.event_registrations (
    event_id,
    member_id,
    payment_method,
    payment_ref,
    paid_amount,
    paid_at
  )
  values (
    selected_intent.event_id,
    target_member_id,
    safe_payment_method,
    target_transaction_uuid,
    target_paid_amount,
    now()
  )
  returning id into new_registration_id;

  update public.event_payment_intents
  set completed_at = now()
  where transaction_uuid = target_transaction_uuid;

  insert into public.notifications (title, body, recipient_id)
  values (
    'Event registration successful',
    'You are registered for ' || selected_event.title || ' via ' || safe_payment_method || '.',
    target_member_id
  );

  return new_registration_id;
end;
$$;

revoke all on function public.complete_paid_event_registration(text, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.complete_paid_event_registration(text, uuid, numeric, text) to service_role;

commit;
