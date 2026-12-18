"""Переписывает разделы js/puzzles.js по итогам аудита и проверенным пулам.

    tools/.venv/bin/python tools/puzzlegen/apply.py [--dry]

Для каждого раздела: задачи, прошедшие аудит, остаются (прогресс ученика не теряется),
не прошедшие убираются, на их место берутся проверенные задачи из out/pool-<тема>.json
и out/games-<тема>.json с близким рейтингом. Новые разделы (NEW_SETS) создаются целиком.
Из EXTRA_PUZZLES убираются задачи, не прошедшие аудит.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import PUZZLES_JS, ROOT, read_sets  # noqa: E402
from motifs import THEMES, Puzzle  # noqa: E402

OUT = os.path.join(ROOT, "tools", "puzzlegen", "out")

NEW_SETS = {
    # id: (после какого раздела, заголовок, иконка, текст, сколько задач)
    "checkcapture": ("material", "Взятие с шахом", "+", "Забери фигуру так, чтобы заодно объявить шах: соперник не успеет отыграться.", 30),
    "trade": ("checkcapture", "Выгодный размен", "⚖", "Фигура защищена, но твоя дешевле: бери, даже если тебя заберут в ответ.", 30),
}


def load(name):
    p = os.path.join(OUT, name)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else []


def row(p):
    return json.dumps([p["id"], p["fen"], p["moves"], int(p["rating"])], ensure_ascii=False, separators=(",", ":"))


def pick(pool, ratings, used):
    """Для каждого нужного рейтинга — ближайшая по рейтингу свободная задача пула."""
    out = []
    for r in ratings:
        best = min((p for p in pool if p["id"] not in used), key=lambda p: abs(p["rating"] - r), default=None)
        if best is None:
            break
        used.add(best["id"])
        out.append(best)
    return out


def spread(lo, hi, n):
    return [round(lo + (hi - lo) * i / max(1, n - 1)) for i in range(n)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    audit = json.load(open(os.path.join(OUT, "audit.json"), encoding="utf-8"))
    sets, extra = read_sets()
    used = {r[0] for rs in sets.values() for r in rs} | {r[0] for r in extra}
    src = open(PUZZLES_JS, encoding="utf-8").read()
    report = []

    def pool_for(t):
        return load(f"pool-{t}.json") + load(f"games-{t}.json")

    for sid, rows_ in sets.items():
        res = {r["id"]: r for r in audit.get(sid, [])}
        if not res:
            continue
        # прошла аудит движком и подходит под текущие правила темы
        good = lambda r: res.get(r[0], {}).get("ok") and THEMES[sid](Puzzle(*r))[0]  # noqa: E731
        keep = [r for r in rows_ if good(r)]
        drop = [r for r in rows_ if not good(r)]
        if not drop:
            report.append(f"{sid}: все {len(rows_)} подходят")
            continue
        fresh = pick(pool_for(sid), [int(r[3]) for r in drop], used)
        allrows = [json.dumps(list(r[:3]) + [int(r[3])], ensure_ascii=False, separators=(",", ":")) for r in keep] + [row(p) for p in fresh]
        allrows.sort(key=lambda s: json.loads(s)[3])
        report.append(f"{sid}: оставлено {len(keep)}, убрано {len(drop)}, добавлено {len(fresh)}")
        body = "".join(f"      {x},\n" for x in allrows)
        src = re.sub(r"(id: '" + sid + r"', title: [^\n]*\n(?:[^\n]*\n)*?    puzzles: \[\n)(.*?)(    \],)", lambda m: m.group(1) + body + m.group(3), src, count=1, flags=re.S)

    for sid, (after, title, icon, text, n) in NEW_SETS.items():
        if f"id: '{sid}'" in src:
            continue
        pool = sorted(pool_for(sid), key=lambda p: p["rating"])
        if not pool:
            continue
        lo, hi = pool[0]["rating"], pool[-1]["rating"]
        fresh = sorted(pick(pool, spread(lo, hi, n), used), key=lambda p: p["rating"])
        body = "".join(f"      {row(p)},\n" for p in fresh)
        block = (f"  {{\n    id: '{sid}', title: '{title}', icon: '{icon}', mate: false,\n"
                 f"    text: '{text}',\n    puzzles: [\n{body}    ],\n  }},\n")
        m = re.search(r"  \{\n    id: '" + after + r"'.*?\n    \],\n  \},\n", src, re.S)
        src = src[: m.end()] + block + src[m.end():]
        report.append(f"{sid}: новый раздел, {len(fresh)} задач")

    bad_extra = {r["id"] for k, rs in audit.items() if k.endswith("(extra)") for r in rs if not r["ok"]}
    bad_extra |= {pid for pid, fen, mv, rt, t in extra if t in THEMES and not THEMES[t](Puzzle(pid, fen, mv, rt))[0]}
    if bad_extra:
        lines = src.split("\n")
        start = next(i for i, l in enumerate(lines) if l.startswith("export const EXTRA_PUZZLES"))
        lines = lines[:start] + [l for l in lines[start:] if not any(f'["{b}"' in l for b in bad_extra)]
        # на место убранных — проверенные задачи той же темы с близким рейтингом
        add = []
        for pid, fen, mv, rt, t in extra:
            if pid in bad_extra:
                add += [(t, p) for p in pick(pool_for(t), [int(rt)], used)]
        end = max(i for i, l in enumerate(lines) if l.startswith("  [\""))
        lines = lines[: end + 1] + [f"  {row(p)[:-1]},\"{t}\"]," for t, p in add] + lines[end + 1:]
        src = "\n".join(lines)
        report.append(f"EXTRA_PUZZLES: убрано {len(bad_extra)}, добавлено {len(add)}")

    print("\n".join(report))
    if not a.dry:
        open(PUZZLES_JS, "w", encoding="utf-8").write(src)


if __name__ == "__main__":
    main()
