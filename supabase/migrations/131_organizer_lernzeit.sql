-- Lernzeit des Organizers: Der Lerntimer schreibt je gelerntem Abschnitt eine Zeile (was, wie lange, wie viele Fragen).
-- Daraus entstehen Tagesziel, Serie und die Wochenübersicht. Pausen und Abwesenheit zählen nicht mit.

create table if not exists public.org_lernzeit (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start    timestamptz not null,
  ende     timestamptz not null,
  sek      integer not null check (sek between 1 and 43200),          -- wirklich gelernte Sekunden
  art      text not null default 'frei' check (art in ('frei', 'aufgabe', 'lesen', 'abfrage', 'pruefung', 'arbeit')),
  titel    text not null default '' check (length(titel) <= 160),      -- woran gelernt wurde (Lektion, Aufgabe …)
  fach_id  uuid references public.org_faecher(id) on delete set null,
  kurs     text check (kurs is null or kurs in ('mathe', 'rewe', 'im', 'bwl')),
  lektion  text check (lektion is null or lektion ~ '^[a-z0-9-]{1,40}$'),
  fragen   integer not null default 0 check (fragen between 0 and 5000),
  richtig  integer not null default 0 check (richtig >= 0),
  check (ende >= start),
  check (richtig <= fragen)
);
create index if not exists org_lernzeit_user_idx on public.org_lernzeit (user_id, start desc);
alter table public.org_lernzeit enable row level security;
drop policy if exists org_lernzeit_meins on public.org_lernzeit;
create policy org_lernzeit_meins on public.org_lernzeit for all to authenticated using (public.org_meins(user_id)) with check (public.org_meins(user_id));
drop trigger if exists org_lernzeit_pruefen on public.org_lernzeit;
create trigger org_lernzeit_pruefen before insert or update on public.org_lernzeit for each row execute function public.org_verweise_pruefen();
grant select, insert, update, delete on public.org_lernzeit to authenticated;

-- Einstellungen des Lerntimers (Rhythmus, Tagesziel, Erinnerung) – ein Feld, damit neue Optionen keine neue Spalte brauchen
alter table public.org_einstellungen add column if not exists lernen jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.org_einstellungen add constraint org_einst_lernen_chk check (jsonb_typeof(lernen) = 'object' and pg_column_size(lernen) <= 2000);
exception when duplicate_object then null; end $$;
