begin;

create table public.board_academic_years (
  academic_year text primary key
    check (academic_year = 'legacy' or academic_year ~ '^[0-9]{4}-[0-9]{2}$'),
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.board_academic_years (academic_year, is_current)
values ('legacy', false), ('2083-84', true)
on conflict (academic_year) do nothing;

create unique index board_academic_years_one_current_idx
  on public.board_academic_years (is_current)
  where is_current;

alter table public.board_memberships
  add column academic_year text not null default 'legacy'
    references public.board_academic_years (academic_year) on update cascade;

alter table public.board_memberships
  drop constraint if exists board_memberships_profile_id_key;

create unique index board_memberships_profile_year_unique_idx
  on public.board_memberships (profile_id, academic_year)
  where profile_id is not null;

create unique index board_memberships_year_position_unique_idx
  on public.board_memberships (academic_year, position_title)
  where academic_year <> 'legacy';

create unique index board_memberships_year_order_unique_idx
  on public.board_memberships (academic_year, display_order)
  where academic_year <> 'legacy';

create table public.board_position_permissions (
  position_title text not null,
  permission_key text not null
    check (permission_key in (
      'dashboard.view',
      'members.view',
      'events.view',
      'events.manage',
      'registrations.view',
      'registrations.manage',
      'attendance.view',
      'attendance.manage',
      'finance.view',
      'finance.manage',
      'documents.view',
      'documents.manage',
      'reports.view',
      'notifications.view',
      'notifications.manage',
      'activity.view',
      'technical.manage',
      'marketing.manage',
      'training.manage',
      'research.manage'
    )),
  is_allowed boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (position_title, permission_key)
);

insert into public.board_position_permissions (position_title, permission_key)
values
  ('President', 'dashboard.view'),
  ('President', 'members.view'),
  ('President', 'events.view'),
  ('President', 'events.manage'),
  ('President', 'registrations.view'),
  ('President', 'registrations.manage'),
  ('President', 'attendance.view'),
  ('President', 'attendance.manage'),
  ('President', 'finance.view'),
  ('President', 'finance.manage'),
  ('President', 'documents.view'),
  ('President', 'documents.manage'),
  ('President', 'reports.view'),
  ('President', 'notifications.view'),
  ('President', 'notifications.manage'),
  ('President', 'activity.view'),
  ('President', 'technical.manage'),
  ('President', 'marketing.manage'),
  ('President', 'training.manage'),
  ('President', 'research.manage'),
  ('Vice President', 'dashboard.view'),
  ('Vice President', 'members.view'),
  ('Vice President', 'events.view'),
  ('Vice President', 'events.manage'),
  ('Vice President', 'registrations.view'),
  ('Vice President', 'registrations.manage'),
  ('Vice President', 'attendance.view'),
  ('Vice President', 'attendance.manage'),
  ('Vice President', 'documents.view'),
  ('Vice President', 'documents.manage'),
  ('Vice President', 'reports.view'),
  ('Vice President', 'notifications.view'),
  ('Vice President', 'notifications.manage'),
  ('Vice President', 'activity.view'),
  ('Secretary', 'dashboard.view'),
  ('Secretary', 'members.view'),
  ('Secretary', 'documents.view'),
  ('Secretary', 'documents.manage'),
  ('Secretary', 'reports.view'),
  ('Secretary', 'notifications.view'),
  ('Secretary', 'activity.view'),
  ('Treasurer', 'dashboard.view'),
  ('Treasurer', 'finance.view'),
  ('Treasurer', 'finance.manage'),
  ('Treasurer', 'reports.view'),
  ('Treasurer', 'notifications.view'),
  ('Technical Coordinator', 'dashboard.view'),
  ('Technical Coordinator', 'events.view'),
  ('Technical Coordinator', 'documents.view'),
  ('Technical Coordinator', 'documents.manage'),
  ('Technical Coordinator', 'technical.manage'),
  ('Technical Coordinator', 'notifications.view'),
  ('Event Coordinator', 'dashboard.view'),
  ('Event Coordinator', 'events.view'),
  ('Event Coordinator', 'events.manage'),
  ('Event Coordinator', 'registrations.view'),
  ('Event Coordinator', 'registrations.manage'),
  ('Event Coordinator', 'attendance.view'),
  ('Event Coordinator', 'attendance.manage'),
  ('Event Coordinator', 'documents.view'),
  ('Event Coordinator', 'reports.view'),
  ('Event Coordinator', 'notifications.view'),
  ('Event Coordinator', 'notifications.manage'),
  ('PR & Marketing Coordinator', 'dashboard.view'),
  ('PR & Marketing Coordinator', 'events.view'),
  ('PR & Marketing Coordinator', 'documents.view'),
  ('PR & Marketing Coordinator', 'documents.manage'),
  ('PR & Marketing Coordinator', 'marketing.manage'),
  ('PR & Marketing Coordinator', 'notifications.view'),
  ('PR & Marketing Coordinator', 'notifications.manage'),
  ('Training Coordinator', 'dashboard.view'),
  ('Training Coordinator', 'events.view'),
  ('Training Coordinator', 'registrations.view'),
  ('Training Coordinator', 'attendance.view'),
  ('Training Coordinator', 'documents.view'),
  ('Training Coordinator', 'documents.manage'),
  ('Training Coordinator', 'training.manage'),
  ('Training Coordinator', 'notifications.view'),
  ('Research & Development Coordinator', 'dashboard.view'),
  ('Research & Development Coordinator', 'events.view'),
  ('Research & Development Coordinator', 'documents.view'),
  ('Research & Development Coordinator', 'documents.manage'),
  ('Research & Development Coordinator', 'reports.view'),
  ('Research & Development Coordinator', 'research.manage'),
  ('Research & Development Coordinator', 'notifications.view');

insert into public.board_position_permissions (
  position_title,
  permission_key,
  is_allowed
)
select
  positions.position_title,
  permissions.permission_key,
  coalesce(existing_permission.is_allowed, false)
from (
  values
    ('President'),
    ('Vice President'),
    ('Secretary'),
    ('Treasurer'),
    ('Technical Coordinator'),
    ('Event Coordinator'),
    ('PR & Marketing Coordinator'),
    ('Training Coordinator'),
    ('Research & Development Coordinator')
) as positions(position_title)
cross join (
  values
    ('dashboard.view'),
    ('members.view'),
    ('events.view'),
    ('events.manage'),
    ('registrations.view'),
    ('registrations.manage'),
    ('attendance.view'),
    ('attendance.manage'),
    ('finance.view'),
    ('finance.manage'),
    ('documents.view'),
    ('documents.manage'),
    ('reports.view'),
    ('notifications.view'),
    ('notifications.manage'),
    ('activity.view'),
    ('technical.manage'),
    ('marketing.manage'),
    ('training.manage'),
    ('research.manage')
) as permissions(permission_key)
left join public.board_position_permissions as existing_permission
  on existing_permission.position_title = positions.position_title
  and existing_permission.permission_key = permissions.permission_key
on conflict (position_title, permission_key) do nothing;

insert into public.board_memberships (
  display_name,
  position_title,
  display_order,
  academic_year,
  is_active
)
values
  ('Shishir Joshi', 'President', 1, '2083-84', false),
  ('Aliza Aryal', 'Vice President', 2, '2083-84', false),
  ('Shreesha Mahat', 'Secretary', 3, '2083-84', false),
  ('Sadhana Kushma', 'Treasurer', 4, '2083-84', false),
  ('Rajiv Shrestha', 'Technical Coordinator', 5, '2083-84', false),
  ('Dhirendra Singh Dhami', 'Event Coordinator', 6, '2083-84', false),
  ('Bandana Kharel', 'PR & Marketing Coordinator', 7, '2083-84', false),
  ('Kabir Jung Tharu', 'Training Coordinator', 8, '2083-84', false),
  ('Aayush Basnet', 'Research & Development Coordinator', 9, '2083-84', false)
on conflict (academic_year, position_title) where academic_year <> 'legacy'
do nothing;

create or replace function public.has_club_role(required_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = (select auth.uid())
      and (
        profile.role = 'admin' and 'admin' = any (required_roles)
        or (
          profile.role = 'bod'
          and 'bod' = any (required_roles)
          and exists (
            select 1
            from public.board_memberships as membership
            join public.board_academic_years as academic_year
              on academic_year.academic_year = membership.academic_year
            where membership.profile_id = profile.id
              and membership.is_active
              and academic_year.is_current
          )
        )
        or profile.role = any (required_roles)
          and profile.role not in ('admin', 'bod')
      )
  );
$$;

create or replace function public.has_bod_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    join public.board_memberships as membership
      on membership.profile_id = profile.id
    join public.board_academic_years as academic_year
      on academic_year.academic_year = membership.academic_year
    join public.board_position_permissions as permission
      on permission.position_title = membership.position_title
    where profile.id = (select auth.uid())
      and profile.role = 'bod'
      and membership.is_active
      and academic_year.is_current
      and permission.permission_key = required_permission
      and permission.is_allowed
  );
