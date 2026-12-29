# -*- coding: utf-8 -*-
# Version: 1.0253
"""Проверка на task.py без интернет: python test_task.py"""
import json, sys, threading, urllib.request
sys.dont_write_bytecode = True
sys.stdout.reconfigure(encoding="utf-8")
import task

BODY = "<html><title>%s</title><nav>меню хазарт</nav><main>%s</main></html>"
LONG = "Функцията е парче код, което се извиква по име и връща резултат. " * 30
SITE = {
    "https://a.com/1": BODY % ("Функции в Python", "<p>" + LONG + "</p><pre>def f():\n    return 1</pre><ul><li>първа точка от списъка</li></ul><img src='/x.png' alt='схема'><a href='/2'>още</a> пиши на ivan@a.com"),
    "https://a.com/2": BODY % ("Функции", "<p>" + LONG + "</p>"), "https://a.com/3": BODY % ("Функции пак", "<p>" + LONG + "</p>"),
    "https://b.com/1": BODY % ("Функции и казино", "<p>казино " + LONG + "</p>"), "https://c.com/1": BODY % ("Кратко", "<p>функция</p>"),
    "https://en.d.com/1": BODY % ("Functions", "<p>" + "The function is a part of the code and it is called with a name in the program. " * 20 + "</p>"),
    "https://no.com/1": BODY % ("Функции", LONG), "https://pinterest.com/1": BODY % ("Функции", LONG),
}
real_fetch, real_find = task.fetch, task.find


def fake(url, **k):
    if url.endswith("/robots.txt"):
        return ("User-agent: *\nDisallow: /" if "no.com" in url else ""), url, "text/plain"
    if url not in SITE:
        raise task.Skip("отговор 404")
    return SITE[url], url, "text/html"


ok = bad = 0


def test(name, f):
    global ok, bad
    try:
        f(); ok += 1; print("  ✓ " + name)
    except Exception as e:
        bad += 1; print("  ✗ %s — %s: %s" % (name, type(e).__name__, e))


def job(**k):
    task.fetch, task.find = fake, lambda s, q, n, o: [{"url": u, "title": ""} for u in SITE]
    task._robots.clear()
    try:
        return task.run({"queries": ["функции код"], "sources": ["web"], "per_search": 20, **k})
    finally:
        task.fetch, task.find = real_fetch, real_find


def why(r, u):
    return next(x["why"] for x in r["skipped"] if x["url"] == u)


def t_skip():
    r = job(skip={"domains": ["pinterest"], "words": ["казино"]}, criteria={"min_words": 50, "langs": ["bg"]})
    assert [x["url"] for x in r["results"]][0] == "https://a.com/1" and r["count"] == 2, r["results"]
    assert why(r, "https://pinterest.com/1") == "прескочен сайт" and "казино" in why(r, "https://b.com/1") and "думи" in why(r, "https://c.com/1")
    assert why(r, "https://en.d.com/1") == "език en" and "robots" in why(r, "https://no.com/1") and "вече има" in why(r, "https://a.com/3")


def t_extract():
    r = job(queries=[], urls=["https://a.com/1"], extract=["text", "code", "lists", "images", "links", "emails", "snippets"])["results"][0]
    assert r["code"] == ["def f():\n    return 1"] and r["lists"] == ["първа точка от списъка"] and r["images"][0]["url"] == "https://a.com/x.png"
    assert r["links"] == ["https://a.com/2"] and r["emails"] == ["ivan@a.com"] and "хазарт" not in r["text"]


def t_pick():
    r = job(criteria={"only_domains": ["b.com", "c.com"]}); assert {x["domain"] for x in r["results"]} == {"b.com", "c.com"}
    r = job(criteria={"prefer_domains": ["b.com"], "must_all": ["резултат"]}); assert r["results"][0]["domain"] == "b.com"
    assert job(max=1)["count"] == 1 and job(criteria={"max_per_domain": 3, "only_domains": ["a.com"]})["count"] == 3


def t_inner():
    for u in ("http://127.0.0.1/", "http://localhost/", "http://192.168.1.1/", "http://169.254.169.254/", "file:///c:/x", "http://[::1]/", "https://a.com:8443/"):
        r = task.run({"urls": [u]}) if u.startswith("http") else None
        assert r is None or (r["count"] == 0 and r["skipped"]), u


def t_server():
    import server, config
    from http.server import ThreadingHTTPServer
    s = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler); threading.Thread(target=s.serve_forever, daemon=True).start()
    def post(d):
        q = urllib.request.Request("http://127.0.0.1:%d/task" % s.server_port, data=json.dumps(d).encode(), headers={"Authorization": "Bearer " + (config.API_TOKEN or "")})
        try:
            with urllib.request.urlopen(q) as r: return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
    assert post({})[0] == 400
    c, r = post({"urls": ["http://127.0.0.1/"]}); assert c == 200 and r["ok"] and r["count"] == 0
    s.shutdown()


test("прескача сайтове, думи, езици, кратки и забранени страници и казва защо", t_skip)
test("извлича текст, код, списъци, картинки, връзки и имейли", t_extract)
test("подбира: само от, предпочитани, задължителни думи, брой от един сайт", t_pick)
test("не отваря този компютър и вътрешната мрежа", t_inner)
test("през сървъра: POST /task", t_server)
print("\n== Общо: %d успешни, %d провалени ==" % (ok, bad)); sys.exit(1 if bad else 0)
