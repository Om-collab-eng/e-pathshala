"""
Book Discovery Engine (`book_finder.py`)
-------------------------------------
Searches publicly accessible web sources, Google Books, and Open Library using
Playwright browser automation + BeautifulSoup HTML/JSON-LD/OpenGraph extraction.

Features:
- Accepts ISBN-10, ISBN-13, Book Title, and/or Author Name.
- Validates ISBN-10 and ISBN-13 checksums mathematically.
- Respects robots.txt and skips login/CAPTCHA/anti-bot gated pages.
- Extracts 16 canonical fields without inventing missing data.
- Keeps distinct editions separate and matches ISBNs before merging records.
- Exports structured results + execution summary to `book_results.json`.
"""

import argparse
import asyncio
import json
import os
import re
import sys
from datetime import datetime, timezone
from urllib.parse import quote_plus, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup
from dotenv import load_dotenv
from playwright.async_api import async_playwright

load_dotenv()

CANONICAL_FIELDS = [
    "title",
    "subtitle",
    "isbn_10",
    "isbn_13",
    "author",
    "publisher",
    "publication_date",
    "edition",
    "language",
    "pages",
    "description",
    "cover_image_url",
    "selling_price",
    "currency",
    "retailer_name",
    "source_url",
]

_ROBOTS_CACHE: dict[str, RobotFileParser | None] = {}


def clean_text(val) -> str | None:
    if val is None:
        return None
    s = re.sub(r"\s+", " ", str(val)).strip()
    return s if s else None


def normalize_isbn(raw: str | None) -> str:
    return re.sub(r"[^0-9Xx]", "", str(raw or "")).upper()


def is_valid_isbn10(code: str) -> bool:
    code = normalize_isbn(code)
    if not re.fullmatch(r"\d{9}[\dX]", code):
        return False
    total = sum((10 - i) * (10 if ch == "X" else int(ch)) for i, ch in enumerate(code))
    return total % 11 == 0


def is_valid_isbn13(code: str) -> bool:
    code = normalize_isbn(code)
    if not re.fullmatch(r"(978|979)\d{10}", code):
        return False
    total = sum((1 if i % 2 == 0 else 3) * int(ch) for i, ch in enumerate(code))
    return total % 10 == 0


def isbn10_to_13(isbn10: str) -> str | None:
    c = normalize_isbn(isbn10)
    if not is_valid_isbn10(c):
        return None
    core = "978" + c[:9]
    total = sum((1 if i % 2 == 0 else 3) * int(ch) for i, ch in enumerate(core))
    check = (10 - (total % 10)) % 10
    return core + str(check)


def isbn13_to_10(isbn13: str) -> str | None:
    c = normalize_isbn(isbn13)
    if not is_valid_isbn13(c) or not c.startswith("978"):
        return None
    core = c[3:12]
    total = sum((10 - i) * int(ch) for i, ch in enumerate(core))
    rem = 11 - (total % 11)
    check = "0" if rem == 11 else ("X" if rem == 10 else str(rem))
    return core + check


def extract_valid_isbns(text: str) -> tuple[str | None, str | None]:
    isbn10, isbn13 = None, None
    for m in re.finditer(r"\b(97[89][-\s]?\d{1,5}[-\s]?\d{1,7}[-\s]?\d{1,7}[-\s]?\d|\d{9}[\dXx])\b", text or ""):
        cand = normalize_isbn(m.group(1))
        if len(cand) == 13 and not isbn13 and is_valid_isbn13(cand):
            isbn13 = cand
        elif len(cand) == 10 and not isbn10 and is_valid_isbn10(cand):
            isbn10 = cand
    if isbn13 and not isbn10:
        isbn10 = isbn13_to_10(isbn13)
    elif isbn10 and not isbn13:
        isbn13 = isbn10_to_13(isbn10)
    return isbn10, isbn13


