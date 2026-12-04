-- Rechte-Tests. Jeder Test gibt 'OK …' aus oder bricht mit Fehler ab.
\set ON_ERROR_STOP 1
insert into public.mitglieder (user_id, name, email, rolle) values
  ('00000000-0000-0000-0000-0000000000f1', 'Finn', 'finn@example.org', 'buchhaltung'),
  ('00000000-0000-0000-0000-0000000000a1', 'Aurelia', 'aurelia@example.org', 'marketing')
on conflict do nothing;
insert into public.anfragen (extern_id, name, firma) values ('T1', 'Test Kunde', 'Testfirma') on conflict do nothing;
insert into public.betriebe (kategorie, place_id, name) values ('gastronomie', 'P1', 'Testlokal') on conflict do nothing;

create or replace function pg_temp.als(uid text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'aal', aal, 'role', 'authenticated')::text, false);
end $$;

-- Inhaber wurde automatisch angelegt
do $$ begin
  if (select rolle from public.mitglieder where user_id = '00000000-0000-0000-0000-00000000000d') <> 'inhaber' then raise exception 'Inhaber fehlt'; end if;
  raise notice 'OK Inhaber automatisch angelegt';
end $$;

set role authenticated;

-- 1) Inhaber ohne Zwei-Faktor sieht nichts
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ begin if (select count(*) from public.anfragen) <> 0 then raise exception 'aal1 sieht Anfragen'; end if; raise notice 'OK ohne 2FA keine Daten'; end $$;
do $$ begin if (select public.ich() ->> 'rolle') <> 'inhaber' then raise exception 'ich() falsch'; end if; raise notice 'OK ich() vor 2FA'; end $$;

-- 2) Inhaber mit 2FA sieht alles
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin if (select count(*) from public.anfragen) <> 1 or (select count(*) from public.betriebe) <> 1 then raise exception 'Inhaber sieht nicht alles'; end if; raise notice 'OK Inhaber sieht alles'; end $$;

-- 3) Fremdes Konto (kein Mitglied) sieht nichts, auch mit 2FA
select pg_temp.als('00000000-0000-0000-0000-0000000000ff', 'aal2');
do $$ begin if (select count(*) from public.anfragen) + (select count(*) from public.betriebe) + (select count(*) from public.mitglieder) <> 0 then raise exception 'Fremder sieht Daten'; end if; raise notice 'OK Fremder sieht nichts'; end $$;
do $$ begin
  begin insert into public.anfragen (name) values ('x'); raise exception 'Fremder durfte anlegen';
  exception when insufficient_privilege then raise notice 'OK Fremder darf nichts anlegen'; end;
end $$;

-- 4) Buchhaltung: Anfragen lesen, nicht ändern; Akquise lesen, nicht ändern; keine Briefe-Befehle
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare n int; begin
  if (select count(*) from public.anfragen) <> 1 then raise exception 'Buchhaltung sieht Anfragen nicht'; end if;
  update public.anfragen set status = 'spam'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'Buchhaltung durfte Anfrage ändern'; end if;
  update public.betriebe set notiz = 'x'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'Buchhaltung durfte Betrieb ändern'; end if;
  begin insert into public.befehle (art) values ('brief_senden'); raise exception 'Buchhaltung durfte Brief senden';
  exception when insufficient_privilege then null; end;
  if (select count(*) from public.rechte) <> 0 then raise exception 'Buchhaltung sieht Rechte-Tabelle'; end if;
  raise notice 'OK Buchhaltung nur lesend bei Anfragen/Akquise';
end $$;

-- 5) Marketing: Anfragen bearbeiten, Briefe-Befehl anlegen, Team nicht ändern
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare n int; begin
  update public.anfragen set status = 'in_arbeit'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'Marketing darf Anfrage nicht bearbeiten'; end if;
  insert into public.befehle (art, ziel) values ('brief_senden', 'x');
  update public.mitglieder set rolle = 'inhaber' where user_id = auth.uid(); get diagnostics n = row_count;
  if n <> 0 then raise exception 'Marketing konnte sich zum Inhaber machen'; end if;
  begin insert into public.befehle (art, status) values ('lauf', 'erledigt'); raise exception 'Befehl mit falschem Status';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Marketing bearbeitet Anfragen, kann sich keine Rechte geben';
end $$;

-- 6) Inhaber kann sich nicht selbst aussperren
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin
  begin update public.mitglieder set aktiv = false where user_id = auth.uid(); raise exception 'Inhaber ausgesperrt';
  exception when raise_exception then
    if sqlerrm like 'Es muss immer%' then raise notice 'OK letzter Inhaber geschützt'; else raise; end if;
  end;
end $$;

-- 7) anon sieht gar nichts
reset role; set role anon;
do $$ begin
  begin perform count(*) from public.anfragen; if (select count(*) from public.anfragen) > 0 then raise exception 'anon sieht Anfragen'; end if;
  exception when insufficient_privilege then null; end;
  raise notice 'OK anon sieht nichts';
end $$;
reset role;
select public.kategorie_raten('Tischlerei') = 'handwerk' and public.kategorie_raten('Pizzeria Roma') = 'gastronomie' as kategorie_raten_ok;

