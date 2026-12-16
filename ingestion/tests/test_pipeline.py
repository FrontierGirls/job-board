"""End-to-end run with a fake database and fake HTTP (no network)."""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from conftest import FIXTURES, NOW

from frontier_ingest import run as run_mod
from frontier_ingest.http import Http
from frontier_ingest.run import run_discovery


class FakeDb:
    def __init__(self, sources: list[dict[str, Any]], priority: list[dict[str, Any]] | None = None,
                 usage: dict[str, int] | None = None):
        self.sources = sources
        self.priority = priority or []
        self.usage = usage or {"day": 0, "week": 0, "month": 0}
        self.calls: list[tuple[str, dict]] = []

    def select(self, table: str, params: dict[str, str]):
        if table == "app_settings":
            return [{"key": "freshness_days", "value": 18}, {"key": "link_check_enabled", "value": False}]
        if table == "role_families":
            from frontier_ingest.offline import load_role_families
            return [f.__dict__ for f in load_role_families()]
        if table == "sources":
            return self.sources
        if table == "jobs":
            return []
        if table == "priority_employers":
            return self.priority
        raise AssertionError(table)

    def rpc(self, fn: str, args: dict | None = None):
        self.calls.append((fn, args or {}))
        if fn == "ingest_start_run":
            return {"id": args.get("p_run_id") or "run-1", "status": "running"}
        if fn == "ingest_upsert_jobs":
            return {"new": len(args["p_jobs"]), "updated": 0, "reopened": 0, "possible_duplicates": 0, "errors": 0}
        if fn == "ingest_reconcile_listing":
            return {"touched": 0, "missed": 0, "expired": 0}
        if fn == "ingest_expire_past_deadlines":
            return 0
        if fn == "ingest_api_usage":
            return self.usage
        return None

    def by_fn(self, fn: str):
        return [a for f, a in self.calls if f == fn]


def fake_http(routes: dict[str, Any]) -> Http:
    def handler(request: httpx.Request) -> httpx.Response:
        key = f"{request.url.host}{request.url.path}"
        if key not in routes:
            return httpx.Response(404, json={"error": "not found"})
        body = routes[key]
        if isinstance(body, Exception):
            raise body
        if isinstance(body, int):
            return httpx.Response(body, json={"error": "boom"})
        if isinstance(body, str):
            return httpx.Response(200, text=body, headers={"content-type": "application/xml"})
        return httpx.Response(200, json=body)

    return Http(client=httpx.Client(transport=httpx.MockTransport(handler)))


def fixture(name: str):
    path = FIXTURES / name
    return path.read_text() if name.endswith(".xml") else json.loads(path.read_text())


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr("frontier_ingest.http.time.sleep", lambda s: None)


SOURCES = [
    {"id": "s-remotive", "key": "remotive", "name": "Remotive", "connector": "remotive", "config": {}, "attribution": "Remotive"},
    {"id": "s-acme", "key": "acme", "name": "Acme", "connector": "greenhouse", "config": {"board_token": "acme"}, "attribution": None},
    {"id": "s-wwr", "key": "weworkremotely", "name": "We Work Remotely", "connector": "weworkremotely", "config": {}, "attribution": "We Work Remotely"},
]


def test_full_run_queues_pending_jobs_and_reconciles(monkeypatch):
    db = FakeDb(SOURCES)
    http = fake_http({
        "remotive.com/api/remote-jobs": fixture("remotive.json"),
        "boards-api.greenhouse.io/v1/boards/acme/jobs": fixture("greenhouse.json"),
        "weworkremotely.com/remote-jobs.rss": fixture("weworkremotely.xml"),
    })
    summary = run_discovery(db, run_id="queued-1", trigger="admin", http=http, now=NOW, env={})
    assert summary.status == "completed", summary.error
    assert summary.run_id == "queued-1"

    upserts = db.by_fn("ingest_upsert_jobs")
    titles = {j["title"] for call in upserts for j in call["p_jobs"]}
    assert titles == {"Customer Success Associate", "Digital Transformation Analyst", "Business Analyst",
                      "AI Enablement Specialist"}
    for call in upserts:
        for job in call["p_jobs"]:
            assert "status" not in job, "ingestion never sets status"
            assert job["apply_url"].startswith("https://")

    reconcile = {c["p_source_id"]: c for c in db.by_fn("ingest_reconcile_listing")}
    assert reconcile["s-acme"]["p_complete"] is True
    assert set(reconcile["s-acme"]["p_seen_ids"]) == {"7001001", "7001002", "7001003"}, "all listed ids, not just matches"
    assert reconcile["s-remotive"]["p_complete"] is False

    finish = db.by_fn("ingest_finish_run")[-1]
    assert finish["p_status"] == "completed"
    assert finish["p_stats"]["new"] == 4