def can_fetch_url(url: str, user_agent: str = "LibrikaBookFinder/1.0") -> bool:
    parsed = urlparse(url)
    base = f"{parsed.scheme}://{parsed.netloc}"
    if base not in _ROBOTS_CACHE:
        rp = RobotFileParser()
        rp.set_url(f"{base}/robots.txt")
        try:
            resp = requests.get(f"{base}/robots.txt", timeout=4, headers={"User-Agent": user_agent})
            if resp.status_code == 200:
                rp.parse(resp.text.splitlines())
                _ROBOTS_CACHE[base] = rp
            else:
                _ROBOTS_CACHE[base] = None
        except Exception:
            _ROBOTS_CACHE[base] = None
    rp = _ROBOTS_CACHE.get(base)
    if rp is None:
        return True
    try:
        return rp.can_fetch(user_agent, url)
    except Exception:
        return True


def is_gated_page(html: str, page_title: str = "") -> bool:
    sample = ((html or "")[:6000] + " " + (page_title or "")).lower()
    markers = [
        "captcha",
        "human verification",
        "bot verification",
        "verify you are human",
        "are you a robot",
        "unusual traffic",
        "access denied",
        "cloudflare",
        "sign in to continue",
    ]
    return any(m in sample for m in markers)


def make_empty_record(source_url: str) -> dict:
    rec = {k: None for k in CANONICAL_FIELDS}
    rec["source_url"] = source_url
    rec["checked_at"] = datetime.now(timezone.utc).isoformat()
    rec["price_is_live"] = False
    return rec


def parse_json_ld_books(soup: BeautifulSoup) -> list[dict]:
    found = []
    for script in soup.find_all("script", type="application/ld+json"):
        try:
            raw = json.loads(script.string or "{}")
        except Exception:
            continue
        nodes = raw if isinstance(raw, list) else (raw.get("@graph", [raw]) if isinstance(raw, dict) else [])
        for item in nodes:
            if not isinstance(item, dict):
                continue
            item_type = str(item.get("@type", "")).lower()
            if "book" not in item_type and "product" not in item_type:
                continue

            author = item.get("author")
            if isinstance(author, list):
                author = ", ".join(clean_text(a.get("name") if isinstance(a, dict) else a) or "" for a in author)
            elif isinstance(author, dict):
                author = author.get("name")

            pub = item.get("publisher")
            if isinstance(pub, dict):
                pub = pub.get("name")

            offers = item.get("offers")
            if isinstance(offers, list) and offers:
                offers = offers[0]
            price, currency, seller = None, None, None
            if isinstance(offers, dict):
                if offers.get("price") is not None:
                    price = clean_text(offers.get("price"))
                currency = clean_text(offers.get("priceCurrency"))
                s_obj = offers.get("seller")
                if isinstance(s_obj, dict):
                    seller = clean_text(s_obj.get("name"))

            raw_isbn = clean_text(item.get("isbn"))
            i10, i13 = extract_valid_isbns(raw_isbn or "")
            img = item.get("image")
            if isinstance(img, list) and img:
                img = img[0]
            if isinstance(img, dict):
                img = img.get("url")

            found.append({
                "is_book_schema": "book" in item_type or bool(i10 or i13),
                "title": clean_text(item.get("name")),
                "subtitle": clean_text(item.get("alternativeHeadline")),
                "isbn_10": i10,
                "isbn_13": i13,
                "author": clean_text(author),
                "publisher": clean_text(pub),
                "publication_date": clean_text(item.get("datePublished")),
                "edition": clean_text(item.get("bookEdition")),
                "language": clean_text(item.get("inLanguage")),
                "pages": int(item["numberOfPages"]) if str(item.get("numberOfPages", "")).isdigit() else None,
                "description": clean_text(item.get("description")),
                "cover_image_url": clean_text(img),
                "selling_price": price,
                "currency": currency,
                "retailer_name": seller,
            })
    return found


