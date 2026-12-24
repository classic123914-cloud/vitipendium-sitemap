"""Validate the candidate against the currently published GitHub Pages sitemap."""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import unquote, urlsplit

NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
MAX_BYTES = 50 * 1024 * 1024
REQUIRED = {
    "https://www.vitipendium.de/Hauptseite",
    "https://www.vitipendium.de/Weinrecht_f%C3%BCr_Schule_und_Praxis_in_Rheinland-Pfalz",
    # Verified canonical live pages, 2026-12-24. Review deliberately if renamed.
    "https://www.vitipendium.de/Weinlagen_in_Rheinland-Pfalz_%E2%80%93_Einzellagen_mit_mehreren_Gemeinden_oder_Ortsteilen",
    "https://www.vitipendium.de/Herkunftsangaben_ab_Jahrgang_2026_%E2%80%93_Kurzfassung_in_Bildern",
    "https://www.vitipendium.de/Vortr%C3%A4ge_und_Schaubilder",
    "https://www.vitipendium.de/EU-Verpackungsverordnung_(PPWR)_in_der_Weinwirtschaft",
    "https://www.vitipendium.de/PPWR_im_Weinbaubetrieb_%E2%80%93_Kurzfassung_in_Bildern",
}


def urls_from(path):
    if path.stat().st_size > MAX_BYTES:
        raise ValueError(f"{path}: sitemap too large")
    root = ET.parse(path).getroot()
    if root.tag != NS + "urlset":
        raise ValueError(f"{path}: expected sitemap urlset")
    urls = []
    for entry in root:
        locs = entry.findall(NS + "loc")
        if entry.tag != NS + "url" or len(locs) != 1 or not locs[0].text:
            raise ValueError(f"{path}: invalid sitemap entry")
        urls.append(locs[0].text)
    if not 0 < len(urls) <= 50000:
        raise ValueError(f"{path}: invalid URL count")
    return urls


def validate(previous, candidate, status):
    old = set(previous)
    new = set(candidate)
    if len(new) != len(candidate):
        raise ValueError("Duplicate candidate URLs")
    for address in new:
        u = urlsplit(address)
        p = unquote(u.path)
        if (u.scheme != "https" or u.netloc != "www.vitipendium.de" or u.query or u.fragment
                or re.match(r"^/(?:index\.php(?:/|$)|https?://)", p, re.I)):
            raise ValueError(f"Unexpected candidate URL: {address}")
    if not REQUIRED <= new:
        raise ValueError("Missing essential articles: " + repr(sorted(REQUIRED - new)))
    if not any(urlsplit(x).path.startswith("/Portal:") for x in new):
        raise ValueError("No portal URLs in candidate")
    if len(new) < math.ceil(len(old) * .9):
        raise ValueError(f"Candidate has only {len(new)} of {len(old)} previous URLs; decline over 10% needs review")
    if (status["urlCount"] != len(new)
            or sum(status["namespaces"].values()) != len(new)
            or any(n <= 0 for n in status["namespaces"].values())):
        raise ValueError("Status counts do not match sitemap")
    missing = old - new
    added = new - old
    print(f"Validated {len(new)} URLs; {len(added)} added, {len(missing)} removed.")
    if missing:
        print("Removed URLs (first 20): " + json.dumps(sorted(missing)[:20], ensure_ascii=True))
    return len(new)


if __name__ == "__main__":
    try:
        p, c, s = map(Path, sys.argv[1:])
        validate(urls_from(p), urls_from(c), json.loads(s.read_text(encoding="utf-8")))
    except (ValueError, KeyError, TypeError, ET.ParseError, OSError) as exc:
        sys.exit(f"Sitemap validation failed: {exc}")
