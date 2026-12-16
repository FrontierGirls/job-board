"""Offline mode: run connectors and filters without a database.

Role families are read from the reference-data migration so there is a single
source of truth. Used for `--offline --dry-run` trials and in tests.
"""

from __future__ import annotations

import re
from pathlib import Path

from .models import RoleFamily

MIGRATION = Path(__file__).resolve().parents[2] / "supabase" / "migrations" / "20261214000500_reference_data.sql"

_ROW = re.compile(
    r"\(\s*'((?:[^']|'')+)'\s*,\s*(\d+)\s*,\s*array\[(.*?)\]\s*,\s*array\[(.*?)\]\s*,\s*array\[(.*?)\]\s*\)",
    re.DOTALL,
)
_STR = re.compile(r"'((?:[^']|'')*)'")


def _strings(block: str) -> list[str]:
    return [m.replace("''", "'") for m in _STR.findall(block)]


def load_role_families(path: Path = MIGRATION) -> list[RoleFamily]:
    sql = path.read_text(encoding="utf-8")
    start = sql.index("insert into public.role_families")
    end = sql.index("on conflict (name)", start)
    families = []
    for name, order, titles, terms, searches in _ROW.findall(sql[start:end]):
        families.append(RoleFamily(
            name=name.replace("''", "'"),
            sort_order=int(order),
            job_titles=_strings(titles),
            match_terms=_strings(terms),
            search_terms=_strings(searches),
        ))
    if not families:
        raise RuntimeError(f"No role families found in {path}")
    return families
