// Database types for the shared Supabase backend (copy of web/src/lib/backend/database.types.ts).
// Regenerate from the live project with:
//   npx supabase gen types typescript --project-id <ref> --schema public > src/lib/database.types.ts
// or, against the local stack: npx supabase gen types typescript --local --schema public

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamp = string;

export type JobStatus = "pending" | "published" | "rejected" | "archived" | "expired";
export type Region = "london" | "north_west" | "uk_remote" | "uk_other" | "outside_uk" | "unknown";
export type WorkplaceType = "onsite" | "hybrid" | "remote" | "unknown";
export type OpportunityType =
  | "job"
  | "internship"
  | "placement"
  | "fellowship"
  | "contract"
  | "freelance"
  | "apprenticeship"
  | "graduate";
export type Seniority = "entry" | "junior" | "mid" | "senior" | "unknown";
export type TriState = "yes" | "no" | "unknown";
export type Sponsorship = "offered" | "not_offered" | "unknown";
export type WorkingHours = "full_time" | "part_time" | "unknown";
export type EmploymentBasis =
  "permanent" | "fixed_term" | "contract" | "temporary" | "freelance" | "unknown";
export type PayPeriod = "year" | "month" | "week" | "day" | "hour" | "unknown";
export type ApplicationStatus = "applied" | "interviewing" | "offer" | "unsuccessful";
export type ReportReason = "broken_link" | "outdated" | "inaccurate" | "other";
export type FeedbackRating = "good_fit" | "not_relevant";
export type FeedbackReason =
  "too_senior" | "wrong_location" | "wrong_field" | "poor_advert" | "other";

/** Details read from the advert's own words (20261217000100). Unknown stays null / "unknown" / []. */
export type ListingDetails = {
  experience_min_years: number | null;
  experience_max_years: number | null;
  qualifications: string[];
  languages: string[];
  working_hours: WorkingHours;
  employment_basis: EmploymentBasis;
  pay_min: number | null;
  pay_max: number | null;
  pay_currency: string | null;
  pay_period: PayPeriod;
};

export type RunStatus = "queued" | "running" | "completed" | "partial_failure" | "failed";
export type Connector =
  | "adzuna"
  | "reed"
  | "arbeitnow"
  | "himalayas"
  | "remotive"
  | "remoteok"
  | "weworkremotely"
  | "greenhouse"
  | "lever"
  | "ashby"
  | "smartrecruiters"
  | "manual"
  | "catalogue";

export type JobRow = {
  id: string;
  source_id: string;
  source_job_id: string;
  fingerprint: string | null;
  title: string;
  company: string | null;
  location: string | null;
  region: Region;
  workplace_type: WorkplaceType;
  opportunity_type: OpportunityType;
  seniority: Seniority;
  role_family: string | null;
  description: string | null;
  salary: string | null;
  apply_url: string;
  source_url: string | null;
  posted_at: Timestamp | null;
  source_updated_at: Timestamp | null;
  deadline: string | null;
  deadline_source: string | null;
  uk_eligibility: TriState;
  eligibility_notes: string | null;
  sponsorship: Sponsorship;
  attribution: string | null;
  status: JobStatus;
  review_flags: string[];
  fit_score: number | null;
  possible_duplicate_of: string | null;
  verification_status: "unverified" | "verified" | "uncertain";
  verification: Json;
  link_status: "unchecked" | "ok" | "broken" | "error";
  link_http_status: number | null;
  link_checked_at: Timestamp | null;
  employer_verified_hint: string | null;
  internal_notes: string | null;
  locked_fields: string[];
  is_manual: boolean;
  raw: Json | null;
  first_seen_at: Timestamp;
  last_seen_at: Timestamp | null;
  last_seen_run_id: string | null;
  missed_runs: number;
  closed_reason: string | null;
  closed_at: Timestamp | null;
  priority_employer_id: string | null;
  hidden_at: Timestamp | null;
  hidden_by: string | null;
  published_at: Timestamp | null;
  reviewed_at: Timestamp | null;
  reviewed_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  canonical_apply_url: string | null;
  external_refs: string[];
  /** Internal duplicate detection result; never shown to Fellows. */
  duplicate_match: Json;
  /** How the fit score was made up (ingestion scoring.py); admins only. */
  fit_breakdown: Json;
} & ListingDetails;