$$;

revoke all on function public.has_club_role(text[]) from public, anon;
grant execute on function public.has_club_role(text[]) to authenticated;
revoke all on function public.has_bod_permission(text) from public, anon;
grant execute on function public.has_bod_permission(text) to authenticated;

create or replace function public.admin_assign_board_member(
  target_profile_id uuid,
  target_academic_year text,
  target_position_title text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_profile public.profiles%rowtype;
  selected_membership public.board_memberships%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role'
    and not (select public.has_club_role(array['admin']))
  then
    raise exception 'Only an administrator can assign board memberships';
  end if;

  select * into selected_profile
  from public.profiles
  where id = target_profile_id
  for update;

  if not found then
    raise exception 'Profile not found';
  end if;
  if selected_profile.role = 'admin' then
    raise exception 'An administrator cannot be assigned as a BOD member';
  end if;
  if not exists (
    select 1 from public.board_academic_years
    where academic_year = target_academic_year
  ) then
    raise exception 'Academic year not found';
  end if;

  select * into selected_membership
  from public.board_memberships
  where academic_year = target_academic_year
    and position_title = target_position_title
  for update;

  if not found then
    if not exists (
      select 1
      from public.board_position_permissions
      where position_title = target_position_title
    ) then
      raise exception 'Board position is not configured';
    end if;

    insert into public.board_memberships (
      display_name,
      position_title,
      display_order,
      academic_year,
      is_active
    )
    values (
      selected_profile.full_name,
      target_position_title,
      case target_position_title
        when 'President' then 1
        when 'Vice President' then 2
        when 'Secretary' then 3
        when 'Treasurer' then 4
        when 'Technical Coordinator' then 5
        when 'Event Coordinator' then 6
        when 'PR & Marketing Coordinator' then 7
        when 'Training Coordinator' then 8
        when 'Research & Development Coordinator' then 9
        else 10
      end,
      target_academic_year,
      false
    )
    returning * into selected_membership;
  end if;

  update public.board_memberships
  set profile_id = null, is_active = false
  where profile_id = target_profile_id
    and academic_year = target_academic_year
    and id <> selected_membership.id;

  update public.board_memberships
  set profile_id = selected_profile.id,
      display_name = selected_profile.full_name,
      is_active = true
  where id = selected_membership.id;

  update public.profiles
  set role = 'bod'
  where id = selected_profile.id;

  return selected_membership.id;
end;
$$;

create or replace function public.admin_set_board_membership_active(
  target_membership_id uuid,
  target_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.has_club_role(array['admin'])) then
    raise exception 'Only an administrator can change board membership status';
  end if;

  update public.board_memberships
  set is_active = target_is_active
  where id = target_membership_id
    and (not target_is_active or profile_id is not null);

  if not found then
    raise exception 'A linked board membership was not found';
  end if;
end;
$$;

create or replace function public.admin_set_current_board_year(target_academic_year text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.has_club_role(array['admin'])) then
    raise exception 'Only an administrator can manage the current board year';
  end if;

  if not exists (
    select 1 from public.board_academic_years
    where academic_year = target_academic_year
  ) then
    raise exception 'Academic year not found';
  end if;

  update public.board_academic_years set is_current = false where is_current;
  update public.board_academic_years
  set is_current = true
  where academic_year = target_academic_year;
end;
$$;

revoke all on function public.admin_assign_board_member(uuid, text, text)
  from public, anon;
grant execute on function public.admin_assign_board_member(uuid, text, text)
  to authenticated, service_role;
revoke all on function public.admin_set_board_membership_active(uuid, boolean)
  from public, anon;
grant execute on function public.admin_set_board_membership_active(uuid, boolean)
  to authenticated;
revoke all on function public.admin_set_current_board_year(text)
  from public, anon;
grant execute on function public.admin_set_current_board_year(text)
  to authenticated;

alter table public.board_academic_years enable row level security;
alter table public.board_position_permissions enable row level security;

create policy "Authenticated users can read board academic years"
  on public.board_academic_years
  for select
  to authenticated
  using (true);

create policy "Admins can manage board academic years"
  on public.board_academic_years
  for all
  to authenticated
  using ((select public.has_club_role(array['admin'])))
  with check ((select public.has_club_role(array['admin'])));

create policy "Authenticated users can read position permissions"
  on public.board_position_permissions
  for select
  to authenticated
  using (true);

create policy "Admins can manage position permissions"
  on public.board_position_permissions
  for all
  to authenticated
  using ((select public.has_club_role(array['admin'])))
  with check ((select public.has_club_role(array['admin'])));

revoke all on table public.board_academic_years from public, anon, authenticated;
grant select, insert, update, delete on table public.board_academic_years to authenticated;
revoke all on table public.board_position_permissions from public, anon, authenticated;
grant select, insert, update, delete on table public.board_position_permissions to authenticated;

drop policy if exists "Anyone can read active board memberships" on public.board_memberships;
drop policy if exists "Admins can manage board memberships" on public.board_memberships;
create policy "Admins can manage board memberships"
  on public.board_memberships
  for all
  to authenticated
  using ((select public.has_club_role(array['admin'])))
  with check ((select public.has_club_role(array['admin'])));
create policy "Members can read their own and current board memberships"
  on public.board_memberships
  for select
  to anon, authenticated
  using (
    profile_id = (select auth.uid())
    or (
      is_active
      and exists (
        select 1 from public.board_academic_years as academic_year
        where academic_year.academic_year = board_memberships.academic_year
          and academic_year.is_current
      )
    )
  );
revoke all on table public.board_memberships from public, anon, authenticated;
grant select (
  id,
  display_name,
  position_title,
  display_order,
  academic_year,
  is_active
) on table public.board_memberships to anon;
grant select on table public.board_memberships to authenticated;

drop policy if exists "Users read their own profile; admins and event staff read needed profiles"
  on public.profiles;
create policy "Members read their own profile and authorized staff read profiles"
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('members.view'))
    or (
      (select public.has_bod_permission('registrations.view'))
      and exists (
        select 1 from public.event_registrations as registration
        where registration.member_id = profiles.id
      )
    )
    or (
      (select public.has_bod_permission('attendance.view'))
      and exists (
        select 1 from public.attendance as attendance_record
        where attendance_record.member_id = profiles.id
      )
    )
  );

