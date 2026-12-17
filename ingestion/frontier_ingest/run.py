"""Discovery run: fetch every enabled source, filter, queue for review, expire.

Usage
  python -m frontier_ingest                         # full run (needs Supabase env vars)
  python -m frontier_ingest --run-id <uuid>         # run a discovery requested in the admin portal
  python -m frontier_ingest --dry-run               # read config from Supabase, write nothing
  python -m frontier_ingest --offline --dry-run --sources remotive,remoteok
                                                    # no database at all; prints what would be queued

Environment
  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY)
  ADZUNA_APP_ID, ADZUNA_APP_KEY, REED_API_KEY       (only for those sources)

Safe to rerun: repeated runs never duplicate jobs or change admin decisions.
Exit code is 1 only when the whole run failed.
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from .connectors import REGISTRY, ConnectorConfigError, Context
from .db import Supabase
from .employers import API_HOSTS, EmployerSearch, PriorityEmployer
from .filters import Settings, evaluate
from .http import Http
from .links import check_links
from .models import NormalisedJob, RoleFamily, Source
from .offline import load_role_families

log = logging.getLogger("frontier_ingest")

UPSERT_CHUNK = 100
RECHECK_LIMIT = 200


@dataclass
class SourceOutcome:
    source: Source
    status: str  # success | failed | skipped
    counts: dict[str, Any] = field(default_factory=dict)
    error: str | None = None
    duration_ms: int = 0
    kept: list[NormalisedJob] = field(default_factory=list)
    priority: list[EmployerSearch] = field(default_factory=list)


@dataclass
class RunSummary:
    run_id: str | None
    status: str
    outcomes: list[SourceOutcome]
    stats: dict[str, Any]
    error: str | None = None


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

def load_config(db: Supabase | None, only: list[str] | None) -> tuple[Settings, list[RoleFamily], list[Source]]:
    if db is None:
        families = load_role_families()
        sources = [Source(None, k, k, k, {}, None) for k in (only or [])]
        return Settings(), families, sources

    settings = Settings.from_rows(db.select("app_settings", {"select": "key,value"}))
    families = [
        RoleFamily(name=r["name"], job_titles=r.get("job_titles") or [], match_terms=r.get("match_terms") or [],
                   search_terms=r.get("search_terms") or [], sort_order=r.get("sort_order") or 0)
        for r in db.select("role_families", {"select": "name,job_titles,match_terms,search_terms,sort_order",
                                              "enabled": "eq.true", "order": "sort_order"})
    ]
    rows = db.select("sources", {"select": "id,key,name,connector,config,attribution",
                                 "enabled": "eq.true", "order": "key"})
    sources = [Source(r["id"], r["key"], r["name"], r["connector"], r.get("config") or {}, r.get("attribution"))
               for r in rows]
    if only:
        missing = sorted(set(only) - {s.key for s in sources})
        if missing:
            log.warning("Not enabled (skipped): %s", ", ".join(missing))
        sources = [s for s in sources if s.key in only]
    return settings, families, sources


def load_priority_employers(db: Supabase | None) -> list[PriorityEmployer]:
    if db is None:
        return []
    rows = db.select("priority_employers", {
        "select": "id,name,aliases,match_keys,methods,adzuna_company,reed_keywords",
        "enabled": "eq.true", "order": "name"})
    return [PriorityEmployer.from_row(r) for r in rows]


def adzuna_allowance(db: Supabase | None, settings: Settings) -> tuple[int, dict[str, Any]]:
    """Adzuna calls this run may make: the per-run limit, capped by what is left of today's, this week's
    and this month's limits after the calls already recorded (rolling 1, 7 and 30 days)."""
    used: dict[str, Any] = {"day": 0, "week": 0, "month": 0}
    if db is not None:
        used = db.rpc("ingest_api_usage", {"p_provider": "adzuna"}) or used
    allowance = min(settings.adzuna_calls_per_run,
                    settings.adzuna_calls_per_day - int(used.get("day") or 0),
                    settings.adzuna_calls_per_week - int(used.get("week") or 0),
                    settings.adzuna_calls_per_month - int(used.get("month") or 0))
    return max(0, allowance), used


# ---------------------------------------------------------------------------
# One source
# ---------------------------------------------------------------------------

