-- RESQNET AI — 001_initial_schema.sql
-- Run in Supabase SQL Editor (project must be created first; see README).
-- Creates all 14 tables, indexes, RLS policies, the transactional
-- approve_mission() RPC, and labelled SIMULATED seed data.
-- Safe to re-run: tables use IF NOT EXISTS where practical; seed uses ON CONFLICT DO NOTHING.

create extension if not exists pgcrypto;

-- Helper functions below reference public.profiles, which is created right
-- after them; defer body validation until first execution.
set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------
create or replace function public.user_role()
returns text
language sql
security definer
stable
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.has_role(roles text[])
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(public.user_role() in (select unnest(roles)), false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(public.user_role() = 'admin', false);
$$;

set check_function_bodies = on;

-- ---------------------------------------------------------------------------
-- 1. profiles (role is NEVER trusted from the client; trigger sets viewer)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key,
  email text not null unique,
  full_name text default '',
  role text not null default 'viewer' check (role in ('admin', 'coordinator', 'viewer')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''), 'viewer')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'Only an admin can change roles.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_prevent_role_escalation on public.profiles;
create trigger profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- ---------------------------------------------------------------------------
-- 2. incidents
-- ---------------------------------------------------------------------------
create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) > 0),
  disaster_type text not null default 'Flood',
  location_name text not null default '',
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  severity int not null default 5 check (severity between 1 and 10),
  population_affected int not null default 0 check (population_affected >= 0),
  description text default '',
  status text not null default 'active' check (status in ('active', 'contained', 'closed')),
  source_label text not null default 'UNVERIFIED',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. affected_zones