drop policy if exists "Anyone can read non-draft events" on public.events;
drop policy if exists "Staff can read all events" on public.events;
drop policy if exists "Staff can create events as themselves" on public.events;
drop policy if exists "Staff can update events" on public.events;
drop policy if exists "Admins can delete events" on public.events;
create policy "Anyone can read non-draft events"
  on public.events for select to anon, authenticated
  using (status <> 'Draft');
create policy "Admins and permitted BOD can read all events"
  on public.events for select to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('events.view'))
    or (select public.has_bod_permission('reports.view'))
  );
create policy "Admins and permitted BOD can create events"
  on public.events for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('events.manage'))
    )
  );
create policy "Admins and permitted BOD can update events"
  on public.events for update to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('events.manage'))
  )
  with check (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('events.manage'))
  );
create policy "Admins can delete events"
  on public.events for delete to authenticated
  using ((select public.has_club_role(array['admin'])));

drop policy if exists "Members can read their registrations and staff can read all"
  on public.event_registrations;
drop policy if exists "Staff can create event registrations"
  on public.event_registrations;
drop policy if exists "Staff can update event registrations"
  on public.event_registrations;
drop policy if exists "Admins can delete event registrations"
  on public.event_registrations;
create policy "Members and authorized staff can read registrations"
  on public.event_registrations for select to authenticated
  using (
    member_id = (select auth.uid())
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('registrations.view'))
    or (select public.has_bod_permission('registrations.manage'))
    or (select public.has_bod_permission('reports.view'))
  );