def process_source(source: Source, ctx: Context, *, db: Supabase | None, run_id: str | None,
                   dry_run: bool, link_check: bool, now: datetime) -> SourceOutcome:
    started = time.monotonic()
    connector_cls = REGISTRY.get(source.connector)
    if connector_cls is None:
        return SourceOutcome(source, "skipped", error=f"No connector called '{source.connector}'")

    connector = connector_cls(source, ctx)
    requests_before = dict(ctx.http.request_counts)
    try:
        result = connector.fetch()
    except ConnectorConfigError as exc:
        return SourceOutcome(source, "failed", error=str(exc), duration_ms=_ms(started),
                             counts=_failed_counts(requests_before, ctx))
    except Exception as exc:  # isolate every source failure
        log.exception("Source %s failed", source.key)
        return SourceOutcome(source, "failed", error=f"{exc.__class__.__name__}: {exc}", duration_ms=_ms(started),
                             counts=_failed_counts(requests_before, ctx))

    reasons: Counter[str] = Counter()
    passed = []
    for raw in result.jobs:
        decision = evaluate(raw, ctx.families, ctx.settings, source, now)
        if decision.keep:
            passed.append(raw)
        else:
            reasons[decision.reason or "dropped"] += 1

    # Some connectors only fetch full descriptions for jobs that passed.
    if passed:
        try:
            connector.enrich(passed)
        except Exception as exc:  # pragma: no cover - enrich is best effort
            log.warning("Enrich failed for %s: %s", source.key, exc)

    kept: list[NormalisedJob] = []
    for raw in passed:
        decision = evaluate(raw, ctx.families, ctx.settings, source, now)  # re-check with descriptions
        if decision.keep and decision.job:
            kept.append(decision.job)
        else:
            reasons[decision.reason or "dropped"] += 1

    if link_check and kept:
        results = check_links([j.apply_url for j in kept])
        for job in kept:
            res = results.get(job.apply_url)
            if not res:
                continue
            job.link_status, job.link_http_status, job.link_checked_at = res.status, res.http_status, res.checked_at
            if res.status == "broken":
                job.review_flags.append("link_broken")
            elif res.status == "error":
                job.review_flags.append("link_unverified")

    searches: list[EmployerSearch] = list(getattr(connector, "priority_searches", None) or [])
    if searches:
        kept_ids = {j.source_job_id for j in kept}
        for search in searches:
            search.matched = sum(1 for i in set(search.job_ids) if i in kept_ids)

    counts: dict[str, Any] = {
        "fetched": len(result.jobs),
        "matched": len(kept),
        "flagged": sum(1 for j in kept if j.review_flags),
        "dropped": dict(reasons),
        "complete_listing": bool(result.complete and connector_cls.complete_listing),
    }
    if result.notes:
        counts["notes"] = result.notes[:10]
    api_calls = _api_calls(requests_before, ctx.http.request_counts)
    if api_calls:
        counts["api_calls"] = api_calls
    if searches:
        counts["priority"] = {"employers": len(searches), "found": sum(s.found for s in searches),
                              "matched": sum(s.matched for s in searches)}

    if not dry_run and db is not None:
        totals: Counter[str] = Counter()
        samples: list[str] = []
        for i in range(0, len(kept), UPSERT_CHUNK):
            chunk = kept[i:i + UPSERT_CHUNK]
            res = db.rpc("ingest_upsert_jobs", {"p_run_id": run_id, "p_source_id": source.id,
                                                "p_jobs": [j.to_payload() for j in chunk]}) or {}
            for key in ("new", "updated", "reopened", "possible_duplicates", "duplicates_linked", "errors"):
                totals[key] += int(res.get(key) or 0)
            samples.extend(res.get("error_samples") or [])
        counts.update(totals)
        if samples:
            counts["error_samples"] = samples[:5]
        reconcile = db.rpc("ingest_reconcile_listing", {
            "p_run_id": run_id, "p_source_id": source.id,
            "p_seen_ids": [r.source_job_id for r in result.jobs],
            "p_complete": bool(result.complete and connector_cls.complete_listing),
        }) or {}
        counts["expired_missing"] = int(reconcile.get("expired") or 0)

    return SourceOutcome(source, "success", counts=counts, duration_ms=_ms(started), kept=kept, priority=searches)


# ---------------------------------------------------------------------------
# Whole run
# ---------------------------------------------------------------------------

