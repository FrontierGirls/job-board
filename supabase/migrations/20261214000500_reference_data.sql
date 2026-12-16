-- Frontier Job Board: reference data (settings, role families, source catalogue)
--
-- Lives in a migration (not seed.sql) so production gets it via `supabase db push`.
-- Idempotent: re-running never overwrites values an admin has changed.
--
-- Every source starts DISABLED with terms_status 'unverified'. The catalogue is
-- a list of candidates, not proof of permission. An admin enables a source in
-- the admin portal after checking its terms, access, attribution and rate limits.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value, description) values
  ('freshness_days',             '18',   'Only discover roles published within this many days. Unknown posting dates go to review.'),
  ('deadline_buffer_days',       '7',    'Skip roles whose known closing date is fewer than this many days away. Unknown deadlines go to review.'),
  ('missing_runs_before_expiry', '2',    'For complete employer boards (Greenhouse, Lever, Ashby, SmartRecruiters): expire a live job after it is missing from this many consecutive successful runs.'),
  ('link_check_enabled',         'true', 'Check that application links respond during discovery.'),
  ('link_recheck_days',          '3',    'Re-check links of live jobs that have not been checked for this many days.'),
  ('max_jobs_per_source',        '500',  'Upper limit on listings read from one source in one run (protects rate limits and run time).')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Role families (from the requirements workbook, "Role family" columns)
-- match_terms: lower-case phrases matched against job titles.
-- search_terms: queries sent to keyword-search APIs; keep this list short
-- because each term costs one API call per configured location.
-- ---------------------------------------------------------------------------
insert into public.role_families (name, sort_order, job_titles, match_terms, search_terms) values
  ('AI Adoption & Implementation', 10,
    array['AI Adoption Specialist','AI Implementation Analyst','AI Deployment Consultant','AI Enablement Specialist','AI Implementation Consultant','AI Adoption Consultant'],
    array['ai adoption','ai implementation','ai deployment','ai enablement','ai transformation','ai integration','ai change'],
    array['AI implementation','AI adoption','AI enablement']),
  ('AI Operations', 20,
    array['AI Operations Analyst','AI Operations Specialist','AI Programme Coordinator','AI Solutions Analyst'],
    array['ai operations','ai ops','ai programme','ai program','ai solutions','ai project'],
    array['AI operations','AI solutions analyst']),
  ('Digital Transformation', 30,
    array['Digital Transformation Analyst','Digital Transformation Consultant','Digital Innovation Analyst','Digitalisation Specialist'],
    array['digital transformation','digital innovation','digitalisation','digitalization','transformation analyst','transformation consultant'],
    array['digital transformation']),
  ('Consulting', 40,
    array['Junior Technology Consultant','Associate Consultant','AI Consultant','Digital Consultant','Business Technology Consultant','Junior Consultant'],
    array['technology consultant','associate consultant','ai consultant','digital consultant','business technology consultant','junior consultant','graduate consultant','technology analyst consultant'],
    array['junior consultant','technology consultant','AI consultant']),
  ('Business Analysis', 50,
    array['Business Analyst','Business Process Analyst','Business Systems Analyst','Process Improvement Analyst'],
    array['business analyst','business process analyst','business systems analyst','process improvement','process analyst','systems analyst'],
    array['business analyst']),
  ('Project Management', 60,
    array['Project Coordinator','Technology Project Coordinator','PMO Analyst','Junior Project Manager','Delivery Coordinator'],
    array['project coordinator','project co-ordinator','pmo analyst','pmo officer','junior project manager','assistant project manager','delivery coordinator','project support officer','project officer'],
    array['project coordinator','PMO analyst']),
  ('Customer Success', 70,
    array['AI Customer Success Specialist','Customer Success Associate','Implementation Specialist','Technical Customer Success'],
    array['customer success','implementation specialist','implementation consultant','implementation analyst','onboarding specialist','solutions consultant'],
    array['customer success','implementation specialist']),
  ('Automation', 80,
    array['Automation Specialist','Workflow Automation Analyst','Business Automation Consultant','RPA Analyst'],
    array['automation specialist','automation analyst','automation consultant','workflow automation','business automation','process automation','rpa'],
    array['automation specialist','RPA analyst']),
  ('No-Code & Low-Code', 90,
    array['No-Code Developer','Low-Code Developer','Power Platform Developer','Automation Associate'],
    array['no-code','no code','nocode','low-code','low code','lowcode','power platform','power apps','powerapps','power automate','automation associate'],
    array['low code','power platform']),
  ('Data & Analytics', 100,
    array['Data Analyst','Business Intelligence Analyst','Insights Analyst','AI Data Analyst'],
    array['data analyst','business intelligence','bi analyst','insights analyst','reporting analyst','analytics analyst'],
    array['data analyst','insights analyst']),
  ('Product', 110,
    array['Product Analyst','AI Product Associate','Product Operations Analyst','Junior Product Manager'],
    array['product analyst','ai product','product operations','junior product manager','associate product manager','product associate'],
    array['product analyst','associate product manager']),
  ('AI Governance', 120,
    array['Responsible AI Analyst','AI Governance Associate','AI Risk Analyst'],
    array['responsible ai','ai governance','ai risk','ai ethics','ai policy','ai assurance'],
    array['AI governance','responsible AI']),
  ('Early Careers', 130,
    array['Technology Intern','AI Intern','Digital Graduate','Technology Placement','AI Fellow','Technology Apprentice'],
    array['technology intern','tech intern','ai intern','data intern','digital graduate','technology graduate','graduate programme','graduate scheme','technology placement','industrial placement','ai fellow','technology apprentice','digital apprentice','data apprentice'],
    array['technology graduate','technology internship','digital apprenticeship'])
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------

