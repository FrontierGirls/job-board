"""Structured details read from an advert's own words (no paid AI dependency).

Everything here only reports what the advert states. When the text does not say, the result is
None / "unknown" / an empty list: nothing is guessed, and the admin sees the advert before Fellows do.

- experience_years: "3+ years", "2-4 years' experience", "at least two years of experience"
- qualifications:   mandatory degrees, certifications, clearances and licences (desirable ones are skipped)
- languages:        spoken languages the advert requires (programming languages are not languages here)
- working_hours / employment_basis: full or part time; permanent, fixed term, contract, temporary, freelance
- pay:              amount(s), currency and period, so a £600-a-day contract stays "£600 per day" rather than
                    an annualised salary
- remote_uk_statement: explicit "must be based in the UK" / "US residents only" sentences
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# ---------------------------------------------------------------------------
# Sentences and optional wording
# ---------------------------------------------------------------------------

_OPTIONAL = re.compile(
    r"\b(desirable|desired|nice[- ]to[- ]have|nice to haves|preferred|preferable|preferably|a plus|an advantage|"
    r"advantageous|bonus|beneficial|ideally|would be great|would be helpful|not essential|not required|"
    r"not necessary|no (?:degree|experience) (?:is )?(?:required|needed|necessary)|don'?t need|do not need|"
    r"isn'?t required|is not required|optional|willingness to (?:obtain|undergo)|or working towards|"
    r"we will support you to (?:obtain|gain)|we'?ll (?:support|help) you (?:to )?(?:get|gain|obtain))\b",
    re.I,
)


def sentences(text: str | None) -> list[str]:
    if not text:
        return []
    parts = re.split(r"(?<=[.!?])\s+|\n+|\s+[•·▪●]\s+", text)
    return [p.strip(" •-*\t") for p in parts if p and p.strip(" •-*\t")]


def _optional(sentence: str) -> bool:
    return bool(_OPTIONAL.search(sentence))


# ---------------------------------------------------------------------------
# Years of experience
# ---------------------------------------------------------------------------

_WORD_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20,
}
_NUM = r"(\d{1,2}|" + "|".join(_WORD_NUMBERS) + r")"
_EXPERIENCE_RE = re.compile(
    rf"(?:(minimum|min\.?|at least|over|more than|in excess of|upwards of|up to|a minimum of)\s+(?:of\s+)?)?"
    rf"\b{_NUM}\s*(?:\(\d{{1,2}}\)\s*)?(\+|plus)?\s*(?:(?:-|–|—|to)\s*{_NUM}\s*(\+)?\s*)?"
    rf"(?:full[- ]time\s+)?years?['’]?\s*(?:of\s+|in\s+|')?"
    rf"(?:[a-z/&,-]+\s+){{0,6}}?experience",
    re.I,
)
# "experience: 3 years", "experience of 2-3 years", "3 years in a similar role"
_EXPERIENCE_AFTER_RE = re.compile(
    rf"experience\s*(?:of|:|-|–)?\s*(?:(?:at least|minimum|min\.?|over)\s+)?{_NUM}\s*(\+|plus)?\s*"
    rf"(?:(?:-|–|to)\s*{_NUM}\s*)?years?",
    re.I,
)
_NOT_EXPERIENCE = re.compile(r"\b(years? old|years? ago|anniversary|founded|established|for over \d+ years we)\b", re.I)


def _num(v: str | None) -> int | None:
    if v is None:
        return None
    v = v.lower()
    return int(v) if v.isdigit() else _WORD_NUMBERS.get(v)


@dataclass
class Experience:
    min_years: int | None
    max_years: int | None

    @property
    def label(self) -> str | None:
        if self.min_years is None and self.max_years is None:
            return None
        if self.min_years is not None and self.max_years is not None and self.max_years > self.min_years:
            return f"{self.min_years}–{self.max_years} years"
        if self.min_years is not None:
            return f"{self.min_years}+ years"
        return f"Up to {self.max_years} years"


def experience_years(text: str | None) -> Experience:
    """The required years of experience the advert states (mandatory sentences only)."""
    found: list[tuple[int | None, int | None]] = []
    for s in sentences(text):
        if _NOT_EXPERIENCE.search(s) or _optional(s):
            continue
        for m in _EXPERIENCE_RE.finditer(s):
            qualifier, lo, _plus, hi = (m.group(1) or "").lower(), _num(m.group(2)), m.group(3), _num(m.group(4))
            if lo is None or not 0 < lo < 30:
                continue
            if qualifier == "up to":
                found.append((None, lo))
            elif hi is not None and lo < hi < 30:
                found.append((lo, hi))
            else:
                found.append((lo, None))
        for m in _EXPERIENCE_AFTER_RE.finditer(s):
            lo, hi = _num(m.group(1)), _num(m.group(3))
            if lo is not None and 0 < lo < 30:
                found.append((lo, hi if hi is not None and lo < hi < 30 else None))
    if not found:
        return Experience(None, None)
    # The smallest stated minimum is what a candidate needs; its own range end goes with it.
    mins = [f for f in found if f[0] is not None]
    if mins:
        lo, hi = min(mins, key=lambda f: (f[0], -(f[1] or 0)))
        return Experience(lo, hi)
    return Experience(None, min(f[1] for f in found if f[1] is not None))


# ---------------------------------------------------------------------------
# Mandatory qualifications
# ---------------------------------------------------------------------------

_QUALIFICATIONS: list[tuple[str, re.Pattern[str]]] = [
    ("PhD", re.compile(r"\b(phd|ph\.d|doctorate|doctoral degree)\b", re.I)),
    ("Master's degree", re.compile(r"\b(master'?s|masters|msc|m\.sc|mba|ma degree|postgraduate degree)\b", re.I)),
    ("2:1 degree", re.compile(r"\b2[:.]1\b|\bupper second\b", re.I)),
    ("Bachelor's degree", re.compile(
        r"\b(bachelor'?s|bachelors|undergraduate degree|bsc|b\.sc|ba \(hons\)|bsc \(hons\)|"
        r"(?:a|an|relevant|university|university-level|honours|hons) degree|degree (?:in|level|qualified|educated)|"
        r"degree or equivalent)\b", re.I)),
    ("GCSEs (English and Maths)", re.compile(r"\bgcses?\b.*\b(english|maths|mathematics)\b", re.I)),
    ("A levels", re.compile(r"\bA[- ]?[Ll]evels?\b(?! of)")),
    ("PRINCE2", re.compile(r"\bprince ?2\b", re.I)),
    ("AgilePM", re.compile(r"\bagile ?pm\b", re.I)),
    ("APM qualification", re.compile(r"\bapm (?:pfq|pmq|qualification|certified)\b", re.I)),
    ("PMP", re.compile(r"\bpmp\b", re.I)),
    ("Scrum certification", re.compile(r"\b(csm|psm ?i{1,2}|certified scrum ?master|professional scrum)\b", re.I)),
    ("ITIL", re.compile(r"\bitil\b", re.I)),
    ("CBAP / BCS business analysis", re.compile(r"\b(cbap|ccba|bcs (?:international )?diploma in business analysis|"
                                                 r"bcs business analysis)\b", re.I)),
    ("Lean Six Sigma", re.compile(r"\b(lean )?six sigma\b", re.I)),
    ("Cloud certification", re.compile(r"\b(aws certified|azure (?:certified|certification|fundamentals|az-\d{3})|"
                                       r"google cloud certified|gcp certification|az-\d{3})\b", re.I)),
    ("Microsoft certification", re.compile(r"\b(microsoft certified|pl-\d{3}|dp-\d{3}|power platform certification)\b", re.I)),
    ("Salesforce certification", re.compile(r"\bsalesforce (?:certified|certification|administrator certification)\b", re.I)),
    ("TOGAF", re.compile(r"\btogaf\b", re.I)),
    ("ISTQB", re.compile(r"\bistqb\b", re.I)),
    ("Security certification", re.compile(r"\b(?:cissp|cism|ceh)\b|\bsecurity\+", re.I)),
    ("CIPD", re.compile(r"\bcipd\b", re.I)),
    ("Accountancy qualification", re.compile(r"\b(acca|cima|aca|chartered accountant)\b", re.I)),
    ("Data protection qualification", re.compile(r"\b(cipp/?e|bcs (?:practitioner )?certificate in data protection)\b", re.I)),
    ("Security clearance (SC)", re.compile(r"\b(sc clearance|security check clearance|sc cleared|"
                                           r"(?:hold|have|obtain|eligible for|achieve|pass)\s+(?:active\s+|current\s+)?sc\b)", re.I)),
    ("Security clearance (DV)", re.compile(r"\b(dv clearance|developed vetting|dv cleared)\b", re.I)),
    ("BPSS clearance", re.compile(r"\bbpss\b", re.I)),
    ("NPPV clearance", re.compile(r"\bnppv ?\d?\b", re.I)),
    ("Driving licence", re.compile(r"\b(full (?:uk )?driving licen[cs]e|valid (?:uk )?driving licen[cs]e|"
                                   r"driving licen[cs]e (?:is )?(?:required|essential))\b", re.I)),
    ("DBS check", re.compile(r"\b(enhanced dbs|dbs check|basic dbs)\b", re.I)),
]
_BACHELOR_NAMED = re.compile(r"\b(bachelor'?s|bachelors|undergraduate degree|bsc|b\.sc|ba \(hons\))\b", re.I)
_REQUIREMENT_CUE = re.compile(
    r"\b(required|requirement|essential|must|mandatory|minimum|need(?:s|ed)? to|you(?:'ll| will)? (?:have|hold|need)|"
    r"you have|hold(?:s|ing)? (?:a|an)|educated to|qualified|qualification|certified|certification|"
    r"clearance|obtain|eligible|degree|licen[cs]e|dbs|bpss|nppv)\b",
    re.I,
)


def qualifications(text: str | None) -> list[str]:
    """Mandatory qualifications named in requirement sentences, in a fixed order."""
    found: set[str] = set()
    for s in sentences(text):
        if _optional(s) or not _REQUIREMENT_CUE.search(s):
            continue
        for label, pattern in _QUALIFICATIONS:
            if pattern.search(s):
                found.add(label)
    # "Master's degree in ..." also matches the generic degree wording: keep Bachelor's only when it is named.
    if found & {"PhD", "Master's degree"} and not _BACHELOR_NAMED.search(text or ""):
        found.discard("Bachelor's degree")
    return [label for label, _ in _QUALIFICATIONS if label in found]


# ---------------------------------------------------------------------------
# Language requirements
# ---------------------------------------------------------------------------

LANGUAGES = [
    "English", "Welsh", "Scottish Gaelic", "Irish", "French", "German", "Spanish", "Italian", "Portuguese",
    "Dutch", "Flemish", "Polish", "Czech", "Slovak", "Hungarian", "Romanian", "Bulgarian", "Greek", "Turkish",
    "Arabic", "Hebrew", "Farsi", "Persian", "Urdu", "Hindi", "Punjabi", "Bengali", "Gujarati", "Tamil",
    "Mandarin", "Cantonese", "Chinese", "Japanese", "Korean", "Vietnamese", "Thai", "Indonesian", "Malay",
    "Russian", "Ukrainian", "Swedish", "Norwegian", "Danish", "Finnish", "Icelandic", "Swahili", "Yoruba",
    "Igbo", "Hausa", "Somali", "Amharic", "Tagalog", "British Sign Language",
]
_LANG_RE = re.compile(r"\b(" + "|".join(re.escape(lang) for lang in LANGUAGES) + r"|BSL)\b")
_FLUENCY = re.compile(
    r"\b(fluen(?:t|cy)|native|mother tongue|bilingual|proficien(?:t|cy)|business[- ]level|professional[- ]level|"
    r"working (?:knowledge|proficiency)|conversational|written and (?:spoken|verbal)|spoken and written|"
    r"(?:speak|speaks|speaking|speaker)s?|read(?:ing)?,? writ(?:e|ing)|c1|c2|b2)\b",
    re.I,
)
_LANG_CONTEXT_NOT_SPOKEN = re.compile(r"\b(english (?:law|literature|degree|language degree|premier)|"
                                      r"(?:french|german|italian|spanish) (?:fries|cuisine|market|subsidiary|office|team|clients?))\b",
                                      re.I)


def languages(text: str | None) -> list[str]:
    """Spoken languages the advert requires, e.g. ["Welsh"] for "Fluent Welsh speaker essential".

    English is only reported when the advert sets a level for it ("fluent English"), since every
    UK role is in English.
    """
    found: list[str] = []
    for s in sentences(text):
        if _optional(s) or not _FLUENCY.search(s) or _LANG_CONTEXT_NOT_SPOKEN.search(s):
            continue
        for m in _LANG_RE.finditer(s):
            lang = "British Sign Language" if m.group(1) == "BSL" else m.group(1)
            if lang not in found:
                found.append(lang)
    # "English and Welsh" law-type phrases aside, put English last: the other languages are the news.
    return sorted(found, key=lambda lang: (lang == "English", found.index(lang)))


# ---------------------------------------------------------------------------
# Employment type: hours and basis
# ---------------------------------------------------------------------------


def working_hours(employment_type: str | None, title: str | None, text: str | None) -> str:
    head = " ".join(filter(None, [employment_type, title])).lower()
    body = (text or "")[:4000].lower()
    if re.search(r"\bpart[-_ ]?time\b", head):
        return "part_time"
    if re.search(r"\bfull[-_ ]?time\b", head):
        return "full_time"
    hours = re.search(r"\b(\d{1,2}(?:\.\d)?) hours (?:a|per) week\b", body)
    if hours:
        return "full_time" if float(hours.group(1)) >= 35 else "part_time"
    part = re.search(r"\bpart[- ]time\b|\b0\.[1-9]\s*fte\b|\b[1-4] days (?:a|per) week\b", body)
    full = re.search(r"\bfull[- ]time\b|\b1\.0 fte\b", body)
    if full and not part:
        return "full_time"
    if part and not full:
        return "part_time"
    return "unknown"


def employment_basis(employment_type: str | None, title: str | None, text: str | None) -> str:
    """permanent | fixed_term | contract | temporary | freelance | unknown (as the advert states it)."""
    head = " ".join(filter(None, [employment_type, title])).lower()
    body = (text or "")[:5000].lower()
    for where in (head, body):
        if re.search(r"\bfreelance(?:r)?\b", where):
            return "freelance"
        if re.search(r"\b(fixed[- ]term|ftc|\d{1,2}[- ]month (?:fixed|contract|secondment|ftc)|maternity cover|"
                     r"secondment)\b", where):
            return "fixed_term"
        if re.search(r"\b(day rate|daily rate|outside ir35|inside ir35|ir35|contractor|contract role|"
                     r"contract position|initial \d{1,2}[- ]months?|\d{1,2}[- ]months? contract|contract)\b", where) \
                and not re.search(r"\b(permanent|perm)\b", where):
            return "contract"
        if re.search(r"\b(temporary|temp)\b", where):
            return "temporary"
        if re.search(r"\b(permanent|perm|full[- ]time,? permanent)\b", where):
            return "permanent"
    return "unknown"


# ---------------------------------------------------------------------------
# Pay: salary versus day and hourly rates
# ---------------------------------------------------------------------------

_SYMBOL = {"£": "GBP", "$": "USD", "€": "EUR"}
_CCY_SYMBOL = {"GBP": "£", "USD": "$", "EUR": "€"}
_AMOUNT = r"([£$€])\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s?(k|K)?"
_PERIOD = (r"(?:\s*(?:\+\s*)?(?:\(?\s*(?:inside|outside) ir35\s*\)?\s*)?"
           r"(?:per|a|an|/|p\.?|each)\s*(day|d|hour|hr|h|annum|a|year|yr|month|mth|week|wk)\b\.?"
           r"|\s*(daily|hourly|annually|monthly|weekly)\b|\s*(pd|ph|pa|pcm|p\.a\.|p/d|p/h|pw)\b)?")
_PAY_RE = re.compile(_AMOUNT + r"(?:\s*(?:-|–|—|to)\s*(?:[£$€]\s?)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s?(k|K)?)?"
                     + _PERIOD, re.I)
_PERIOD_WORDS = {
    "day": "day", "d": "day", "daily": "day", "pd": "day", "p/d": "day",
    "hour": "hour", "hr": "hour", "h": "hour", "hourly": "hour", "ph": "hour", "p/h": "hour",
    "annum": "year", "a": "year", "year": "year", "yr": "year", "annually": "year", "pa": "year", "p.a.": "year",
    "month": "month", "mth": "month", "monthly": "month", "pcm": "month",
    "week": "week", "wk": "week", "weekly": "week", "pw": "week",
}
_DAY_RATE_CUE = re.compile(r"\b(day rate|daily rate|per day|a day|p/d|outside ir35|inside ir35)\b", re.I)
_HOURLY_CUE = re.compile(r"\b(hourly rate|per hour|an hour|p/h)\b", re.I)


@dataclass
class Pay:
    minimum: float | None
    maximum: float | None
    currency: str | None
    period: str                 # year | month | week | day | hour | unknown
    period_stated: bool         # False when the period was read from the size of the amount

    @property
    def label(self) -> str | None:
        if self.minimum is None and self.maximum is None:
            return None
        sym = _CCY_SYMBOL.get(self.currency or "", f"{self.currency} " if self.currency else "")

        def fmt(v: float) -> str:
            return f"{sym}{v:,.2f}".replace(".00", "") if v % 1 else f"{sym}{v:,.0f}"

        if self.minimum is not None and self.maximum is not None and self.maximum != self.minimum:
            text = f"{fmt(self.minimum)}–{fmt(self.maximum)}"
        else:
            text = fmt(self.minimum if self.minimum is not None else self.maximum)  # type: ignore[arg-type]
        return text if self.period == "unknown" else f"{text} per {self.period}"


def _amount(v: str, k: str | None) -> float:
    n = float(v.replace(",", ""))
    return n * 1000 if k else n


def _plausible(period: str, lo: float) -> bool:
    return {"hour": 5 <= lo <= 500, "day": 50 <= lo <= 5000, "week": 100 <= lo <= 20000,
            "month": 500 <= lo <= 60000, "year": 8000 <= lo <= 1_000_000}.get(period, True)


def pay_from_text(text: str | None) -> Pay | None:
    """The first pay figure in the text that states its period (or is plainly a salary, e.g. £35k)."""
    if not text:
        return None
    best: Pay | None = None
    for m in _PAY_RE.finditer(text[:6000]):
        sym, a, ak, b, bk = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5)
        word = (m.group(6) or m.group(7) or m.group(8) or "").lower()
        period = _PERIOD_WORDS.get(word, "unknown")
        lo = _amount(a, ak or bk if b else ak)
        hi = _amount(b, bk) if b else None
        if hi is not None and hi < lo:
            hi = None
        if period == "unknown" and (ak or bk or lo >= 8000):
            period = "year"   # "£35k" / "£35,000": a salary
            stated = False
        else:
            stated = period != "unknown"
        if period == "unknown" or not _plausible(period, lo):
            continue
        pay = Pay(lo, hi, _SYMBOL[sym], period, stated)
        if stated:
            return pay
        best = best or pay
    return best


_NUMBERS_RE = re.compile(r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s?(k|K)?")


def parse_stated_salary(salary: str | None) -> tuple[float | None, float | None, str | None, str]:
    """Numbers, currency and stated period from a connector's salary text ("£600–£650", "$90,000 per year")."""
    if not salary:
        return None, None, None, "unknown"
    nums = [_amount(v, k) for v, k in _NUMBERS_RE.findall(salary)]
    currency = next((c for s, c in _SYMBOL.items() if s in salary), None)
    for code in ("GBP", "USD", "EUR"):
        if code in salary.upper():
            currency = code
    period = "unknown"
    m = re.search(r"\b(?:per|a|/)\s*(day|hour|annum|year|month|week)\b|\b(daily|hourly|annually|monthly|weekly)\b",
                  salary, re.I)
    if m:
        period = _PERIOD_WORDS[(m.group(1) or m.group(2)).lower()]
    lo = nums[0] if nums else None
    hi = nums[1] if len(nums) > 1 and nums[1] > nums[0] else None
    return lo, hi, currency, period


