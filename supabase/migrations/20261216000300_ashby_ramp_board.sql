-- Ramp's Ashby board (added through Admin > Sources during development testing, so it was never in a migration).
-- Data only. Starts DISABLED with terms 'unverified' (invariant 9); skipped if the key or organization already exists.
insert into public.sources (key, name, connector, config, enabled, terms_status, website, attribution, notes)
select 'ashby-ramp', 'Ramp', 'ashby', '{"organization": "ramp", "company_name": "Ramp"}'::jsonb, false, 'unverified',
       'https://jobs.ashbyhq.com/ramp', 'Ramp careers',
       'Tested 16 Dec 2026 (Ashby public job board API): 185 open roles, 9 in London. Terms not verified: confirm before enabling.'
where not exists (select 1 from public.sources where key = 'ashby-ramp'
                  or (connector = 'ashby' and config ->> 'organization' = 'ramp'));