-- 8) Agenten-Schalter: Inhaber schaltet, Marketing nicht; nur „aktiv“ ist änderbar
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare n int; begin
  update public.agenten set aktiv = false where schluessel = 'nachfass'; get diagnostics n = row_count;
  if n <> 1 or (select geaendert_von from public.agenten where schluessel = 'nachfass') <> auth.uid() then raise exception 'Inhaber kann nicht schalten'; end if;
  begin update public.agenten set name = 'x' where schluessel = 'nachfass'; raise exception 'Name änderbar';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Inhaber schaltet Agenten';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare n int; begin
  if (select count(*) from public.agenten) = 0 then raise exception 'Marketing sieht Agenten nicht'; end if;
  update public.agenten set aktiv = true; get diagnostics n = row_count;
  if n <> 0 then raise exception 'Marketing durfte schalten'; end if;
  raise notice 'OK Marketing sieht Agenten, schaltet nicht';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.kategorien where aktiv) <> 1 then raise exception 'Kategorien-Start falsch'; end if;
  raise notice 'OK nur Gastronomie startet aktiv';
end $$;

-- 9) Inhaber geschützt: Ein Mitglied mit Team-Rechten kann den Inhaber nicht ändern und niemanden zum Inhaber machen
insert into public.rechte (rolle, bereich, lesen, schreiben) values ('marketing', 'team', true, true)
  on conflict (rolle, bereich) do update set lesen = true, schreiben = true;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ begin
  begin update public.mitglieder set aktiv = false where rolle = 'inhaber'; raise exception 'Inhaber gesperrt durch Marketing';
  exception when raise_exception then if sqlerrm not like 'Den Inhaber kann nur er selbst%' then raise; end if; end;
  begin update public.mitglieder set rolle = 'inhaber' where user_id = '00000000-0000-0000-0000-0000000000f1'; raise exception 'Marketing machte Inhaber';
  exception when raise_exception then if sqlerrm not like 'Zum Inhaber machen kann nur%' then raise; end if; end;
  begin update public.rechte set schreiben = false where rolle = 'inhaber' and bereich = 'team'; raise exception 'Inhaber-Rechte geändert';
  exception when raise_exception then if sqlerrm not like 'Der Inhaber hat immer%' then raise; end if; end;
  raise notice 'OK Inhaber unantastbar für andere';
end $$;
-- Der Inhaber selbst darf seinen Namen ändern
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare n int; begin
  update public.mitglieder set name = 'Daniel' where user_id = auth.uid(); get diagnostics n = row_count;
  if n <> 1 then raise exception 'Inhaber kann sich nicht ändern'; end if;
  raise notice 'OK Inhaber ändert sich selbst';
end $$;
reset role;

-- 10) Befehle: nur bekannte Arten
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin
  insert into public.befehle (art, ziel) values ('entscheidung', 'P1');
  begin insert into public.befehle (art) values ('rm -rf'); raise exception 'unbekannter Befehl angenommen';
  exception when raise_exception then if sqlerrm not like 'Unbekannter Befehl%' then raise; end if; end;
  raise notice 'OK nur bekannte Befehle';
end $$;
reset role;

-- 11) Geheimnisse: für niemanden in der App lesbar, auch nicht für den Inhaber
insert into public.geheim (name, wert) values ('test', '{"x": 1}') on conflict do nothing;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin
  begin perform 1 from public.geheim; raise exception 'Geheimnis lesbar';
  exception when insufficient_privilege then raise notice 'OK Geheimnisse nicht lesbar'; end;
  insert into public.nachfass (slug, status) values ('test-demo', 'rueckruf');
  raise notice 'OK Nachfassen schreibbar';
end $$;
reset role;

-- 12) Kunden: lesen mit Kunden-Recht, Tischbuch-Link und Aufträge nur mit Schreibrecht
insert into public.kunden (slug, name) values ('test-kunde', 'Test') on conflict do nothing;
insert into public.kunden_zugang (slug, tischbuch) values ('test-kunde', 'https://x/#k=geheim') on conflict do nothing;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare n int; begin
  select count(*) into n from public.kunden; if n <> 1 then raise exception 'Marketing sieht Kunden nicht'; end if;
  select count(*) into n from public.kunden_zugang; if n <> 0 then raise exception 'Marketing sieht Tischbuch-Link'; end if;
  begin insert into public.befehle (art, ziel) values ('kunde', 'test-kunde'); raise exception 'Marketing darf Kunden-Auftrag';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Kunden nur lesen für Marketing';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare n int; begin
  select count(*) into n from public.kunden_zugang; if n <> 1 then raise exception 'Buchhaltung sieht Tischbuch-Link nicht'; end if;
  insert into public.befehle (art, ziel, daten) values ('kunde', 'test-kunde', '{"art": "vorschau"}');
  begin insert into public.befehle (art) values ('lauf'); raise exception 'Buchhaltung darf Lauf starten';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.befehle where art = 'kunde'; if n <> 1 then raise exception 'Kunden-Auftrag nicht lesbar'; end if;
  raise notice 'OK Kunden-Aufträge für Buchhaltung';
end $$;
reset role;

-- 13) Cockpit-Daten: Akquise liest, Buchhaltung ohne Akquise-Lesen? (hat lesen) – Befehle suchgebiete/analyse bekannt
insert into public.agent_daten (name, daten) values ('cockpit', '{"x": 1}') on conflict do nothing;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare n int; begin
  select count(*) into n from public.agent_daten; if n <> 1 then raise exception 'Cockpit-Daten nicht lesbar'; end if;
  insert into public.befehle (art, daten) values ('suchgebiete', '{"liste": []}'), ('analyse', '{}');
  raise notice 'OK Cockpit-Daten und neue Befehle';