def extract_html_book_record(html: str, url: str) -> dict | None:
    soup = BeautifulSoup(html or "", "html.parser")
    text = soup.get_text(" ", strip=True)
    host = urlparse(url).netloc.lower()

    ld_list = parse_json_ld_books(soup)
    ld = next((x for x in ld_list if x.get("is_book_schema")), ld_list[0] if ld_list else {})

    og_type = ((soup.find("meta", property="og:type") or {}).get("content") or "").lower()
    og_title = clean_text((soup.find("meta", property="og:title") or {}).get("content"))
    og_desc = clean_text(
        (soup.find("meta", property="og:description") or soup.find("meta", attrs={"name": "description"}) or {}).get("content")
    )
    og_img = clean_text((soup.find("meta", property="og:image") or {}).get("content"))
    og_isbn = clean_text((soup.find("meta", property="books:isbn") or soup.find("meta", property="book:isbn") or {}).get("content"))

    h1 = soup.find("h1")
    bookinfo = soup.select_one("#bookinfo, .bookinfo")
    bi_text = bookinfo.get_text(" | ", strip=True) if bookinfo else ""

    title = ld.get("title") or og_title or clean_text(h1.get_text() if h1 else None)
    if title and "isbn " in title.lower() and " - " in title:
        title = clean_text(title.split(" - ", 1)[1])
    if not title:
        return None

    i10, i13 = extract_valid_isbns(" ".join(filter(None, [ld.get("isbn_10"), ld.get("isbn_13"), og_isbn, bi_text, text[:4000]])))
    isbn_10 = ld.get("isbn_10") or i10
    isbn_13 = ld.get("isbn_13") or i13

    # Extract Author / Publisher / Edition / Publication Date from #bookinfo if present
    bi_author = None
    bi_pub = None
    bi_date = None
    bi_edition = None
    if bi_text:
        m_a = re.search(r"Author(?:s)?:\s*\|\s*([^|]+)", bi_text, re.IGNORECASE)
        if m_a:
            bi_author = clean_text(m_a.group(1))
        m_p = re.search(r"Publisher:\s*\|\s*([^|]+)", bi_text, re.IGNORECASE)
        if m_p:
            bi_pub = clean_text(m_p.group(1))
        m_d = re.search(r"Published:\s*\|\s*([^|]+)", bi_text, re.IGNORECASE)
        if m_d:
            bi_date = clean_text(m_d.group(1))
        m_b = re.search(r"Binding:\s*\|\s*([^|]+)", bi_text, re.IGNORECASE)
        if m_b:
            bi_edition = clean_text(m_b.group(1))

    # Verify this page is actually a book record
    is_known_book_host = any(h in host for h in ["openlibrary.org", "books.google.", "goodreads.com", "isbnsearch.org", "worldcat.org"])
    is_book = bool(ld.get("is_book_schema") or "book" in og_type or isbn_10 or isbn_13 or is_known_book_host)
    if not is_book:
        return None

    rec = make_empty_record(url)
    rec["title"] = title
    rec["subtitle"] = ld.get("subtitle")
    rec["isbn_10"] = isbn_10
    rec["isbn_13"] = isbn_13
    rec["author"] = ld.get("author") or bi_author
    rec["publisher"] = ld.get("publisher") or bi_pub
    rec["publication_date"] = ld.get("publication_date") or bi_date
    rec["edition"] = ld.get("edition") or bi_edition
    rec["language"] = ld.get("language") or clean_text((soup.find("html") or {}).get("lang"))
    rec["pages"] = ld.get("pages")
    rec["description"] = (ld.get("description") or og_desc or "")[:600] or None
    rec["cover_image_url"] = ld.get("cover_image_url") or og_img
    rec["selling_price"] = ld.get("selling_price")
    rec["currency"] = ld.get("currency")
    rec["retailer_name"] = ld.get("retailer_name") or (host.replace("www.", "") if rec["selling_price"] else None)
    rec["price_is_live"] = bool(rec["selling_price"])
    return rec


