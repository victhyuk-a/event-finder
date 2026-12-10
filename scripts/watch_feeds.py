#!/usr/bin/env python3
"""Free, stdlib-only periodic watcher for official Korean feeds and notice boards.

Runs via GitHub Actions without consuming AI tokens. Detects new unverified
candidate announcements and appends them to data/candidates.json for the
twice-daily AI verifier (10:00 & 16:00 KST) to verify and publish.
"""

from __future__ import annotations

import argparse
import email.utils
import hashlib
import html
import json
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
EVENTS_PATH = ROOT / "data" / "events.json"
HUB_PATH = ROOT / "data" / "hub.json"
HISTORY_PATH = ROOT / "data" / "history.json"
CANDIDATES_PATH = ROOT / "data" / "candidates.json"

KST = timezone(timedelta(hours=9))
USER_AGENT = "Mozilla/5.0 (compatible; EventFinderWatcher/1.0; +https://github.com/victhyuk-a/event-finder)"
REQUEST_TIMEOUT = 10
MAX_FEED_AGE_DAYS = 14

ATOM_NS = "{http://www.w3.org/2005/Atom}"
MEDIA_NS = "{http://search.yahoo.com/mrss/}"

NOISY_QUERY_PARAMS = {
    "searchparamurl",
    "pg",
    "page",
    "pageno",
    "pageidx",
    "pagesize",
    "rowcount",
    "rnum",
    "searchfield",
    "searchstring",
    "brdtype",
}

EXCLUDE_KEYWORDS = (
    "당첨자 발표",
    "당첨자발표",
    "당첨 안내",
    "당첨자 안내",
    "선정 결과",
    "선정결과",
    "채용",
    "입찰",
    "용역",
    "수의계약",
    "입법예고",
    "행정예고",
    "재난특교세",
    "특별교부세",
    "지방교부세",
    "생산자책임재활용",
    "대출",
    "보험 상담",
    "분양",
    "카지노",
    "거래소",
    "신규가입",
    "추천인",
    "초대코드",
    "리퍼럴",
    "증권",
    "케이뱅크",
    "토스뱅크",
    "카카오뱅크",
    "프리캐시",
    "커버링",
    "참가비",
    "할인",
    "앱테크",
    "가상자산",
    "계좌개설",
    "계좌 개설",
    "카드발급",
    "카드 발급",
    "이벤트 모음",
)

EVENT_KEYWORDS = (
    "이벤트",
    "퀴즈",
    "만족도",
    "설문조사",
    "설문 조사",
    "의견조사",
    "기프티콘",
    "경품",
    "추첨",
    "댓글 이벤트",
    "구독 이벤트",
)

YOUTUBE_EVENT_KEYWORDS = (
    "댓글 이벤트",
    "구독 이벤트",
    "구독자 이벤트",
    "시청자 이벤트",
    "이벤트 기간",
    "이벤트 참여",
    "참여 방법",
    "참여방법",
    "퀴즈 이벤트",
    "설문 이벤트",
    "경품 이벤트",
    "#event",
    "[event]",
    "[이벤트]",
)

YOUTUBE_SHORTS_STRICT_KEYWORDS = (
    "댓글 이벤트",
    "구독 이벤트",
    "구독자 이벤트",
    "이벤트 기간",
    "이벤트 참여",
    "참여 방법",
    "참여방법",
    "퀴즈 이벤트",
    "경품 이벤트",
)

TRIAL_KEYWORDS = (
    "체험단",
    "서평단",
    "리뷰어",
    "소비자 패널",
    "모니터단",
    "무료 체험",
    "무료체험",
    "샘플링",
)

GOV24_KEYWORDS = (
    "정부24",
    "보조금24",
    "혜택알리미",
    "바우처",
    "지원금",
    "장학금",
    "K-패스",
    "모두의 카드",
    "국민내일배움카드",
    "국민취업지원제도",
    "두루누리",
    "청년문화예술패스",
    "에너지바우처",
    "구직촉진수당",
    "환급",
)