create policy "Authorized staff can create registrations"
  on public.event_registrations for insert to authenticated
  with check (
    (select public.has_club_role(array['admin']))
  );
create policy "Members and authorized staff can update registrations"
  on public.event_registrations for update to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('registrations.manage'))
  )
  with check (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('registrations.manage'))
  );
create policy "Admins can delete event registrations"
  on public.event_registrations for delete to authenticated
  using ((select public.has_club_role(array['admin'])));

drop policy if exists "Members can read their attendance and staff can read all"
  on public.attendance;
drop policy if exists "Staff can record attendance" on public.attendance;
drop policy if exists "Staff can update attendance" on public.attendance;
drop policy if exists "Admins can delete attendance" on public.attendance;
create policy "Members and authorized staff can read attendance"
  on public.attendance for select to authenticated
  using (
    member_id = (select auth.uid())
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('attendance.view'))
    or (select public.has_bod_permission('attendance.manage'))
    or (select public.has_bod_permission('reports.view'))
  );
create policy "Authorized staff can record attendance"
  on public.attendance for insert to authenticated
  with check (
    verified_by = (select auth.uid())
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('attendance.manage'))
    )
  );
create policy "Authorized staff can update attendance"
  on public.attendance for update to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('attendance.manage'))
  )
  with check (
    verified_by = (select auth.uid())
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('attendance.manage'))
    )
  );