def run_discovery(db: Supabase | None, *, run_id: str | None = None, trigger: str = "manual",
                  only: list[str] | None = None, dry_run: bool = False, link_check: bool | None = None,
                  http: Http | None = None, env: dict[str, str] | None = None,
                  github_run_url: str | None = None, now: datetime | None = None) -> RunSummary:
    now = now or datetime.now(timezone.utc)
    started = time.monotonic()
    writes = db is not None and not dry_run
    active_run: str | None = None

    try:
        if writes:
            run = db.rpc("ingest_start_run", {"p_run_id": run_id or None, "p_trigger": trigger,
                                              "p_github_run_url": github_run_url})
            active_run = run["id"]
            log.info("Discovery run %s started (%s)", active_run, trigger)

        settings, families, sources = load_config(db, only)
        do_links = settings.link_check_enabled if link_check is None else link_check
        searches_apis = any(s.connector in ("adzuna", "reed") for s in sources)
        employers = load_priority_employers(db) if searches_apis else []
        allowance, used = adzuna_allowance(db if searches_apis else None, settings)
        ctx = Context(http=http or Http(), settings=settings, families=families, log=log,
                      env=env if env is not None else dict(os.environ),
                      priority_employers=employers, call_allowance={"adzuna": allowance})
        if any(s.connector == "adzuna" for s in sources):
            log.info("Adzuna calls available this run: %s (already used: %s today, %s this week, %s this month; "
                     "limits %s/%s/%s)", allowance, used.get("day"), used.get("week"), used.get("month"),
                     settings.adzuna_calls_per_day, settings.adzuna_calls_per_week, settings.adzuna_calls_per_month)
        if employers:
            log.info("Priority employers: %s", ", ".join(e.name for e in employers))

        outcomes = []
        for source in sources:
            log.info("Source %s (%s)…", source.key, source.connector)
            outcome = process_source(source, ctx, db=db, run_id=active_run, dry_run=not writes,
                                     link_check=do_links, now=now)
            outcomes.append(outcome)
            log.info("  %s: %s", outcome.status, outcome.error or _brief(outcome.counts))
            for search in outcome.priority:
                log.info("    priority %s via %s: %s, %s call(s), %s found, %s matched%s", search.employer,
                         search.provider, search.status, search.calls, search.found, search.matched,
                         f", {search.mismatched} other companies dropped" if search.mismatched else "")
            if writes:
                db.rpc("ingest_record_source_result", {
                    "p_run_id": active_run, "p_source_id": source.id, "p_status": outcome.status,
                    "p_counts": outcome.counts, "p_error": outcome.error, "p_duration_ms": outcome.duration_ms})
                if outcome.priority:
                    db.rpc("ingest_record_priority_results", {
                        "p_run_id": active_run, "p_results": [x.to_payload() for x in outcome.priority]})

        expired_deadline = expired_links = rechecked = 0
        if writes:
            expired_deadline = int(db.rpc("ingest_expire_past_deadlines") or 0)
            if do_links:
                rechecked, expired_links = recheck_live_links(db, active_run, settings, now)

        failed = [o for o in outcomes if o.status == "failed"]
        if not sources:
            status = "completed"
        elif len(failed) == len(sources):
            status = "failed"
        elif failed:
            status = "partial_failure"
        else:
            status = "completed"

        def total(key: str) -> int:
            return sum(int(o.counts.get(key) or 0) for o in outcomes)

        stats = {
            "sources": len(sources),
            "sources_failed": len(failed),
            "fetched": total("fetched"),
            "matched": total("matched"),
            "new": total("new"),
            "updated": total("updated"),
            "reopened": total("reopened"),
            "flagged": total("flagged"),
            "possible_duplicates": total("possible_duplicates"),
            "duplicates_linked": total("duplicates_linked"),
            "expired_missing": total("expired_missing"),
            "expired_deadline": expired_deadline,
            "expired_link": expired_links,
            "links_rechecked": rechecked,
            "duration_seconds": round(time.monotonic() - started),
        }
        if not sources:
            stats["note"] = "No enabled sources. Enable sources in the admin portal (Sources)."
        error = "\n".join(f"{o.source.name}: {o.error}" for o in failed) or None
        if writes:
            db.rpc("ingest_finish_run", {"p_run_id": active_run, "p_status": status, "p_stats": stats,
                                         "p_error": error})
        return RunSummary(active_run, status, outcomes, stats, error)

    except Exception as exc:
        log.exception("Discovery run failed")
        if writes and active_run:
            try:
                db.rpc("ingest_finish_run", {"p_run_id": active_run, "p_status": "failed", "p_stats": {},
                                             "p_error": f"{exc.__class__.__name__}: {exc}"})
            except Exception:  # pragma: no cover
                log.exception("Could not record the failure")
        return RunSummary(active_run, "failed", [], {}, f"{exc.__class__.__name__}: {exc}")


