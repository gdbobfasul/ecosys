#!/usr/bin/env python3
"""Сглобява учебните планове от папка content/ и графика от config.json.

Учебни дни: понеделник, сряда, четвъртък — нов материал; събота и неделя — практикум
и преговор на материала от седмицата (генерират се автоматично). Почивни: вторник и петък.
При празник урокът се отлага за следващия учебен ден — всички дати се пресмятат предварително.

Резултат:
  data/courses.js       — данни за приложението (index.html)
  data/courses.json     — същите данни за други програми
  data/calendar_*.csv   — график по дати за всяка група (за Excel)
  data/exams.csv        — всички изпити с дати
  ../../shared/courses.json — уроците за програмите (без дати: те смятат датите сами от началото на всеки курс)

Стартиране:  python3 build.py
"""
import copy
import csv
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "content"
OUT = ROOT / "data"

WD = {"понеделник": 0, "вторник": 1, "сряда": 2, "четвъртък": 3,
      "петък": 4, "събота": 5, "неделя": 6}
WD_NAME = ["понеделник", "вторник", "сряда", "четвъртък", "петък", "събота", "неделя"]
LANGS = ("english", "italian", "bulgarian")
EXAM_PREFIXES = ("ИЗПИТ:", "ТЕСТ:", "ЗАЩИТА:")

PRACTICE_TASK = {
    "programming": "Реши отново задачата от урок {n} „{t}“ без да гледаш решението и добави едно подобрение по избор: проверка на входа, още един случай или по-ясен изход.",
    "english": "Упражнение „Слушай и повтори“ (бутон 🎤 в платформата): мини през изреченията от урок {n} „{t}“, после напиши 5 свои изречения с нови думи от седмицата и ги кажи на глас.",
    "italian": "Упражнение „Слушай и повтори“ (бутон 🎤 в платформата): мини през италианските изречения от урок {n} „{t}“, после напиши 5 свои изречения с нови думи от седмицата и ги кажи на глас.",
    "bulgarian": "Упражнение „Слушай и повтори“ (бутон 🎤 в платформата): мини през болгарските фрази от урок {n} „{t}“, после напиши 5 свои изречения на български с нови думи от седмицата и ги кажи на глас.",
    "ai": "Приложи наученото в урок {n} „{t}“ върху своя реална задача от работата или живота и сравни резултата с предишния си опит.",
}
REVIEW_TASK = {
    "programming": "Изпълни поне 4 от задачите за упражнение на екрана и качи решенията в GitHub в папка за седмицата.",
    "english": "Мини-тест: отговори на 5 от въпросите за преговор с примерни изречения на английски и ги кажи на глас в упражнението „Слушай и повтори“.",
    "italian": "Мини-тест: отговори на 5 от въпросите за преговор с примерни изречения на италиански и ги кажи на глас в упражнението „Слушай и повтори“.",
    "bulgarian": "Мини-тест: отговори на 5 от въпросите за преговор с примерни изречения на български и ги кажи на глас в упражнението „Слушай и повтори“.",
    "ai": "Мини-тест: отговори писмено на 5 от въпросите за преговор и покажи с един асистент пример за един от тях.",
}