create policy "Admins can delete attendance"
  on public.attendance for delete to authenticated
  using ((select public.has_club_role(array['admin'])));

drop policy if exists "Members can read accessible file metadata" on public.files;
drop policy if exists "Staff can upload file metadata as themselves" on public.files;
drop policy if exists "Uploader staff and admins can update file metadata" on public.files;
drop policy if exists "Uploader staff and admins can delete file metadata" on public.files;
drop policy if exists "Admins can delete club file metadata" on public.files;
create policy "Members can read accessible file metadata"
  on public.files for select to authenticated
  using (
    access_level = 'members'
    or uploaded_by = (select auth.uid())
    or (
      access_level = 'staff'
      and (
        (select public.has_club_role(array['admin']))
        or (select public.has_bod_permission('documents.view'))
        or (select public.has_bod_permission('documents.manage'))
      )
    )
    or (
      access_level = 'uploader'
      and uploaded_by = (select auth.uid())
    )
  );
create policy "Authorized staff can upload file metadata"
  on public.files for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and storage_path like (select auth.uid())::text || '/%'
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('documents.manage'))
    )
  );
create policy "Authorized staff can update file metadata"
  on public.files for update to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (
      uploaded_by = (select auth.uid())
      and storage_path like (select auth.uid())::text || '/%'
      and (select public.has_bod_permission('documents.manage'))
    )
  )
  with check (
    (select public.has_club_role(array['admin']))
    or (
      uploaded_by = (select auth.uid())
      and storage_path like (select auth.uid())::text || '/%'
      and (select public.has_bod_permission('documents.manage'))
    )
  );
