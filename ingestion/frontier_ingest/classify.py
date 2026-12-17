"""Rule-based classification of listings (no paid AI dependency).

Every function returns "unknown" rather than guessing when the source does
not make something clear. Unknowns become review flags for the admin.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date, timedelta

from .extract import experience_years, remote_uk_statement
from .models import RawJob, RoleFamily

# ---------------------------------------------------------------------------
# Text normalisation
# ---------------------------------------------------------------------------


_FOLD = str.maketrans({"ł": "l", "ø": "o", "æ": "ae", "ß": "ss", "đ": "d", "ı": "i", "œ": "oe"})


def norm(text: str | None) -> str:
    """Lower-case, alphanumerics separated by single spaces, padded with spaces."""
    if not text:
        return " "
    t = text.lower().translate(_FOLD).replace("&", " and ").replace("co-ordinator", "coordinator")
    # Accented letters become their plain form (München → munchen), so places match either spelling.
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    t = re.sub(r"[^a-z0-9+]+", " ", t)
    return f" {t.strip()} "


def has_phrase(haystack_norm: str, phrase: str) -> bool:
    return norm(phrase) in haystack_norm


def any_phrase(haystack_norm: str, phrases) -> bool:  # noqa: ANN001
    return any(has_phrase(haystack_norm, p) for p in phrases)


# ---------------------------------------------------------------------------
# Geography
# ---------------------------------------------------------------------------

LONDON_PLACES = [
    "london", "greater london", "city of london", "canary wharf", "westminster", "camden", "islington", "hackney",
    "southwark", "lambeth", "wandsworth", "hammersmith", "fulham", "kensington", "chelsea", "tower hamlets",
    "greenwich", "lewisham", "bromley", "barnet", "brent", "ealing", "harrow", "hillingdon", "uxbridge",
    "hounslow", "richmond upon thames", "kingston upon thames", "merton", "wimbledon", "sutton", "croydon",
    "enfield", "haringey", "newham", "stratford", "redbridge", "ilford", "barking", "dagenham", "havering",
    "romford", "bexley", "waltham forest", "shoreditch", "holborn", "paddington", "king s cross", "kings cross",
    "farringdon", "aldgate", "moorgate", "southbank", "south bank", "battersea", "white city", "heathrow",
]

NORTH_WEST_PLACES = [
    "north west", "north west england", "northwest england", "greater manchester", "manchester", "salford",
    "media city", "mediacity", "stockport", "trafford", "altrincham", "oldham", "rochdale", "bolton", "wigan",
    "tameside", "ashton under lyne", "liverpool", "merseyside", "wirral", "birkenhead", "st helens", "knowsley",
    "sefton", "southport", "bootle", "warrington", "widnes", "runcorn", "halton", "cheshire", "chester", "crewe",
    "macclesfield", "ellesmere port", "northwich", "wilmslow", "knutsford", "lancashire", "preston", "blackpool",
    "blackburn", "burnley", "lancaster", "chorley", "leyland", "morecambe", "accrington", "skelmersdale",
    "ormskirk", "fleetwood", "lytham", "darwen", "clitheroe", "cumbria", "carlisle", "kendal",
    "barrow in furness", "workington", "whitehaven", "penrith", "ulverston", "daresbury", "sale manchester",
    "bury", "wallasey", "saint helens", "trafford park", "old trafford", "eccles", "prestwich", "radcliffe",
    "stretford", "urmston", "wythenshawe", "cheadle hulme", "stalybridge", "newton le willows", "winsford",
    "nantwich", "sandbach", "congleton", "middlewich", "poynton", "heswall", "bebington", "kirkby", "huyton",
    "prescot", "formby", "maghull", "ellesmere port", "garstang", "keswick", "windermere", "cockermouth",
]

# Places that contain a North West name but are elsewhere.
NOT_NORTH_WEST = ["bury st edmunds", "chester le street", "newcastle under lyme", "west chester", "chester county",
                  "manchester nh", "manchester new hampshire", "manchester ct", "manchester connecticut",
                  "manchester united states", "manchester usa", "preston uk victoria"]

UK_TERMS = [
    "uk", "u k", "united kingdom", "great britain", "britain", "gb", "england", "scotland", "wales",
    "northern ireland", "birmingham", "leeds", "bristol", "edinburgh", "glasgow", "cardiff", "belfast",
    "sheffield", "newcastle", "newcastle upon tyne", "nottingham", "leicester", "cambridge", "oxford", "reading",
    "brighton", "southampton", "milton keynes", "coventry", "york", "bath", "exeter", "norwich", "plymouth",
    "aberdeen", "dundee", "swansea", "derby", "hull", "sunderland", "middlesbrough", "bradford", "wakefield",
    "huddersfield", "luton", "watford", "guildford", "slough", "basingstoke", "swindon", "gloucester",
    "cheltenham", "ipswich", "peterborough", "portsmouth", "bournemouth", "stoke on trent", "wolverhampton",
    "telford", "harrogate", "durham", "lincoln", "chelmsford", "maidstone", "canterbury", "crawley",
    # counties
    "surrey", "kent", "essex", "sussex", "east sussex", "west sussex", "hampshire", "berkshire",
    "buckinghamshire", "hertfordshire", "bedfordshire", "oxfordshire", "cambridgeshire", "suffolk", "norfolk",
    "wiltshire", "dorset", "devon", "cornwall", "somerset", "gloucestershire", "warwickshire", "west midlands",
    "east midlands", "midlands", "staffordshire", "shropshire", "worcestershire", "herefordshire",
    "leicestershire", "nottinghamshire", "derbyshire", "lincolnshire", "northamptonshire", "yorkshire",
    "north yorkshire", "west yorkshire", "south yorkshire", "east yorkshire", "county durham", "northumberland",
    "tyne and wear", "north east england", "south east england", "south west england", "east of england",
]

# Non-UK places whose names contain a UK place name. Removed before UK matching.
NON_UK_OVERRIDES = [
    "new york", "new south wales", "new england", "nova scotia", "new hampshire", "new jersey", "new mexico",
    "london ontario", "london on", "birmingham al", "birmingham alabama", "cambridge ma", "cambridge massachusetts",
    "richmond va", "richmond virginia", "manchester nh", "manchester new hampshire", "manchester ct",
    "manchester connecticut", "durham nc", "durham north carolina", "york pa", "plymouth ma", "bath maine",
]

GLOBAL_TERMS = ["worldwide", "anywhere", "anywhere in the world", "global", "globally", "remote worldwide",
                "work from anywhere", "all countries", "any location", "international"]

# Regions that may or may not include UK-based applicants: always reviewed by a person.
AMBIGUOUS_TERMS = ["europe", "european", "emea", "eu", "european union", "eea", "cet", "cest", "gmt", "bst",
                   "utc", "wet", "timezone", "time zone", "uk timezone", "european timezone"]

NON_UK_TERMS = [
    "usa", "us", "u s", "united states", "america", "americas", "north america", "latam", "latin america",
    "south america", "canada", "mexico", "brazil", "argentina", "colombia", "chile", "peru", "apac", "asia",
    "asia pacific", "india", "pakistan", "bangladesh", "philippines", "indonesia", "malaysia", "singapore",
    "japan", "china", "hong kong", "korea", "vietnam", "thailand", "australia", "new zealand", "africa",
    "nigeria", "kenya", "ghana", "south africa", "egypt", "morocco", "germany", "deutschland", "berlin",
    "munich", "hamburg", "frankfurt", "cologne", "france", "paris", "spain", "madrid", "barcelona", "italy",
    "milan", "rome", "netherlands", "amsterdam", "rotterdam", "poland", "warsaw", "krakow", "portugal", "lisbon",
    "ireland", "dublin", "sweden", "stockholm", "norway", "oslo", "denmark", "copenhagen", "finland", "helsinki",
    "switzerland", "zurich", "geneva", "austria", "vienna", "belgium", "brussels", "czech", "czechia", "prague",
    "romania", "bucharest", "ukraine", "hungary", "budapest", "greece", "athens", "israel", "tel aviv", "turkey",
    "istanbul", "uae", "dubai", "abu dhabi", "saudi", "qatar", "new york", "san francisco", "california",
    "texas", "seattle", "boston", "chicago", "austin", "los angeles", "toronto", "vancouver", "montreal",
    "sydney", "melbourne", "bangalore", "bengaluru", "hyderabad", "mumbai", "pune", "delhi", "lagos", "nairobi",
    "cape town", "johannesburg", "estonia", "latvia", "lithuania", "luxembourg", "croatia", "serbia", "bulgaria",
    "slovakia", "slovenia", "cyprus", "malta", "iceland", "us only", "usa only", "canada only", "us based",
    # Country names as written locally
    "nederland", "the netherlands", "espana", "españa", "italia", "polska", "osterreich",
    "österreich", "schweiz", "suisse", "svizzera", "belgique", "belgie", "belgië", "danmark", "sverige", "norge",
    "suomi", "eesti", "latvija", "lietuva", "magyarorszag", "cesko", "ceska republika", "hrvatska", "srbija",
    "ellada", "frankreich", "spanien", "italien", "niederlande", "deutschlandweit", "bundesweit", "dach",
    # More European cities
    "utrecht", "the hague", "den haag", "eindhoven", "leiden", "delft", "groningen", "haarlem", "nijmegen",
    "tilburg", "breda", "arnhem", "almere", "maastricht", "amersfoort", "zwolle", "noordwijk", "hilversum",
    "lyon", "marseille", "toulouse", "lille", "nice", "bordeaux", "nantes", "strasbourg", "montpellier",
    "rennes", "grenoble", "sophia antipolis", "stuttgart", "dusseldorf", "düsseldorf", "duesseldorf",
    "leipzig", "dresden", "hannover", "hanover", "nuremberg", "nurnberg", "nürnberg", "bremen", "essen",
    "dortmund", "bonn", "mannheim", "karlsruhe", "heidelberg", "wiesbaden", "mainz", "augsburg", "munster",
    "münster", "freiburg", "potsdam", "munchen", "münchen", "koln", "köln", "valencia", "seville", "sevilla",
    "malaga", "bilbao", "zaragoza", "porto", "braga", "turin", "torino", "naples", "napoli", "bologna",
    "florence", "firenze", "genoa", "antwerp", "antwerpen", "ghent", "gent", "leuven", "liege", "gothenburg",
    "goteborg", "malmo", "malmö", "uppsala", "aarhus", "odense", "bergen", "trondheim", "espoo", "tampere",
    "tallinn", "riga", "vilnius", "sofia", "zagreb", "ljubljana", "bratislava", "brno", "wroclaw", "gdansk",
    "poznan", "lodz", "katowice", "cluj", "cluj napoca", "timisoara", "iasi", "basel", "lausanne", "bern",
    "lugano", "graz", "salzburg", "linz", "innsbruck", "cork", "galway", "limerick", "luxembourg city",
    "valletta", "nicosia", "limassol", "thessaloniki", "belgrade", "novi sad", "kyiv", "kiev", "lviv",
    # Elsewhere (seen on employer boards)
    "sao paulo", "rio de janeiro", "buenos aires", "bogota", "mexico city", "montevideo", "santiago de chile",
    "manila", "jakarta", "kuala lumpur", "ho chi minh", "hanoi", "taipei", "seoul", "tokyo", "osaka", "shanghai",
    "beijing", "shenzhen", "chennai", "noida", "gurgaon", "gurugram", "kolkata", "ahmedabad", "karachi", "lahore",
    "dhaka", "cairo", "casablanca", "tunis", "accra", "kigali", "riyadh", "doha", "haifa", "ankara",
    "washington dc", "denver", "atlanta", "miami", "dallas", "houston", "philadelphia", "phoenix", "san diego",
    "san jose", "palo alto", "mountain view", "menlo park", "sunnyvale", "raleigh", "nashville", "salt lake city",
    "minneapolis", "detroit", "pittsburgh", "ottawa", "calgary", "edmonton", "brisbane", "perth wa", "auckland",
    "ksa", "nyc", "remote us", "remote usa", "remote canada", "remote france", "remote germany", "remote spain",
    "remote netherlands", "remote ireland", "remote poland", "remote portugal", "remote italy", "remote india",
]

UK_COUNTRY_CODES = {"GB", "UK"}


def _strip_northern_ireland(text_norm: str) -> str:
    # "Northern Ireland" is UK; plain "Ireland" is not.
    return text_norm.replace(" northern ireland ", " northernireland ")


def _strip_non_uk_overrides(text_norm: str) -> tuple[str, bool]:
    hit = False
    for phrase in NON_UK_OVERRIDES:
        p = norm(phrase)
        if p in text_norm:
            text_norm = text_norm.replace(p, " ")
            hit = True
    return text_norm, hit


def detect_region(text: str | None) -> str:
    """Region for an on-site/hybrid location string."""
    t = _strip_northern_ireland(norm(text))
    if t.strip() == "":
        return "unknown"
    t, non_uk_hit = _strip_non_uk_overrides(t)
    if any_phrase(t, LONDON_PLACES):
        return "london"
    if any_phrase(t, NORTH_WEST_PLACES) and not any_phrase(t, NOT_NORTH_WEST):
        return "north_west"
    if " northernireland " in t or any_phrase(t, UK_TERMS):
        return "uk_other"
    if non_uk_hit or any_phrase(t, NON_UK_TERMS):
        return "outside_uk"
    return "unknown"


def remote_uk_eligibility(parts: list[str]) -> str:
    """Can a UK-based person apply to this remote role? 'yes' | 'no' | 'unknown'.

    'yes' only when the source explicitly includes the UK (or worldwide).
    'no' only when every stated location clearly excludes the UK.
    Anything else (Europe, EMEA, time zones, blank) is 'unknown' -> human review.
    """
    cleaned = [p for p in (x.strip() for x in parts) if p and norm(p).strip() not in ("remote", "")]
    if not cleaned:
        return "unknown"

    verdicts: list[str] = []
    for part in cleaned:
        # One verdict per stated location. Within a location such as "New York, United States",
        # an unrecognised place name ("New York") does not make it ambiguous when the location
        # also names a non-UK country; a region term ("Europe", "EMEA") still does.
        pieces: list[str] = []
        for piece in re.split(r"[,;/|]| or | and ", part, flags=re.IGNORECASE):
            t, non_uk_hit = _strip_non_uk_overrides(_strip_northern_ireland(norm(piece)))
            if non_uk_hit and t.strip() in ("", "only", "remote"):
                pieces.append("non_uk")
                continue
            if t.strip() in ("", "remote", "hybrid", "only"):
                continue
            if " northernireland " in t or any_phrase(t, UK_TERMS) or any_phrase(t, LONDON_PLACES) \
                    or any_phrase(t, NORTH_WEST_PLACES):
                pieces.append("uk")
            elif any_phrase(t, GLOBAL_TERMS):
                pieces.append("global")
            elif any_phrase(t, AMBIGUOUS_TERMS):
                pieces.append("ambiguous")
            elif any_phrase(t, NON_UK_TERMS):
                pieces.append("non_uk")
            else:
                pieces.append("unrecognised")
        if not pieces:
            continue
        if "uk" in pieces or "global" in pieces:
            verdicts.append("uk" if "uk" in pieces else "global")
        elif "non_uk" in pieces and "ambiguous" not in pieces:
            verdicts.append("non_uk")
        else:
            verdicts.append("ambiguous")

    if not verdicts:
        return "unknown"
    if "uk" in verdicts or "global" in verdicts:
        return "yes"
    if all(v == "non_uk" for v in verdicts):
        return "no"
    return "unknown"


REMOTE_WORDS = ["fully remote", "100 remote", "remote first", "remote only", "work from home", "wfh",
                "home based", "home working", "remote working", "remote role", "remote position"]
HYBRID_WORDS = ["hybrid"]
ONSITE_WORDS = ["on site", "onsite", "office based", "in office", "in person"]


def detect_workplace(job: RawJob) -> str:
    hint = (job.workplace_hint or "").lower().replace("-", "").replace("_", "").replace(" ", "")
    if hint in ("remote",):
        return "remote"
    if hint in ("hybrid",):
        return "hybrid"
    if hint in ("onsite", "office", "inoffice", "inperson"):
        return "onsite"
    if job.remote is True:
        return "remote"
    head = norm(f"{job.title} {job.location or ''}")
    if any_phrase(head, HYBRID_WORDS):
        return "hybrid"
    if has_phrase(head, "remote") or any_phrase(head, REMOTE_WORDS):
        return "remote"
    desc = norm((job.description or "")[:3000])
    if any_phrase(desc, HYBRID_WORDS):
        return "hybrid"
    if any_phrase(desc, REMOTE_WORDS):
        return "remote"
    if any_phrase(head, ONSITE_WORDS) or any_phrase(desc, ONSITE_WORDS):
        return "onsite"
    return "unknown"


@dataclass
class Geography:
    region: str
    workplace_type: str
    uk_eligibility: str
    from_advert: bool = False   # UK eligibility read from the advert's own sentences: an admin checks it


_TITLE_PLACE_RE = re.compile(r"\(([^)]*)\)|[-–—|,]\s*([^-–—|,()]+)$")


def title_region(title: str | None) -> str:
    """Region named in a title's brackets or trailing segment, e.g. "Engineer (France)" or "Analyst - Berlin"."""
    found = "unknown"
    for m in _TITLE_PLACE_RE.finditer(title or ""):
        region = detect_region(m.group(1) or m.group(2))
        if region in ("london", "north_west", "uk_other"):
            return region
        if region == "outside_uk":
            found = region
    return found