end $$;
reset role;

-- 14) Rechnungen im Team: Daten gehören dem Firmenkonto; Buchhaltung liest/schreibt, Marketing sieht nichts
insert into public.settings (user_id, company) values ('00000000-0000-0000-0000-00000000000d', '{"name": "Medialyte"}') on conflict do nothing;
delete from public.customers where name = 'Aktan GmbH';   -- Datenpflege aus 112, für den Test ohne Belang
insert into public.customers (user_id, name) values ('00000000-0000-0000-0000-00000000000d', 'Testkunde');
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare n int; c uuid; begin
  select count(*) into n from public.customers; if n <> 1 then raise exception 'Buchhaltung sieht Rechnungskunden nicht (%)', n; end if;
  insert into public.customers (name) values ('Neu von Finn') returning id into c;
  if (select user_id from public.customers where id = c) <> '00000000-0000-0000-0000-00000000000d' then raise exception 'Neuer Kunde gehört nicht dem Firmenkonto'; end if;
  insert into public.invoices (customer_id, status) values (c, 'draft');
  begin insert into public.invoices (customer_id, status, number) values (c, 'open', 'RE1'); raise exception 'ausgestellte Rechnung direkt angelegt';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Rechnungen für Buchhaltung';
end $$;
-- 14b) GoBD: Ausgestellte Rechnungen nie löschen (auch nicht der Server), nur ausblenden; Entwürfe löschen; Protokoll unveränderlich
reset role;
do $$ declare c uuid; o uuid; begin
  select id into c from public.customers where name = 'Testkunde';
  insert into public.invoices (user_id, customer_id, status, number, issue_date) values ('00000000-0000-0000-0000-00000000000d', c, 'open', 'L-1', current_date);
  insert into public.invoices (user_id, customer_id, status, number, issue_date) values ('00000000-0000-0000-0000-00000000000d', c, 'cancelled', 'L-2', current_date) returning id into o;
  insert into public.invoices (user_id, customer_id, status, kind, number, issue_date, ref_invoice_id) values ('00000000-0000-0000-0000-00000000000d', c, 'paid', 'storno', 'L-3', current_date, o);
  insert into public.invoices (user_id, customer_id, status) values ('00000000-0000-0000-0000-00000000000d', c, 'draft');
  begin delete from public.invoices where number = 'L-1'; raise exception 'Server konnte ausgestellte Rechnung löschen';
  exception when raise_exception then if sqlerrm not like 'Ausgestellte Rechnungen müssen%' then raise; end if; end;
end $$;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare n int; begin
  delete from public.invoices where number like 'L-%'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'Marketing konnte Rechnungen löschen'; end if;
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare n int; begin
  delete from public.invoices where number = 'L-1'; get diagnostics n = row_count; if n <> 0 then raise exception 'offene Rechnung gelöscht'; end if;
  delete from public.invoices where number = 'L-3'; get diagnostics n = row_count; if n <> 0 then raise exception 'Stornorechnung gelöscht'; end if;
  update public.invoices set ausgeblendet_am = now(), ausgeblendet_grund = 'Test' where number = 'L-1';
  if (select ausgeblendet_am from public.invoices where number = 'L-1') is null then raise exception 'Ausblenden ging nicht'; end if;
  delete from public.invoices where status = 'draft'; get diagnostics n = row_count; if n < 1 then raise exception 'Entwurf nicht gelöscht'; end if;
  begin update public.invoices set notes = 'x' where number = 'L-1'; raise exception 'ausgestellte Rechnung geändert';
  exception when raise_exception then if sqlerrm not like 'Ausgestellte%' then raise; end if; end;
  begin update public.invoices set beleg_pfad = 'x' where number = 'L-1'; raise exception 'Beleg vom Client gesetzt';
  exception when raise_exception then if sqlerrm not like 'Der Original-Beleg%' then raise; end if; end;
  select count(*) into n from public.beleg_protokoll where nummer = 'L-1' and aktion = 'geaendert' and aenderungen ? 'ausgeblendet_am';
  if n <> 1 then raise exception 'Ausblenden nicht protokolliert (%)', n; end if;
  if (select wer from public.beleg_protokoll where nummer = 'L-1' and aktion = 'geaendert' limit 1) <> '00000000-0000-0000-0000-0000000000f1' then raise exception 'Protokoll ohne Person'; end if;
  if not exists (select 1 from public.beleg_protokoll where tabelle = 'invoices' and aktion = 'geloescht') then raise exception 'Löschen des Entwurfs nicht protokolliert'; end if;
  begin delete from public.beleg_protokoll; raise exception 'Protokoll gelöscht';
  exception when insufficient_privilege then null; end;
  raise notice 'OK GoBD: Aufbewahren, Ausblenden, Protokoll';
end $$;
reset role;
do $$ begin
  begin update public.beleg_protokoll set aktion = 'angelegt'; raise exception 'Protokoll geändert';
  exception when raise_exception then if sqlerrm not like 'Das Änderungsprotokoll%' then raise; end if; end;
  update public.invoices set beleg_pfad = 'f/1.pdf', beleg_sha256 = 'abc' where number = 'L-1';
  begin update public.invoices set beleg_pfad = 'f/2.pdf' where number = 'L-1'; raise exception 'Beleg ersetzt';
  exception when raise_exception then if sqlerrm not like 'Der Original-Beleg einer%' then raise; end if; end;
  raise notice 'OK GoBD: Protokoll und Beleg fest (auch für den Server)';