def parse(files, pool=None):
    """Формат: # месец | заглавие, ## урок, ### слайд, - точка, ```код```, ! задача, @ домашно.
    С pool (вече прочетени месеци):  # 14 | = 101 взема цял месец,  ## = Заглавие взема един урок."""
    months, lesson, slide, code = [], None, None, None
    by_month = {m["month"]: m for m in pool or []}
    by_title = {}
    for m in pool or []:
        for les in m["lessons"]:
            if les["title"] in by_title:
                raise ValueError(f"два урока с едно заглавие: {les['title']}")
            by_title[les["title"]] = les
    for name in files:
        for raw in (CONTENT / name).read_text(encoding="utf-8").splitlines():
            line = raw.rstrip("\n")
            if code is not None:
                if line.strip() == "```":
                    slide["blocks"].append({"type": "code", "text": "\n".join(code)})
                    code = None
                else:
                    code.append(line)
                continue
            if line.startswith("```"):
                if slide is None:
                    slide = {"title": "", "blocks": []}
                    lesson["slides"].append(slide)
                code = []
            elif line.startswith("# "):
                num, title = line[2:].split("|", 1)
                if title.strip().startswith("= "):
                    months.append(dict(copy.deepcopy(by_month[int(title.strip()[2:])]), month=int(num)))
                    lesson = slide = None
                    continue
                months.append({"month": int(num), "title": title.strip(), "lessons": [], "homework": [], "weekend": []})
                lesson = slide = None
            elif line.startswith("## = "):
                if line[5:].strip() not in by_title:
                    raise ValueError(f"{name}: няма такъв урок: {line[5:]}")
                months[-1]["lessons"].append(copy.deepcopy(by_title[line[5:].strip()]))
                lesson = slide = None
            elif line.startswith("## "):
                title = line[3:].strip()
                kind = "exam" if title.upper().startswith(EXAM_PREFIXES) else "lesson"
                lesson = {"title": title, "type": kind, "slides": [], "task": None}
                if title.upper().startswith("УИКЕНД:"):
                    lesson["title"] = title.split(":", 1)[1].strip()
                    lesson["type"] = "practice"
                    months[-1]["weekend"].append(lesson)
                else:
                    months[-1]["lessons"].append(lesson)
                slide = None
            elif line.startswith("### "):
                slide = {"title": line[4:].strip(), "blocks": []}
                lesson["slides"].append(slide)
            elif line.startswith("- "):
                if slide is None:
                    slide = {"title": "", "blocks": []}
                    lesson["slides"].append(slide)
                if not slide["blocks"] or slide["blocks"][-1]["type"] != "bullets":
                    slide["blocks"].append({"type": "bullets", "items": []})
                slide["blocks"][-1]["items"].append(line[2:].strip())
            elif line.startswith("! "):
                lesson["task"] = line[2:].strip()
            elif line.startswith("@ "):
                months[-1]["homework"].append(line[2:].strip())
            elif line.strip():
                raise ValueError(f"{name}: неразпознат ред: {line!r}")
    return months


def holiday_set(cfg, first_year, years=4):
    days = set()
    for y in range(first_year, first_year + years):
        for md in cfg["holidays"]:
            m, d = map(int, md.split("-"))
            days.add(dt.date(y, m, d))
    for s in cfg.get("extra_holidays", []):
        days.add(dt.date.fromisoformat(s))
    return days


def weekend_lessons(key, week_core, core, day_name, month):
    """Генерира урок за събота (практикум) или неделя (преговор) от уроците през седмицата."""
    lessons = [core[i] for i in week_core]
    nums = [core[i]["n"] for i in week_core]
    exams = [l for l in lessons if l["type"] == "exam"]
    study = [l for l in lessons if l["type"] != "exam"] or lessons
    if day_name == "събота":
        if exams:
            ex = exams[0]
            title = f"Разбор: {ex['title'].split(':', 1)[-1].strip()}"
            slides = [{"title": "Разбор на резултатите", "blocks": [{"type": "bullets", "items": [
                "Резултатите и честите грешки — общо за групата",
                "Разбор на всяка част на изпита/теста стъпка по стъпка",
                "Какво да се повтори преди следващия етап"]}]}]
            for s in ex["slides"]:
                slides.append(s)
            task = "Поправи своите грешки от изпита/теста и запиши правилното решение с кратко обяснение."
        else:
            title = "Практикум на седмицата: " + "; ".join(l["title"] for l in study)
            slides = [{"title": "Какво учихме тази седмица", "blocks": [{"type": "bullets", "items": [
                f"Урок {l['n']}: {l['title']}" for l in lessons]}]}]
            for l in study:
                first = next((s for s in l["slides"] if any(bl["type"] == "code" for bl in s["blocks"])),
                             next((s for s in l["slides"] if s["blocks"]), None))
                if first:
                    slides.append({"title": f"Повторение: {l['title']}", "blocks": first["blocks"]})
            slides.append({"title": "Практика: задачите от седмицата", "blocks": [{"type": "bullets", "items": [
                f"Урок {l['n']}: {l['task']}" for l in study if l["task"]]}]})
            last = study[-1]
            task = PRACTICE_TASK.get(key, PRACTICE_TASK["programming"]).format(n=last["n"], t=last["title"])
        kind = "practice"
    elif key not in LANGS:
        rng = f"{nums[0]}–{nums[-1]}" if len(nums) > 1 else str(nums[0])
        title = f"Задачи за упражнение: уроци {rng}"
        items = []
        for l in study:
            for s in l["slides"]:
                if s["title"] and len(items) < 8:
                    items.append((f"Опиши в таблица или схема на компютъра: {s['title']} (урок {l['n']})" if l['title'].startswith("Хардуер") else f"Напиши кратък пример с код, който показва: {s['title']} (урок {l['n']})"))
        slides = [{"title": "Задачи за упражнение (изпълняват се на компютъра)", "blocks": [{"type": "bullets", "items": items}]},
                  {"title": "Домашното от четвъртък", "blocks": [{"type": "bullets", "items": [
                      "Работа по домашното на компютъра",
                      "Въпросите се изпращат писмено в чата на курса",
                      "Проверка на домашното — в понеделник"]}]}]
        task = REVIEW_TASK.get(key, REVIEW_TASK["programming"])
        kind = "review"
    else:
        title = "Преговор и консултация: уроци " + (f"{nums[0]}–{nums[-1]}" if len(nums) > 1 else str(nums[0]))
        questions = []
        for l in study:
            for s in l["slides"]:
                if s["title"] and len(questions) < 8:
                    questions.append(f"Обясни със свои думи: {s['title']} (урок {l['n']})")
        slides = [{"title": "Въпроси за преговор", "blocks": [{"type": "bullets", "items": questions}]},
                  {"title": "Консултация", "blocks": [{"type": "bullets", "items": [
                      "Въпроси по материала от седмицата",
                      "Помощ за домашното от четвъртък (проверка в понеделник)",
                      "Кратко обобщение: 3 неща, които запомних тази седмица"]}]}]
        task = REVIEW_TASK.get(key, REVIEW_TASK["programming"])
        kind = "review"
    return {"title": title, "type": kind, "slides": slides, "task": task, "month": month,
            "monthTitle": core[week_core[-1]]["monthTitle"], "sources": nums}


