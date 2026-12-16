"""Priority employer discovery: exact company matching, Adzuna `company` searches, Reed checks, call budgets."""

from __future__ import annotations

import copy
from datetime import datetime, timezone

import httpx
import pytest

from frontier_ingest.employers import PriorityEmployer, keyword_filter, normalise_employer_name
from frontier_ingest.http import Http
from frontier_ingest.run import run_discovery

from test_pipeline import FakeDb, fixture, no_sleep  # noqa: F401  (no_sleep: autouse, skips real waits)

NOW = datetime(2026, 12, 16, 9, 0, tzinfo=timezone.utc)
ENV = {"ADZUNA_APP_ID": "id", "ADZUNA_APP_KEY": "key", "REED_API_KEY": "reed-key"}
ADZUNA_SOURCE = {"id": "s-adz", "key": "adzuna", "name": "Adzuna", "connector": "adzuna",
                 "config": {"locations": ["London"]}, "attribution": "Jobs by Adzuna"}
DELOITTE = {"id": "e-del", "name": "Deloitte", "aliases": ["Deloitte UK", "Deloitte LLP"], "match_keys": [],
            "methods": ["adzuna", "reed", "careers_alert"], "adzuna_company": "Deloitte", "reed_keywords": "Deloitte"}
META = {"id": "e-meta", "name": "Meta", "aliases": [], "match_keys": [], "methods": ["careers_alert", "manual"],
        "adzuna_company": None, "reed_keywords": None}


@pytest.mark.parametrize("raw,expected", [
    ("Deloitte LLP", "deloitte"), ("  PwC UK ", "pwc"), ("Amazon UK Services Ltd.", "amazon uk services"),
    ("AT&T Inc.", "at and t"), ("Virgin Media O2", "virgin media o2"), ("", None), (None, None),
])
def test_normalise_matches_the_database_function(raw, expected):
    # Same cases as supabase/tests/priority.test.mjs, so Python and SQL agree.
    assert normalise_employer_name(raw) == expected


def test_matching_is_exact_never_a_substring():
    snap = PriorityEmployer(id="1", name="Snap Inc.", aliases=["Snapchat"])
    assert snap.matches("Snap Inc") and snap.matches("SNAPCHAT")
    assert not snap.matches("Snap Surveys")
    assert not snap.matches("Recruiting for Snap Inc.")
    amazon = PriorityEmployer(id="2", name="Amazon", aliases=["AWS"])
    assert not amazon.matches("Amazon Flex")


def test_keyword_filter_uses_role_family_words_once():
    assert keyword_filter(["AI adoption", "digital transformation", "AI analyst", "Head of Data"]) == \
        "ai adoption digital transformation analyst head data"


def _adzuna_handler(seen, company_payload, keyword_payload=None, status_for_company=200):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if "company" in request.url.params:
            if status_for_company != 200:
                return httpx.Response(status_for_company, json={"error": "x"})
            return httpx.Response(200, json=company_payload)
        return httpx.Response(200, json=keyword_payload or {"results": []})
    return handler


def test_adzuna_searches_each_priority_employer_by_company_and_verifies_names():
    payload = fixture("adzuna_company_deloitte.json")
    mixed = copy.deepcopy(payload)
    mixed["results"][0]["company"]["display_name"] = "Deloitte Recruitment Partners"  # not Deloitte
    db = FakeDb([ADZUNA_SOURCE], priority=[DELOITTE, META])
    seen: list[httpx.Request] = []
    http = Http(client=httpx.Client(transport=httpx.MockTransport(_adzuna_handler(seen, mixed))))
    summary = run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    assert summary.status == "completed"

    company_calls = [r for r in seen if "company" in r.url.params]
    assert len(company_calls) == 1, "one page: fewer results than a full page"
    params = company_calls[0].url.params
    assert params["company"] == "Deloitte"
    assert params["what_or"], "role-family words narrow the employer search"
    assert params["max_days_old"] == "18"
    assert not any(r.url.params.get("company") == "Meta" for r in seen), "employers without Adzuna are not searched"

    [recorded] = db.by_fn("ingest_record_priority_results")
    [result] = recorded["p_results"]
    assert result["employer_id"] == "e-del" and result["provider"] == "adzuna" and result["status"] == "ok"
    assert result["found"] == len(payload["results"]) - 1
    assert result["mismatched"] == 1
    assert result["calls"] == 1
    assert 0 <= result["matched"] <= result["found"]

    [source_result] = db.by_fn("ingest_record_source_result")
    assert source_result["p_counts"]["api_calls"]["adzuna"] == len(seen)
    jobs = [j for c in db.by_fn("ingest_upsert_jobs") for j in c["p_jobs"]]
    assert all(j["company"] != "Deloitte Recruitment Partners" for j in jobs)