def classify_geography(job: RawJob) -> Geography:
    geo = _classify_geography(job)
    if geo.region != "unknown":
        return geo
    # Location unclear: a place named in the title, or the source's own scope, can still settle it.
    from_title = title_region(job.title)
    if from_title == "outside_uk" or (from_title == "unknown" and job.non_uk_unless_stated):
        return Geography("outside_uk", geo.workplace_type, "no", geo.from_advert)
    return geo


def _classify_geography(job: RawJob) -> Geography:
    workplace = detect_workplace(job)
    codes = {c.upper() for c in job.country_codes if c}
    location_region = detect_region(" ".join(filter(None, [job.location] + job.eligible_locations)))

    if workplace == "remote":
        parts = list(job.eligible_locations) or ([job.location] if job.location else [])
        eligibility = remote_uk_eligibility(parts)
        if codes and codes <= UK_COUNTRY_CODES:
            eligibility = "yes"
        from_advert = False
        if eligibility == "unknown":
            # The listing's location fields do not settle it; an explicit sentence in the advert can
            # ("You must be based in the UK", "US residents only").
            stated = remote_uk_statement(job.description)
            if stated != "unknown":
                eligibility, from_advert = stated, True
        if eligibility == "yes":
            region = location_region if location_region in ("london", "north_west") else "uk_remote"
        elif eligibility == "no":
            region = "outside_uk"
        else:
            region = "unknown"
        return Geography(region, workplace, eligibility, from_advert)

    region = location_region
    if region == "unknown" and codes:
        region = "uk_other" if codes <= UK_COUNTRY_CODES else "outside_uk"
    if region == "uk_other" and codes and not (codes & UK_COUNTRY_CODES):
        region = "outside_uk"
    if region in ("london", "north_west", "uk_other"):
        eligibility = "yes"
    elif region == "outside_uk":
        eligibility = "no"
    else:
        eligibility = "unknown"
    return Geography(region, workplace, eligibility)


