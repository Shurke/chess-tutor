"""Общее: чтение задач из js/puzzles.js, параллельная проверка."""
from __future__ import annotations

import json
import os
import re
from multiprocessing import Pool

from motifs import THEMES, Puzzle

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PUZZLES_JS = os.path.join(ROOT, "js", "puzzles.js")
ROW = re.compile(r'\["([^"]+)","([^"]+)","([^"]+)",(\d+)(?:,"([^"]+)")?\]')


def read_sets(path=PUZZLES_JS):
    """{set_id: [(id, fen, moves, rating)]} и EXTRA как [(id, fen, moves, rating, theme)]."""
    src = open(path, encoding="utf-8").read()
    sets = {}
    for m in re.finditer(r"id: '(\w+)', title: '([^']*)'.*?puzzles: \[(.*?)\n    \],", src, re.S):
        sets[m.group(1)] = [r.groups()[:4] for r in ROW.finditer(m.group(3))]
    extra_src = src[src.index("export const EXTRA_PUZZLES"):]
    extra = [r.groups() for r in ROW.finditer(extra_src)]
    return sets, extra


_eng = None


def _init(nodes):
    global _eng, _nodes
    from verify import engine
    _eng = engine()
    _nodes = nodes


def _check(job):
    from verify import verify
    theme, pid, fen, moves, rating, tags = job
    try:
        p = Puzzle(pid, fen, moves, rating, tags)
    except Exception as e:  # noqa: BLE001
        return job, False, f"ошибка разбора: {e}", {}
    ok, why = THEMES[theme](p)
    if not ok:
        return job, False, "тема: " + why, {}
    mate = int(theme[-1]) if theme in ("mate1", "mate2", "mate3") else 0
    try:
        ok, why2, data = verify(p, _eng, nodes=_nodes, mate=mate, by_eval=theme in ("decoy", "endgame"))
    except Exception as e:  # noqa: BLE001
        return job, False, f"движок: {e}", {}
    return job, ok, (why + "; " + why2) if ok else "движок: " + why2, data


def check_many(jobs, workers=6, nodes=1_500_000, ordered=False):
    with Pool(workers, initializer=_init, initargs=(nodes,)) as pool:
        it = pool.imap(_check, jobs) if ordered else pool.imap_unordered(_check, jobs, chunksize=4)
        yield from it


def dump(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