def resolve_pay(stated_salary: str | None, title: str | None, description: str | None,
                basis: str) -> tuple[Pay | None, list[str]]:
    """Pay for the listing and any review flags.

    The advert's own words win over a feed's number: job feeds often turn a day rate into an
    annual figure (e.g. £600 a day shown as £156,000), and that must not reach Fellows.
    """
    flags: list[str] = []
    text_pay = pay_from_text(f"{title or ''}\n{description or ''}")
    lo, hi, ccy, period = parse_stated_salary(stated_salary)

    if text_pay and text_pay.period_stated and text_pay.period in ("day", "hour", "week", "month"):
        return text_pay, flags
    if lo is not None:
        if period == "unknown":
            cue_text = f"{title or ''} {description or ''}"
            if _DAY_RATE_CUE.search(cue_text) and _plausible("day", lo):
                period = "day"
            elif _HOURLY_CUE.search(cue_text) and _plausible("hour", lo):
                period = "hour"
            elif lo >= 8000:
                period = "year"
            elif basis in ("contract", "freelance") and _plausible("day", lo):
                period = "day"
                flags.append("pay_period_inferred")
            elif _plausible("hour", lo) and lo <= 150:
                period = "hour"
                flags.append("pay_period_inferred")
            else:
                flags.append("pay_period_unclear")
        # A feed's annual figure next to an advert that states a day rate: the advert wins (handled above);
        # an implausible annual figure for a contract is dropped rather than shown.
        if period == "year" and basis in ("contract", "freelance") and _DAY_RATE_CUE.search(description or ""):
            flags.append("pay_period_unclear")
            return None, flags
        return Pay(lo, hi, ccy or (text_pay.currency if text_pay else "GBP"), period, True), flags
    if text_pay:
        return text_pay, flags
    return None, flags