def query_google_books(query: str, isbn: str | None, author: str | None) -> tuple[list[dict], list[str]]:
    records, candidate_urls = [], []
    api_key = (os.getenv("GOOGLE_BOOKS_API_KEY") or "").strip()
    if isbn:
        q_str = f"isbn:{isbn}"
    elif author:
        q_str = f'intitle:"{query}"+inauthor:"{author}"'
    else:
        q_str = query

    url = f"https://www.googleapis.com/books/v1/volumes?q={quote_plus(q_str)}&maxResults=3"
    if api_key:
        url += f"&key={quote_plus(api_key)}"

    try:
        resp = requests.get(url, timeout=8, headers={"User-Agent": "LibrikaBookFinder/1.0"})
        if resp.status_code != 200:
            print(f"[Google Books API] HTTP {resp.status_code}")
            return records, candidate_urls
        data = resp.json()
        for item in data.get("items") or []:
            vol = item.get("volumeInfo") or {}
            sale = item.get("saleInfo") or {}
            ids = vol.get("industryIdentifiers") or []
            i10, i13 = None, None
            for ident in ids:
                val = normalize_isbn(ident.get("identifier"))
                if ident.get("type") == "ISBN_13" and is_valid_isbn13(val):
                    i13 = val
                elif ident.get("type") == "ISBN_10" and is_valid_isbn10(val):
                    i10 = val
            if i13 and not i10:
                i10 = isbn13_to_10(i13)
            elif i10 and not i13:
                i13 = isbn10_to_13(i10)

            img_links = vol.get("imageLinks") or {}
            cover = clean_text(img_links.get("thumbnail") or img_links.get("smallThumbnail"))
            if cover and cover.startswith("http://"):
                cover = "https://" + cover[7:]

            retail = sale.get("retailPrice") or sale.get("listPrice") or {}
            src_url = clean_text(vol.get("canonicalVolumeLink") or vol.get("infoLink")) or "https://books.google.com"
            if src_url:
                candidate_urls.append(src_url)

            rec = make_empty_record(src_url)
            rec["title"] = clean_text(vol.get("title"))
            rec["subtitle"] = clean_text(vol.get("subtitle"))
            rec["isbn_10"] = i10
            rec["isbn_13"] = i13
            rec["author"] = clean_text(", ".join(vol.get("authors") or []))
            rec["publisher"] = clean_text(vol.get("publisher"))
            rec["publication_date"] = clean_text(vol.get("publishedDate"))
            rec["language"] = clean_text(vol.get("language"))
            rec["pages"] = vol.get("pageCount") if isinstance(vol.get("pageCount"), int) else None
            rec["description"] = clean_text(vol.get("description"))
            if rec["description"]:
                rec["description"] = rec["description"][:600]
            rec["cover_image_url"] = cover
            if retail.get("amount") is not None:
                rec["selling_price"] = str(retail.get("amount"))
                rec["currency"] = clean_text(retail.get("currencyCode"))
                rec["retailer_name"] = "Google Play Books"
                rec["price_is_live"] = True
            records.append(rec)
    except Exception as e:
        print(f"[Google Books API error] {e}")
    return records, candidate_urls