end $$;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare n int; begin
  select count(*) into n from public.customers; if n <> 0 then raise exception 'Marketing sieht Rechnungskunden'; end if;
  select count(*) into n from public.invoices; if n <> 0 then raise exception 'Marketing sieht Rechnungen'; end if;
  raise notice 'OK Rechnungen für Marketing gesperrt';
end $$;
-- ohne Zwei-Faktor (alte Rechnungs-App): nur die eigenen Daten wie bisher
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ declare n int; begin
  select count(*) into n from public.customers; if n <> 2 then raise exception 'Inhaber ohne 2FA sieht eigene Daten nicht (%)', n; end if;
  raise notice 'OK alte Rechnungs-App läuft weiter';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal1');
do $$ declare n int; begin
  select count(*) into n from public.customers; if n <> 0 then raise exception 'ohne 2FA sichtbar'; end if;
  raise notice 'OK ohne Zwei-Faktor kein Team-Zugriff';
end $$;
reset role;

-- 15) Kundenkategorien: wer Rechnungen oder Kunden schreiben darf, pflegt sie; Kunden bekommen beliebig viele
reset role;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare k uuid; begin
  insert into public.kundenkategorien (name, farbe) values ('Stammkunde', '#123456') returning id into k;
  update public.customers set kategorien = kategorien || k where name = 'Testkunde';
  if not exists (select 1 from public.customers where k = any(kategorien)) then raise exception 'Kategorie nicht am Kunden'; end if;
  begin insert into public.kundenkategorien (name, farbe) values ('x', 'rot'); raise exception 'ungültige Farbe angenommen';
  exception when check_violation then null; end;
  raise notice 'OK Kundenkategorien';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ begin
  if exists (select 1 from public.kundenkategorien) then raise exception 'Kategorien ohne Zwei-Faktor sichtbar'; end if;
  raise notice 'OK Kundenkategorien nur mit Zwei-Faktor';
end $$;
reset role;

-- Social Media: Marketing sieht und ändert Creatives, Buchhaltung sieht nichts, ohne Zwei-Faktor nichts; Anlegen nur per Server
insert into public.social_creatives (slug, titel, art, status) values ('test-a', 'Test A', 'bild', 'pruefen'), ('test-b', 'Test B', 'video', 'freigegeben');
do $$ begin
  if (select position from public.social_creatives where slug = 'test-b') <= (select position from public.social_creatives where slug = 'test-a') then raise exception 'neues Creative stellt sich nicht hinten an'; end if;
  if (select count(*) from storage.buckets where id = 'creatives' and not public) <> 1 then raise exception 'Speicher fehlt oder öffentlich'; end if;
  raise notice 'OK Creatives: Reihenfolge und privater Speicher';
end $$;
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ begin
  if (select count(*) from public.social_creatives) <> 2 then raise exception 'Marketing sieht Creatives nicht'; end if;
  update public.social_creatives set status = 'freigegeben', geplant = '2026-11-03', position = 5 where slug = 'test-a';
  if (select status from public.social_creatives where slug = 'test-a') <> 'freigegeben' then raise exception 'Marketing kann nicht freigeben'; end if;
  update public.social_plan set inhalt = inhalt || '{"idee":"x"}'::jsonb where id = 1;
  if (select inhalt->>'idee' from public.social_plan) <> 'x' then raise exception 'Plan nicht änderbar'; end if;
  begin insert into public.social_creatives (slug, titel, art) values ('x', 'x', 'bild'); raise exception 'Marketing durfte ohne Kennzeichen anlegen';
  exception when insufficient_privilege then null; end;
  begin insert into public.social_creatives (slug, titel, art, eigen, hochgeladen_von) values ('y', 'y', 'bild', true, '00000000-0000-0000-0000-0000000000f1'); raise exception 'fremder Hochlader angenommen';
  exception when insufficient_privilege then null; end;
  insert into public.social_creatives (slug, titel, art, eigen, hochgeladen_von) values ('eigen-1', 'Eigenes', 'bild', true, '00000000-0000-0000-0000-0000000000a1');
  update public.social_creatives set favorit = true where slug = 'eigen-1';
  if not (select favorit from public.social_creatives where slug = 'eigen-1') then raise exception 'Favorit nicht gesetzt'; end if;
  insert into storage.objects (bucket_id, name) values ('creatives', 'eigene/eigen-1/01.jpg');
  begin insert into storage.objects (bucket_id, name) values ('creatives', 'auto/x.jpg'); raise exception 'Upload außerhalb von eigene/ erlaubt';
  exception when insufficient_privilege then null; end;
  delete from public.social_creatives where slug = 'eigen-1';
  raise notice 'OK Social für Marketing (Favoriten, eigene Uploads)';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ begin
  if exists (select 1 from public.social_creatives) or exists (select 1 from public.social_plan) then raise exception 'Buchhaltung sieht Social'; end if;
  update public.social_creatives set status = 'verworfen';
  if exists (select 1 from public.social_creatives where status = 'verworfen') then raise exception 'Buchhaltung konnte ändern'; end if;
  begin insert into public.social_creatives (slug, titel, art, eigen, hochgeladen_von) values ('z', 'z', 'bild', true, '00000000-0000-0000-0000-0000000000f1'); raise exception 'Buchhaltung durfte hochladen';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Social nicht für Buchhaltung';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ begin
  if exists (select 1 from public.social_creatives) then raise exception 'Creatives ohne Zwei-Faktor sichtbar'; end if;
  raise notice 'OK Social nur mit Zwei-Faktor';