# ---------------------------------------------------------------------------
# Remote roles: explicit statements about where applicants must live
# ---------------------------------------------------------------------------

_UK_PLACE = r"(?:the\s+)?(?:uk|u\.k\.|united kingdom|great britain|britain|england|scotland|wales)"
_UK_YES = re.compile(
    rf"\b(?:must|need to|needs to|should|will need to|required to)\s+(?:be\s+)?(?:currently\s+)?"
    rf"(?:based|located|living|resident|reside|live)\s+(?:in|within)\s+{_UK_PLACE}\b"
    rf"|\b(?:remote|work from home|home[- ]based|fully remote)\s*(?:\(|-|–|,|\s)\s*{_UK_PLACE}\b"
    rf"|\b(?:remote|home[- ]based|work from home)\s+(?:anywhere\s+)?(?:in|within|across)\s+{_UK_PLACE}\b"
    rf"|\b{_UK_PLACE}[- ](?:based|remote|wide)\s+(?:remote|role|position|candidates|applicants)\b"
    rf"|\bopen to (?:candidates|applicants|people)\s+(?:based\s+|located\s+|living\s+)?(?:anywhere\s+)?in\s+{_UK_PLACE}\b"
    rf"|\b{_UK_PLACE}\s+(?:residents|applicants|candidates)\s+only\b"
    rf"|\b(?:based|located|living|resident|reside|live)\s+(?:in|within)\s+[^.;]{{0,40}}?\b(?:or|and)\s+{_UK_PLACE}\b",
    re.I,
)
_NON_UK_PLACE = (r"(?:the\s+)?(?:us|u\.s\.|usa|united states|america|canada|australia|new zealand|india|"
                 r"germany|france|spain|portugal|netherlands|ireland|poland|brazil|mexico|singapore|"
                 r"philippines|south africa|nigeria|kenya|latam|latin america|apac)")
_UK_NO = re.compile(
    rf"\b(?:must|need to|needs to|required to)\s+(?:be\s+)?(?:currently\s+)?(?:based|located|living|resident|reside|live)"
    rf"\s+(?:in|within)\s+{_NON_UK_PLACE}\b(?!\s+or\b)"
    rf"|\b{_NON_UK_PLACE}[- ]?(?:residents|applicants|candidates|citizens)\s+only\b"
    rf"|\bonly (?:open to|accepting|hiring) (?:candidates|applicants|people)\s+(?:based\s+|located\s+)?in\s+{_NON_UK_PLACE}\b"
    rf"(?!\s+(?:or|and)\b)",
    re.I,
)


def remote_uk_statement(text: str | None) -> str:
    """'yes' | 'no' | 'unknown' from explicit sentences in a remote advert's text."""
    if not text:
        return "unknown"
    t = text[:8000]
    yes, no = bool(_UK_YES.search(t)), bool(_UK_NO.search(t))
    if yes and not no:
        return "yes"
    if no and not yes:
        return "no"
    return "unknown"