def query_open_library(query: str, isbn: str | None, author: str | None) -> tuple[list[dict], list[str]]:
    records, candidate_urls = [], []
    try:
        if isbn:
            api_url = f"https://openlibrary.org/api/books?bibkeys=ISBN:{isbn}&jscmd=data&format=json"
            resp = requests.get(api_url, timeout=8, headers={"User-Agent": "LibrikaBookFinder/1.0"})
            if resp.status_code == 200:
                data = resp.json()
                b = data.get(f"ISBN:{isbn}")
                if b:
                    src = clean_text(b.get("url")) or f"https://openlibrary.org/isbn/{isbn}"
                    candidate_urls.append(src)
                    i10, i13 = extract_valid_isbns(isbn)
                    rec = make_empty_record(src)
                    rec["title"] = clean_text(b.get("title"))
                    rec["subtitle"] = clean_text(b.get("subtitle"))
                    rec["isbn_10"] = i10
                    rec["isbn_13"] = i13
                    rec["author"] = clean_text(", ".join(a.get("name", "") for a in (b.get("authors") or [])))
                    rec["publisher"] = clean_text(", ".join(p.get("name", "") for p in (b.get("publishers") or [])))
                    rec["publication_date"] = clean_text(b.get("publish_date"))
                    rec["pages"] = b.get("number_of_pages") if isinstance(b.get("number_of_pages"), int) else None
                    cov = b.get("cover") or {}
                    rec["cover_image_url"] = clean_text(cov.get("large") or cov.get("medium") or cov.get("small"))
                    records.append(rec)
        else:
            params = f"title={quote_plus(query)}" + (f"&author={quote_plus(author)}" if author else "")
            resp = requests.get(f"https://openlibrary.org/search.json?{params}&limit=3", timeout=8, headers={"User-Agent": "LibrikaBookFinder/1.0"})
            if resp.status_code == 200:
                for doc in (resp.json().get("docs") or [])[:3]:
                    key = doc.get("key")
                    src = f"https://openlibrary.org{key}" if key else "https://openlibrary.org"
                    candidate_urls.append(src)
                    isbns = doc.get("isbn") or []
                    i10, i13 = extract_valid_isbns(" ".join(isbns[:6]))
                    rec = make_empty_record(src)
                    rec["title"] = clean_text(doc.get("title"))
                    rec["subtitle"] = clean_text(doc.get("subtitle"))
                    rec["isbn_10"] = i10
                    rec["isbn_13"] = i13
                    rec["author"] = clean_text(", ".join(doc.get("author_name") or []))
                    rec["publisher"] = clean_text(", ".join((doc.get("publisher") or [])[:2]))
                    if doc.get("first_publish_year"):
                        rec["publication_date"] = str(doc.get("first_publish_year"))
                    rec["language"] = clean_text(", ".join((doc.get("language") or [])[:2]))
                    rec["pages"] = doc.get("number_of_pages_median") if isinstance(doc.get("number_of_pages_median"), int) else None
                    if doc.get("cover_i"):
                        rec["cover_image_url"] = f"https://covers.openlibrary.org/b/id/{doc['cover_i']}-L.jpg"
                    records.append(rec)
    except Exception as e:
        print(f"[Open Library API error] {e}")
    return records, candidate_urls


async def crawl_public_pages_with_playwright(urls: list[str], search_query: str) -> tuple[list[dict], list[str], list[str]]:
    extracted, accessed, errors = [], [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        )
        page = await context.new_page()

        # Also attempt a public DuckDuckGo HTML discovery if we have fewer than 2 URLs
        if len(urls) < 2:
            ddg_url = f"https://html.duckduckgo.com/html/?q={quote_plus(search_query + ' book isbn')}"
            if can_fetch_url(ddg_url):
                try:
                    await page.goto(ddg_url, wait_until="domcontentloaded", timeout=12000)
                    html = await page.content()
                    if not is_gated_page(html, await page.title()):
                        soup = BeautifulSoup(html, "html.parser")
                        for a in soup.select("a.result__a"):
                            href = a.get("href", "")
                            if href.startswith("http") and href not in urls:
                                urls.append(href)
                            if len(urls) >= 5:
                                break
                except Exception as e:
                    errors.append(f"Search page error ({ddg_url}): {e}")

        seen_urls = set()
        for url in urls[:5]:
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)
            if not can_fetch_url(url):
                errors.append(f"Disallowed by robots.txt: {url}")
                continue
            try:
                resp = await page.goto(url, wait_until="domcontentloaded", timeout=12000)
                if resp and resp.status >= 400:
                    errors.append(f"HTTP {resp.status} at {url}")
                    continue
                html = await page.content()
                title = await page.title()
                if is_gated_page(html, title):
                    errors.append(f"Skipped gated/CAPTCHA page: {url}")
                    continue
                accessed.append(url)
                rec = extract_html_book_record(html, url)
                if rec:
                    extracted.append(rec)
            except Exception as e:
                errors.append(f"Visit failed ({url}): {e}")

        await browser.close()
    return extracted, accessed, errors


