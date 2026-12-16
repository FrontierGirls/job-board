// Display labels for database values. Shared by the Fellow and admin views.

export const REGION_LABELS: Record<string, string> = {
  london: "London",
  north_west: "North West England",
  uk_remote: "Remote (UK)",
  uk_other: "Elsewhere in the UK",
  outside_uk: "Outside the UK",
  unknown: "Location to confirm",
};

export const WORKPLACE_LABELS: Record<string, string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
  unknown: "Not stated",
};

export const OPPORTUNITY_LABELS: Record<string, string> = {
  job: "Job",
  internship: "Internship",
  placement: "Placement",
  fellowship: "Fellowship",
  contract: "Contract",
  freelance: "Freelance",
  apprenticeship: "Apprenticeship",
  graduate: "Graduate scheme",
};

export const SENIORITY_LABELS: Record<string, string> = {
  entry: "Entry level",
  junior: "Junior",
  mid: "Mid level",
  senior: "Senior",
  unknown: "Not stated",
};

export const SPONSORSHIP_LABELS: Record<string, string> = {
  offered: "Visa sponsorship offered",
  not_offered: "No visa sponsorship",
  unknown: "Sponsorship not stated",
};

export const ELIGIBILITY_LABELS: Record<string, string> = {
  yes: "UK applicants eligible",
  no: "Not open to UK applicants",
  unknown: "UK eligibility unclear",
};

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending review",
  published: "Published",
  rejected: "Rejected",
  archived: "Archived",
  expired: "Expired",
};

export const FLAG_LABELS: Record<string, { label: string; help: string }> = {
  unknown_posting_date: { label: "Posting date unknown", help: "The source did not give a publication date. Check the advert." },
  unknown_deadline: { label: "No closing date", help: "No deadline was stated. Confirm on the advert or record the uncertainty." },
  deadline_from_advert: { label: "Closing date read from the advert", help: "The closing date was read from the advert text. Check it on the advert before approving." },
  uk_eligibility_unclear: { label: "UK eligibility unclear", help: "Remote role with an ambiguous location (e.g. Europe, EMEA). Confirm UK applicants can apply." },
  location_unclear: { label: "Location unclear", help: "Could not tell where the role is based." },
  possible_duplicate: { label: "Possible duplicate", help: "Another live job has the same company and title from a different source." },
  link_unverified: { label: "Link not verified", help: "The application link could not be checked automatically (blocked or timed out)." },
  link_broken: { label: "Link broken", help: "The application link returned 404/410." },
};

export const CLOSED_REASON_LABELS: Record<string, string> = {
  deadline_passed: "Closing date passed",
  missing_from_source: "No longer listed by the source",
  link_broken: "Application link removed (404/410)",
  archived_by_admin: "Archived by an administrator",
};

export const RUN_STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  partial_failure: "Partial failure",
  failed: "Failed",
  success: "Succeeded",
  skipped: "Skipped",
};

export const CONNECTOR_LABELS: Record<string, string> = {
  adzuna: "Adzuna API",
  reed: "Reed API",
  arbeitnow: "Arbeitnow API",
  himalayas: "Himalayas API",
  remotive: "Remotive API",
  remoteok: "Remote OK API",
  weworkremotely: "We Work Remotely RSS",
  greenhouse: "Greenhouse board",
  lever: "Lever board",
  ashby: "Ashby board",
  smartrecruiters: "SmartRecruiters board",
  manual: "Manual entry",
  catalogue: "Catalogue only",
};

export const EMPLOYER_CONNECTORS = [
  { value: "greenhouse", label: "Greenhouse", field: "board_token", example: "job-boards.greenhouse.io/<board_token>" },
  { value: "lever", label: "Lever", field: "company", example: "jobs.lever.co/<company>" },
  { value: "ashby", label: "Ashby", field: "organization", example: "jobs.ashbyhq.com/<organization>" },
  { value: "smartrecruiters", label: "SmartRecruiters", field: "company_id", example: "jobs.smartrecruiters.com/<company_id>" },
] as const;

export const CHECKLIST = [
  { key: "employer_legitimate", label: "Employer is legitimate", help: "Real organisation with a credible website/careers page." },
  { key: "application_link_works", label: "Application link works", help: "Open the link: it reaches the live advert or application form." },
  { key: "role_is_live", label: "Role is still open", help: "The advert is live and accepting applications." },
  { key: "deadline_valid", label: "Closing date is valid", help: "At least 7 days away, or no deadline stated (mark uncertain and note it)." },
  { key: "uk_eligible", label: "Open to UK-based applicants", help: "London, North West England, or remote with UK eligibility confirmed." },
] as const;

export function label(map: Record<string, string>, value: string | null | undefined): string {
  if (!value) return "—";
  return map[value] ?? value;
}