end $$;
reset role;

-- Plattformen: nur bekannte Plätze erlaubt
do $$ begin
  update public.social_creatives set plattformen = array['ig-story', 'li', 'gm-foto'] where slug = 'test-a';
  begin update public.social_creatives set plattformen = array['tiktok'] where slug = 'test-a'; raise exception 'unbekannte Plattform angenommen';
  exception when check_violation then null; end;
  raise notice 'OK Plattformen';
end $$;

-- TikTok: Daten-Schritt läuft nur einmal (später angelegte oder geänderte Creatives bleiben, wie sie sind)
\ir ../../supabase/migrations/119_social_tiktok.sql
do $$ begin
  if not exists (select 1 from public.einmalig where name = 'social-tiktok-videos') then raise exception 'Marker fehlt'; end if;
  if exists (select 1 from public.social_creatives where slug = 'test-b' and 'tt-video' = any(plattformen)) then raise exception 'Daten-Schritt lief erneut'; end if;
  update public.social_creatives set plattformen = array['tt-video', 'tt-story'] where slug = 'test-b';
  raise notice 'OK TikTok und einmalige Schritte';
end $$;

-- Alle Migrationen lassen sich erneut einspielen, auch wenn schon Google- und TikTok-Plätze vergeben sind
update public.social_creatives set plattformen = array['gm-foto', 'tt-video'] where slug = 'test-b';
\ir ../../supabase/migrations/117_social_plattformen.sql
\ir ../../supabase/migrations/118_social_google.sql
\ir ../../supabase/migrations/119_social_tiktok.sql
do $$ begin raise notice 'OK Migrationen wiederholbar'; end $$;
\ir ../../supabase/migrations/121_social_bibliothek.sql
do $$ begin raise notice 'OK Bibliothek wiederholbar'; end $$;

-- Social Media für Kunden: Kategorie am Kunden ⇒ eigener Bereich; Kanäle, Stil, Aufträge nur mit Social-Recht
\ir ../../supabase/migrations/122_social_kunden.sql
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare kat uuid := (select id from public.kundenkategorien where bereich = 'social'); begin
  if kat is null then raise exception 'Kategorie Social Media fehlt'; end if;
  insert into public.customers (name, kategorien) values ('Fakten-Test', array[kat]);
  if (select count(*) from public.social_kunden where name = 'Fakten-Test' and aktiv) <> 1 then raise exception 'Social-Bereich nicht angelegt'; end if;
  update public.customers set name = 'Fakten-Test 2' where name = 'Fakten-Test';
  if not exists (select 1 from public.social_kunden where name = 'Fakten-Test 2') then raise exception 'Name nicht übernommen'; end if;
  raise notice 'OK Kategorie legt Social-Bereich an';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ declare k uuid; ka uuid; a uuid; n int; begin
  select id into k from public.social_kunden where name = 'Fakten-Test 2';
  if k is null then raise exception 'Marketing sieht Social-Kunden nicht'; end if;
  update public.social_kunden set profil = '{"stimme":"ruhig"}' where id = k;
  if (select profil->>'stimme' from public.social_kunden where id = k) <> 'ruhig' then raise exception 'Stil nicht speicherbar'; end if;
  begin update public.social_kunden set aktiv = false where id = k; raise exception 'aktiv änderbar';
  exception when insufficient_privilege then null; end;
  begin insert into public.social_kunden (name) values ('x'); raise exception 'Social-Kunde direkt angelegt';
  exception when insufficient_privilege then null; end;
  insert into public.social_kanaele (kunde_id, plattform, name) values (k, 'tiktok', '@test') returning id into ka;
  insert into public.social_auftraege (kunde_id, art, kanaele, erstellt_von) values (k, 'video', array[ka], auth.uid()) returning id into a;
  begin insert into public.social_auftraege (kunde_id, art, status, erstellt_von) values (k, 'video', 'fertig', auth.uid()); raise exception 'fertiger Auftrag angelegt';
  exception when insufficient_privilege then null; end;
  begin insert into public.social_auftraege (kunde_id, art, kanaele, erstellt_von) values (k, 'video', array[gen_random_uuid()], auth.uid()); raise exception 'fremder Kanal angenommen';
  exception when raise_exception then null; end;
  begin update public.social_auftraege set geliefert = 3 where id = a; raise exception 'geliefert änderbar';
  exception when insufficient_privilege then null; end;
  update public.social_auftraege set status = 'abgebrochen' where id = a;
  if (select erledigt from public.social_auftraege where id = a) is null then raise exception 'erledigt fehlt'; end if;
  insert into public.befehle (art, daten) values ('social', '{}');
  delete from public.social_auftraege where id = a; get diagnostics n = row_count;
  if n <> 1 then raise exception 'abgebrochener Auftrag nicht löschbar'; end if;
  raise notice 'OK Marketing pflegt Kanäle, Stil und Aufträge';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ begin
  if exists (select 1 from public.social_kunden) or exists (select 1 from public.social_kanaele) then raise exception 'Buchhaltung sieht Social-Kunden'; end if;
  begin insert into public.befehle (art, daten) values ('social', '{}'); raise exception 'Buchhaltung durfte Social-Befehl';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Social-Kunden nicht für Buchhaltung';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin
  update public.customers set kategorien = '{}' where name = 'Fakten-Test 2';
  if (select aktiv from public.social_kunden where name = 'Fakten-Test 2') then raise exception 'Bereich bleibt aktiv'; end if;
  if not exists (select 1 from public.social_kanaele) then raise exception 'Kanäle verloren'; end if;
  raise notice 'OK Kategorie entfernt: Bereich ruht, Daten bleiben';