def merge_editions(records: list[dict]) -> list[dict]:
    """
    Merge records ONLY when ISBN-13 or ISBN-10 matches, keeping distinct editions separate.
    """
    merged: list[dict] = []
    for rec in records:
        if not rec.get("title"):
            continue
        r13, r10 = rec.get("isbn_13"), rec.get("isbn_10")
        target = None
        if r13 or r10:
            for existing in merged:
                if (r13 and existing.get("isbn_13") == r13) or (r10 and existing.get("isbn_10") == r10):
                    target = existing
                    break
        if target is None:
            merged.append(dict(rec))
        else:
            for k in CANONICAL_FIELDS:
                if not target.get(k) and rec.get(k):
                    target[k] = rec[k]
            if not target.get("price_is_live") and rec.get("price_is_live"):
                target["price_is_live"] = True
                target["checked_at"] = rec.get("checked_at")
            # Track additional source URLs without overwriting primary source_url
            extra = target.setdefault("additional_source_urls", [])
            if rec.get("source_url") and rec["source_url"] != target.get("source_url") and rec["source_url"] not in extra:
                extra.append(rec["source_url"])
    return merged


async def run_discovery(query: str, author: str | None = None, output_file: str = "book_results.json") -> dict:
    raw_clean = normalize_isbn(query)
    valid_isbn = None
    if is_valid_isbn13(raw_clean) or is_valid_isbn10(raw_clean):
        valid_isbn = raw_clean
    elif re.fullmatch(r"[0-9Xx-]{10,17}", query.strip()):
        print(f"[ISBN Checksum Warning] '{query}' failed ISBN-10/ISBN-13 checksum validation; treating as text query.")

    print(f"[1/4] Querying Google Books & Open Library for: {query!r}" + (f" (author={author!r})" if author else ""))
    gb_records, gb_urls = query_google_books(query, valid_isbn, author)
    ol_records, ol_urls = query_open_library(query, valid_isbn, author)

    candidate_urls = list(dict.fromkeys(ol_urls + gb_urls))
    if valid_isbn:
        i13_for_url = valid_isbn if len(valid_isbn) == 13 else isbn10_to_13(valid_isbn)
        if i13_for_url:
            candidate_urls.append(f"https://isbnsearch.org/isbn/{i13_for_url}")
    print(f"[2/4] Visiting {len(candidate_urls)} public source URL(s) with Playwright + BeautifulSoup...")
    pw_records, accessed_urls, errors = await crawl_public_pages_with_playwright(candidate_urls, query)

    all_raw = gb_records + ol_records + pw_records
    editions = merge_editions(all_raw)

    if gb_records:
        accessed_urls.insert(0, "https://www.googleapis.com/books/v1/volumes")
    if ol_records:
        accessed_urls.insert(0, "https://openlibrary.org/api")

    output = {
        "query": query,
        "author_filter": author,
        "valid_isbn_detected": valid_isbn,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sources_accessed": list(dict.fromkeys(accessed_urls)),
        "total_editions": len(editions),
        "editions": editions,
        "errors_and_warnings": errors,
    }

    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2, ensure_ascii=False)

    print(f"[3/4] Extracted {len(editions)} distinct edition record(s). Saved to {output_file}")
    for idx, ed in enumerate(editions, 1):
        print(f"  Edition {idx}: {ed['title']} | Author: {ed['author']} | ISBN-13: {ed['isbn_13']} | ISBN-10: {ed['isbn_10']} | Publisher: {ed['publisher']} | Source: {ed['source_url']}")
    if errors:
        print(f"[4/4] Warnings/Skipped ({len(errors)}): " + "; ".join(errors[:3]))
    else:
        print("[4/4] Completed with 0 errors.")
    return output


def main():
    parser = argparse.ArgumentParser(description="Librika Playwright Book Discovery Engine")
    parser.add_argument("query", nargs="+", help="ISBN-10, ISBN-13, or Book Title")
    parser.add_argument("--author", "-a", default=None, help="Optional author name filter")
    parser.add_argument("--out", "-o", default="book_results.json", help="Output JSON filename")
    args = parser.parse_args()

    query_str = " ".join(args.query).strip()
    asyncio.run(run_discovery(query_str, author=args.author, output_file=args.out))


if __name__ == "__main__":
    main()
