"""Text and date helpers shared by connectors."""

from __future__ import annotations

import html
import re
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser

_BLOCK_TAGS = {"p", "div", "br", "li", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section", "article"}
MAX_DESCRIPTION_CHARS = 8000


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag: str, attrs) -> None:  # noqa: ANN001
        if tag in ("script", "style"):
            self._skip += 1
        elif tag == "li":
            self.parts.append("\n• ")
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style") and self._skip:
            self._skip -= 1
        elif tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self.parts.append(data)


def html_to_text(value: str | None, *, unescape_first: bool = False) -> str | None:
    """Convert an HTML fragment to readable plain text. Never returns HTML."""
    if not value:
        return None
    if unescape_first:  # Greenhouse returns entity-escaped HTML
        value = html.unescape(value)
    parser = _TextExtractor()
    try:
        parser.feed(value)
        parser.close()
        text = "".join(parser.parts)
    except Exception:  # pragma: no cover - malformed HTML fallback
        text = re.sub(r"<[^>]+>", " ", value)
    text = html.unescape(text).replace("\xa0", " ")
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) > MAX_DESCRIPTION_CHARS:
        text = text[:MAX_DESCRIPTION_CHARS].rsplit(" ", 1)[0] + " …"
    return text or None


def clean(value: object) -> str | None:
    """Trim a scalar to a single-line string; strip any tags."""
    if value is None:
        return None
    text = str(value)
    if "<" in text:
        text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text or None


def to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def parse_iso_datetime(value: object) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        return to_utc(datetime.fromisoformat(text))
    except ValueError:
        pass
    try:
        return to_utc(datetime.fromisoformat(text[:10]))
    except ValueError:
        return None


def parse_unix(value: object, *, millis: bool = False) -> datetime | None:
    if value is None or value == "":
        return None
    try:
        seconds = float(value) / (1000 if millis else 1)
    except (TypeError, ValueError):
        return None
    if seconds <= 0:
        return None
    return datetime.fromtimestamp(seconds, tz=timezone.utc)


def parse_uk_date(value: object) -> date | None:
    """Parse dd/mm/yyyy (Reed)."""
    if not value or not isinstance(value, str):
        return None
    try:
        return datetime.strptime(value.strip(), "%d/%m/%Y").date()
    except ValueError:
        return None


def parse_rfc822(value: object) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    try:
        return to_utc(parsedate_to_datetime(value.strip()))
    except (TypeError, ValueError):
        return None


def format_salary(minimum: object, maximum: object, currency: str | None = "GBP", period: str | None = None) -> str | None:
    """Format a stated salary range. Returns None when nothing usable is stated."""

    def num(v: object) -> float | None:
        try:
            f = float(v)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return None
        return f if f > 0 else None

    lo, hi = num(minimum), num(maximum)
    if lo is None and hi is None:
        return None
    symbol = {"GBP": "£", "USD": "$", "EUR": "€"}.get((currency or "").upper(), f"{currency} " if currency else "")

    def fmt(v: float) -> str:
        return f"{symbol}{v:,.0f}"

    if lo is not None and hi is not None and hi != lo:
        text = f"{fmt(lo)}–{fmt(hi)}"
    else:
        text = fmt(lo if lo is not None else hi)  # type: ignore[arg-type]
    if period:
        text += f" per {period}"
    return text