export type FellowJobRow = {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  region: Region;
  workplace_type: WorkplaceType;
  opportunity_type: OpportunityType;
  seniority: Seniority;
  role_family: string | null;
  description: string | null;
  salary: string | null;
  apply_url: string;
  posted_at: Timestamp | null;
  deadline: string | null;
  eligibility_notes: string | null;
  sponsorship: Sponsorship;
  source_attribution: string | null;
  published_at: Timestamp | null;
  /** 1 = most relevant live role (order of the hidden fit score; the score is never exposed). */
  relevance_rank: number;
} & ListingDetails;

export type JobApplicationRow = {
  user_id: string;
  job_id: string;
  applied_at: Timestamp;
  status: ApplicationStatus;
  status_updated_at: Timestamp | null;
  interviewing_at: Timestamp | null;
  offer_at: Timestamp | null;
};

export type MyApplicationRow = {
  job_id: string;
  applied_at: Timestamp;
  title: string;
  company: string | null;
  location: string | null;
  region: Region;
  apply_url: string;
  deadline: string | null;
  is_open: boolean;
  application_status: ApplicationStatus;
  status_updated_at: Timestamp | null;
};

export type MySavedJobRow = {
  job_id: string;
  saved_at: Timestamp;
  title: string;
  company: string | null;
  location: string | null;
  region: Region;
  apply_url: string;
  deadline: string | null;
  is_open: boolean;
};

export type JobSaveRow = { user_id: string; job_id: string; saved_at: Timestamp };

export type JobReportRow = {
  id: string;
  job_id: string;
  user_id: string | null;
  reason: ReportReason;
  note: string | null;
  created_at: Timestamp;
  resolved_at: Timestamp | null;
  resolved_by: string | null;
  resolution: "fixed" | "removed" | "no_issue" | null;
  resolution_note: string | null;
};

export type FellowPreferencesRow = {
  user_id: string;
  role_families: string[];
  regions: Region[];
  workplace_types: WorkplaceType[];
  updated_at: Timestamp;
};