XML_FEEDS = [
    {
        "id": "mois-notice-rss",
        "name": "행정안전부 공지사항 RSS",
        "url": "https://www.mois.go.kr/gpms/view/jsp/rss/rss.jsp?ctxCd=1001",
        "buckets": ("gov24", "event_quiz"),
    },
    {
        "id": "mois-press-rss",
        "name": "행정안전부 보도자료 RSS",
        "url": "https://www.mois.go.kr/gpms/view/jsp/rss/rss.jsp?ctxCd=1012",
        "buckets": ("gov24", "event_quiz"),
    },
    {
        "id": "yt-hyundai",
        "name": "현대자동차그룹 공식 유튜브",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCFg3rtPVsLpWsaO7kTURikw",
        "buckets": ("event_quiz",),
        "kind": "youtube",
    },
    {
        "id": "yt-lguplus",
        "name": "LG유플러스 공식 유튜브",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCp3BSINVC7Ggj4kChEUiy7Q",
        "buckets": ("event_quiz",),
        "kind": "youtube",
    },
    {
        "id": "yt-mobis",
        "name": "현대모비스 공식 유튜브",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCmJ3wwA3bIAttSkAeecYEnA",
        "buckets": ("event_quiz",),
        "kind": "youtube",
    },
    {
        "id": "yt-befm",
        "name": "부산영어방송(BeFM) 공식 유튜브",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCQu6uQEnCNKD8BeYmgoLEeA",
        "buckets": ("event_quiz",),
        "kind": "youtube",
    },
    {
        "id": "yt-kdca",
        "name": "질병관리청(아프지마TV) 공식 유튜브",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCa7-3Zvxg-5Rfxgu3RQY_gw",
        "buckets": ("event_quiz",),
        "kind": "youtube",
    },
]

HTML_BOARDS = [
    {
        "id": "korea-policy",
        "name": "대한민국 정책브리핑 정책뉴스",
        "url": "https://www.korea.kr/news/policyNewsList.do",
        "href_contains": "policyNewsView.do?newsId=",
        "buckets": ("gov24",),
    },
    {
        "id": "tfood-notice",
        "name": "식품안전정보원 공지사항",
        "url": "https://www.tfood.go.kr/tfweb/ncs/ncs104List.do?menuCd=0001",
        "href_contains": "ncs104View.do",
        "buckets": ("event_quiz",),
    },
    {
        "id": "korad-notice",
        "name": "한국원자력환경공단 공지사항",
        "url": "https://www.korad.or.kr/korad/board/index.do?menu_idx=54&manage_idx=22",
        "href_contains": "board/view.do",
        "buckets": ("event_quiz",),
    },
    {
        "id": "koddi-notice",
        "name": "한국장애인개발원 공지사항",
        "url": "https://www.koddi.or.kr/bbs/notice01.jsp?brdType=NOT&brdTp=NOT01",
        "href_contains": "notice01_view.jsp",
        "buckets": ("event_quiz",),
    },
    {
        "id": "koreajobworld-notice",
        "name": "한국잡월드 공지사항",
        "url": "https://www.koreajobworld.or.kr/boardList.do?bid=1&mid=42&site=10&portalMenuNo=39",
        "href_contains": "boardView.do",
        "buckets": ("event_quiz",),
    },
    {
        "id": "yes24-events",
        "name": "예스24 공식 이벤트·체험단",
        "url": "https://event.yes24.com/",
        "href_contains": "eventno=",
        "buckets": ("trial",),
    },
    {
        "id": "eventnet-freead",
        "name": "이벤트넷 홍보게시판 (단서 전용)",
        "url": "https://eventnet.co.kr/board/freead/",
        "href_contains": "cf=view&seq=",
        "url_must_contain": "/board/freead/",
        "buckets": ("event_quiz", "trial"),
        "clue_only": True,
    },
]

SNAPSHOT_WATCHERS = [
    {
        "id": "kwdi-monthly-quiz",
        "name": "한국여성정책연구원 성인지통계 월간 퀴즈",
        "url": "https://gsis.kwdi.re.kr/kr/event/EventView.html",
        "bucket": "event_quiz",
        "pattern": r'id="q_seq"[^>]*value="([^"]+)"',
        "title_pattern": r"(20\d{2}년\s*\d{1,2}월\s*퀴즈이벤트)",
    },
    {
        "id": "mediastat-monthly-quiz",
        "name": "방송통계포털 월간 OX 퀴즈",
        "url": "https://www.mediastat.or.kr/kor/event/EventPage.html",
        "bucket": "event_quiz",
        "pattern": r"(Q\.[^<\n]{8,140})",
        "title_pattern": r"(방송통계\s*OX\s*퀴즈\s*이벤트\s*\([^)]+\))",
    },
]


