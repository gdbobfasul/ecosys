#!/usr/bin/env python
# -*- coding: utf-8 -*-
# Version: 1.0253
"""
task.py — универсалният посредник: подаваш му задача, той търси, прескача, подбира и връща подредени резултати.
Само стандартен Python, без браузър. Ползва го и deploy-scripts/gather-lessons.mjs.

    python task.py --query "bootstrap grid" --sources web,mdn --extract text,code --skip-domains pinterest --min-words 200 --max 5
    python task.py --job zadacha.json --out rezultat.json          (или --job -  : задачата идва от стандартния вход)
    POST /task към server.py със същия JSON

Задачата (всичко без queries/searches/urls е по желание):
{
  "queries":  ["какво да търси", …],            търси се във всички sources
  "sources":  ["web", "wikipedia", …],          виж SOURCES; "wikipedia:bg" = друг език
  "searches": [{"source": "mdn", "q": "…"}],    отделно търсене само на едно място
  "urls":     ["https://…"],                    готови страници, без търсене
  "extract":  ["text"],                         text | snippets | code | lists | images | links | emails | phones | sentences
  "skip":     {"domains": [], "words": [], "urls": [], "types": [], "topics": []},      какво да прескача
  "criteria": {"must_all": [], "any_of": [], "focus": [], "context": [], "types": [], "langs": [], "min_words": 0,
               "only_domains": [], "prefer_domains": [], "max_per_domain": 2, "min_score": 0, "licenses": []},   по какво да подбира
  "max": 10, "per_search": 3, "max_chars": 8000
}
Отговор: {"ok", "count", "results": [{url, domain, title, source, lang, words, score, why, …извлеченото}], "skipped": [{url, why}], "notes": []}
Спазва robots.txt и отказите на сайтовете: каквото е забранено или блокирано, се прескача и се записва в skipped/notes.
"""
import argparse, concurrent.futures as cf, gzip, html as H, ipaddress, json, re, socket, sys, threading, time
import urllib.error, urllib.parse as U, urllib.request as R, urllib.robotparser as RP
from html.parser import HTMLParser
import config, content
from extract import collect_from

UA = "universal-collector/1.0"
EXTRACT = ("text", "snippets", "code", "lists", "images", "links", "emails", "phones", "sentences")
SOURCES = ("web", "wikipedia", "wikibooks", "wiktionary", "wikiversity", "wikivoyage", "mdn", "stackoverflow", "devto", "tatoeba", "commons")
WIKIS = ("wikipedia", "wikibooks", "wiktionary", "wikiversity", "wikivoyage")
NOTES = threading.local()


class Skip(Exception):
    """Страницата се прескача; текстът казва защо."""


# ── Мрежа ──────────────────────────────────────────────────────────────────
def _public(url):
    """Само открити https/http адреси: никога този компютър или вътрешната мрежа."""
    p = U.urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname or p.port not in (None, 80, 443):
        raise Skip("неподходящ адрес")
    try:
        ips = {i[4][0] for i in socket.getaddrinfo(p.hostname, None)}
    except OSError:
        raise Skip("няма такъв сайт")
    if any(not ipaddress.ip_address(i.split("%")[0]).is_global for i in ips):
        raise Skip("вътрешен адрес")