end $$;
reset role;
\ir ../../supabase/migrations/122_social_kunden.sql
do $$ begin raise notice 'OK Social-Kunden wiederholbar'; end $$;

-- Kundenlogos: kleines Bild beim Kunden, nur echte Bild-data-URLs, im Protokoll nur als Prüfsumme
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare p jsonb; begin
  update public.customers set logo = 'data:image/png;base64,iVBORw0KGgoAAAA=', logo_quelle = 'hochgeladen' where name = 'Fakten-Test 2';
  if (select logo_quelle from public.customers where name = 'Fakten-Test 2') <> 'hochgeladen' then raise exception 'Logo nicht gespeichert'; end if;
  select aenderungen into p from public.beleg_protokoll where tabelle = 'customers' and aenderungen ? 'logo' order by zeit desc limit 1;
  if p -> 'logo' ->> 'neu' like 'data:%' or length(p -> 'logo' ->> 'neu') <> 32 then raise exception 'Logo im Protokoll als Bild statt Prüfsumme'; end if;
  begin update public.customers set logo = 'javascript:alert(1)' where name = 'Fakten-Test 2'; raise exception 'falsches Logo angenommen';
  exception when check_violation then null; end;
  begin update public.customers set logo_quelle = 'irgendwas' where name = 'Fakten-Test 2'; raise exception 'falsche Quelle angenommen';
  exception when check_violation then null; end;
  raise notice 'OK Kundenlogos';
end $$;
reset role;
\ir ../../supabase/migrations/123_kundenlogos.sql
do $$ begin raise notice 'OK Kundenlogos wiederholbar'; end $$;

-- Organizer: jeder sieht nur seine eigenen Einträge, nur mit Recht „organizer“ und 2FA
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare f uuid; g uuid; begin
  insert into public.org_faecher (name, farbe) values ('Mathe', '#6FA8F0') returning id into f;
  insert into public.org_aufgaben (titel, fach_id, dauer_min, frist) values ('Kapitel 1 rechnen', f, 90, current_date + 3);
  insert into public.org_termine (titel, start, ende, art, fach_id) values ('Klausur Mathe', now() + interval '30 days', now() + interval '30 days 2 hours', 'klausur', f);
  insert into public.org_gewohnheiten (name, pro_woche, tage, uhrzeit) values ('Training', 3, '{2,5,7}', '16:30') returning id into g;
  insert into public.org_gewohnheit_log (gewohnheit_id, tag) values (g, current_date);
  insert into public.org_einstellungen default values;
  if (select user_id from public.org_aufgaben limit 1) <> '00000000-0000-0000-0000-00000000000d' then raise exception 'user_id nicht gesetzt'; end if;
  begin insert into public.org_aufgaben (titel, user_id) values ('fremd', '00000000-0000-0000-0000-0000000000f1'); raise exception 'für andere angelegt';
  exception when insufficient_privilege then null; end;
  begin insert into public.org_kalender (name, url) values ('X', 'file:///etc/passwd'); raise exception 'falsche Kalender-Adresse angenommen';
  exception when check_violation then null; end;
  raise notice 'OK Organizer: Inhaber legt eigene Einträge an';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ begin if exists (select 1 from public.org_aufgaben) then raise exception 'Organizer ohne 2FA lesbar'; end if; raise notice 'OK Organizer ohne 2FA leer'; end $$;
-- Buchhaltung ist nicht freigeschaltet
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ begin
  if exists (select 1 from public.org_aufgaben) or exists (select 1 from public.org_termine) or exists (select 1 from public.org_faecher) then raise exception 'Fremde Organizer-Daten sichtbar'; end if;
  begin insert into public.org_aufgaben (titel) values ('x'); raise exception 'ohne Recht angelegt';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Organizer ohne Recht gesperrt';
end $$;
-- Auch freigeschaltet sieht ein anderes Mitglied Daniels Einträge nicht und kann nicht an seine Fächer hängen
reset role;
update public.mitglieder set organizer = true where user_id = '00000000-0000-0000-0000-0000000000f1';
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare fremdes uuid; begin
  if exists (select 1 from public.org_aufgaben) then raise exception 'Mitglied sieht Daniels Aufgaben'; end if;
  insert into public.org_aufgaben (titel) values ('Finns Aufgabe');
  reset role; select id into fremdes from public.org_faecher where name = 'Mathe'; set role authenticated;
  begin insert into public.org_aufgaben (titel, fach_id) values ('angehängt', fremdes); raise exception 'fremdes Fach angehängt';
  exception when raise_exception then if sqlerrm not like 'Fach gehört%' then raise; end if; end;
  if (select count(*) from public.org_aufgaben) <> 1 then raise exception 'Finn sieht falsch viele'; end if;
  raise notice 'OK Organizer: jeder nur seins';