def now_kst_iso() -> str:
    return datetime.now(KST).replace(microsecond=0).isoformat()


def normalize_url(url: str) -> str:
    raw = html.unescape(url.strip())
    if not raw:
        return ""
    parsed = urllib.parse.urlsplit(raw)
    scheme = "https" if parsed.scheme in ("http", "https") else parsed.scheme
    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    path = parsed.path.rstrip("/") or "/"
    query_pairs = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
        if not k.lower().startswith(("utm_", "fbclid", "gclid"))
        and k.lower() not in NOISY_QUERY_PARAMS
    ]
    query = urllib.parse.urlencode(sorted(query_pairs))
    return urllib.parse.urlunsplit((scheme, netloc, path, query, ""))


def normalize_title(title: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", html.unescape(title or ""))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def extract_anchor_title(inner_html: str, max_len: int = 140) -> str:
    heading_patterns = (
        r"<(?:strong|h[1-6]|dt)[^>]*>(.*?)</(?:strong|h[1-6]|dt)>",
        r"<(?:span|p|div)[^>]*class=[\"'][^\"']*(?:tit|subject|title|head)[^\"']*[\"'][^>]*>(.*?)</(?:span|p|div)>",
    )
    for pat in heading_patterns:
        m = re.search(pat, inner_html, flags=re.S | re.I)
        if m:
            candidate = normalize_title(m.group(1))
            if len(candidate) >= 6:
                return candidate[:max_len].strip()
    text = normalize_title(inner_html)
    if len(text) > max_len:
        text = text[:max_len].rsplit(" ", 1)[0].strip() or text[:max_len].strip()
    return text


def title_key(title: str) -> str:
    return re.sub(r"[^0-9a-zA-Z가-힣]+", "", normalize_title(title)).lower()


def is_duplicate_title(tkey: str, existing_keys: set[str]) -> bool:
    if not tkey:
        return False
    if tkey in existing_keys:
        return True
    if len(tkey) < 12:
        return False
    for other in existing_keys:
        if len(other) >= 12 and (other in tkey or tkey in other):
            return True
    return False


def parse_pub_date(raw_date: str) -> datetime | None:
    s = (raw_date or "").strip()
    if not s:
        return None
    # ISO-8601 (e.g. YouTube Atom 2026-12-07T09:00:00+00:00)
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=KST)
        return dt.astimezone(KST)
    except ValueError:
        pass
    # RFC-2822
    try:
        dt = email.utils.parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=KST)
        return dt.astimezone(KST)
    except (TypeError, ValueError):
        pass
    # Korean RSS format (e.g. "월, 07 12월 2026 12:00:00 KST")
    m = re.search(r"(\d{1,2})\s+(\d{1,2})월\s+(\d{4})", s)
    if m:
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            return datetime(year, month, day, tzinfo=KST)
        except ValueError:
            return None
    # YYYY-MM-DD / YYYY.MM.DD
    m2 = re.search(r"(20\d{2})[.-](\d{1,2})[.-](\d{1,2})", s)
    if m2:
        year, month, day = int(m2.group(1)), int(m2.group(2)), int(m2.group(3))
        try:
            return datetime(year, month, day, tzinfo=KST)
        except ValueError:
            return None
    return None


def fetch_text(url: str) -> str:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, context=ctx, timeout=REQUEST_TIMEOUT) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset() or "utf-8"
        try:
            return raw.decode(charset, errors="ignore")
        except LookupError:
            return raw.decode("utf-8", errors="ignore")