class _Redirect(R.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _public(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPEN = R.build_opener(_Redirect)


def fetch(url, data=None, headers=None, limit=3_000_000, timeout=20):
    url = U.quote(url, safe="%/:=&?~#+!$,;'@()*[]")
    _public(url)
    body = data if isinstance(data, (bytes, type(None))) else U.urlencode(data).encode()
    for attempt in range(3):
        try:
            with _OPEN.open(R.Request(url, data=body, headers={"User-Agent": UA, "Accept-Encoding": "gzip", **(headers or {})}), timeout=timeout) as r:
                raw = r.read(limit)
                if (r.headers.get("Content-Encoding") or "").lower() == "gzip" or raw[:2] == b"\x1f\x8b":
                    raw = gzip.decompress(raw)
                return raw.decode(r.headers.get_content_charset() or "utf-8", "ignore"), r.geturl(), r.headers.get_content_type()
        except urllib.error.HTTPError as e:
            wait = e.headers.get("Retry-After") or ""
            if e.code == 429 and attempt < 2 and (not wait or wait.isdigit() and int(wait) <= 30):
                time.sleep(int(wait or 5))
                continue
            raise Skip("отговор %d" % e.code)
        except (OSError, EOFError, ValueError) as e:
            if attempt == 2:
                raise Skip("не отговаря (%s)" % type(e).__name__)
            time.sleep(1)


def fetch_json(url, params=None, **k):
    try:
        return json.loads(fetch(url + ("?" + U.urlencode(params) if params else ""), **k)[0])
    except ValueError:
        raise Skip("отговорът не е разбираем")


_robots, _lock = {}, threading.Lock()


def allowed(url):
    p = U.urlparse(url)
    with _lock:
        rp = _robots.get(p.netloc)
    if rp is None:
        rp = RP.RobotFileParser()
        try:
            rp.parse(fetch("%s://%s/robots.txt" % (p.scheme, p.netloc), timeout=10)[0].splitlines())
        except Skip:
            rp.allow_all = True
        with _lock:
            _robots[p.netloc] = rp
    return rp.can_fetch(UA, url)


# ── Страница → части ───────────────────────────────────────────────────────
class _Page(HTMLParser):
    BLOCK = {"p", "div", "li", "h1", "h2", "h3", "h4", "h5", "tr", "br", "pre", "section", "article", "blockquote", "dt", "dd", "table"}
    DROP = {"script", "style", "nav", "header", "footer", "aside", "svg", "noscript", "form", "button", "template"}

    def __init__(self, base):
        super().__init__(convert_charrefs=True)
        self.base, self.title, self.parts, self.codes, self.items, self.images, self.links = base, "", [], [], [], [], []
        self.drop, self.pre, self.in_title, self.li, self.main = 0, None, False, None, 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.DROP:
            self.drop += 1
        if tag == "title" and not self.title:
            self.in_title = True
        if tag in self.BLOCK:
            self.parts.append("\n")
        if tag == "pre":
            self.pre = []
        if tag == "li":
            self.li = []
        if self.drop:
            return
        if tag == "img" and (a.get("src") or "").strip():
            self.images.append({"url": U.urljoin(self.base, a["src"]), "alt": (a.get("alt") or "").strip()})
        if tag == "a" and re.match(r"https?:|/|[\w.]", a.get("href") or ""):
            self.links.append(U.urljoin(self.base, a["href"]).split("#")[0])

    def handle_endtag(self, tag):
        if tag in self.DROP and self.drop:
            self.drop -= 1
        if tag == "title":
            self.in_title = False
        if tag == "pre" and self.pre is not None:
            t = "".join(self.pre).strip("\n")
            if t.strip() and not self.drop:
                self.codes.append(t)
            self.pre = None
        if tag == "li" and self.li is not None:
            t = re.sub(r"\s+", " ", "".join(self.li)).strip()
            if 3 < len(t) < 400 and not self.drop:
                self.items.append(t)
            self.li = None
        if tag in self.BLOCK:
            self.parts.append("\n")

    def handle_data(self, d):
        if self.in_title:
            self.title += d
            return
        if self.drop:
            return
        if self.pre is not None:
            self.pre.append(d)
            self.parts.append(d)
        else:
            self.parts.append(re.sub(r"\s+", " ", d))
        if self.li is not None:
            self.li.append(d)


def _tidy(t):
    return re.sub(r"\n\s*\n+", "\n", re.sub(r"[ \t]+\n", "\n", t)).strip()


def parse(page, url):
    m = re.search(r"<(main|article)[\s>].*?</\1>", page, re.S | re.I)
    p = _Page(url)
    try:
        if m and len(m.group(0)) > 1500:
            t = re.search(r"<title[^>]*>(.*?)</title>", page, re.S | re.I)
            p.title = H.unescape(t.group(1)) if t else ""
            p.feed(m.group(0))
        else:
            p.feed(page)
    except Exception:
        pass
    return {"title": re.sub(r"\s+", " ", p.title).strip(), "text": _tidy("".join(p.parts)), "code": p.codes, "lists": p.items, "images": p.images, "links": list(dict.fromkeys(p.links))}


_STOP = {"bg": "на и за от се не да са в с по това което като", "ru": "и в не на что с по это как для из но от его", "en": "the of and to in is that for it with as are this", "it": "il di che la e per un una sono non con del gli",
         "de": "der die und das ist nicht mit ein eine für auf den", "fr": "le la les des et est pas une pour dans que qui", "es": "el los las que de y en es una por con para no"}


def lang_of(text):
    w = re.findall(r"[^\W\d_]+", text[:6000].lower())
    if len(w) < 8:
        return ""
    if sum(c in "ыэё" for c in text[:6000].lower()) > 2:
        return "ru"
    best = max(_STOP, key=lambda l: sum(x in set(_STOP[l].split()) for x in w))
    return best if sum(x in set(_STOP[best].split()) for x in w) > len(w) * .04 else ""


# ── Търсене: всяко връща [{"url", "title", …}] ; има ли вече "text", страницата не се отваря пак ──────
def _mw(host, **p):
    """Заявка към MediaWiki; претоварената им търсачка се пита пак след малко."""
    for wait in (2, 5, 0):
        j = fetch_json(host + "/w/api.php", {"format": "json", "action": "query", **p})
        if "error" not in j:
            return j.get("query") or {}
        if not wait:
            raise Skip(j["error"].get("info", "грешка")[:80])
        time.sleep(wait)


def _wiki(name, lang, q, n):
    host = "https://%s.%s.org" % (lang, name)
    out = []
    def read(t):
        for p in _mw(host, redirects=1, prop="extracts|pageprops", explaintext=1, titles=t).get("pages", {}).values():
            if len(p.get("extract") or "") > 300 and "disambiguation" not in p.get("pageprops", {}) and p["title"] not in [x["title"] for x in out]:
                out.append({"url": host + "/wiki/" + U.quote(p["title"].replace(" ", "_")), "title": p["title"], "text": _tidy(p["extract"]), "license": "CC BY-SA 4.0"})

    read(q)                                                          # точното заглавие, после търсачката им
    if len(out) < n:
        try:
            hits = _mw(host, list="search", srsearch=q, srlimit=n).get("search", [])
        except Skip:
            if not out:
                raise
            hits = []
        for x in hits:
            if len(out) < n:
                read(x["title"])
    return out


def _web(q, n, lang):
    """Обща търсачка: Brave или Ollama с ключ от .env (scraper_brave_key / scraper_ollama_key), иначе DuckDuckGo, докато пуска."""
    k = config.get("scraper_brave_key")
    if k:
        j = fetch_json("https://api.search.brave.com/res/v1/web/search", {"q": q, "count": n}, headers={"X-Subscription-Token": k, "Accept": "application/json"})
        return [{"url": x["url"], "title": x.get("title", "")} for x in (j.get("web") or {}).get("results", [])]
    k = config.get("scraper_ollama_key")
    if k:
        j = fetch_json("https://ollama.com/api/web_search", data=json.dumps({"query": q, "max_results": min(n, 10)}).encode(), headers={"Authorization": "Bearer " + k, "Content-Type": "application/json"})
        return [{"url": x["url"], "title": x.get("title", "")} for x in j.get("results", [])]
    page = fetch("https://html.duckduckgo.com/html/", data={"q": q, "kl": lang or "wt-wt"})[0]
    urls = [U.parse_qs(U.urlparse(H.unescape(h)).query).get("uddg", [h])[0] for h in re.findall(r'class="result__a"[^>]*href="([^"]+)"', page)]
    if not urls:
        raise Skip("търсачката не пуска програми; сложи безплатен ключ в .env (scraper_brave_key или scraper_ollama_key)")
    return [{"url": u} for u in urls if "duckduckgo.com" not in u][:n]


def _stack(q, n):
    api = "https://api.stackexchange.com/2.3/"
    out = []
    for x in fetch_json(api + "search/advanced", {"q": q, "accepted": "True", "sort": "votes", "site": "stackoverflow", "pagesize": n, "filter": "withbody"}).get("items", []):
        a = fetch_json(api + "answers/%d" % x["accepted_answer_id"], {"site": "stackoverflow", "filter": "withbody"}).get("items", [{}])
        d = parse(x["body"] + "<p>Answer:</p>" + (a[0].get("body", "") if a else ""), x["link"])
        out.append({**d, "url": x["link"], "title": H.unescape(x["title"]), "license": "CC BY-SA 4.0"})
    return out


def _tatoeba(q, n, frm, to):
    out = []
    for r in fetch_json("https://tatoeba.org/en/api_v0/search", {"from": frm, "to": to, "query": q, "sort": "relevance"}).get("results", []):
        t = next((x["text"] for g in r["translations"] for x in g if x["lang"] == to), None)
        if t and len(r["text"]) < 120:
            out.append({"text": r["text"], "translation": t})
    return [{"url": "https://tatoeba.org/en/sentences/search?" + U.urlencode({"from": frm, "to": to, "query": q}), "title": "Tatoeba: " + q, "text": "\n".join(x["text"] + " — " + x["translation"] for x in out[:n * 3]), "sentences": out[:n * 3], "license": "CC BY 2.0"}] if out else []


def _commons(q, n):
    info = {"prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": 1000}
    host, cat = "https://commons.wikimedia.org", "Category:" + q[:1].upper() + q[1:]
    try:
        pages = _mw(host, generator="search", gsrnamespace=6, gsrsearch=q + " filetype:bitmap", gsrlimit=n * 2, **info).get("pages", {})
    except Skip:                                                     # претоварена: направо категорията с това име
        pages = {}
        for c in (cat, cat + "s"):
            pages = pages or _mw(host, generator="categorymembers", gcmtype="file", gcmlimit=n * 4, gcmtitle=c, **info).get("pages", {})
        if not pages:
            raise
    out = []
    for p in sorted(pages.values(), key=lambda x: x.get("index", 0)):
        i = (p.get("imageinfo") or [{}])[0]
        if not re.search(r"\.(jpe?g|png|webp)$", p["title"], re.I) or not i:
            continue
        m = i.get("extmetadata", {})
        g = lambda k: re.sub(r"\s+", " ", re.sub("<[^>]+>", "", (m.get(k) or {}).get("value", ""))).strip()
        out.append({"url": i["descriptionurl"], "title": p["title"][5:], "text": g("ImageDescription")[:500], "license": g("LicenseShortName"), "author": g("Artist")[:80],
                    "images": [{"url": i.get("thumburl") or i["url"], "alt": g("ImageDescription")[:200], "width": i.get("width")}]})
    return out[:n]


def find(source, q, n, s):
    name, _, lang = source.partition(":")
    if name in WIKIS:
        return _wiki(name, lang if re.fullmatch(r"[a-z-]{2,12}", lang) else "en", q, n)
    if name == "web":
        return _web(q, n * 2, lang)
    if name == "mdn":
        return [{"url": "https://developer.mozilla.org" + d["mdn_url"], "title": d["title"]} for d in fetch_json("https://developer.mozilla.org/api/v1/search", {"q": q, "locale": "en-US", "size": n}).get("documents", [])]
    if name == "stackoverflow":
        return _stack(q, n)
    if name == "devto":
        return [{"url": x["url"], "title": x["title"]} for x in fetch_json("https://dev.to/api/articles", {"tag": re.sub(r"\W", "", q.lower()), "top": 365, "per_page": n})]
    if name == "tatoeba":
        frm, _, to = (s.get("langs") or lang or "eng-bul").partition("-")
        return _tatoeba(q, n, frm, to)
    if name == "commons":
        return _commons(q, n)
    raise Skip("непознат източник " + source)


# ── Подбор ─────────────────────────────────────────────────────────────────
def _in(host, domains):
    return any(host == d or host.endswith("." + d) or ("." not in d and d in host) for d in (str(x).lower().removeprefix("www.").strip() for x in domains or []) if d)


def judge(it, job, terms):
    """Оценка по критериите или Skip с причина."""
    c, sk = job.get("criteria") or {}, job.get("skip") or {}
    text, title = it.get("text") or "", it.get("title") or ""
    whole = title + "\n" + text
    it["words"], it["lang"] = len(re.findall(r"\w+", text)), lang_of(text)
    if it["words"] < int(c.get("min_words") or 0):
        raise Skip("само %d думи" % it["words"])
    if c.get("langs") and it["lang"] and it["lang"] not in c["langs"]:
        raise Skip("език " + it["lang"])
    if c.get("licenses") and not any(l.lower() in (it.get("license") or "").lower() for l in c["licenses"]):
        raise Skip("лиценз: " + (it.get("license") or "неизвестен"))
    rel = content.relevance(whole, must_all=c.get("must_all"), any_of=c.get("any_of"), focus=c.get("focus"), context=c.get("context"),
                            exclude=list(sk.get("words") or []) + content.expand_topics(sk.get("topics") or []))
    if not rel["ok"]:
        raise Skip(rel.get("reason") or "не отговаря на критериите")
    it["type"] = content.classify(text, [])
    if it["type"] in (sk.get("types") or []) or (c.get("types") and it["type"] not in c["types"]):
        raise Skip("вид: %s" % it["type"])
    low, lt = whole.lower(), title.lower()
    hit = [t for t in terms if t in low]
    score = rel["score"] * 2 + (6 * len(hit) / len(terms) if terms else 0) + sum(t in lt for t in terms) + (5 if _in(it["domain"], c.get("prefer_domains")) else 0) + min(it["words"], 1500) / 750 + (4 / (it["rank"] + 1) if "rank" in it else 0)     # редът на самата търсачка също тежи
    it["score"], it["why"] = round(score, 1), ("думи от търсенето: %d от %d" % (len(hit), len(terms)) if terms else "")
    if score < float(c.get("min_score") or 0):
        raise Skip("ниска оценка %.1f" % score)
    if rel["snippet"]:
        it["snippet"] = rel["snippet"]


def _snips(text, terms, n=6):
    s = [x.strip() for x in re.split(r"(?<=[.!?])\s+|\n", text) if 30 < len(x.strip()) < 400]
    return [x for _, x in sorted(((-sum(t in x.lower() for t in terms), i), x) for i, x in enumerate(s) if any(t in x.lower() for t in terms))[:n]]


def shape(it, want, terms, max_chars):
    out = {k: it[k] for k in ("url", "domain", "title", "source", "query", "lang", "words", "type", "score", "why", "snippet", "license", "author") if it.get(k) not in (None, "")}
    text = it.get("text") or ""
    for w in want:
        if w == "text":
            out[w] = text[:max_chars]
        elif w == "snippets":
            out[w] = _snips(text, terms)
        elif w in ("emails", "phones"):
            out[w] = sorted({x["value"] for x in collect_from(text, w)})
        else:
            out[w] = (it.get(w) or [])[:60]
    return out


def run(job, on_progress=None):
    say = on_progress or (lambda m: None)
    crit, sk = job.get("criteria") or {}, job.get("skip") or {}
    want = [w for w in (job.get("extract") or ["text"]) if w in EXTRACT] or ["text"]
    top, per, chars = max(1, min(int(job.get("max") or 10), 200)), max(1, min(int(job.get("per_search") or 3), 20)), int(job.get("max_chars") or 8000)
    todo = [{"source": s, "q": q} for q in job.get("queries") or [] for s in job.get("sources") or ["web", "wikipedia"]] + [s for s in job.get("searches") or [] if isinstance(s, dict) and s.get("q")]
    urls = [u for u in job.get("urls") or [] if isinstance(u, str) and u.startswith("http")]
    if not todo and not urls:
        raise ValueError("няма какво да търси: дай queries, searches или urls")
    skipped, notes, seen, items = [], [], set(), [{"url": u, "source": "url"} for u in urls]
    with cf.ThreadPoolExecutor(6) as ex:
        def one(s):
            try:
                r = find(str(s.get("source") or "web"), str(s["q"]).strip(), per, s)[:per * 2 if str(s.get("source") or "web").startswith("web") else per]
                say("търси %s „%s“: %d" % (s.get("source"), s["q"], len(r)))
                return [{**x, "source": s.get("source") or "web", "query": s["q"], "rank": i} for i, x in enumerate(r)], None
            except Skip as e:
                return [], "%s „%s“: %s" % (s.get("source"), s["q"], e)
            except Exception as e:
                return [], "%s „%s“: %s" % (s.get("source"), s["q"], type(e).__name__)
        for r, note in ex.map(one, todo):
            items += r
            if note:
                notes.append(note)
        fresh = []
        for it in items:
            it["domain"] = (U.urlparse(it["url"]).hostname or "").lower().removeprefix("www.")
            if it["url"] in seen:
                continue
            seen.add(it["url"])
            why = "прескочен сайт" if _in(it["domain"], sk.get("domains")) else "не е от избраните сайтове" if crit.get("only_domains") and not _in(it["domain"], crit["only_domains"]) else "прескочен адрес" if any(str(x).lower() in it["url"].lower() for x in sk.get("urls") or []) else ""
            skipped.append({"url": it["url"], "why": why}) if why else fresh.append(it)

        def load(it):
            try:
                words = {w for w in re.findall(r"\w{3,}", str(it.get("query") or " ".join(job.get("queries") or [])).lower())}
                if "text" not in it:
                    if not allowed(it["url"]):
                        raise Skip("сайтът не пуска програми (robots.txt)")
                    page, final, kind = fetch(it["url"])
                    if "html" not in kind and "text" not in kind:
                        raise Skip("не е страница: " + kind)
                    d = parse(page, final) if "html" in kind else {"text": _tidy(page), "title": ""}
                    it.update({**d, "title": d["title"] or it.get("title") or ""})
                judge(it, job, sorted(words))
                say("✓ %.1f %s" % (it["score"], it["url"]))
                return shape(it, want, sorted(words), chars), None
            except Skip as e:
                return None, {"url": it["url"], "why": str(e)}
            except Exception as e:
                return None, {"url": it["url"], "why": type(e).__name__}
        good = []
        for r, no in ex.map(load, fresh):
            good.append(r) if r else skipped.append(no)
    good.sort(key=lambda x: -x["score"])
    out, per_dom, cap = [], {}, int(crit.get("max_per_domain") or 2)
    for r in good:                                                   # най-добрите, но не всичко от един сайт
        if per_dom.get(r["domain"], 0) >= cap and r["domain"] not in ("commons.wikimedia.org", "tatoeba.org"):   # там всичко е на един адрес
            skipped.append({"url": r["url"], "why": "вече има %d от този сайт" % cap})
        elif len(out) < top:
            per_dom[r["domain"]] = per_dom.get(r["domain"], 0) + 1
            out.append(r)
    return {"ok": True, "count": len(out), "results": out, "skipped": skipped, "notes": notes}


def main():
    for s in (sys.stdout, sys.stderr, sys.stdin):
        s.reconfigure(encoding="utf-8")
    a = argparse.ArgumentParser(description="Универсален търсач: какво да търси, къде, какво да извлича, какво да прескача и по какво да подбира.")
    many = lambda s: [x.strip() for x in s.split(",") if x.strip()]
    a.add_argument("--job", help="файл със задачата (JSON) или - за стандартния вход")
    a.add_argument("--query", action="append", default=[], help="какво да търси (може няколко пъти)")
    a.add_argument("--url", action="append", default=[], help="готова страница, без търсене")
    a.add_argument("--sources", type=many, help="къде: " + ",".join(SOURCES))
    a.add_argument("--extract", type=many, help="какво да извлече: " + ",".join(EXTRACT))
    for n, h in (("domains", "сайтове"), ("words", "страници с тези думи"), ("urls", "адреси, които съдържат това"), ("types", "видове съдържание"), ("topics", "готови теми, напр. crime")):
        a.add_argument("--skip-" + n, type=many, default=[], help="да прескача: " + h)
    for n, h in (("must-all", "думи, които трябва да ги има всичките"), ("any-of", "поне една от тези думи"), ("focus", "тези думи…"), ("context", "…в едно изречение с тези"), ("types", "видове: recipe,news,howto…"), ("langs", "езици: bg,en,it…"), ("only-domains", "само от тези сайтове"), ("prefer-domains", "предпочитани сайтове"), ("licenses", "напр. CC BY,CC0")):
        a.add_argument("--" + n, type=many, default=[], help="подбор: " + h)
    a.add_argument("--min-words", type=int, default=0); a.add_argument("--min-score", type=float, default=0); a.add_argument("--max-per-domain", type=int, default=2)
    a.add_argument("--max", type=int, default=10); a.add_argument("--per-search", type=int, default=3); a.add_argument("--out", help="файл за резултата (иначе на екрана)")
    o = a.parse_args()
    if o.job:
        job = json.loads(sys.stdin.read() if o.job == "-" else open(o.job, encoding="utf-8").read())
    else:
        job = {"queries": o.query, "urls": o.url, "sources": o.sources, "extract": o.extract, "max": o.max, "per_search": o.per_search,
               "skip": {k: getattr(o, "skip_" + k) for k in ("domains", "words", "urls", "types", "topics")},
               "criteria": {k: getattr(o, k) for k in ("must_all", "any_of", "focus", "context", "types", "langs", "only_domains", "prefer_domains", "licenses", "min_words", "min_score", "max_per_domain")}}
    try:
        res = run(job, lambda m: print(m, file=sys.stderr))
    except ValueError as e:
        a.error(str(e))
    text = json.dumps(res, ensure_ascii=False, indent=1)
    if o.out:
        open(o.out, "w", encoding="utf-8").write(text)
        print("%d резултата, прескочени %d → %s" % (res["count"], len(res["skipped"]), o.out))
    else:
        print(text)
    for n in res["notes"]:
        print("! " + n, file=sys.stderr)


if __name__ == "__main__":
    main()
