-- ReliefSwarm schema (Supabase / Postgres). Run in Supabase SQL editor.
-- The FastAPI backend ships with an in-memory store mirroring this schema so the
-- demo runs with zero setup; point it at Supabase by setting SUPABASE_URL.

create extension if not exists pgcrypto;

create table incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null default 'flood',
  center_lat double precision not null,
  center_lng double precision not null,
  population_affected int not null default 0,
  status text not null default 'active', -- active | contained | closed
  created_at timestamptz default now()
);

create table shelters (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references incidents(id) on delete cascade,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  population int not null default 0,
  needs jsonb not null default '{}',      -- {food: qty, water: qty, ...}
  delivered jsonb not null default '{}',  -- {food: qty, ...}
  priority int not null default 1,
  created_at timestamptz default now()
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null, -- warehouse | ngo | wholesaler | hospital | fuel | pharmacy
  lat double precision not null,
  lng double precision not null,
  reliability float not null default 0.9, -- 0..1
  lead_time_min int not null default 30,
  online boolean not null default true,
  created_at timestamptz default now()
);

create table inventory (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references suppliers(id) on delete cascade,
  item text not null, -- food | water | medicine | blankets | fuel | hygiene
  quantity int not null default 0,
  unit text not null default 'units',
  unique (supplier_id, item)
);

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null, -- truck | van | 4x4 | boat
  capacity int not null default 200, -- abstract supply units
  lat double precision not null,
  lng double precision not null,
  fuel float not null default 80, -- percent
  status text not null default 'idle', -- idle | en-route | delayed | stuck | loading
  driver text,
  updated_at timestamptz default now()
);

create table routes (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid,
  geojson jsonb not null,
  risk_score float not null default 0,
  eta_min int not null default 0,
  created_at timestamptz default now()
);

create table missions (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references incidents(id),
  shelter_id uuid references shelters(id),
  supplier_id uuid references suppliers(id),
  vehicle_id uuid references vehicles(id),
  items jsonb not null default '{}',
  status text not null default 'requested', -- requested|confirmed|dispatched|in-transit|delivered|rerouted|failed
  route_id uuid references routes(id),
  risk_score float default 0,
  created_at timestamptz default now(),
  delivered_at timestamptz
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references missions(id) on delete cascade,
  supplier_id uuid references suppliers(id),
  items jsonb not null default '{}',
  status text not null default 'requested',
  created_at timestamptz default now()
);

create table hazard_zones (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references incidents(id),
  name text,
  geojson jsonb not null,
  severity float not null default 0, -- 0..1
  source text not null default 'open-meteo', -- open-meteo | simulated | operator
  expires_at timestamptz,
  created_at timestamptz default now()
);

create table road_blockages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  from_lat double precision, from_lng double precision,
  to_lat double precision, to_lng double precision,
  geojson jsonb,
  reason text,
  active boolean not null default true,
  created_at timestamptz default now()
);

create table agent_messages (
  id uuid primary key default gen_random_uuid(),
  from_agent text not null,
  to_agent text,
  type text not null,
  payload jsonb not null default '{}',
  reasoning text not null default '',
  created_at timestamptz default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references incidents(id),
  level text not null default 'warning', -- info | warning | critical
  message text not null,
  created_at timestamptz default now()
);

create table sitreps (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid references incidents(id),
  body text not null,
  created_at timestamptz default now()
);

-- Realtime
alter publication supabase_realtime add table vehicles, missions, hazard_zones, alerts, agent_messages;

-- Indexes for the hot query paths (dashboard snapshot, dispatch loops, feeds)
create index if not exists idx_missions_status on missions(status);
create index if not exists idx_missions_incident on missions(incident_id);
create index if not exists idx_missions_vehicle on missions(vehicle_id);
create index if not exists idx_inventory_supplier on inventory(supplier_id);
create index if not exists idx_agent_messages_created on agent_messages(created_at desc);
create index if not exists idx_agent_messages_type on agent_messages(type);
create index if not exists idx_shelters_incident on shelters(incident_id);
create index if not exists idx_vehicles_status on vehicles(status);
create index if not exists idx_hazard_expires on hazard_zones(expires_at);
create index if not exists idx_orders_mission on orders(mission_id);
create index if not exists idx_blockages_active on road_blockages(active);