def match_buckets(
    title: str,
    desc: str,
    allowed_buckets: tuple[str, ...],
    *,
    is_youtube: bool = False,
    url: str = "",
) -> tuple[str, list[str]] | None:
    combined = f"{title} {desc}".strip()
    if any(ex in combined for ex in EXCLUDE_KEYWORDS):
        return None

    low_title = title.lower()
    low_combined = combined.lower()

    if is_youtube:
        if "event_quiz" not in allowed_buckets:
            return None
        kw_pool = YOUTUBE_SHORTS_STRICT_KEYWORDS if "/shorts/" in url.lower() else YOUTUBE_EVENT_KEYWORDS
        matched = [kw for kw in kw_pool if kw.lower() in low_combined]
        if matched:
            return "event_quiz", matched[:4]
        return None

    bucket_rules = [
        ("trial", TRIAL_KEYWORDS, low_combined),
        # Match Gov24 keywords on title only to prevent false positives buried in policy prose.
        ("gov24", GOV24_KEYWORDS, low_title),
        ("event_quiz", EVENT_KEYWORDS, low_combined),
    ]
    for bucket, keywords, target_text in bucket_rules:
        if bucket not in allowed_buckets:
            continue
        matched = [kw for kw in keywords if kw.lower() in target_text]
        if matched:
            return bucket, matched[:4]
    return None


def load_known_sets() -> tuple[set[str], set[str]]:
    known_urls: set[str] = set()
    known_titles: set[str] = set()

    if EVENTS_PATH.exists():
        ev_data = json.loads(EVENTS_PATH.read_text(encoding="utf-8"))
        for ev in ev_data.get("events", []):
            for field in ("applyUrl", "sourceUrl"):
                if ev.get(field):
                    known_urls.add(normalize_url(ev[field]))
            if ev.get("title"):
                known_titles.add(title_key(ev["title"]))

    if HUB_PATH.exists():
        hub_data = json.loads(HUB_PATH.read_text(encoding="utf-8"))
        for sec in ("attend", "trials", "gov24"):
            for item in hub_data.get(sec, []):
                for field in ("url", "subUrl"):
                    if item.get(field):
                        known_urls.add(normalize_url(item[field]))
                if item.get("title"):
                    known_titles.add(title_key(item["title"]))

    if HISTORY_PATH.exists():
        hist = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
        for ev in hist.get("reportedEvents", {}).values():
            for field in ("applyUrl", "sourceUrl"):
                if ev.get(field):
                    known_urls.add(normalize_url(ev[field]))
            if ev.get("title"):
                known_titles.add(title_key(ev["title"]))
        for item in hist.get("reportedHubItems", {}).values():
            if item.get("url"):
                known_urls.add(normalize_url(item["url"]))
            if item.get("title"):
                known_titles.add(title_key(item["title"]))

    return known_urls, known_titles


def load_candidates_file() -> dict[str, Any]:
    if CANDIDATES_PATH.exists():
        return json.loads(CANDIDATES_PATH.read_text(encoding="utf-8"))
    return {
        "updatedAt": now_kst_iso(),
        "snapshots": {},
        "candidates": [],
    }


def parse_xml_feed(feed: dict[str, Any], now_dt: datetime) -> list[dict[str, Any]]:
    raw = fetch_text(feed["url"])
    root = ET.fromstring(raw)
    results: list[dict[str, Any]] = []
    cutoff = now_dt - timedelta(days=MAX_FEED_AGE_DAYS)
    is_youtube = feed.get("kind") == "youtube" or "youtube.com" in feed["url"]

    rss_items = root.findall(".//item")
    if rss_items:
        for item in rss_items[:20]:
            title = normalize_title(item.findtext("title") or "")
            link = (item.findtext("link") or "").strip()
            desc = normalize_title(item.findtext("description") or "")
            pub_raw = (item.findtext("pubDate") or "").strip()
            if not title or not link:
                continue
            pub_dt = parse_pub_date(pub_raw)
            if pub_dt is not None and pub_dt < cutoff:
                continue
            matched = match_buckets(title, desc[:240], feed["buckets"], is_youtube=is_youtube, url=link)
            if matched:
                bucket, kws = matched
                results.append(
                    {
                        "title": title,
                        "url": link,
                        "sourceId": feed["id"],
                        "sourceName": feed["name"],
                        "bucket": bucket,
                        "publishedAt": pub_dt.strftime("%Y-%m-%d") if pub_dt else pub_raw,
                        "matchedKeywords": kws,
                        "clueOnly": False,
                    }
                )
        return results

    atom_entries = root.findall(f".//{ATOM_NS}entry")
    for entry in atom_entries[:15]:
        title = normalize_title(entry.findtext(f"{ATOM_NS}title") or "")
        link_el = entry.find(f"{ATOM_NS}link")
        link = (link_el.attrib.get("href", "") if link_el is not None else "").strip()
        pub_raw = (entry.findtext(f"{ATOM_NS}published") or entry.findtext(f"{ATOM_NS}updated") or "").strip()
        desc = normalize_title(entry.findtext(f".//{MEDIA_NS}description") or "")
        if not title or not link:
            continue
        pub_dt = parse_pub_date(pub_raw)
        if pub_dt is not None and pub_dt < cutoff:
            continue
        matched = match_buckets(title, desc[:400], feed["buckets"], is_youtube=is_youtube, url=link)
        if matched:
            bucket, kws = matched
            results.append(
                {
                    "title": title,
                    "url": link,
                    "sourceId": feed["id"],
                    "sourceName": feed["name"],
                    "bucket": bucket,
                    "publishedAt": pub_dt.strftime("%Y-%m-%d") if pub_dt else (pub_raw[:10] if pub_raw else ""),
                    "matchedKeywords": kws,
                    "clueOnly": False,
                }
            )
    return results


