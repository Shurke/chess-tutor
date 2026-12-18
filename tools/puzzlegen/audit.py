"""Аудит задач приложения: соответствует ли каждая задача теме своего раздела.

    tools/.venv/bin/python tools/puzzlegen/audit.py [--sets fork,pin] [--extra]

Пишет отчёт в tools/puzzlegen/out/audit.json и печатает сводку.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, check_many, dump, read_sets  # noqa: E402
from motifs import THEMES  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", default="")
    ap.add_argument("--extra", action="store_true", help="проверить и EXTRA_PUZZLES")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--nodes", type=int, default=1_500_000)
    a = ap.parse_args()
    sets, extra = read_sets()
    want = set(a.sets.split(",")) if a.sets else set(THEMES)
    jobs = [(s, *row, "") for s, rows in sets.items() if s in want for row in rows]
    if a.extra:
        jobs += [(t, pid, fen, mv, r, "extra") for pid, fen, mv, r, t in extra if t in want]
    res = defaultdict(list)
    for i, (job, ok, why, data) in enumerate(check_many(jobs, a.workers, a.nodes, ordered=True)):
        if i % 50 == 0:
            print(f"  {i}/{len(jobs)}", flush=True)
        key = job[0] + (" (extra)" if job[5] == "extra" else "")
        res[key].append({"id": job[1], "ok": ok, "why": why, **data})
    os.makedirs(os.path.join(ROOT, "tools", "puzzlegen", "out"), exist_ok=True)
    path = os.path.join(ROOT, "tools", "puzzlegen", "out", "audit.json")
    old = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    dump(path, {**old, **res})  # перепроверенные разделы заменяют старые записи
    for k, rows in res.items():
        bad = [r for r in rows if not r["ok"]]
        print(f"{k}: {len(rows) - len(bad)}/{len(rows)} подходят")
        for why, n in Counter(r["why"].split(":")[0] + ": " + r["why"].split(":", 1)[1].split("(")[0].strip()[:50] for r in bad).most_common(4):
            print(f"   {n:3} × {why}")


if __name__ == "__main__":
    main()