def test_a_failing_source_is_isolated_and_never_reconciled():
    db = FakeDb(SOURCES)
    http = fake_http({
        "remotive.com/api/remote-jobs": 503,
        "boards-api.greenhouse.io/v1/boards/acme/jobs": fixture("greenhouse.json"),
        "weworkremotely.com/remote-jobs.rss": fixture("weworkremotely.xml"),
    })
    summary = run_discovery(db, http=http, now=NOW, env={})
    assert summary.status == "partial_failure"
    assert "Remotive" in summary.error
    reconciled = {c["p_source_id"] for c in db.by_fn("ingest_reconcile_listing")}
    assert "s-remotive" not in reconciled, "a failed fetch must never feed expiry"
    results = {c["p_source_id"]: c for c in db.by_fn("ingest_record_source_result")}
    assert results["s-remotive"]["p_status"] == "failed"
    assert results["s-acme"]["p_status"] == "success"


def test_all_sources_failing_fails_the_run_and_missing_secrets_are_reported():
    db = FakeDb([{"id": "s-adz", "key": "adzuna", "name": "Adzuna", "connector": "adzuna", "config": {}, "attribution": None}])
    summary = run_discovery(db, http=fake_http({}), now=NOW, env={})
    assert summary.status == "failed"
    assert "ADZUNA_APP_ID" in summary.error
    assert db.by_fn("ingest_finish_run")[-1]["p_status"] == "failed"


def test_no_enabled_sources_completes_with_a_note():
    db = FakeDb([])
    summary = run_discovery(db, http=fake_http({}), now=NOW, env={})
    assert summary.status == "completed"
    assert "No enabled sources" in summary.stats["note"]


def test_adzuna_uses_search_terms_and_secrets():
    db = FakeDb([{"id": "s-adz", "key": "adzuna", "name": "Adzuna", "connector": "adzuna",
                  "config": {"locations": ["London"]}, "attribution": "Jobs by Adzuna"}])
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=fixture("adzuna.json") if len(seen) == 1 else {"results": []})

    http = Http(client=httpx.Client(transport=httpx.MockTransport(handler)))
    summary = run_discovery(db, http=http, now=NOW, env={"ADZUNA_APP_ID": "id", "ADZUNA_APP_KEY": "key"})
    assert summary.status == "completed"
    assert seen[0].url.params["app_id"] == "id"
    assert seen[0].url.params["max_days_old"] == "18"
    assert len(seen) >= 20  # one call per search term
    jobs = [j for c in db.by_fn("ingest_upsert_jobs") for j in c["p_jobs"]]
    assert {j["source_job_id"] for j in jobs} == {"4870001", "4870002"}
    assert all(j["attribution"] == "Jobs by Adzuna" for j in jobs)


def test_dry_run_writes_nothing():
    db = FakeDb(SOURCES[:1])
    summary = run_discovery(db, dry_run=True, http=fake_http({"remotive.com/api/remote-jobs": fixture("remotive.json")}),
                            now=NOW, env={})
    assert summary.status == "completed"
    assert db.calls == []
    assert summary.outcomes[0].kept[0].title == "Customer Success Associate"


def test_cli_offline_requires_sources(capsys):
    with pytest.raises(SystemExit):
        run_mod.main(["--offline"])