end $$;
-- Freischalten geht nicht über die App, auch nicht für sich selbst
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ begin
  begin update public.mitglieder set organizer = true where user_id = '00000000-0000-0000-0000-0000000000a1'; raise exception 'über App freigeschaltet';
  exception when raise_exception then if sqlerrm not like 'Der Organizer wird nicht%' then raise; end if; end;
  if (select public.ich() -> 'rechte' ->> 'organizer') <> 'schreiben' then raise exception 'ich() ohne organizer'; end if;
  insert into public.org_routine (titel, start, dauer_min, art, niveau) values ('Block 1', '09:30', 90, 'block', 1);
  insert into public.org_lernstand (schluessel, box, faellig, richtig) values ('mathe/ableitung/f1', 2, current_date + 3, 2);
  insert into public.org_pruefungslauf (kurs, punkte, max, dauer_s) values ('mathe', 61.5, 100, 3600);
  insert into public.org_aufgaben (titel, lektion) values ('Lektion lesen', 'mathe/ableitung');
  begin insert into public.org_aufgaben (titel, lektion) values ('x', 'kunst/abc'); raise exception 'falsche Lektion angenommen';
  exception when check_violation then null; end;
  begin insert into public.org_lernstand (user_id, schluessel) values ('00000000-0000-0000-0000-0000000000f1', 'fremd'); raise exception 'fremder Lernstand angelegt';
  exception when insufficient_privilege then null; end;
  insert into public.org_arbeiten (id, titel, woerter_ziel) values ('00000000-0000-0000-0000-00000000a001', 'Hausarbeit', 3000);
  insert into public.org_quellen (arbeit_id, typ, daten) values ('00000000-0000-0000-0000-00000000a001', 'buch', '{"titel":"X"}');
  insert into public.org_ki_nutzung (arbeit_id, tool, zweck, prompt) values ('00000000-0000-0000-0000-00000000a001', 'ChatGPT', 'Themenfindung', 'Gib mir Themen');
  insert into public.org_aufgaben (titel, arbeit_id) values ('Gliederung', '00000000-0000-0000-0000-00000000a001');
  -- Lernzeit: eigene Zeilen ja, fremde nein, Unsinn nein; Timer-Einstellungen als ein Feld
  insert into public.org_lernzeit (start, ende, sek, art, titel, kurs, lektion, fragen, richtig) values (now() - interval '25 min', now(), 1500, 'lesen', 'Mathe: Ableitung', 'mathe', 'ableitung', 4, 3);
  begin insert into public.org_lernzeit (user_id, start, ende, sek) values ('00000000-0000-0000-0000-0000000000f1', now(), now(), 60); raise exception 'fremde Lernzeit angelegt';
  exception when insufficient_privilege then null; end;
  begin insert into public.org_lernzeit (start, ende, sek, fragen, richtig) values (now(), now(), 60, 2, 5); raise exception 'mehr richtig als Fragen angenommen';
  exception when check_violation then null; end;
  begin insert into public.org_lernzeit (start, ende, sek, fach_id) values (now(), now(), 60, gen_random_uuid()); raise exception 'fremdes Fach an Lernzeit';
  exception when raise_exception then if sqlerrm not like 'Fach gehört nicht%' then raise; end if; end;
  insert into public.org_einstellungen (lernen) values ('{"fokus": 50, "pause": 10}') on conflict (user_id) do update set lernen = excluded.lernen;
  if (select lernen ->> 'fokus' from public.org_einstellungen) <> '50' then raise exception 'Timer-Einstellungen nicht gespeichert'; end if;
  -- Fehlerheft: eigene Zeilen ja (auch überschreiben), fremde nein, Unsinn nein
  insert into public.org_lernfehler (schluessel, anzahl, anteil, antwort) values ('mathe/ableitung/f1', 1, 0, '{"typ":"zahl","text":"12"}');
  insert into public.org_lernfehler (schluessel, anzahl, anteil, art, notiz) values ('mathe/ableitung/f1', 2, 0.5, 'ansatz', 'Kettenregel vergessen')
    on conflict (user_id, schluessel) do update set anzahl = excluded.anzahl, anteil = excluded.anteil, art = excluded.art, notiz = excluded.notiz, zuletzt = now(), behoben = null;
  if (select anzahl from public.org_lernfehler where schluessel = 'mathe/ableitung/f1') <> 2 then raise exception 'Fehlerheft nicht überschrieben'; end if;
  update public.org_lernfehler set behoben = now() where schluessel = 'mathe/ableitung/f1';
  begin insert into public.org_lernfehler (user_id, schluessel) values ('00000000-0000-0000-0000-0000000000f1', 'fremd'); raise exception 'fremder Fehler angelegt';
  exception when insufficient_privilege then null; end;
  begin insert into public.org_lernfehler (schluessel, anteil) values ('x', 1); raise exception 'richtige Antwort als Fehler angenommen';
  exception when check_violation then null; end;
  begin insert into public.org_lernfehler (schluessel, art) values ('y', 'pech'); raise exception 'unbekannte Fehlerart angenommen';
  exception when check_violation then null; end;
  begin insert into public.org_lernfehler (schluessel, antwort) values ('z', '[1,2]'); raise exception 'Antwort als Liste angenommen';
  exception when check_violation then null; end;
  raise notice 'OK Organizer nur pro Konto, Routine, Lernstand, Arbeiten, Lernzeit, Fehlerheft';
