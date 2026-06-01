-- Schema for WhatsApp agent memory (short-term + long-term)
-- Apply via: supabase migration up OR via Supabase MCP apply_migration

create table public.whatsapp_chat_history (
  id bigserial primary key,
  phone text not null,
  role text not null check (role in ('user', 'model')),
  parts jsonb not null,
  created_at timestamptz not null default now()
);
create index whatsapp_chat_history_phone_created_idx
  on public.whatsapp_chat_history (phone, created_at desc);

create table public.whatsapp_user_memories (
  id bigserial primary key,
  phone text not null,
  fact text not null,
  category text check (category in ('identity','preference','context','goal','relationship','history')),
  importance int not null default 5 check (importance between 1 and 10),
  source_turn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index whatsapp_user_memories_phone_idx
  on public.whatsapp_user_memories (phone, importance desc);

create table public.whatsapp_user_profiles (
  phone text primary key,
  display_name text,
  email text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  message_count int not null default 0,
  metadata jsonb not null default '{}'::jsonb
);

alter table public.whatsapp_chat_history enable row level security;
alter table public.whatsapp_user_memories enable row level security;
alter table public.whatsapp_user_profiles enable row level security;

revoke all on public.whatsapp_chat_history from anon, authenticated;
revoke all on public.whatsapp_user_memories from anon, authenticated;
revoke all on public.whatsapp_user_profiles from anon, authenticated;

-- Private schema for the shared secret
create schema if not exists whatsapp_private;
revoke all on schema whatsapp_private from anon, authenticated, public;

create table whatsapp_private.config (key text primary key, value text not null);
revoke all on whatsapp_private.config from anon, authenticated, public;

-- Insert generated secret here
insert into whatsapp_private.config (key, value) values ('agent_secret', 'CHANGE_ME_GENERATED_SECRET');

create or replace function whatsapp_private.check_secret(p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_expected text;
begin
  select value into v_expected from whatsapp_private.config where key = 'agent_secret';
  if p_secret is null or p_secret = '' or p_secret <> v_expected then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;
end;
$$;
revoke all on function whatsapp_private.check_secret(text) from public, anon, authenticated;

-- Public RPCs (callable with publishable key + secret)
-- whatsapp_load_history, whatsapp_save_history, whatsapp_load_memories,
-- whatsapp_save_memories, whatsapp_load_profile, whatsapp_record_turn
-- (See lib/storage-supabase.ts and lib/memory.ts for invocation.)
