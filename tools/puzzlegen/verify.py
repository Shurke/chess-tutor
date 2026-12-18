"""Проверка задачи движком Stockfish.

Что проверяется:
  1. каждый ход ученика в решении — лучший ход движка, и он единственный:
     второй по силе ход заметно хуже и сам не выигрывает (для матов — второй ход не матует
     так же быстро);
  2. материал не отыгрывается: после последнего хода решения движок играет за обе стороны
     ещё несколько полуходов, и выигрыш материала (против позиции до ошибки соперника)
     сохраняется;
  3. итоговая оценка — явный перевес ученика.
"""
from __future__ import annotations

import shutil

import chess
import chess.engine

from motifs import Puzzle, gain

WIN = 200        # сантипешки: «выигрывающий» ход
GAP = 200        # насколько лучший ход должен быть лучше второго
TAIL_PLIES = 8   # сколько полуходов движок доигрывает после решения


def engine(threads=1, hash_mb=64):
    path = shutil.which("stockfish") or "/opt/homebrew/bin/stockfish"
    e = chess.engine.SimpleEngine.popen_uci(path)
    e.configure({"Threads": threads, "Hash": hash_mb})
    return e


def score(info, me):
    return info["score"].pov(me)


def verify(p: Puzzle, eng, nodes=1_500_000, mate=0, by_eval=False):
    """Возвращает (ok, причина, данные). by_eval: итог решает оценка движка, а не счёт
    материала (жертвы, эндшпиль: проходная, цугцванг)."""
    lim = chess.engine.Limit(nodes=nodes)
    data = {}
    for i in range(0, len(p.line), 2):
        b = p.boards[i]
        want = p.line[i]
        n_legal = b.legal_moves.count()
        infos = eng.analyse(b, lim, multipv=min(2, n_legal))
        best = infos[0]["pv"][0]
        s1 = score(infos[0], p.me)
        if best != want:
            # при мате допускаем, что движок нашёл тот же мат другим путём, только если наш ход тоже матует так же быстро
            alt = eng.analyse(b, lim, root_moves=[want])
            sa = score(alt, p.me)
            if not (s1.is_mate() and sa.is_mate() and sa.mate() == s1.mate()):
                return False, f"ход {i // 2 + 1}: движок предпочитает {b.san(best)}, а не {b.san(want)}", data
            # мат одним ходом приложение засчитывает любой; иначе два одинаково быстрых мата — неоднозначность
            if s1.mate() != 1:
                return False, f"ход {i // 2 + 1}: есть второй мат {b.san(best)}", data
        if len(infos) > 1:
            s2 = score(infos[1], p.me)
            alt_move = infos[1]["pv"][0]
            if s1.is_mate():
                if not mate and not s2.is_mate() and s2.score() >= WIN:
                    return False, f"ход {i // 2 + 1}: {b.san(alt_move)} тоже выигрывает ({s2})", data
                if s1.mate() == 1:
                    pass  # любой мат в 1 засчитывается
                elif s2.is_mate() and s2.mate() <= s1.mate() + (0 if mate else 1) and s2.mate() > 0:
                    return False, f"ход {i // 2 + 1}: второй мат {b.san(alt_move)} (мат в {s2.mate()})", data
            else:
                c1, c2 = s1.score(), s2.score(mate_score=100000)
                if c2 >= WIN or c1 - c2 < GAP:
                    return False, f"ход {i // 2 + 1}: {b.san(alt_move)} тоже хорош ({c2:+} против {c1:+})", data
            if i == 0:
                data["second"] = str(s2)
        if i == 0:
            data["eval"] = str(s1)
            if mate and not (s1.is_mate() and s1.mate() == mate):
                return False, f"движок видит {s1}, а не мат в {mate}", data
            if not s1.is_mate() and s1.score() < WIN:
                return False, f"после хода перевес мал ({s1.score():+})", data
    if p.final.is_checkmate():
        return True, "мат", data
    # доигрываем: не отыгрывает ли соперник материал
    b = p.final.copy()
    g0 = gain(p)
    worst = g0
    for _ in range(TAIL_PLIES):
        if b.is_game_over():
            break
        r = eng.play(b, chess.engine.Limit(nodes=nodes // 3))
        b.push(r.move)
        if b.turn == p.me:  # после хода соперника
            worst = min(worst, gain(p, b))
    end = eng.analyse(b, chess.engine.Limit(nodes=nodes // 2))
    data["tail_gain"] = worst
    data["final_eval"] = str(score(end, p.me))
    if not by_eval and gain(p, b) < 2 and not score(end, p.me).is_mate():
        return False, f"материал отыгрывается: через {TAIL_PLIES} полуходов выигрыш +{gain(p, b)}", data
    if score(end, p.me).score(mate_score=100000) < WIN:
        return False, f"в итоге перевес мал ({score(end, p.me)})", data
    return True, f"выигрыш +{gain(p, b)}", data