def test_unrecognised_company_is_reported_not_marked_working():
    db = FakeDb([ADZUNA_SOURCE], priority=[DELOITTE])
    seen: list[httpx.Request] = []
    http = Http(client=httpx.Client(transport=httpx.MockTransport(_adzuna_handler(seen, {}, status_for_company=400))))
    run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    [result] = db.by_fn("ingest_record_priority_results")[0]["p_results"]
    assert result["status"] == "company_not_recognised"
    assert result["found"] == 0


def test_runs_stop_at_the_adzuna_allowance():
    # 245 of 250 calls already used today: 5 left, and each call may need 2 retries.
    db = FakeDb([ADZUNA_SOURCE], priority=[DELOITTE], usage={"day": 245, "week": 245, "month": 245})
    seen: list[httpx.Request] = []
    http = Http(client=httpx.Client(transport=httpx.MockTransport(
        _adzuna_handler(seen, fixture("adzuna_company_deloitte.json"), fixture("adzuna.json")))))
    summary = run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    assert summary.status == "completed"
    assert len(seen) <= 5, f"made {len(seen)} calls with 5 left"
    counts = db.by_fn("ingest_record_source_result")[0]["p_counts"]
    assert any("allowance" in n for n in counts.get("notes", []))


def test_no_calls_when_the_monthly_limit_is_used_up():
    db = FakeDb([ADZUNA_SOURCE], priority=[DELOITTE], usage={"day": 0, "week": 900, "month": 2500})
    seen: list[httpx.Request] = []
    http = Http(client=httpx.Client(transport=httpx.MockTransport(_adzuna_handler(seen, {}))))
    run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    assert seen == []
    [result] = db.by_fn("ingest_record_priority_results")[0]["p_results"]
    assert result["status"] == "budget_exhausted"


def test_reed_keeps_only_adverts_from_the_employer():
    reed_source = {"id": "s-reed", "key": "reed", "name": "Reed", "connector": "reed",
                   "config": {"locations": [{"name": "London"}]}, "attribution": "Reed"}
    payload = fixture("reed.json")
    payload = copy.deepcopy(payload)
    payload["results"][0]["employerName"] = "Deloitte"
    db = FakeDb([reed_source], priority=[DELOITTE])
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=payload if request.url.params.get("keywords") == "Deloitte" else {"results": []})

    http = Http(client=httpx.Client(transport=httpx.MockTransport(handler)))
    run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    [result] = db.by_fn("ingest_record_priority_results")[0]["p_results"]
    assert result["provider"] == "reed" and result["status"] == "ok"
    assert result["found"] == 1
    assert result["mismatched"] == len(payload["results"]) - 1
    assert db.by_fn("ingest_record_source_result")[0]["p_counts"]["api_calls"]["reed"] == len(seen)


def test_priority_adverts_do_not_use_up_the_keyword_cap(monkeypatch):
    # With a 5-listing cap, 5 priority adverts must not stop the keyword searches.
    from frontier_ingest import filters
    monkeypatch.setattr(filters.Settings, "max_jobs_per_source", 5)
    db = FakeDb([ADZUNA_SOURCE], priority=[DELOITTE])
    seen: list[httpx.Request] = []
    http = Http(client=httpx.Client(transport=httpx.MockTransport(
        _adzuna_handler(seen, fixture("adzuna_company_deloitte.json"), fixture("adzuna.json")))))
    run_discovery(db, http=http, now=NOW, env=ENV, link_check=False)
    keyword_calls = [r for r in seen if "company" not in r.url.params]
    assert keyword_calls, "keyword searches still run after priority searches"