def schedule(key, start, core, ccfg, holidays, pools, wpools):
    core_days = [WD[w] for w in ccfg["weekdays"]]
    wk_days = [WD[w] for w in ccfg.get("weekend", [])]
    entries, ci = [], 0
    week = start - dt.timedelta(days=start.weekday())
    pending_hw, warnings = None, []
    pools = {m: list(p) for m, p in pools.items()}
    wpools = {m: list(p) for m, p in wpools.items()}
    while ci < len(core):
        week_core = []
        for wd in sorted(core_days):
            d = week + dt.timedelta(days=wd)
            if d < start or d in holidays or ci >= len(core):
                continue
            les = core[ci]
            e = {"date": d.isoformat(), "weekday": WD_NAME[wd], "kind": "core", "i": ci,
                 "homework": None, "reviewText": None}
            if pending_hw:
                e["reviewText"] = pending_hw
                pending_hw = None
            if wd == WD["четвъртък"] and pools.get(les["month"]):
                e["homework"] = pools[les["month"]].pop(0)
                pending_hw = e["homework"]
            entries.append(e)
            week_core.append(ci)
            ci += 1
        if week_core and ci < len(core):
            for wd in sorted(wk_days):
                d = week + dt.timedelta(days=wd)
                if d in holidays:
                    continue
                mon = core[week_core[-1]]["month"]
                if wpools.get(mon):
                    gen = dict(wpools[mon].pop(0), month=mon, monthTitle=core[week_core[-1]]["monthTitle"])
                else:
                    gen = weekend_lessons(key, week_core, core, WD_NAME[wd], mon)
                entries.append({"date": d.isoformat(), "weekday": WD_NAME[wd], "kind": "weekend",
                                "lesson": gen, "homework": None, "reviewText": None})
        week += dt.timedelta(days=7)
    # неизползвани домашни (месецът е имал по-малко четвъртъци) — добавят се към последното домашно от месеца
    for m, left in pools.items():
        if not left:
            continue
        target = None
        for e in entries:
            if e["kind"] == "core" and e["homework"] and core[e["i"]]["month"] <= m:
                target = e
        if target is None:
            warnings.append(f"{key}: месец {m} — {len(left)} домашни без четвъртък")
            continue
        target["homework"] += " Допълнително: " + " ".join(left)
    pending = None
    for e in entries:
        if e["kind"] != "core":
            continue
        e["reviewText"] = pending
        pending = e["homework"] if e["homework"] else None
    for n, e in enumerate(entries, start=1):
        e["no"] = n
    return entries, warnings