-- Jobs added by admins in the portal.
insert into public.sources (key, name, connector, terms_status, attribution, notes) values
  ('manual', 'Frontier team', 'manual', 'permitted', 'Shared by the Frontier team',
   'Jobs added manually in the admin portal. Not a connector; cannot be enabled.')
on conflict (key) do nothing;

-- Candidate sources with a supported connector (disabled until checked).
insert into public.sources (key, name, website, connector, config, attribution, requires_secrets, catalogue_method, notes) values
  ('adzuna', 'Adzuna', 'https://www.adzuna.co.uk', 'adzuna',
   '{"country": "gb", "locations": ["London", "North West England"], "results_per_page": 50, "max_pages_per_query": 1}',
   'Jobs by Adzuna', array['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'], 'REST API, API key required',
   'Keyword search per role family search term and location. Predicted salaries are discarded. Adzuna terms require the "Jobs by Adzuna" attribution and a link back.'),
  ('reed', 'Reed', 'https://www.reed.co.uk', 'reed',
   '{"locations": [{"name": "London", "distance": 15}, {"name": "Manchester", "distance": 35}, {"name": "Liverpool", "distance": 15}, {"name": "Preston", "distance": 20}], "results_to_take": 100}',
   'Jobs from reed.co.uk', array['REED_API_KEY'], 'REST API, API key required',
   'Keyword search per role family search term and location. Reed expirationDate is stored as the closing date.'),
  ('arbeitnow', 'Arbeitnow', 'https://www.arbeitnow.com', 'arbeitnow', '{"max_pages": 5}',
   'Arbeitnow', '{}', 'Public JSON API',
   'Mostly Germany/EU listings; few will pass the UK filters.'),
  ('himalayas', 'Himalayas', 'https://himalayas.app/jobs', 'himalayas', '{"max_pages": 10}',
   'Himalayas', '{}', 'Public JSON API',
   'Remote roles with location restrictions; Himalayas asks for attribution and a link back.'),
  ('remotive', 'Remotive', 'https://remotive.com', 'remotive', '{}',
   'Remotive', '{}', 'Public JSON API',
   'Remote roles. Remotive asks for attribution/link back and only a few API calls per day; weekly use is well within that.'),
  ('remoteok', 'Remote OK', 'https://remoteok.com', 'remoteok', '{}',
   'Remote OK', '{}', 'Public JSON API',
   'Remote roles. Remote OK terms require linking back and naming Remote OK as the source.'),
  ('weworkremotely', 'We Work Remotely', 'https://weworkremotely.com', 'weworkremotely',
   '{"feeds": ["https://weworkremotely.com/remote-jobs.rss"]}',
   'We Work Remotely', '{}', 'RSS feed', 'Remote roles via RSS.')