end $$;
reset role;
update public.mitglieder set organizer = false where user_id = '00000000-0000-0000-0000-0000000000f1';
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ begin
  begin insert into public.org_quellen (arbeit_id, typ) values ('00000000-0000-0000-0000-00000000a001', 'buch'); raise exception 'fremde Arbeit beschrieben';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.org_aufgaben) or exists (select 1 from public.org_lernstand) or exists (select 1 from public.org_arbeiten) or exists (select 1 from public.org_lernzeit) or exists (select 1 from public.org_lernfehler) or (public.ich() -> 'rechte') ? 'organizer' then raise exception 'ohne Freischaltung Zugriff'; end if;
  raise notice 'OK Organizer ohne Freischaltung gesperrt';
end $$;
reset role;
\ir ../../supabase/migrations/124_organizer.sql
\ir ../../supabase/migrations/125_organizer_routine.sql
\ir ../../supabase/migrations/126_organizer_fahrten.sql
\ir ../../supabase/migrations/127_organizer_lernen.sql
\ir ../../supabase/migrations/128_organizer_arbeiten.sql
do $$ begin raise notice 'OK Organizer wiederholbar'; end $$;

-- Steuern: Ausgaben gehören dem Firmenkonto (Buchhaltung pflegt sie, Marketing sieht nichts, ohne Zwei-Faktor nichts);
-- die persönlichen Steuerangaben sieht nur das eigene Konto – auch der Inhaber nicht die eines anderen
set role authenticated;
select pg_temp.als('00000000-0000-0000-0000-0000000000f1', 'aal2');
do $$ declare a uuid; begin
  insert into public.ausgaben (datum, lieferant, kategorie, art, netto, ust_satz, ust, brutto) values (current_date, 'Hoster', 'software', 'inland', 100, 19, 19, 119) returning id into a;
  if (select user_id from public.ausgaben where id = a) <> '00000000-0000-0000-0000-00000000000d' then raise exception 'Ausgabe gehört nicht dem Firmenkonto'; end if;
  begin insert into public.ausgaben (datum, lieferant, art, netto, ust, brutto) values (current_date, 'x', 'ausland', 1, 0, 1); raise exception 'ungültige Art angenommen';
  exception when check_violation then null; end;
  begin insert into public.ausgaben (datum, lieferant, art, netto, ust, brutto) values (current_date, 'x', 'ohne', 1, 0.19, 1); raise exception 'Vorsteuer bei „ohne“ angenommen';
  exception when check_violation then null; end;
  begin insert into public.ausgaben (user_id, datum, lieferant, netto, ust, brutto) values ('00000000-0000-0000-0000-0000000000f1', current_date, 'x', 1, 0, 1); raise exception 'Ausgabe für fremdes Konto angelegt';
  exception when insufficient_privilege then null; end;
  insert into public.steuer_privat (daten) values ('{"andere": 30000}');
  if (select user_id from public.steuer_privat) <> '00000000-0000-0000-0000-0000000000f1' then raise exception 'Steuerangaben nicht beim eigenen Konto'; end if;
  begin insert into public.steuer_privat (user_id, daten) values ('00000000-0000-0000-0000-00000000000d', '{}'); raise exception 'Steuerangaben für fremdes Konto angelegt';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Ausgaben fürs Firmenkonto, Steuerangaben fürs eigene Konto';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal2');
do $$ declare n int; begin
  if (select count(*) from public.ausgaben) <> 1 then raise exception 'Inhaber sieht die Ausgabe nicht'; end if;
  if exists (select 1 from public.steuer_privat) then raise exception 'Inhaber sieht fremde Steuerangaben'; end if;
  update public.steuer_privat set daten = '{}'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'Inhaber durfte fremde Steuerangaben ändern'; end if;
  update public.ausgaben set notiz = 'geprüft'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'Inhaber darf Ausgabe nicht ändern'; end if;
  raise notice 'OK Steuerangaben bleiben privat';
end $$;
select pg_temp.als('00000000-0000-0000-0000-0000000000a1', 'aal2');
do $$ begin
  if exists (select 1 from public.ausgaben) then raise exception 'Marketing sieht Ausgaben'; end if;
  begin insert into public.ausgaben (datum, lieferant, netto, ust, brutto) values (current_date, 'x', 1, 0, 1); raise exception 'Marketing durfte Ausgabe anlegen';
  exception when insufficient_privilege then null; end;
  begin insert into public.steuer_privat (daten) values ('{}'); raise exception 'Marketing durfte Steuerangaben anlegen';
  exception when insufficient_privilege then null; end;
  raise notice 'OK Ausgaben nur mit Recht „Rechnungen“';
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000d', 'aal1');
do $$ begin
  if exists (select 1 from public.ausgaben) then raise exception 'Ausgaben ohne Zwei-Faktor sichtbar'; end if;
  raise notice 'OK Ausgaben nur mit Zwei-Faktor';
end $$;
reset role;
\ir ../../supabase/migrations/130_steuern.sql
do $$ begin raise notice 'OK Steuern wiederholbar'; end $$;