# ---------------------------------------------------------------------------
# Role family, seniority, opportunity type
# ---------------------------------------------------------------------------

SENIOR_WORDS = ["senior", "sr", "snr", "lead", "principal", "head of", "head", "director", "vp", "vice president",
                "chief", "staff", "distinguished", "managing consultant", "senior manager",
                "associate director"]
ENTRY_WORDS = ["intern", "internship", "graduate", "grad", "apprentice", "apprenticeship", "trainee",
               "entry level", "placement", "year in industry", "school leaver", "early careers", "fellow",
               "fellowship"]
JUNIOR_WORDS = ["junior", "jr", "associate", "assistant", "graduate"]


@dataclass
class FamilyMatch:
    family: str
    term: str
    exact_title: bool


def match_role_family(title: str, families: list[RoleFamily]) -> FamilyMatch | None:
    """Pick the family whose matching phrase is longest (most specific)."""
    t = norm(title)
    stripped = norm(re.sub(r"\b(junior|jr|graduate|trainee|associate|entry[- ]level)\b", " ", title, flags=re.I))
    best: tuple[int, int, FamilyMatch] | None = None
    for fam in sorted(families, key=lambda f: f.sort_order):
        exact = any(norm(jt) == t or norm(jt) == stripped for jt in fam.job_titles)
        terms = [jt.lower() for jt in fam.job_titles] + [m.lower() for m in fam.match_terms]
        for term in terms:
            if has_phrase(t, term):
                score = (len(norm(term)), 1 if exact else 0)
                if best is None or score > (best[0], best[1]):
                    best = (score[0], score[1], FamilyMatch(fam.name, term, exact))
    return best[2] if best else None