def recheck_live_links(db: Supabase, run_id: str, settings: Settings, now: datetime) -> tuple[int, int]:
    """Re-check links of live jobs not seen in this run. Only 404/410 expires a job."""
    stale = (now - timedelta(days=settings.link_recheck_days)).isoformat()
    rows = db.select("jobs", {
        "select": "id,apply_url",
        "status": "in.(pending,published)",
        "and": f"(or(last_seen_run_id.is.null,last_seen_run_id.neq.{run_id}),"
               f"or(link_checked_at.is.null,link_checked_at.lt.{stale}))",
        "order": "link_checked_at.asc.nullsfirst",
        "limit": str(RECHECK_LIMIT),
    })
    if not rows:
        return 0, 0
    results = check_links([r["apply_url"] for r in rows])
    expired = 0
    for row in rows:
        res = results.get(row["apply_url"])
        if not res:
            continue
        outcome = db.rpc("ingest_record_link_check", {"p_job_id": row["id"], "p_link_status": res.status,
                                                      "p_http_status": res.http_status, "p_expire_if_broken": True})
        if outcome == "expired":
            expired += 1
    return len(rows), expired


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _api_calls(before: dict[str, int], after: dict[str, int]) -> dict[str, int]:
    calls: dict[str, int] = {}
    for host, n in after.items():
        provider = API_HOSTS.get(host)
        delta = n - before.get(host, 0)
        if provider and delta > 0:
            calls[provider] = calls.get(provider, 0) + delta
    return calls


def _failed_counts(before: dict[str, int], ctx: Context) -> dict[str, Any]:
    calls = _api_calls(before, ctx.http.request_counts)
    return {"api_calls": calls} if calls else {}


def _ms(started: float) -> int:
    return int((time.monotonic() - started) * 1000)


def _brief(counts: dict[str, Any]) -> str:
    keys = ("fetched", "matched", "new", "updated", "flagged", "expired_missing")
    return ", ".join(f"{k}={counts[k]}" for k in keys if k in counts)


def write_step_summary(summary: RunSummary) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    lines = [f"## Discovery run: {summary.status}", ""]
    if summary.stats:
        lines += ["| Metric | Value |", "|---|---|"] + [f"| {k} | {v} |" for k, v in summary.stats.items()] + [""]
    lines += ["| Source | Status | Fetched | Matched | New | Error |", "|---|---|---|---|---|---|"]
    for o in summary.outcomes:
        lines.append(f"| {o.source.name} | {o.status} | {o.counts.get('fetched', '')} | {o.counts.get('matched', '')} "
                     f"| {o.counts.get('new', '')} | {(o.error or '').replace('|', '/')[:200]} |")
    with open(path, "a", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


def print_dry_run(summary: RunSummary) -> None:
    for o in summary.outcomes:
        print(f"\n=== {o.source.name}: {o.status} {o.error or ''}")
        print(f"    {_brief(o.counts)}  dropped={o.counts.get('dropped')}")
        for p in o.priority:
            print(f"    priority {p.employer} via {p.provider}: {p.status}, {p.calls} call(s), {p.found} found, "
                  f"{p.matched} matched" + (f" ({p.note})" if p.note else ""))
        for j in sorted(o.kept, key=lambda x: -(x.fit_score or 0))[:25]:
            flags = f"  [{', '.join(j.review_flags)}]" if j.review_flags else ""
            posted = j.posted_at.date().isoformat() if j.posted_at else "?"
            print(f"    {j.fit_score:>3}  {j.title} — {j.company or '?'} | {j.region}/{j.workplace_type} | "
                  f"{j.role_family} | posted {posted}{flags}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="frontier_ingest", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--run-id", default=os.environ.get("RUN_ID") or None,
                        help="discovery_runs.id queued from the admin portal")
    parser.add_argument("--trigger", default=os.environ.get("RUN_TRIGGER") or "manual",
                        choices=["manual", "schedule", "admin"])
    parser.add_argument("--sources", default="", help="comma-separated source keys to run (default: all enabled)")
    parser.add_argument("--dry-run", action="store_true", help="do not write to the database")
    parser.add_argument("--offline", action="store_true", help="no database; requires --sources and implies --dry-run")
    parser.add_argument("--no-link-check", action="store_true", help="skip application link checks")
    parser.add_argument("--verbose", "-v", action="store_true")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    logging.getLogger("httpx").setLevel(logging.WARNING)

    only = [s.strip() for s in args.sources.split(",") if s.strip()] or None
    if args.offline:
        if not only:
            parser.error("--offline needs --sources, e.g. --sources remotive,remoteok")
        db = None
        args.dry_run = True
    else:
        db = Supabase(os.environ.get("SUPABASE_URL", ""),
                      os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_SECRET_KEY", ""))

    github_run_url = None
    if os.environ.get("GITHUB_RUN_ID"):
        github_run_url = (f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}/"
                          f"{os.environ.get('GITHUB_REPOSITORY')}/actions/runs/{os.environ['GITHUB_RUN_ID']}")

    summary = run_discovery(db, run_id=args.run_id, trigger=args.trigger, only=only, dry_run=args.dry_run,
                            link_check=False if args.no_link_check else None, github_run_url=github_run_url)
    if args.dry_run:
        print_dry_run(summary)
    log.info("Finished: %s %s", summary.status, summary.stats)
    write_step_summary(summary)
    return 1 if summary.status == "failed" else 0
