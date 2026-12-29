"""Reads GitHub for the scheduled reports. fetch() is the only code in this folder that uses the network:
it sends GET, only to https://api.github.com. Python standard library only, and it writes no files.
The token comes from CRAPS_REPORT_TOKEN and is never printed.
"""

import http.client
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://api.github.com/"
REPO = API + "repos/jasonlfchen/mobile-craps-roll-tracker-app/"
PAGE_LIMIT = 30
# Seconds to wait before each new try when GitHub can't be reached. Used up once per report, not per
# source, so being offline costs about 2 minutes in total.
waits = [5, 10, 15, 30, 60]
TIME = "%Y-%m-%dT%H:%M:%SZ"
# One link of a Link header (RFC 8288): <address>, then parameters such as rel="next".
PARAMETER = r"""\s*;\s*([^\s;,="]+)\s*(?:=\s*("(?:[^"\\]|\\.)*"|[^\s;,"]+))?"""
LINK = re.compile(rf"[\s,]*<([^>]*)>((?:{PARAMETER})*)\s*(?:,|$)")


class Unreadable(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect would send the token to whatever address the reply names, so it is an error instead."""

    def redirect_request(self, *args):
        return None


urllib.request.install_opener(urllib.request.build_opener(NoRedirect))


def now():
    return datetime.now(timezone.utc)


def clean(value):
    """Replace control and invisible characters in all text: the report is read in a terminal. Line
    breaks go too, so no title can start a line of its own."""
    if isinstance(value, str):
        return "".join(" " if unicodedata.category(c) in ("Cc", "Cf", "Cs", "Zl", "Zp") else c for c in value)
    if isinstance(value, list):
        return [clean(item) for item in value]
    if isinstance(value, dict):
        return {key: clean(item) for key, item in value.items()}
    return value


# For the pick functions of the reports: the value, or an error if it isn't what GitHub documents.
def of_type(kind):
    def check(value):
        if type(value) is not kind:
            raise TypeError
        return value

    return check


text, number, flag = of_type(str), of_type(int), of_type(bool)


def moment(value):
    datetime.strptime(value, TIME)
    return value


def optional(kind, value):
    return None if value is None else kind(value)


def next_page(url, header):
    """The address of the next page in a Link header, or None if this is the last page."""
    while header.strip(" \t,"):
        link = LINK.match(header)
        if not link:
            raise Unreadable("can't tell if there is a next page")
        for name, value in re.findall(PARAMETER, link.group(2)):
            if name.lower() == "rel":
                if "next" in value.strip('"').lower().split():
                    try:
                        return urllib.parse.urljoin(url, link.group(1))
                    except ValueError:
                        raise Unreadable("the address of the next page is malformed") from None
                break
        header = header[link.end() :]
    return None


def fetch(url, pick):
    """What pick() takes from the reply. Tries again if GitHub can't be reached."""
    if not url.startswith(API):
        raise Unreadable("refused an address outside api.github.com")
    # Checked here because Python's own error for a malformed header would print the token.
    token = os.environ.get("CRAPS_REPORT_TOKEN", "")
    if not re.fullmatch(r"[A-Za-z0-9_]+", token):
        raise Unreadable("CRAPS_REPORT_TOKEN is missing or isn't a token")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    request = urllib.request.Request(url, headers=headers, method="GET")
    while True:
        try:
            with urllib.request.urlopen(request, timeout=20) as reply:
                return pick(reply)
        except urllib.error.HTTPError as error:
            hint = ", this is off or the token can't see this repo" if error.code == 404 else ""
            problem = Unreadable(f"HTTP {error.code}{hint}")
            if error.code < 500:
                raise problem from None
        except (OSError, http.client.HTTPException) as error:
            problem = Unreadable(f"no connection ({type(getattr(error, 'reason', error)).__name__})")
        if not waits:
            raise problem
        time.sleep(waits.pop(0))


def get(url):
    """The JSON reply and its Link header."""
    try:
        return fetch(
            url, lambda reply: (clean(json.loads(reply.read())), ", ".join(reply.headers.get_all("Link") or []))
        )
    except ValueError:
        raise Unreadable("the reply isn't JSON") from None


class Report:
    """Prints a report. finish() ends it with "End of report" only if every source was read."""

    def __init__(self, title):
        self.now = now()
        self.complete = True
        print(f"{title}, {self.now.astimezone():%a %d %b %Y %H:%M}")

    def since(self, days):
        """That long ago, in the format of GitHub's own times, so the two compare as text."""
        return (self.now - timedelta(days=days)).strftime(TIME)

    def problem(self, text):
        self.complete = False
        print(f"NOT READ: {text}")

    def read(self, source, url, pick, key=None, first_page=False):
        """What pick() takes from each item of all pages, and whether that is everything. If it isn't, the
        report says so, and the caller must not conclude anything from what is missing."""
        items = []
        odd = 0
        name = source
        try:
            for _ in range(PAGE_LIMIT):
                data, link = get(url)
                if key:
                    data = data.get(key) if isinstance(data, dict) else None
                if not isinstance(data, list):
                    raise Unreadable("unexpected reply")
                for item in data:
                    try:
                        items.append(pick(item))
                    except (AttributeError, LookupError, TypeError, ValueError):
                        odd += 1
                name = f"the rest of {source}"
                url = None if first_page else next_page(url, link)
                if not url:
                    break
            else:
                raise Unreadable(f"there are more than {PAGE_LIMIT} pages")
        except Unreadable as error:
            self.problem(f"{name}: {error}")
            return items, False
        finally:
            if odd:
                self.problem(f"{source}: unexpected reply, {odd} left out")
        return items, not odd

    def finish(self):
        if not self.complete:
            sys.exit("Incomplete report: at least one source wasn't read.")
        print("End of report")