def required_years(description: str | None) -> int | None:
    """Minimum years of experience the advert requires (desirable sentences are ignored)."""
    return experience_years(description).min_years


def classify_seniority(job: RawJob) -> str:
    t = norm(job.title)
    if any_phrase(t, SENIOR_WORDS) and not has_phrase(t, "junior"):
        return "senior"
    hint = norm(job.seniority_hint)
    if any_phrase(hint, ["senior", "director", "executive", "principal", "lead"]) and not any_phrase(hint, ["mid senior"]):
        return "senior"
    if any_phrase(t, ENTRY_WORDS) or any_phrase(hint, ["entry", "internship", "intern", "graduate", "student"]):
        return "entry"
    if any_phrase(t, JUNIOR_WORDS) or any_phrase(hint, ["associate", "junior"]):
        return "junior"
    years = required_years(job.description)
    if years is not None:
        if years >= 6:
            return "senior"
        if years >= 3:
            return "mid"
        return "junior"
    if any_phrase(hint, ["mid", "mid senior", "intermediate", "experienced"]) \
            or any_phrase(t, ["mid level", "mid", "intermediate", "experienced"]):
        return "mid"
    return "unknown"


def classify_opportunity_type(job: RawJob) -> str:
    t = norm(job.title)
    et = norm(" ".join(filter(None, [job.employment_type] + list(job.tags))))
    if any_phrase(t, ["placement", "year in industry", "industrial placement", "sandwich year"]) \
            or any_phrase(et, ["placement"]):
        return "placement"
    if any_phrase(t, ["intern", "internship", "summer intern"]) or any_phrase(et, ["intern", "internship"]):
        return "internship"
    if any_phrase(t, ["apprentice", "apprenticeship"]) or any_phrase(et, ["apprenticeship"]):
        return "apprenticeship"
    if any_phrase(t, ["fellow", "fellowship"]):
        return "fellowship"
    if any_phrase(t, ["graduate", "grad scheme", "graduate scheme", "graduate programme"]):
        return "graduate"
    if any_phrase(t, ["freelance", "freelancer"]) or any_phrase(et, ["freelance"]):
        return "freelance"
    if any_phrase(t, ["contract", "contractor", "fixed term", "ftc", "temporary", "temp", "interim", "maternity cover"]) \
            or any_phrase(et, ["contract", "temporary", "fixed term", "temp"]):
        return "contract"
    return "job"