-- ---------------------------------------------------------------------------
create table if not exists public.affected_zones (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  name text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  population int not null default 0 check (population >= 0),
  needs jsonb not null default '{}'::jsonb,
  priority text not null default 'MEDIUM' check (priority in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. inventory (non-negative stock enforced)
-- ---------------------------------------------------------------------------
create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  item_name text not null,
  category text not null default 'Food' check (category in ('Water', 'Food', 'Medical', 'Shelter', 'Hygiene', 'Fuel')),
  quantity int not null default 0 check (quantity >= 0),
  unit text not null default 'units',
  reorder_level int not null default 0 check (reorder_level >= 0),
  warehouse_name text not null default 'Central Warehouse',
  warehouse_lat double precision check (warehouse_lat between -90 and 90),
  warehouse_lng double precision check (warehouse_lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. vehicles
-- ---------------------------------------------------------------------------
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  type text not null default 'truck' check (type in ('truck', 'van', '4x4', 'boat', 'ambulance')),
  capacity int not null default 200 check (capacity > 0),
  fuel_percent int not null default 80 check (fuel_percent between 0 and 100),
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'ASSIGNED', 'IN_TRANSIT', 'MAINTENANCE')),
  driver_name text default '',
  lat double precision not null default 26.1445 check (lat between -90 and 90),
  lng double precision not null default 91.7362 check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. vehicle_locations (simulated unless a real GPS feed is connected)
-- ---------------------------------------------------------------------------
create table if not exists public.vehicle_locations (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  recorded_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7. relief_orders
-- ---------------------------------------------------------------------------
create table if not exists public.relief_orders (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.incidents(id) on delete cascade,
  zone_id uuid references public.affected_zones(id) on delete set null,
  requested_by text default '',
  title text not null,
  urgency text not null default 'MEDIUM' check (urgency in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  status text not null default 'PENDING' check (status in ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'PREPARING', 'FULFILLED', 'REJECTED')),
  description text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 8. relief_order_items
-- ---------------------------------------------------------------------------
create table if not exists public.relief_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.relief_orders(id) on delete cascade,
  item_name text not null,
  quantity_needed int not null check (quantity_needed > 0),
  quantity_fulfilled int not null default 0 check (quantity_fulfilled >= 0),
  check (quantity_fulfilled <= quantity_needed)
);

-- ---------------------------------------------------------------------------
-- 9. missions (PROPOSED until a human approves via approve_mission RPC)
--    A vehicle can head at most ONE active (PROPOSED/APPROVED) mission.
-- ---------------------------------------------------------------------------
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references public.incidents(id) on delete set null,
  zone_id uuid references public.affected_zones(id) on delete set null,
  title text not null,
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REJECTED', 'IN_TRANSIT_SIMULATED', 'COMPLETED_SIMULATED')),
  priority text not null default 'MEDIUM' check (priority in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  vehicle_id uuid references public.vehicles(id) on delete set null,
  destination_name text default '',
  lat double precision,
  lng double precision,
  route_summary text default '',
  estimated_duration_min int check (estimated_duration_min is null or estimated_duration_min >= 0),
  data_labels text default 'UNVERIFIED',
  created_by text default '',
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists missions_one_active_per_vehicle
  on public.missions (vehicle_id)
  where vehicle_id is not null and status in ('PROPOSED', 'APPROVED');

-- ---------------------------------------------------------------------------
-- 10. mission_items
-- ---------------------------------------------------------------------------
create table if not exists public.mission_items (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  inventory_id uuid references public.inventory(id) on delete set null,
  item_name text not null,
  quantity int not null check (quantity > 0)
);

-- ---------------------------------------------------------------------------
-- 11. agent_logs
-- ---------------------------------------------------------------------------
create table if not exists public.agent_logs (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references public.missions(id) on delete set null,
  incident_id uuid references public.incidents(id) on delete set null,
  agent_name text not null,
  status text not null default 'SUCCESS' check (status in ('SUCCESS', 'FALLBACK', 'FAILED')),
  input_summary text default '',
  output_summary text default '',
  output_json jsonb default '{}'::jsonb,
  error_message text,
  duration_ms int,
  llm_used boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 12. route_assessments
-- ---------------------------------------------------------------------------
create table if not exists public.route_assessments (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references public.missions(id) on delete set null,
  incident_id uuid references public.incidents(id) on delete set null,
  from_name text default '',
  to_name text default '',
  distance_km numeric,
  estimated_duration_min int,
  label text not null default 'CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION',
  risk_notes text default '',
  source text default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 13. mission_approvals (written ONLY by approve_mission RPC)
-- ---------------------------------------------------------------------------
create table if not exists public.mission_approvals (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references public.missions(id) on delete cascade,
  decided_by uuid references public.profiles(id) on delete set null,
  decision text not null check (decision in ('APPROVED', 'REJECTED')),
  note text default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 14. activity_logs
-- ---------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor text default 'system',
  action text not null,
  entity_type text default '',
  entity_id text default '',
  details text default '',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_zones_incident on public.affected_zones(incident_id);
create index if not exists idx_orders_incident_status on public.relief_orders(incident_id, status);
create index if not exists idx_order_items_order on public.relief_order_items(order_id);
create index if not exists idx_missions_incident_status on public.missions(incident_id, status);
create index if not exists idx_missions_vehicle on public.missions(vehicle_id);
create index if not exists idx_mission_items_mission on public.mission_items(mission_id);
create index if not exists idx_agent_logs_incident_created on public.agent_logs(incident_id, created_at desc);
create index if not exists idx_agent_logs_mission on public.agent_logs(mission_id);
create index if not exists idx_vehicle_locations_vehicle_time on public.vehicle_locations(vehicle_id, recorded_at desc);
create index if not exists idx_activity_created on public.activity_logs(created_at desc);
create index if not exists idx_inventory_category on public.inventory(category);
create index if not exists idx_vehicles_status on public.vehicles(status);

-- ---------------------------------------------------------------------------
-- Transactional approval RPC.
-- Approving is the ONLY moment stock is deducted and the vehicle held.
-- Rejected/failed approvals change nothing (function rolls back).
-- Anonymous callers and 'viewer' role are refused server-side.
-- ---------------------------------------------------------------------------
create or replace function public.approve_mission(p_mission_id uuid, p_decision text, p_note text default '')
returns public.missions
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.missions%rowtype;
  v public.vehicles%rowtype;
  it public.mission_items%rowtype;
  stock_qty int;
  has_vehicle boolean := false;
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Authentication required. Anonymous mission approval is not permitted.' using errcode = '42501';
  end if;
  if not public.has_role(array['admin', 'coordinator']) then
    raise exception 'Your role (%) cannot approve missions. Minimum role: coordinator.', coalesce(public.user_role(), 'none') using errcode = '42501';
  end if;
  if p_decision not in ('APPROVED', 'REJECTED') then
    raise exception 'Decision must be APPROVED or REJECTED.' using errcode = '22023';
  end if;

  select * into m from public.missions where id = p_mission_id for update;
  if not found then
    raise exception 'Mission % not found.', p_mission_id using errcode = 'P0002';
  end if;
  if m.status <> 'PROPOSED' then
    raise exception 'Mission is %; only PROPOSED missions can be decided.', m.status using errcode = '22023';
  end if;

  if p_decision = 'APPROVED' then
    if m.vehicle_id is not null then
      select * into v from public.vehicles where id = m.vehicle_id for update;
      has_vehicle := found;
      if has_vehicle then
        if v.status = 'MAINTENANCE' then
          raise exception 'Vehicle % is in MAINTENANCE and cannot be approved.', v.code using errcode = '22023';
        end if;
        if exists (select 1 from public.missions other
                   where other.id <> m.id and other.vehicle_id = v.id and other.status = 'APPROVED') then
          raise exception 'Vehicle % is already committed to another APPROVED mission.', v.code using errcode = '22023';
        end if;
      end if;
    end if;

    -- Validate ALL stock first; any shortage aborts with NO deductions.
    for it in select * from public.mission_items where mission_id = m.id loop
      if it.inventory_id is not null then
        select quantity into stock_qty from public.inventory where id = it.inventory_id for update;
        if stock_qty is null then
          raise exception 'Stock record for "%" no longer exists.', it.item_name using errcode = '22023';
        end if;
        if it.quantity > stock_qty then
          raise exception 'Insufficient stock for "%": need %, only % available. Nothing was deducted.', it.item_name, it.quantity, stock_qty using errcode = '22023';
        end if;
      end if;
    end loop;

    -- Commit: deduct stock, hold vehicle, record simulated location.
    for it in select * from public.mission_items where mission_id = m.id and inventory_id is not null loop
      update public.inventory set quantity = quantity - it.quantity, updated_at = now() where id = it.inventory_id;
    end loop;
    if has_vehicle then
      update public.vehicles set status = 'ASSIGNED', updated_at = now() where id = m.vehicle_id;
      insert into public.vehicle_locations (vehicle_id, lat, lng)
      values (m.vehicle_id, v.lat, v.lng);
    end if;
    update public.missions
      set status = 'APPROVED', approved_by = actor::text, approved_at = now(), updated_at = now()
      where id = m.id;
  else
    update public.missions
      set status = 'REJECTED', approved_by = actor::text, approved_at = now(), updated_at = now()
      where id = m.id;
  end if;

  insert into public.mission_approvals (mission_id, decided_by, decision, note)
  values (m.id, actor, p_decision, coalesce(p_note, ''));

  insert into public.activity_logs (actor, action, entity_type, entity_id, details)
  values (actor::text,
          case when p_decision = 'APPROVED' then 'Mission approved (stock committed)' else 'Mission rejected' end,
          'mission', m.id::text,
          m.title || coalesce(' — ' || p_note, ''));

  select * into m from public.missions where id = p_mission_id;
  return m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.incidents enable row level security;
alter table public.affected_zones enable row level security;
alter table public.inventory enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_locations enable row level security;
alter table public.relief_orders enable row level security;
alter table public.relief_order_items enable row level security;
alter table public.missions enable row level security;
alter table public.mission_items enable row level security;
alter table public.agent_logs enable row level security;
alter table public.route_assessments enable row level security;
alter table public.mission_approvals enable row level security;
alter table public.activity_logs enable row level security;

-- Table privileges (RLS policies above then restrict rows/operations;
-- without these grants the policies cannot be exercised at all).
grant usage on schema public to anon, authenticated;
grant select on public.incidents, public.affected_zones, public.inventory, public.vehicles to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select on public.profiles to authenticated;

-- profiles: read own (or any if admin); update own (role changes blocked by trigger)
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.has_role(array['coordinator']));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Operational reads: authenticated users
drop policy if exists incidents_select_auth on public.incidents;
create policy incidents_select_auth on public.incidents for select to authenticated using (true);
drop policy if exists zones_select_auth on public.affected_zones;
create policy zones_select_auth on public.affected_zones for select to authenticated using (true);
drop policy if exists inventory_select_auth on public.inventory;
create policy inventory_select_auth on public.inventory for select to authenticated using (true);
drop policy if exists vehicles_select_auth on public.vehicles;
create policy vehicles_select_auth on public.vehicles for select to authenticated using (true);
drop policy if exists vloc_select_auth on public.vehicle_locations;
create policy vloc_select_auth on public.vehicle_locations for select to authenticated using (true);
drop policy if exists orders_select_auth on public.relief_orders;
create policy orders_select_auth on public.relief_orders for select to authenticated using (true);
drop policy if exists order_items_select_auth on public.relief_order_items;
create policy order_items_select_auth on public.relief_order_items for select to authenticated using (true);
drop policy if exists missions_select_auth on public.missions;
create policy missions_select_auth on public.missions for select to authenticated using (true);
drop policy if exists mission_items_select_auth on public.mission_items;
create policy mission_items_select_auth on public.mission_items for select to authenticated using (true);
drop policy if exists agent_logs_select_auth on public.agent_logs;
create policy agent_logs_select_auth on public.agent_logs for select to authenticated using (true);
drop policy if exists routes_select_auth on public.route_assessments;
create policy routes_select_auth on public.route_assessments for select to authenticated using (true);
drop policy if exists approvals_select_auth on public.mission_approvals;
create policy approvals_select_auth on public.mission_approvals for select to authenticated using (true);
drop policy if exists activity_select_auth on public.activity_logs;
create policy activity_select_auth on public.activity_logs for select to authenticated using (true);

-- Public demo read-only (situational awareness only; NO writes for anon).
-- Revoke by dropping these four policies if your deployment must be fully private.
drop policy if exists incidents_select_anon_demo on public.incidents;
create policy incidents_select_anon_demo on public.incidents for select to anon using (true);
drop policy if exists zones_select_anon_demo on public.affected_zones;
create policy zones_select_anon_demo on public.affected_zones for select to anon using (true);
drop policy if exists inventory_select_anon_demo on public.inventory;
create policy inventory_select_anon_demo on public.inventory for select to anon using (true);
drop policy if exists vehicles_select_anon_demo on public.vehicles;
create policy vehicles_select_anon_demo on public.vehicles for select to anon using (true);

-- Writes: admin/coordinator insert+update; admin-only delete on master data
drop policy if exists incidents_write on public.incidents;
create policy incidents_write on public.incidents for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists incidents_update on public.incidents;
create policy incidents_update on public.incidents for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists incidents_delete on public.incidents;
create policy incidents_delete on public.incidents for delete to authenticated using (public.is_admin());

drop policy if exists zones_write on public.affected_zones;
create policy zones_write on public.affected_zones for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists zones_update on public.affected_zones;
create policy zones_update on public.affected_zones for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists zones_delete on public.affected_zones;
create policy zones_delete on public.affected_zones for delete to authenticated using (public.is_admin());

drop policy if exists inventory_write on public.inventory;
create policy inventory_write on public.inventory for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists inventory_update on public.inventory;
create policy inventory_update on public.inventory for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists inventory_delete on public.inventory;
create policy inventory_delete on public.inventory for delete to authenticated using (public.is_admin());

drop policy if exists vehicles_write on public.vehicles;
create policy vehicles_write on public.vehicles for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists vehicles_update on public.vehicles;
create policy vehicles_update on public.vehicles for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists vehicles_delete on public.vehicles;
create policy vehicles_delete on public.vehicles for delete to authenticated using (public.is_admin());

drop policy if exists vloc_insert on public.vehicle_locations;
create policy vloc_insert on public.vehicle_locations for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));

drop policy if exists orders_write on public.relief_orders;
create policy orders_write on public.relief_orders for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists orders_update on public.relief_orders;
create policy orders_update on public.relief_orders for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists orders_delete on public.relief_orders;
create policy orders_delete on public.relief_orders for delete to authenticated using (public.is_admin());
drop policy if exists order_items_write on public.relief_order_items;
create policy order_items_write on public.relief_order_items for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists order_items_update on public.relief_order_items;
create policy order_items_update on public.relief_order_items for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists order_items_delete on public.relief_order_items;
create policy order_items_delete on public.relief_order_items for delete to authenticated using (public.is_admin());

-- Missions are created by the coordinator-mission Edge Function (service role).
-- Direct inserts by coordinator/admin are also allowed for manual proposals.
drop policy if exists missions_insert on public.missions;
create policy missions_insert on public.missions for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists missions_update on public.missions;
create policy missions_update on public.missions for update to authenticated using (public.has_role(array['admin', 'coordinator'])) with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists mission_items_write on public.mission_items;
create policy mission_items_write on public.mission_items for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));

drop policy if exists agent_logs_insert on public.agent_logs;
create policy agent_logs_insert on public.agent_logs for insert to authenticated with check (true);
drop policy if exists routes_insert on public.route_assessments;
create policy routes_insert on public.route_assessments for insert to authenticated with check (public.has_role(array['admin', 'coordinator']));
drop policy if exists activity_insert on public.activity_logs;
create policy activity_insert on public.activity_logs for insert to authenticated with check (true);
-- NOTE: mission_approvals intentionally has NO insert policy — only approve_mission() writes it.

-- ---------------------------------------------------------------------------
-- SIMULATED seed data (deterministic UUIDs; safe to re-run)
-- ---------------------------------------------------------------------------
insert into public.incidents (id, title, disaster_type, location_name, lat, lng, severity, population_affected, description, status, source_label) values
  ('11111111-1111-1111-1111-111111111101', 'Brahmaputra Flood — River Belt Sector', 'Flood', 'Brahmaputra River Belt — Guwahati Sector', 26.1445, 91.7362, 8, 7390, 'River breached embankment near southern bank. Six relief shelters opened; roads near causeway waterlogged. (Simulated scenario data.)', 'active', 'SIMULATED DATA'),
  ('11111111-1111-1111-1111-111111111102', 'Cyclone Wind Damage — Eastern Blocks', 'Cyclone', 'Eastern Blocks', 26.1995, 91.8562, 6, 3200, 'Cyclonic winds damaged roofs and power lines across eastern blocks. (Simulated scenario data.)', 'active', 'SIMULATED DATA'),
  ('11111111-1111-1111-1111-111111111103', 'Urban Waterlogging — City Centre', 'Flood', 'City Centre Market District', 26.1245, 91.6962, 5, 1800, 'Intense rainfall flooded low-lying market streets. Water receding. (Simulated scenario data.)', 'contained', 'SIMULATED DATA')
on conflict (id) do nothing;

insert into public.affected_zones (id, incident_id, name, lat, lng, population, needs, priority) values
  ('22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111101', 'Shelter 3 — Ferry Ghat Community Hall', 26.1385, 91.7582, 780, '{"medicine":140,"water":900,"food":600}'::jsonb, 'CRITICAL'),
  ('22222222-2222-2222-2222-222222222202', '11111111-1111-1111-1111-111111111101', 'Shelter 1 — Riverside School', 26.1265, 91.7062, 1250, '{"water":1400,"food":900,"blankets":500}'::jsonb, 'HIGH'),
  ('22222222-2222-2222-2222-222222222203', '11111111-1111-1111-1111-111111111101', 'Shelter 6 — Market Yard Relief Camp', 26.1205, 91.7742, 1640, '{"water":1800,"food":1200,"hygiene":330}'::jsonb, 'HIGH'),
  ('22222222-2222-2222-2222-222222222204', '11111111-1111-1111-1111-111111111101', 'Shelter 2 — North Bank Stadium', 26.1725, 91.7242, 2100, '{"water":2200,"food":1500}'::jsonb, 'MEDIUM'),
  ('22222222-2222-2222-2222-222222222205', '11111111-1111-1111-1111-111111111102', 'East Block Relief Camp', 26.1945, 91.8512, 1400, '{"blankets":700,"food":1000,"water":1200}'::jsonb, 'HIGH'),
  ('22222222-2222-2222-2222-222222222206', '11111111-1111-1111-1111-111111111103', 'Market District Collection Point', 26.1225, 91.6982, 640, '{"hygiene":300,"water":600}'::jsonb, 'MEDIUM')
on conflict (id) do nothing;

insert into public.inventory (id, item_name, category, quantity, unit, reorder_level, warehouse_name, warehouse_lat, warehouse_lng) values
  ('33333333-3333-3333-3333-333333333301', 'Drinking Water', 'Water', 5600, 'litres', 1500, 'Central Warehouse A', 26.1765, 91.6912),
  ('33333333-3333-3333-3333-333333333302', 'Food Packets', 'Food', 4200, 'packets', 1200, 'Central Warehouse A', 26.1765, 91.6912),
  ('33333333-3333-3333-3333-333333333303', 'Blankets', 'Shelter', 2100, 'pcs', 800, 'Central Warehouse A', 26.1765, 91.6912),
  ('33333333-3333-3333-3333-333333333304', 'Hygiene Kits', 'Hygiene', 640, 'kits', 900, 'Central Warehouse A', 26.1765, 91.6912),
  ('33333333-3333-3333-3333-333333333305', 'Water (North Depot)', 'Water', 3800, 'litres', 1000, 'North Depot', 26.1995, 91.7462),
  ('33333333-3333-3333-3333-333333333306', 'Food Packets (North)', 'Food', 900, 'packets', 1000, 'North Depot', 26.1995, 91.7462),
  ('33333333-3333-3333-3333-333333333307', 'Medical Kits', 'Medical', 640, 'kits', 250, 'District Hospital Store', 26.1825, 91.7782),
  ('33333333-3333-3333-3333-333333333308', 'First-Aid Supplies', 'Medical', 180, 'kits', 300, 'District Hospital Store', 26.1825, 91.7782),
  ('33333333-3333-3333-3333-333333333309', 'Fuel (Diesel)', 'Fuel', 1500, 'litres', 400, 'North Depot', 26.1995, 91.7462)
on conflict (id) do nothing;

insert into public.vehicles (id, code, name, type, capacity, fuel_percent, status, driver_name, lat, lng) values
  ('44444444-4444-4444-4444-444444444401', 'TRK-01', 'Truck T-01', 'truck', 550, 72, 'AVAILABLE', 'R. Das', 26.1765, 91.6912),
  ('44444444-4444-4444-4444-444444444402', 'TRK-02', 'Truck T-02', 'truck', 550, 68, 'AVAILABLE', 'M. Ali', 26.1995, 91.7462),
  ('44444444-4444-4444-4444-444444444403', 'VAN-01', 'Van V-01', 'van', 220, 84, 'ASSIGNED', 'K. Priya', 26.1645, 91.7862),
  ('44444444-4444-4444-4444-444444444404', 'VAN-02', 'Van V-02', 'van', 220, 77, 'AVAILABLE', 'J. Murmu', 26.1825, 91.7782),
  ('44444444-4444-4444-4444-444444444405', 'BOAT-01', 'Boat B-01', 'boat', 320, 91, 'AVAILABLE', 'Rescue Crew 4', 26.1105, 91.7522),
  ('44444444-4444-4444-4444-444444444406', 'TRK-03', 'Truck T-03', 'truck', 500, 40, 'MAINTENANCE', 'S. Boro', 26.1295, 91.7462)
on conflict (id) do nothing;

insert into public.vehicle_locations (id, vehicle_id, lat, lng)
select md5(v.id::text || '-loc')::uuid, v.id, v.lat, v.lng
from public.vehicles v
on conflict (id) do nothing;

insert into public.relief_orders (id, incident_id, zone_id, requested_by, title, urgency, status, description) values
  ('66666666-6666-6666-6666-666666666601', '11111111-1111-1111-1111-111111111101', '22222222-2222-2222-2222-222222222201', 'Ferry Ghat shelter manager', 'Urgent medicine + water for Shelter 3', 'CRITICAL', 'PENDING', 'Medicine stock exhausted; drinking water below reserve.'),
  ('66666666-6666-6666-6666-666666666602', '11111111-1111-1111-1111-111111111101', '22222222-2222-2222-2222-222222222202', 'Riverside School warden', 'Water and blankets — Shelter 1', 'HIGH', 'UNDER_REVIEW', 'Families sleeping on floors; blankets requested.'),
  ('66666666-6666-6666-6666-666666666603', '11111111-1111-1111-1111-111111111101', '22222222-2222-2222-2222-222222222203', 'Market Yard camp coordinator', 'Food packets replenishment', 'HIGH', 'APPROVED', 'Evening meal stock for 1,640 people.'),
  ('66666666-6666-6666-6666-666666666604', '11111111-1111-1111-1111-111111111102', '22222222-2222-2222-2222-222222222205', 'East Block sarpanch', 'Blankets + food for cyclone camp', 'MEDIUM', 'PREPARING', 'Roof damage; families moved to camp.'),
  ('66666666-6666-6666-6666-666666666605', '11111111-1111-1111-1111-111111111101', '22222222-2222-2222-2222-222222222204', 'Stadium manager', 'Hygiene kits for North Bank shelter', 'LOW', 'PENDING', 'Routine hygiene replenishment.')
on conflict (id) do nothing;

insert into public.relief_order_items (id, order_id, item_name, quantity_needed, quantity_fulfilled) values
  ('77777777-7777-7777-7777-777777777701', '66666666-6666-6666-6666-666666666601', 'Medicine', 140, 0),
  ('77777777-7777-7777-7777-777777777702', '66666666-6666-6666-6666-666666666601', 'Water', 900, 0),
  ('77777777-7777-7777-7777-777777777703', '66666666-6666-6666-6666-666666666602', 'Water', 1400, 200),
  ('77777777-7777-7777-7777-777777777704', '66666666-6666-6666-6666-666666666602', 'Blankets', 500, 0),
  ('77777777-7777-7777-7777-777777777705', '66666666-6666-6666-6666-666666666603', 'Food', 1200, 0),
  ('77777777-7777-7777-7777-777777777706', '66666666-6666-6666-6666-6666-666666666604', 'Blankets', 700, 300),
  ('77777777-7777-7777-7777-777777777707', '66666666-6666-6666-6666-6666-666666666604', 'Food', 1000, 400),
  ('77777777-7777-7777-7777-777777777708', '66666666-6666-6666-6666-6666-666666666605', 'Hygiene', 330, 0)
on conflict (id) do nothing;

insert into public.route_assessments (id, incident_id, from_name, to_name, distance_km, estimated_duration_min, label, risk_notes, source) values
  ('88888888-8888-8888-8888-888888888801', '11111111-1111-1111-1111-111111111101', 'Central Warehouse A', 'Shelter 3 — Ferry Ghat Community Hall', 9.4, 24, 'CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION', 'Simulated estimate only. Causeway reported waterlogged in scenario data — verify before travel. Not a guarantee of safety.', 'SIMULATED DATA (seed)'),
  ('88888888-8888-8888-8888-888888888802', '11111111-1111-1111-1111-111111111101', 'District Hospital Store', 'Shelter 3 — Ferry Ghat Community Hall', 4.8, 14, 'CANDIDATE ROUTE · UNVERIFIED ROAD CONDITION', 'Simulated estimate only. No verified live traffic data connected.', 'SIMULATED DATA (seed)')
on conflict (id) do nothing;

insert into public.activity_logs (actor, action, entity_type, entity_id, details)
select 'system', 'Seed data loaded', 'system', 'inc-1', 'Simulated seed records created by 001_initial_schema.sql (labelled SIMULATED DATA).'
where not exists (select 1 from public.activity_logs where action = 'Seed data loaded');