export type JobFeedbackRow = {
  user_id: string;
  job_id: string;
  rating: FeedbackRating;
  reason: FeedbackReason | null;
  comment: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

/** Admin activity log entry (admin_activity_log). */
export type ActivityRow = {
  id: number;
  created_at: Timestamp;
  action: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  details: Json;
  job_id: string;
  job_title: string;
  company: string | null;
  actor_id: string | null;
  actor_name: string | null;
};

export type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "fellow";
  status: "active" | "disabled";
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type SourceRow = {
  id: string;
  key: string;
  name: string;
  website: string | null;
  connector: Connector;
  config: Json;
  enabled: boolean;
  terms_status: "unverified" | "permitted" | "restricted";
  terms_checked_at: Timestamp | null;
  terms_checked_by: string | null;
  attribution: string | null;
  requires_secrets: string[];
  catalogue_method: string | null;
  notes: string | null;
  last_run_at: Timestamp | null;
  last_run_status: string | null;
  last_error: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type RunRow = {
  id: string;
  trigger: "admin" | "schedule" | "manual";
  status: RunStatus;
  requested_by: string | null;
  requested_at: Timestamp;
  started_at: Timestamp | null;
  finished_at: Timestamp | null;
  duration_seconds: number | null;
  stats: Json;
  error: string | null;
  github_run_url: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type RunSourceRow = {
  id: number;
  run_id: string;
  source_id: string;
  status: "success" | "failed" | "skipped";
  counts: Json;
  error: string | null;
  duration_ms: number | null;
  created_at: Timestamp;
};

export type JobEventRow = {
  id: number;
  job_id: string;
  action:
    | "discovered"
    | "created"
    | "approved"
    | "rejected"
    | "archived"
    | "restored"
    | "edited"
    | "expired"
    | "reopened";
  from_status: string | null;
  to_status: string | null;
  actor_id: string | null;
  note: string | null;
  details: Json;
  created_at: Timestamp;
};

export type PersonRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "fellow";
  status: "active" | "disabled";
  created_at: Timestamp;
  invited_at: Timestamp | null;
  last_sign_in_at: Timestamp | null;
  /** invited = invitation sent, not yet signed in; joined = has signed in; not_signed_in = no invitation record. */
  invitation: "invited" | "joined" | "not_signed_in";
};

export type RoleFamilyRow = {
  id: string;
  name: string;
  job_titles: string[];
  match_terms: string[];
  search_terms: string[];
  enabled: boolean;
  sort_order: number;
  created_at: Timestamp;
  updated_at: Timestamp;
};

export type PriorityEmployerRow = {
  id: string;
  name: string;
  aliases: string[];
  match_keys: string[];
  careers_url: string | null;
  methods: string[];
  adzuna_company: string | null;
  reed_keywords: string | null;
  direct_status: "available" | "permission_required" | "not_available" | "unknown";
  direct_source_id: string | null;
  alert_status: "required" | "set_up" | "not_needed";
  enabled: boolean;
  integration_status:
    "untested" | "operational" | "no_results" | "failing" | "not_configured" | "budget_limited";
  notes: string | null;
  last_checked_at: Timestamp | null;
  last_success_at: Timestamp | null;
  last_result: Json;
  last_found: number | null;
  last_matched: number | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  updated_by: string | null;
};

export type PriorityCoverageRow = {
  employer_id: string;
  pending: number;
  published: number;
  total: number;
  latest_found_at: Timestamp | null;
};

export type SettingRow = {
  key: string;
  value: Json;
  description: string | null;
  updated_at: Timestamp;
  updated_by: string | null;
};

// Clients never insert/update tables directly (all writes go through functions),
// so Insert/Update are typed as never.
type ReadOnlyTable<Row, Rels extends unknown[] = []> = {
  Row: Row;
  Insert: never;
  Update: never;
  Relationships: Rels;
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "12" };
  public: {
    Tables: {
      jobs: ReadOnlyTable<
        JobRow,
        [
          {
            foreignKeyName: "jobs_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_possible_duplicate_of_fkey";
            columns: ["possible_duplicate_of"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_last_seen_run_id_fkey";
            columns: ["last_seen_run_id"];
            isOneToOne: false;
            referencedRelation: "discovery_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "jobs_priority_employer_id_fkey";
            columns: ["priority_employer_id"];
            isOneToOne: false;
            referencedRelation: "priority_employers";
            referencedColumns: ["id"];
          },
        ]
      >;
      job_events: ReadOnlyTable<
        JobEventRow,
        [
          {
            foreignKeyName: "job_events_job_id_fkey";
            columns: ["job_id"];
            isOneToOne: false;
            referencedRelation: "jobs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "job_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ]
      >;
      profiles: ReadOnlyTable<ProfileRow>;
      priority_employers: ReadOnlyTable<PriorityEmployerRow>;
      sources: ReadOnlyTable<
        SourceRow,
        [
          {
            foreignKeyName: "sources_terms_checked_by_fkey";
            columns: ["terms_checked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ]
      >;
      discovery_runs: ReadOnlyTable<
        RunRow,
        [
          {
            foreignKeyName: "discovery_runs_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ]
      >;
      discovery_run_sources: ReadOnlyTable<
        RunSourceRow,
        [
          {
            foreignKeyName: "discovery_run_sources_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "discovery_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "discovery_run_sources_source_id_fkey";
            columns: ["source_id"];
            isOneToOne: false;
            referencedRelation: "sources";
            referencedColumns: ["id"];
          },
        ]
      >;
      role_families: ReadOnlyTable<RoleFamilyRow>;
      app_settings: ReadOnlyTable<SettingRow>;
      job_applications: ReadOnlyTable<JobApplicationRow>;
      job_saves: ReadOnlyTable<JobSaveRow>;
      job_reports: ReadOnlyTable<JobReportRow>;
      fellow_preferences: ReadOnlyTable<FellowPreferencesRow>;
      job_feedback: ReadOnlyTable<JobFeedbackRow>;
    };
    Views: {
      fellow_jobs: { Row: FellowJobRow; Relationships: [] };
    };
    Functions: {
      is_admin: { Args: never; Returns: boolean };
      is_active_member: { Args: never; Returns: boolean };
      get_job_filter_options: {
        Args: never;
        Returns: Json;
      };
      admin_dashboard_summary: { Args: never; Returns: Json };
      admin_weekly_digest: {
        Args: { p_since?: string | null; p_limit?: number };
        Returns: FellowJobRow[];
        SetofOptions: { from: "*"; to: "fellow_jobs"; isOneToOne: false; isSetofReturn: true };
      };
      fellow_mark_applied: { Args: { p_job_id: string }; Returns: JobApplicationRow };
      fellow_unmark_applied: { Args: { p_job_id: string }; Returns: undefined };
      fellow_my_applications: { Args: never; Returns: MyApplicationRow[] };
      fellow_save_job: { Args: { p_job_id: string }; Returns: JobSaveRow };
      fellow_unsave_job: { Args: { p_job_id: string }; Returns: undefined };
      fellow_my_saved_jobs: { Args: never; Returns: MySavedJobRow[] };
      update_my_profile: { Args: { p_full_name: string | null }; Returns: ProfileRow };
      fellow_set_application_status: {
        Args: { p_job_id: string; p_status: ApplicationStatus };
        Returns: JobApplicationRow;
      };
      fellow_report_job: {
        Args: { p_job_id: string; p_reason: ReportReason; p_note?: string | null };
        Returns: JobReportRow;
      };
      fellow_set_preferences: {
        Args: { p_role_families: string[]; p_regions: string[]; p_workplace_types: string[] };
        Returns: FellowPreferencesRow;
      };
      fellow_preference_options: { Args: never; Returns: Json };
      fellow_rate_job: {
        Args: {
          p_job_id: string;
          p_rating: FeedbackRating;
          p_reason?: FeedbackReason | null;
          p_comment?: string | null;
        };
        Returns: JobFeedbackRow;
      };
      admin_duplicate_details: { Args: { p_job_id: string }; Returns: Json };
      admin_resolve_duplicate: {
        Args: { p_job_id: string; p_is_duplicate: boolean; p_note?: string | null };
        Returns: JobRow;
      };
      admin_list_reports: { Args: { p_include_resolved?: boolean }; Returns: Json };
      admin_resolve_reports: {
        Args: {
          p_job_id: string;
          p_resolution: "fixed" | "removed" | "no_issue";
          p_note?: string | null;
        };
        Returns: number;
      };
      admin_insights: { Args: { p_days?: number | null }; Returns: Json };
      admin_activity_log: {
        Args: { p_limit?: number; p_before?: string | null; p_include_system?: boolean };
        Returns: ActivityRow[];
      };
      admin_system_health: { Args: never; Returns: Json };
      get_contact_info: { Args: never; Returns: Json };
      admin_list_interviews: {
        Args: never;
        Returns: Json;
      };
      admin_set_contact_info: { Args: { p_email: string; p_name?: string | null }; Returns: Json };
      admin_approve_job: {
        Args: { p_job_id: string; p_checklist: Json; p_note?: string | null };
        Returns: JobRow;
      };
      admin_reject_job: { Args: { p_job_id: string; p_note?: string | null }; Returns: JobRow };
      admin_archive_job: { Args: { p_job_id: string; p_note?: string | null }; Returns: JobRow };
      admin_restore_job: { Args: { p_job_id: string; p_note?: string | null }; Returns: JobRow };
      admin_update_job: { Args: { p_job_id: string; p_changes: Json }; Returns: JobRow };
      admin_create_job: { Args: { p_job: Json }; Returns: JobRow };
      admin_set_source_enabled: {
        Args: { p_source_id: string; p_enabled: boolean; p_terms_confirmed?: boolean };
        Returns: SourceRow;
      };
      admin_upsert_priority_employer: { Args: { p_employer: Json }; Returns: PriorityEmployerRow };
      admin_set_priority_employer_enabled: {
        Args: { p_id: string; p_enabled: boolean };
        Returns: PriorityEmployerRow;
      };
      admin_delete_jobs: {
        Args: { p_job_ids: string[]; p_note?: string | null };
        Returns: Json;
      };
      admin_delete_priority_employer: {
        Args: { p_id: string };
        Returns: Json;
      };
      admin_priority_coverage: { Args: never; Returns: PriorityCoverageRow[] };
      admin_set_platform_enabled: {
        Args: { p_connector: string; p_enabled: boolean; p_terms_confirmed?: boolean };
        Returns: Json;
      };
      admin_upsert_source: { Args: { p_source: Json }; Returns: SourceRow };
      admin_upsert_role_family: { Args: { p_family: Json }; Returns: RoleFamilyRow };
      admin_update_setting: { Args: { p_key: string; p_value: Json }; Returns: SettingRow };
      admin_list_people: { Args: never; Returns: PersonRow[] };
      admin_set_user_role: { Args: { p_user_id: string; p_role: string }; Returns: ProfileRow };
      admin_set_user_status: { Args: { p_user_id: string; p_status: string }; Returns: ProfileRow };
      admin_request_discovery_run: { Args: never; Returns: RunRow };
      admin_mark_run_dispatch_failed: {
        Args: { p_run_id: string; p_error: string };
        Returns: RunRow;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
