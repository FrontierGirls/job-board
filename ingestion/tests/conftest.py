from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from frontier_ingest.offline import load_role_families  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
# Fixture dates are relative to this moment.
NOW = datetime(2026, 12, 14, 9, 0, tzinfo=timezone.utc)


def load(name: str):
    path = FIXTURES / name
    return path.read_text() if path.suffix == ".xml" else json.loads(path.read_text())


@pytest.fixture(scope="session")
def families():
    return load_role_families()
