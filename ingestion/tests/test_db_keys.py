"""The ingestion client accepts both Supabase key formats (no real keys used)."""
import httpx
import pytest

from frontier_ingest.db import DbError, Supabase


def headers_sent(key: str) -> httpx.Headers:
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["h"] = request.headers
        return httpx.Response(200, json=[])

    db = Supabase("https://example.supabase.co", key, client=httpx.Client(transport=httpx.MockTransport(handler)))
    db.select("sources", {"select": "id"})
    return seen["h"]


def test_new_secret_key_goes_only_in_apikey_header():
    h = headers_sent("sb_secret_FAKEFAKEFAKE")
    assert h["apikey"] == "sb_secret_FAKEFAKEFAKE"
    assert "authorization" not in h  # Supabase rejects sb_secret_ keys as a Bearer token


def test_legacy_service_role_jwt_goes_in_apikey_and_bearer():
    fake_jwt = "eyJhbGciOiJIUzI1NiJ9.fake.fake"
    h = headers_sent(fake_jwt)
    assert h["apikey"] == fake_jwt
    assert h["authorization"] == f"Bearer {fake_jwt}"


def test_missing_url_or_key_fails_clearly():
    with pytest.raises(DbError, match="SUPABASE_URL"):
        Supabase("", "sb_secret_x")
    with pytest.raises(DbError, match="SUPABASE_SERVICE_ROLE_KEY"):
        Supabase("https://example.supabase.co", "")


def test_url_is_normalised_and_wrong_urls_are_described_without_their_value():
    from frontier_ingest.db import normalise_url
    assert normalise_url("https://abc.supabase.co/") == "https://abc.supabase.co"
    assert normalise_url("https://abc.supabase.co/rest/v1/") == "https://abc.supabase.co"
    for bad in ["https://supabase.com/dashboard/project/abc", "abc.supabase.co", "https://abc.supabase.co/x?y=1"]:
        with pytest.raises(DbError) as e:
            normalise_url(bad)
        assert "dashboard" not in str(e.value)