# ---------------------------------------------------------------------------
# Employer-stated eligibility
# ---------------------------------------------------------------------------

ELIGIBILITY_PATTERNS = [
    r"right to work", r"eligib\w* to work", r"work permit", r"visa", r"sponsor", r"security clearance",
    r"\bsc clearance", r"\bdv clearance", r"\bbpss\b", r"\bnppv", r"must (?:be|live) (?:based|located|resident)",
    r"resident in", r"years?'? (?:of )?(?:relevant |professional |proven |commercial )?experience",
    r"degree in", r"(?:bachelor|undergraduate|master)'?s? degree", r"\bcitizen", r"\bnationals?\b",
]
_ELIG_RE = re.compile("|".join(ELIGIBILITY_PATTERNS), re.IGNORECASE)

NO_SPONSOR_RE = re.compile(
    r"(unable|not able|cannot|can ?not|can't|won't|will not|do not|don't|does not|doesn't|are not able|is not able|no)\s+"
    r"(?:to\s+)?(?:currently\s+)?(?:offer|provide|support|consider)?\s*(?:visa\s+|work\s+permit\s+)?sponsor",
    re.IGNORECASE,
)
NO_SPONSOR_RE2 = re.compile(r"sponsorship\s+(?:is\s+)?(?:not\s+(?:available|offered|provided|possible)|unavailable)|without (?:the need for )?(?:visa )?sponsorship|no (?:visa )?sponsorship", re.IGNORECASE)
YES_SPONSOR_RE = re.compile(
    r"(?:visa\s+)?sponsorship\s+(?:is\s+|can be\s+|may be\s+|will be\s+)?(?:available|offered|provided|considered)"
    r"|we (?:can|will|are able to|do) (?:offer |provide )?(?:visa )?sponsor",
    re.IGNORECASE,
)