def parse_html_board(board: dict[str, Any]) -> list[dict[str, Any]]:
    raw = fetch_text(board["url"])
    raw = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw, flags=re.S | re.I)
    results: list[dict[str, Any]] = []
    seen_local: set[str] = set()
    needle = board["href_contains"].lower()
    must_contain = (board.get("url_must_contain") or "").lower()

    for m in re.finditer(r'<a\s+[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', raw, flags=re.S | re.I):
        href = html.unescape(m.group(1)).strip()
        if needle not in href.lower():
            continue
        abs_url = urllib.parse.urljoin(board["url"], href)
        if must_contain and must_contain not in abs_url.lower():
            continue
        title = extract_anchor_title(m.group(2))
        if len(title) < 6:
            continue
        norm = normalize_url(abs_url)
        if norm in seen_local:
            continue
        seen_local.add(norm)
        matched = match_buckets(title, "", board["buckets"], url=abs_url)
        if matched:
            bucket, kws = matched
            results.append(
                {
                    "title": title,
                    "url": abs_url,
                    "sourceId": board["id"],
                    "sourceName": board["name"],
                    "bucket": bucket,
                    "publishedAt": "",
                    "matchedKeywords": kws,
                    "clueOnly": bool(board.get("clue_only")),
                }
            )
            if len(results) >= 12:
                break
    return results


def check_snapshot_watcher(
    watcher: dict[str, Any], prev_snapshots: dict[str, str], bootstrap: bool
) -> tuple[str | None, dict[str, Any] | None]:
    raw = fetch_text(watcher["url"])
    m = re.search(watcher["pattern"], raw, flags=re.S)
    if not m:
        return None, None
    extracted = normalize_title(m.group(1))
    fp = hashlib.sha256(extracted.encode("utf-8")).hexdigest()[:16]
    prev_fp = prev_snapshots.get(watcher["id"])

    if prev_fp == fp:
        return fp, None

    if bootstrap and prev_fp is None:
        return fp, None

    tm = re.search(watcher["title_pattern"], raw, flags=re.S)
    title = normalize_title(tm.group(1)) if tm else f"{watcher['name']} 신규 회차 감지"
    cand = {
        "title": f"{title} (변경 감지: {extracted[:40]})",
        "url": watcher["url"],
        "sourceId": watcher["id"],
        "sourceName": watcher["name"],
        "bucket": watcher["bucket"],
        "publishedAt": datetime.now(KST).strftime("%Y-%m-%d"),
        "matchedKeywords": ["월간 퀴즈 변경"],
        "clueOnly": False,
        "snapshotFingerprint": fp,
    }
    return fp, cand


def make_candidate_id(item: dict[str, Any]) -> str:
    seed = f"{item['sourceId']}|{normalize_url(item['url'])}|{item.get('snapshotFingerprint', '')}"
    return "cand-" + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:12]


