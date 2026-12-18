"""Задачи прямо из партий: «соперник только что ошибся — накажи одним ходом».

    tools/.venv/bin/python tools/puzzlegen/games.py --pgn ~/chess-data/g2014-01.pgn.zst \
        --themes material,checkcapture,trade --want 200

Идём по партиям Lichess (лицензия CC0), в каждой позиции после хода соперника ищем
взятие, которое по правилам подходит к теме (motifs.py), затем проверяем движком
(verify.py): взятие — единственный сильный ход, материал не отыгрывается.
Рейтинг задачи оценивается по простым признакам (у таких задач нет рейтинга Lichess).
"""
from __future__ import annotations

import argparse
import io
import os
import sys
from collections import defaultdict
from multiprocessing import Pool

import chess
import chess.pgn
import zstandard

sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, check_many, dump  # noqa: E402
from motifs import THEMES, VAL, Puzzle  # noqa: E402

OUT = os.path.join(ROOT, "tools", "puzzlegen", "out")


def pgn_games(path):
    raw = open(path, "rb")
    stream = zstandard.ZstdDecompressor().stream_reader(raw) if path.endswith(".zst") else raw
    text = io.TextIOWrapper(stream, encoding="utf-8", errors="replace")
    buf = []
    for line in text:  # текст партии целиком: разбирают его рабочие процессы
        if line.startswith("[Event ") and buf:
            yield "".join(buf)
            buf = []
        buf.append(line)
    if buf:
        yield "".join(buf)


def estimate_rating(p: Puzzle) -> int:
    """Грубая оценка сложности: чем больше фигур на доске и чем дальше бьющая фигура,
    тем труднее заметить взятие. Взятие с шахом и выгодный размен — следующие уровни."""
    m = p.line[0]
    b = p.board
    pieces = len(b.piece_map())
    dist = chess.square_distance(m.from_square, m.to_square)
    mover = b.piece_at(m.from_square).piece_type
    r = 450 + pieces * 12 + dist * 25
    if mover == chess.KNIGHT:
        r += 60
    if mover == chess.KING:
        r -= 40
    if b.is_check():
        r -= 50
    return int(round(r / 10) * 10)


def positions(g, min_ply=8):
    """(id, fen до хода соперника, ход соперника, позиция ученика)."""
    site = g.headers.get("Site", "").rsplit("/", 1)[-1]
    if g.headers.get("Variant", "Standard") != "Standard" or not site:
        return
    b = g.board()
    prev_fen = None
    for ply, mv in enumerate(g.mainline_moves()):
        prev_fen = b.fen()
        b.push(mv)
        if ply + 1 < min_ply:
            continue
        yield f"g{site}{ply + 1}", prev_fen, mv, b


def scan(pgn_text):
    """Для одной партии: кандидаты (тема, id, fen, ходы)."""
    g = chess.pgn.read_game(io.StringIO(pgn_text))
    out = []
    if g is None:
        return out
    seen = set()
    for pid, fen, setup, b in positions(g):
        for m in b.legal_moves:
            if not b.is_capture(m):
                continue
            cap = b.piece_at(m.to_square)
            if not cap or cap.piece_type == chess.PAWN:
                continue
            try:
                p = Puzzle(pid, fen, f"{setup.uci()} {m.uci()}", 0)
            except Exception:  # noqa: BLE001
                continue
            for t in _themes:
                if t not in seen and THEMES[t](p)[0]:
                    out.append((t, pid, fen, p.uci()))
                    seen.add(t)  # из одной партии — не больше одной задачи на тему
        if len(seen) == len(_themes):
            break
    return out


_themes = None


def _init(themes):
    global _themes
    _themes = themes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pgn", default=os.path.expanduser("~/chess-data/g2014-01.pgn.zst"))
    ap.add_argument("--themes", default="material,checkcapture,trade")
    ap.add_argument("--games", type=int, default=6000)
    ap.add_argument("--want", type=int, default=200, help="сколько проверенных задач на тему")
    ap.add_argument("--workers", type=int, default=7)
    ap.add_argument("--nodes", type=int, default=1_500_000)
    a = ap.parse_args()
    themes = a.themes.split(",")

    cand = defaultdict(list)
    n = 0
    def limited():
        for i, g in enumerate(pgn_games(a.pgn)):
            if i >= a.games:
                return
            yield g
    with Pool(a.workers, initializer=_init, initargs=(themes,)) as pool:
        for res in pool.imap_unordered(scan, limited(), chunksize=50):
            n += 1
            for t, *row in res:
                cand[t].append(row)
            if n % 5000 == 0:
                print(f"  партий {n}:", {t: len(v) for t, v in cand.items()}, flush=True)
    os.makedirs(OUT, exist_ok=True)
    for t in themes:
        jobs = [(t, pid, fen, mv, 0, "") for pid, fen, mv in cand[t][: a.want * 4]]
        good, bad = [], defaultdict(int)
        for job, ok, why, data in check_many(jobs, a.workers, a.nodes):
            if ok:
                p = Puzzle(job[1], job[2], job[3], 0)
                good.append({"id": job[1], "fen": job[2], "moves": job[3], "rating": estimate_rating(p), "why": why, **data})
            else:
                bad[why.split("(")[0][:60]] += 1
        good.sort(key=lambda x: x["rating"])
        dump(os.path.join(OUT, f"games-{t}.json"), good)
        print(f"{t}: кандидатов {len(cand[t])}, проверено {len(jobs)}, годных {len(good)}")
        for w, k in sorted(bad.items(), key=lambda x: -x[1])[:5]:
            print(f"   {k:4} × {w}")


if __name__ == "__main__":
    main()
