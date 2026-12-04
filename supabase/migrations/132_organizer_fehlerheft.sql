-- Fehlerheft des Lernbereichs: je Frage, die falsch (oder nur mit Hilfe) beantwortet wurde, eine Zeile –
-- wie oft, wann zuletzt, was geantwortet wurde, dazu eine eigene Einordnung und Notiz.
-- „behoben“ wird gesetzt, sobald die Frage danach wieder richtig beantwortet wurde; die Zeile bleibt zum Nachlesen.

create table if not exists public.org_lernfehler (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  schluessel text not null check (length(schluessel) between 1 and 120),          -- kurs/lektion/frage oder gen:kurs/lektion/generator
  anzahl     integer not null default 1 check (anzahl between 1 and 9999),         -- wie oft falsch
  zuerst     timestamptz not null default now(),
  zuletzt    timestamptz not null default now(),                                   -- letzter Fehler
  anteil     real not null default 0 check (anteil >= 0 and anteil < 1),           -- wie viel beim letzten Mal stimmte
  antwort    jsonb check (antwort is null or (jsonb_typeof(antwort) = 'object' and pg_column_size(antwort) <= 4000)),   -- die letzte falsche Antwort
  behoben    timestamptz,                                                          -- danach wieder richtig beantwortet
  art        text check (art is null or art in ('wissen', 'ansatz', 'rechnen', 'lesen')),   -- eigene Einordnung: Wissen fehlte, Ansatz fehlte, verrechnet, falsch gelesen
  notiz      text check (notiz is null or length(notiz) <= 600),
  primary key (user_id, schluessel)
);
create index if not exists org_lernfehler_zuletzt_idx on public.org_lernfehler (user_id, zuletzt desc);
alter table public.org_lernfehler enable row level security;
drop policy if exists org_lernfehler_meins on public.org_lernfehler;
create policy org_lernfehler_meins on public.org_lernfehler for all to authenticated using (public.org_meins(user_id)) with check (public.org_meins(user_id));
grant select, insert, update, delete on public.org_lernfehler to authenticated;