def extract_eligibility(description: str | None, max_sentences: int = 4) -> tuple[str | None, str]:
    """Return (employer-stated eligibility sentences, sponsorship)."""
    if not description:
        return None, "unknown"
    sentences = re.split(r"(?<=[.!?])\s+|\n+", description)
    picked: list[str] = []
    for s in sentences:
        s = s.strip(" •-\t")
        if 15 <= len(s) and _ELIG_RE.search(s):
            s = s if len(s) <= 300 else s[:297].rsplit(" ", 1)[0] + "…"
            if s not in picked:
                picked.append(s)
        if len(picked) >= max_sentences:
            break
    if NO_SPONSOR_RE.search(description) or NO_SPONSOR_RE2.search(description):
        sponsorship = "not_offered"
    elif YES_SPONSOR_RE.search(description):
        sponsorship = "offered"
    else:
        sponsorship = "unknown"
    return ("\n".join(picked) or None), sponsorship


# ---------------------------------------------------------------------------
# Closing date stated in the advert text
# ---------------------------------------------------------------------------

_MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
     "november", "december"], start=1)}
_MONTHS.update({m[:3]: i for m, i in list(_MONTHS.items())})
_MONTHS["sept"] = 9
_MON = r"(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\.?"
_DAY = r"(\d{1,2})(?:st|nd|rd|th)?"
_WEEKDAY = r"(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s+)?"
# Only explicit closing-date phrases: "meet tight deadlines" and similar never match.
_CLOSING = re.compile(
    r"\b(?:closing date(?: for applications)?|application deadline|applications? deadline|"
    r"deadline for (?:applications|applying)(?: to this (?:role|position|job))?|"
    r"applications? (?:will )?close(?:s)?(?: on| at)?|this (?:role|vacancy|advert|job) (?:will )?close(?:s)?(?: on)?|"
    r"vacancy closes(?: on)?|closes on|apply (?:by|before|no later than))"
    r"\s*(?:is|will be|date)?\s*[:\-–]?\s*(?:on\s+)?(?:(?:midnight|noon|\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\s*,?\s*(?:on\s+)?)?",
    re.I)