on conflict (key) do nothing;

-- Catalogue candidates without an integration. Kept so the trusted-source list
-- is not lost; they cannot be enabled. Employer boards on Greenhouse, Lever,
-- Ashby or SmartRecruiters are added per employer with "Add employer source".
insert into public.sources (key, name, website, connector, catalogue_method, notes) values
  ('linkedin',            'LinkedIn Jobs',          'https://www.linkedin.com/jobs',              'catalogue', 'Email alerts or authorised integration', 'No permitted public API. Use email alerts and add roles manually.'),
  ('indeed',              'Indeed',                 'https://uk.indeed.com',                      'catalogue', 'Email alerts or authorised integration', 'No permitted public API. Use email alerts and add roles manually.'),
  ('glassdoor',           'Glassdoor',              'https://www.glassdoor.co.uk',                'catalogue', 'Email alerts',                           'No permitted public API. Use email alerts and add roles manually.'),
  ('greenhouse-platform', 'Greenhouse (platform)',  'https://job-boards.greenhouse.io',           'catalogue', 'Public API, company-specific',           'Supported per employer: use "Add employer source" with connector Greenhouse and the board token.'),
  ('lever-platform',      'Lever (platform)',       'https://jobs.lever.co',                      'catalogue', 'Public API, company-specific',           'Supported per employer: use "Add employer source" with connector Lever and the company name.'),
  ('ashby-platform',      'Ashby (platform)',       'https://jobs.ashbyhq.com',                   'catalogue', 'Public API, company-specific',           'Supported per employer: use "Add employer source" with connector Ashby and the organization name.'),
  ('smartrecruiters-platform', 'SmartRecruiters (platform)', 'https://jobs.smartrecruiters.com', 'catalogue', 'Public API, company-specific',           'Supported per employer: use "Add employer source" with connector SmartRecruiters and the company id.'),
  ('siemens',             'Siemens',                'https://jobs.siemens.com',                   'catalogue', 'Careers page search / ATS assessment',   'Check which ATS hosts the careers site and whether it offers a permitted feed.'),
  ('natwest',             'NatWest',                'https://jobs.natwestgroup.com',              'catalogue', 'Careers page search / ATS assessment',   'Check which ATS hosts the careers site and whether it offers a permitted feed.'),
  ('akamai',              'Akamai',                 'https://www.akamai.com/careers',             'catalogue', 'Careers page search / ATS assessment',   'Check which ATS hosts the careers site and whether it offers a permitted feed.'),
  ('deloitte',            'Deloitte UK',            'https://www.deloitte.com/uk',                'catalogue', 'Careers page search / ATS assessment',   'Check which ATS hosts the careers site and whether it offers a permitted feed.'),
  ('virgin-media-o2',     'Virgin Media O2',        'https://careers.virginmediao2.co.uk',        'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('vodafone',            'Vodafone',               'https://careers.vodafone.com',               'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('bt',                  'BT',                     'https://jobs.bt.com',                        'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('meta',                'Meta',                   'https://www.metacareers.com',                'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('snapchat',            'Snap Inc.',              'https://careers.snap.com',                   'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('amazon',              'Amazon',                 'https://www.amazon.jobs',                    'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('pwc',                 'PwC UK',                 'https://www.pwc.co.uk/careers',              'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('sap',                 'SAP',                    'https://jobs.sap.com',                       'catalogue', 'Careers page search',                    'Manual monitoring until a permitted feed is confirmed.'),
  ('visa',                'Visa',                   'https://www.visa.com/careers',               'catalogue', 'Careers page search / ATS assessment',   'Check which ATS hosts the careers site and whether it offers a permitted feed.'),
  ('welcome-to-the-jungle', 'Welcome to the Jungle', 'https://www.welcometothejungle.com',       'catalogue', 'Permitted search',                       'Confirm permitted access before any integration.'),
  ('escape-the-city',     'Escape the City',        'https://www.escapethecity.org',              'catalogue', 'Permitted search',                       'Confirm permitted access before any integration.'),
  ('work-in-startups',    'Work in Startups',       'https://workinstartups.com',                 'catalogue', 'Permitted search',                       'Confirm permitted access before any integration.')
on conflict (key) do nothing;