create policy "Admins and authorized staff can delete file metadata"
  on public.files for delete to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (
      uploaded_by = (select auth.uid())
      and (select public.has_bod_permission('documents.manage'))
    )
  );

drop policy if exists "Users can read their own donations and admins can read all"
  on public.donations;
drop policy if exists "Participants can create pending donations for themselves"
  on public.donations;
drop policy if exists "Admins can manage donations" on public.donations;
create policy "Members and finance staff can read donations"
  on public.donations for select to authenticated
  using (
    donor_profile_id = (select auth.uid())
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('finance.view'))
    or (select public.has_bod_permission('finance.manage'))
  );
create policy "Participants can create pending donations for themselves"
  on public.donations for insert to authenticated
  with check (
    donor_profile_id = (select auth.uid())
    and recorded_by is null
    and status = 'pending'
  );
create policy "Admins and finance staff can create donations"
  on public.donations for insert to authenticated
  with check (
    (select public.has_club_role(array['admin']))
    or (
      (select public.has_bod_permission('finance.manage'))
      and recorded_by = (select auth.uid())
    )
  );
create policy "Admins and finance staff can update donations"
  on public.donations for update to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('finance.manage'))
  )
  with check (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('finance.manage'))
  );
create policy "Admins can delete donations"
  on public.donations for delete to authenticated
  using ((select public.has_club_role(array['admin'])));

drop policy if exists "Users can read notifications addressed to them"
  on public.notifications;
drop policy if exists "Staff can create notifications" on public.notifications;
drop policy if exists "Admins can manage notifications" on public.notifications;
drop policy if exists "Admins can delete notifications" on public.notifications;
create policy "Members can read addressed notifications"
  on public.notifications for select to authenticated
  using (
    recipient_id = (select auth.uid())
    or (
      recipient_id is null
      and (
        recipient_role is null
        or (
          recipient_role = 'bod'
          and (select public.has_club_role(array['bod']))
        )
        or (
          recipient_role <> 'bod'
          and recipient_role = (
            select role from public.profiles where id = (select auth.uid())
          )
        )
      )
    )
    or (select public.has_club_role(array['admin']))
  );
create policy "Authorized staff can create notifications"
  on public.notifications for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('notifications.manage'))
    )
  );
create policy "Admins can update notifications"
  on public.notifications for update to authenticated
  using ((select public.has_club_role(array['admin'])))
  with check ((select public.has_club_role(array['admin'])));
create policy "Admins can delete notifications"
  on public.notifications for delete to authenticated
  using ((select public.has_club_role(array['admin'])));

drop policy if exists "Staff can read activity logs" on public.activity_logs;
create policy "Admins and authorized BOD can read activity logs"
  on public.activity_logs for select to authenticated
  using (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('activity.view'))
  );

drop policy if exists "Members can read their own point history and staff can read all"
  on public.point_transactions;
create policy "Members and authorized staff can read point history"
  on public.point_transactions for select to authenticated
  using (
    member_id = (select auth.uid())
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('reports.view'))
    or (select public.has_bod_permission('attendance.view'))
  );

create or replace function public.record_event_attendance(
  target_registration_id uuid,
  checkin_method text default 'qr'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  selected_registration public.event_registrations%rowtype;
  new_attendance_id uuid;
begin
  if current_user_id is null
    or not (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('attendance.manage'))
    )
  then
    raise exception 'Only authorized event staff can record attendance';
  end if;

  if checkin_method not in ('qr', 'manual') then
    raise exception 'Invalid attendance check-in method';
  end if;

  select * into selected_registration
  from public.event_registrations
  where id = target_registration_id
  for update;

  if not found or selected_registration.status <> 'confirmed' then
    raise exception 'An active event registration is required to check in';
  end if;

  insert into public.attendance (
    event_id,
    registration_id,
    member_id,
    method,
    verified_by
  )
  values (
    selected_registration.event_id,
    selected_registration.id,
    selected_registration.member_id,
    checkin_method,
    current_user_id
  )
  returning id into new_attendance_id;

  update public.event_registrations
  set status = 'attended'
  where id = selected_registration.id;

  return new_attendance_id;