_DATE_FORMS = [
    re.compile(rf"^{_WEEKDAY}{_DAY}(?:\s+of)?\s+{_MON}(?:,?\s+(\d{{4}}))?\b", re.I),      # 4 January 2027
    re.compile(rf"^{_WEEKDAY}{_MON}\s+{_DAY}(?:,?\s+(\d{{4}}))?\b", re.I),                 # January 4, 2027
    re.compile(r"^(\d{1,2})[/.](\d{1,2})[/.](\d{4}|\d{2})\b"),                              # 04/01/2027 (UK)
    re.compile(r"^(\d{4})-(\d{2})-(\d{2})\b"),                                              # 2027-01-04
]


def _strip_markup(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"&nbsp;|&#160;", " ", text)
    return re.sub(r"\s+", " ", text)


def extract_deadline(description: str | None, reference: date) -> date | None:
    """A closing date the advert states explicitly ("Closing Date: Monday 4 January 2027"), or None.

    A date without a year takes the first such date on or after `reference` (normally the posting date) minus
    a week. Dates more than a year away, or long past, are ignored. Never guesses when no date is stated.
    """
    if not description:
        return None
    text = _strip_markup(description)
    for m in _CLOSING.finditer(text):
        after = text[m.end(): m.end() + 60]
        found = _parse_date_at(after, reference)
        if found is not None and reference - timedelta(days=60) <= found <= reference + timedelta(days=365):
            return found
    return None


def _parse_date_at(text: str, reference: date) -> date | None:
    for i, form in enumerate(_DATE_FORMS):
        m = form.match(text)
        if not m:
            continue
        try:
            if i == 0:
                day, month, year = int(m.group(1)), _MONTHS[m.group(2).lower()], m.group(3)
            elif i == 1:
                month, day, year = _MONTHS[m.group(1).lower()], int(m.group(2)), m.group(3)
            elif i == 2:
                day, month, y = int(m.group(1)), int(m.group(2)), m.group(3)
                year = str(2000 + int(y)) if len(y) == 2 else y
            else:
                return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            if year:
                return date(int(year), month, day)
            candidate = date(reference.year, month, day)
            if candidate < reference - timedelta(days=7):
                candidate = date(reference.year + 1, month, day)
            return candidate
        except (ValueError, KeyError):
            return None
    return None
