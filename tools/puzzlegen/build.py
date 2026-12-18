"""Генератор задач по темам из базы Lichess (позиции из реальных партий, CC0).

    tools/.venv/bin/python tools/puzzlegen/build.py --csv ~/chess-data/lichess_db_puzzle.csv \
        --themes material,checkcapture --per-bucket 6

1. Отбор: популярность, число решений, надёжность рейтинга.
2. Классификация каждой позиции своими правилами (motifs.py) — метки Lichess не используются.
3. Проверка Stockfish (verify.py): единственный выигрывающий ход, материал не отыгрывается.
4. Результат: tools/puzzlegen/out/pool-<тема>.json — проверенные задачи по корзинам рейтинга.
"""
from __future__ import annotations

import argparse
import csv
import os
import random
import sys
from collections import defaultdict
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, check_many, dump, read_sets  # noqa: E402
from motifs import THEMES, Puzzle  # noqa: E402

OUT = os.path.join(ROOT, "tools", "puzzlegen", "out")


def rows(path, a):
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rating = int(r["Rating"])
            if not (a.min_rating <= rating < a.max_rating):
                continue
            if int(r["Popularity"]) < a.min_pop or int(r["NbPlays"]) < a.min_plays or int(r["RatingDeviation"]) > 90:
                continue
            if len(r["Moves"].split()) > 8:
                continue
            yield (r["PuzzleId"], r["FEN"], r["Moves"], rating, r["Themes"])


_themes = None


def _cls_init(themes):
    global _themes
    _themes = themes


def classify(row):
    try:
        p = Puzzle(*row)
    except Exception:  # noqa: BLE001
        return row, []
    out = []
    for t in _themes:
        try:
            if THEMES[t](p)[0]:
                out.append(t)
        except Exception:  # noqa: BLE001
            pass
    return row, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=os.path.expanduser("~/chess-data/lichess_db_puzzle.csv"))
    ap.add_argument("--themes", default=",".join(THEMES))
    ap.add_argument("--min-rating", type=int, default=400)
    ap.add_argument("--max-rating", type=int, default=2000)
    ap.add_argument("--min-pop", type=int, default=85)
    ap.add_argument("--min-plays", type=int, default=300)
    ap.add_argument("--per-bucket", type=int, default=6, help="сколько проверенных задач нужно на 100 пунктов рейтинга")
    ap.add_argument("--workers", type=int, default=7)
    ap.add_argument("--nodes", type=int, default=1_500_000)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    themes = a.themes.split(",")
    sets, extra = read_sets()
    used = {r[0] for rows_ in sets.values() for r in rows_} | {r[0] for r in extra}

    # 1–2. отбор и классификация
    cand = defaultdict(lambda: defaultdict(list))  # тема -> корзина -> [row]
    n = 0
    with Pool(a.workers, initializer=_cls_init, initargs=(themes,)) as pool:
        for row, ts in pool.imap_unordered(classify, rows(a.csv, a), chunksize=500):
            n += 1
            if n % 200000 == 0:
                print(f"  разобрано {n}", {t: sum(map(len, cand[t].values())) for t in themes}, flush=True)
            if row[0] in used:
                continue
            for t in ts:
                cand[t][row[3] // 100].append(row)
    print(f"разобрано позиций: {n}")

    # 3. проверка движком: по корзинам, пока не наберём per-bucket
    rnd = random.Random(a.seed)
    os.makedirs(OUT, exist_ok=True)
    for t in themes:
        jobs = []
        for bucket, rs in cand[t].items():
            rnd.shuffle(rs)
            jobs += [(t, *r) for r in rs[: a.per_bucket * 4]]  # с запасом: часть отсеет движок
        good, why_bad = defaultdict(list), defaultdict(int)
        for job, ok, why, data in check_many(jobs, a.workers, a.nodes):
            b = job[4] // 100
            if ok and len(good[b]) < a.per_bucket:
                good[b].append({"id": job[1], "fen": job[2], "moves": job[3], "rating": job[4], "why": why, **data})
            elif not ok:
                why_bad[why.split("(")[0][:60]] += 1
        pool_ = sorted((p for g in good.values() for p in g), key=lambda p: p["rating"])
        dump(os.path.join(OUT, f"pool-{t}.json"), pool_)
        total = sum(len(v) for v in cand[t].values())
        print(f"{t}: кандидатов {total}, проверено {len(jobs)}, годных {len(pool_)}")
        for w, k in sorted(why_bad.items(), key=lambda x: -x[1])[:5]:
            print(f"   {k:4} × {w}")


if __name__ == "__main__":
    main()