def build_course(key, ccfg, cfg):
    months = parse(ccfg["files"], parse(ccfg["pool"]) if ccfg.get("pool") else None)
    kind = ccfg.get("kind", key)
    errors, warnings, core = [], [], []
    for m in months:
        if len(m["lessons"]) != ccfg["lessons_per_month"]:
            errors.append(f"{key}: месец {m['month']} има {len(m['lessons'])} урока (нужни {ccfg['lessons_per_month']})")
        for les in m["lessons"]:
            if les["type"] == "lesson" and not les["task"]:
                errors.append(f"{key}: урок без задача: {les['title']}")
            les["month"], les["monthTitle"] = m["month"], m["title"]
            core.append(les)
    for i, les in enumerate(core, start=1):
        les["n"], les["id"] = i, f"{key}-{i:03d}"
    pools = {m["month"]: m["homework"] for m in months}
    wpools = {m["month"]: m["weekend"] for m in months}
    groups = []
    for g in ccfg["groups"]:
        start = dt.date.fromisoformat(g["start"])
        until = dt.date.fromisoformat(g["repeat_until"]) if g.get("repeat_until") else start
        while start <= until:
            hol = holiday_set(cfg, start.year)
            entries, warn = schedule(kind, start, core, ccfg, hol, pools, wpools)
            warnings += warn
            name = g["name"] if not g.get("repeat_until") else f"Курс от {dt.date.fromisoformat(entries[0]['date']):%d.%m.%Y}"
            groups.append({"name": name, "start": g["start"] if not g.get("repeat_until") else entries[0]["date"], "entries": entries})
            nxt = dt.date.fromisoformat(entries[-1]["date"]) + dt.timedelta(days=1)
            while nxt.weekday() != 0:
                nxt += dt.timedelta(days=1)
            start = nxt
            if not g.get("repeat_until"):
                break
    return {"key": key, "title": ccfg["title"], "time": ccfg["time"], "weekdays": ccfg["weekdays"],
            "weekend": ccfg.get("weekend", []), "lessons": core, "groups": groups,
            "_club": {"language": kind in LANGS, "homework": pools, "weekendLessons": wpools,
                      "practiceTask": PRACTICE_TASK.get(kind, PRACTICE_TASK["programming"]),
                      "reviewTask": REVIEW_TASK.get(kind, REVIEW_TASK["programming"])}}, errors, warnings


def main():
    cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("calendar_*.csv"):
        old.unlink()
    courses, errors, warnings = [], [], []
    for key, ccfg in cfg["courses"].items():
        c, e, w = build_course(key, ccfg, cfg)
        courses.append(c); errors += e; warnings += w
    club = {"holidays": cfg["holidays"], "extraHolidays": cfg.get("extra_holidays", []), "courses": []}
    for c in courses:
        extra = c.pop("_club")
        club["courses"].append({**{k: v for k, v in c.items() if k != "groups"}, **extra})
    (ROOT.parents[1] / "shared" / "courses.json").write_text(json.dumps(club, ensure_ascii=False), encoding="utf-8")
    data = {"generated": dt.datetime.now().isoformat(timespec="seconds"),
            "restDays": cfg["rest_days"], "courses": courses}
    js = json.dumps(data, ensure_ascii=False)
    (OUT / "courses.json").write_text(js, encoding="utf-8")
    (OUT / "courses.js").write_text("window.SCHOOL = " + js + ";\n", encoding="utf-8")

    with open(OUT / "exams.csv", "w", newline="", encoding="utf-8-sig") as fx:
        wx = csv.writer(fx, delimiter=";")
        wx.writerow(["Курс", "Група", "Дата", "Ден", "Час", "Занятие №", "Изпит"])
        for c in courses:
            t = f"{c['time'][0]}–{c['time'][1]}"
            for g in c["groups"]:
                with open(OUT / f"calendar_{c['key']}_{g['entries'][0]['date']}.csv", "w", newline="", encoding="utf-8-sig") as f:
                    w = csv.writer(f, delimiter=";")
                    w.writerow(["№", "Дата", "Ден", "Час", "Месец", "Вид", "Тема", "Домашно"])
                    for e in g["entries"]:
                        les = c["lessons"][e["i"]] if e["kind"] == "core" else e["lesson"]
                        kind = {"exam": "изпит/тест", "lesson": "нов материал", "practice": "практикум", "review": "преговор"}[les["type"]]
                        w.writerow([e["no"], e["date"], e["weekday"], t, les["month"], kind, les["title"], e["homework"] or ""])
                        if les["type"] == "exam":
                            wx.writerow([c["title"], g["name"], e["date"], e["weekday"], t, e["no"], les["title"]])
    for c in courses:
        g = c["groups"][0]
        print(f"{c['title']}: {len(c['lessons'])} урока с нов материал, {len(g['entries'])} занятия общо, "
              f"групи: {len(c['groups'])}, {g['entries'][0]['date']} -> {g['entries'][-1]['date']}")
    for w in sorted(set(warnings)):
        print(" ! ", w)
    if errors:
        print("\nГРЕШКИ:")
        for e in errors:
            print(" -", e)
        sys.exit(1)


if __name__ == "__main__":
    main()
