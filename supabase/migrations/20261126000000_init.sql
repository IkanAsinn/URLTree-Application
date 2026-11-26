-- URLTree schema. Run in the Supabase SQL editor or with `supabase db push`.
-- All tables have RLS enabled with no policies: only the server (service role
-- key) can read or write them. The public page is rendered server-side.

-- Single-row table holding the whole page configuration as JSON.
create table if not exists public.site_config (
  id         smallint primary key default 1 check (id = 1),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- Per-link lifetime click counters.
create table if not exists public.link_clicks (
  link_id text primary key,
  clicks  bigint not null default 0
);

-- Daily totals for the analytics chart.
create table if not exists public.daily_stats (
  day    date primary key,
  views  bigint not null default 0,
  clicks bigint not null default 0
);

alter table public.site_config enable row level security;
alter table public.link_clicks enable row level security;
alter table public.daily_stats enable row level security;

-- Atomic counters so concurrent visitors never lose increments.
create or replace function public.record_view()
returns void
language sql
security definer
set search_path = public
as $$
  insert into daily_stats (day, views) values (current_date, 1)
  on conflict (day) do update set views = daily_stats.views + 1;
$$;

create or replace function public.record_click(p_link_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into link_clicks (link_id, clicks) values (p_link_id, 1)
  on conflict (link_id) do update set clicks = link_clicks.clicks + 1;
  insert into daily_stats (day, clicks) values (current_date, 1)
  on conflict (day) do update set clicks = daily_stats.clicks + 1;
end;
$$;

revoke all on function public.record_view() from public, anon, authenticated;
revoke all on function public.record_click(text) from public, anon, authenticated;
grant execute on function public.record_view() to service_role;
grant execute on function public.record_click(text) to service_role;

-- Public bucket for avatars, thumbnails and background images.
-- Uploads go through the server, so no storage policies are needed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', true, 5242880, array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'])
on conflict (id) do nothing;