end;
$$;

revoke all on function public.record_event_attendance(uuid, text) from public, anon;
grant execute on function public.record_event_attendance(uuid, text) to authenticated;

create or replace function public.get_event_registrations()
returns table (
  id uuid,
  event_id uuid,
  member_id uuid,
  registered_at timestamptz,
  status text,
  payment_method text,
  payment_ref text,
  paid_amount numeric,
  paid_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  can_view_finance boolean := (
    (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('finance.view'))
    or (select public.has_bod_permission('finance.manage'))
  );
begin
  if current_user_id is null then
    raise exception 'Authentication is required to view event registrations';
  end if;

  return query
  select
    registration.id,
    registration.event_id,
    registration.member_id,
    registration.registered_at,
    registration.status,
    case when can_view_finance or registration.member_id = current_user_id then registration.payment_method else null end,
    case when can_view_finance or registration.member_id = current_user_id then registration.payment_ref else null end,
    case when can_view_finance or registration.member_id = current_user_id then registration.paid_amount else null end,
    case when can_view_finance or registration.member_id = current_user_id then registration.paid_at else null end,
    registration.created_at,
    registration.updated_at
  from public.event_registrations as registration
  where registration.member_id = current_user_id
    or (select public.has_club_role(array['admin']))
    or (select public.has_bod_permission('registrations.view'))
    or (select public.has_bod_permission('registrations.manage'))
    or (select public.has_bod_permission('reports.view'));
end;
$$;

revoke all on function public.get_event_registrations() from public, anon;
grant execute on function public.get_event_registrations() to authenticated;

revoke select on table public.event_registrations from authenticated;
grant select (
  id,
  event_id,
  member_id,
  registered_at,
  status,
  created_at,
  updated_at
) on table public.event_registrations to authenticated;
revoke update on table public.event_registrations from public, anon, authenticated;
grant update (status) on table public.event_registrations to authenticated;

revoke insert (event_id, member_id)
  on public.event_registrations from authenticated;
revoke insert (event_id, registration_id, member_id, method, verified_by)
  on public.attendance from authenticated;

drop policy if exists "Club members can read files shared with members" on storage.objects;
create policy "Club members can read files shared with members"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'club-private-files'
    and exists (
      select 1
      from public.files as club_file
      where club_file.storage_path = storage.objects.name
        and (
          club_file.access_level = 'members'
          or club_file.uploaded_by = (select auth.uid())
          or (
            club_file.access_level = 'staff'
            and (
              (select public.has_club_role(array['admin']))
              or (select public.has_bod_permission('documents.view'))
              or (select public.has_bod_permission('documents.manage'))
            )
          )
          or (
            club_file.access_level = 'uploader'
            and club_file.uploaded_by = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "Staff can upload files under their own folder" on storage.objects;
create policy "Authorized staff can upload files under their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'club-private-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (
      (select public.has_club_role(array['admin']))
      or (select public.has_bod_permission('documents.manage'))
    )
  );

drop policy if exists "Uploader staff and admins can update stored files" on storage.objects;
create policy "Authorized staff can update stored files"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'club-private-files'
    and (
      (select public.has_club_role(array['admin']))
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (select public.has_bod_permission('documents.manage'))
      )
    )
  )
  with check (
    bucket_id = 'club-private-files'
    and (
      (select public.has_club_role(array['admin']))
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (select public.has_bod_permission('documents.manage'))
      )
    )
  );

drop policy if exists "Uploader staff and admins can delete stored files" on storage.objects;
drop policy if exists "Admins can delete stored club files" on storage.objects;
create policy "Admins and authorized staff can delete stored files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'club-private-files'
    and (
      (select public.has_club_role(array['admin']))
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (select public.has_bod_permission('documents.manage'))
      )
    )
  );

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'board_academic_years',
    'board_position_permissions'
  ] loop
    if not exists (
      select 1
      from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute pg_catalog.format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
end;
$$;

commit;