def prune_old_reviewed(candidates: list[dict[str, Any]], now_dt: datetime) -> tuple[list[dict[str, Any]], bool]:
    cutoff = now_dt - timedelta(days=30)
    kept: list[dict[str, Any]] = []
    changed = False
    for c in candidates:
        status = c.get("status", "pending")
        if status in ("approved", "rejected"):
            ts_str = c.get("reviewedAt") or c.get("detectedAt") or ""
            try:
                ts = datetime.fromisoformat(ts_str)
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=KST)
                if ts < cutoff:
                    changed = True
                    continue
            except ValueError:
                pass
        kept.append(c)
    return kept, changed


def main() -> int:
    parser = argparse.ArgumentParser(description="Watch official feeds for new event/trial/Gov24 leads.")
    parser.add_argument(
        "--bootstrap",
        action="store_true",
        help="Initialize data/candidates.json snapshots without queuing existing items as new.",
    )
    args = parser.parse_args()

    now_dt = datetime.now(KST)
    now_iso = now_dt.replace(microsecond=0).isoformat()
    known_urls, known_titles = load_known_sets()
    store = load_candidates_file()
    existing_candidates: list[dict[str, Any]] = store.get("candidates", [])
    snapshots: dict[str, str] = dict(store.get("snapshots", {}))

    existing_ids = {c.get("id") for c in existing_candidates}
    existing_urls = {normalize_url(c.get("url", "")) for c in existing_candidates}
    existing_titles = {title_key(c.get("title", "")) for c in existing_candidates}

    discovered: list[dict[str, Any]] = []
    errors: list[str] = []

    for feed in XML_FEEDS:
        try:
            discovered.extend(parse_xml_feed(feed, now_dt))
        except Exception as exc:
            errors.append(f"{feed['id']}: {exc}")

    for board in HTML_BOARDS:
        try:
            discovered.extend(parse_html_board(board))
        except Exception as exc:
            errors.append(f"{board['id']}: {exc}")

    snapshot_changed = False
    for watcher in SNAPSHOT_WATCHERS:
        try:
            fp, cand = check_snapshot_watcher(watcher, snapshots, bootstrap=args.bootstrap)
            if fp and snapshots.get(watcher["id"]) != fp:
                snapshots[watcher["id"]] = fp
                snapshot_changed = True
            if cand is not None:
                discovered.append(cand)
        except Exception as exc:
            errors.append(f"{watcher['id']}: {exc}")

    added_count = 0
    for item in discovered:
        norm_url = normalize_url(item["url"])
        tkey = title_key(item["title"])
        cid = make_candidate_id(item)

        if cid in existing_ids:
            continue
        if not item.get("snapshotFingerprint"):
            if norm_url in known_urls or norm_url in existing_urls:
                continue
            if is_duplicate_title(tkey, known_titles) or is_duplicate_title(tkey, existing_titles):
                continue

        if args.bootstrap:
            continue

        entry = {
            "id": cid,
            "status": "pending",
            "bucket": item["bucket"],
            "sourceId": item["sourceId"],
            "sourceName": item["sourceName"],
            "title": item["title"],
            "url": item["url"],
            "publishedAt": item.get("publishedAt", ""),
            "matchedKeywords": item.get("matchedKeywords", []),
            "clueOnly": bool(item.get("clueOnly")),
            "detectedAt": now_iso,
        }
        existing_candidates.insert(0, entry)
        existing_ids.add(cid)
        existing_urls.add(norm_url)
        if tkey:
            existing_titles.add(tkey)
        added_count += 1

    existing_candidates, pruned = prune_old_reviewed(existing_candidates, now_dt)

    should_write = args.bootstrap or added_count > 0 or snapshot_changed or pruned or not CANDIDATES_PATH.exists()
    if should_write:
        store["updatedAt"] = now_iso
        store["snapshots"] = snapshots
        store["candidates"] = existing_candidates
        CANDIDATES_PATH.write_text(json.dumps(store, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    pending_total = sum(1 for c in existing_candidates if c.get("status") == "pending")
    print(
        f"watch_feeds done: added={added_count}, pending_total={pending_total}, "
        f"snapshots={len(snapshots)}, errors={len(errors)}, wrote={should_write}"
    )
    for err in errors:
        print(f"  WARN: {err}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
