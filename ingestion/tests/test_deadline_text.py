"""Closing dates read from advert text: explicit phrases only, never guessed."""

from datetime import date

import pytest

from frontier_ingest.classify import extract_deadline

REF = date(2026, 12, 10)


@pytest.mark.parametrize("text,expected", [
    # Real wording from production adverts (16 Dec 2026).
    ("Location: The Rowe, London (Hybrid) Closing Date: Monday 4 January 2027 First-stage interviews: W/c 11 January",
     date(2027, 1, 4)),
    ('<h2><strong>The deadline for applying to this role is Sunday 20th December, 11pm UK time</strong></h2>',
     date(2026, 12, 20)),
    ("Applications close on 15/01/2027.", date(2027, 1, 15)),
    ("Please apply by January 8, 2027", date(2027, 1, 8)),
    ("Closing date: 2027-02-01", date(2027, 2, 1)),
    ("This vacancy closes on 3rd Jan", date(2027, 1, 3)),           # no year: next 3 January
    ("Application deadline: midnight on 22 December", date(2026, 12, 22)),
    ("Closing date: 5pm on Friday 18 December 2026", date(2026, 12, 18)),
])
def test_explicit_closing_dates(text, expected):
    assert extract_deadline(text, REF) == expected


@pytest.mark.parametrize("text", [
    "You thrive in a fast-paced environment with the ability to work to tight deadlines.",
    "A track record of managing your own workload to meet deadlines without close supervision.",
    "Start date: 4 January 2027",
    "Closing date: to be confirmed",
    "Closing date: 4 January 2031",          # more than a year away: ignored
    "Closing date: 31/02/2027",              # not a real date
    "",
    None,
])
def test_no_guessing(text):
    assert extract_deadline(text, REF) is None
