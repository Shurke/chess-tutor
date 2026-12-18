"""Классификация задачи по учебной теме — без движка, только правила шахмат.

Задача в формате Lichess: FEN до хода соперника и строка ходов UCI; первый ход
делает соперник, дальше ученик и соперник по очереди, последний ход — ученика.
Каждая функция темы получает Puzzle и отвечает «подходит / нет» с причиной.
"""
from __future__ import annotations

import chess

VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 100}
SLIDERS = (chess.BISHOP, chess.ROOK, chess.QUEEN)


class Puzzle:
    def __init__(self, pid: str, fen: str, moves: str, rating: int, tags: str = ""):
        self.id, self.fen, self.rating = pid, fen, int(rating)
        self.tags = set(tags.split())
        self.start = chess.Board(fen)  # до ошибки соперника
        ms = [chess.Move.from_uci(u) for u in moves.split()]
        self.setup, self.line = ms[0], ms[1:]
        self.board = self.start.copy()
        self.board.push(self.setup)  # позиция, которую видит ученик
        self.me = self.board.turn
        # все позиции по ходу решения: boards[i] — перед ходом line[i]
        self.boards = [self.board.copy()]
        for m in self.line:
            b = self.boards[-1].copy()
            b.push(m)
            self.boards.append(b)
        self.final = self.boards[-1]

    @property
    def student_moves(self):
        return self.line[0::2]

    def uci(self) -> str:
        return " ".join(m.uci() for m in [self.setup, *self.line])


def material(b: chess.Board, color: bool) -> int:
    return sum(VAL[p.piece_type] for p in b.piece_map().values() if p.color == color and p.piece_type != chess.KING)


def balance(b: chess.Board, me: bool) -> int:
    return material(b, me) - material(b, not me)


def gain(p: Puzzle, b: chess.Board | None = None) -> int:
    """Сколько материала ученик выиграл относительно позиции ДО ошибки соперника.
    Так отсекаются «отыгрыши»: соперник взял фигуру, ученик просто забрал обратно."""
    return balance(b or p.final, p.me) - balance(p.start, p.me)


def can_be_taken(b: chess.Board, sq: int) -> bool:
    """Может ли сторона, которая ходит в b, легально взять фигуру на sq."""
    return any(m.to_square == sq for m in b.legal_moves if b.is_capture(m))


def captured_piece(b: chess.Board, m: chess.Move):
    if b.is_en_passant(m):
        return chess.Piece(chess.PAWN, not b.turn)
    return b.piece_at(m.to_square)


def targets(b: chess.Board, sq: int) -> list[int]:
    """Цели фигуры на sq (b — после её хода): король под шахом, фигуры дороже нападающего,
    незащищённые фигуры (не пешки)."""
    me = b.piece_at(sq)
    out = []
    for t in b.attacks(sq):
        q = b.piece_at(t)
        if not q or q.color == me.color:
            continue
        if q.piece_type == chess.KING:
            out.append(t)
        elif q.piece_type == chess.PAWN:
            continue
        elif VAL[q.piece_type] > VAL[me.piece_type] or not b.attackers(q.color, t):
            out.append(t)
    return out


# ---------------------------------------------------------------- темы

def t_material(p: Puzzle):
    """Уровень 1. Незащищённая фигура: первый ход ученика берёт фигуру (не пешку), без шаха,
    и взявшую фигуру нечем забрать. Чистый выигрыш минимум фигуры. Если в решении есть
    второй ход, выигрыш к нему сохраняется."""
    if len(p.line) not in (1, 3):
        return False, "решение длиннее двух ходов"
    if p.board.is_check():
        return False, "ученик под шахом: ход вынужденный"
    m, b = p.line[0], p.board
    cap = captured_piece(b, m)
    if not cap or cap.piece_type == chess.PAWN:
        return False, "первый ход не берёт фигуру"
    if b.gives_check(m):
        return False, "взятие с шахом (это другая тема)"
    if can_be_taken(p.boards[1], m.to_square):
        return False, "взявшую фигуру можно забрать"
    if gain(p, p.boards[1]) < 2 or gain(p) < 2:
        return False, f"это отыгрыш, а не выигрыш (баланс +{gain(p, p.boards[1])})"
    return True, f"{chess.piece_name(cap.piece_type)} без защиты"


def t_checkcapture(p: Puzzle):
    """Уровень 2. Взятие с шахом: ученик берёт фигуру с шахом, и забрать взявшего нельзя
    (или ответное взятие ему ничего не даёт: соперник сначала уходит от шаха)."""
    if len(p.line) not in (1, 3):
        return False, "решение длиннее двух ходов"
    if p.board.is_check():
        return False, "ученик под шахом: ход вынужденный"
    m, b = p.line[0], p.board
    cap = captured_piece(b, m)
    if not cap or cap.piece_type == chess.PAWN:
        return False, "первый ход не берёт фигуру"
    if not b.gives_check(m):
        return False, "взятие без шаха"
    if p.final.is_checkmate():
        return False, "это мат (тема «мат»)"
    if len(p.line) == 3 and p.line[1].to_square == m.to_square:
        return False, "взявшую фигуру забирают в ответ"
    if gain(p) < 2:
        return False, f"нет выигрыша материала (+{gain(p)})"
    return True, f"{chess.piece_name(cap.piece_type)} с шахом"


def t_trade(p: Puzzle):
    """Уровень 3. Выгодный размен: ученик берёт защищённую фигуру более дешёвой фигурой.
    Соперник может отыграть, но остаётся в минусе."""
    if len(p.line) not in (1, 3):
        return False, "решение длиннее двух ходов"
    if p.board.is_check():
        return False, "ученик под шахом: ход вынужденный"
    m, b = p.line[0], p.board
    cap = captured_piece(b, m)
    mover = b.piece_at(m.from_square)
    if not cap or cap.piece_type == chess.PAWN:
        return False, "первый ход не берёт фигуру"
    if VAL[cap.piece_type] - VAL[mover.piece_type] < 2:
        return False, "берущая фигура не дешевле взятой"
    if not can_be_taken(p.boards[1], m.to_square):
        return False, "фигура не защищена (это тема «бери»)"
    if gain(p) < 2:
        return False, f"нет выигрыша материала (+{gain(p)})"
    return True, f"{chess.piece_name(mover.piece_type)} берёт {chess.piece_name(cap.piece_type)}"


def mate_in_one(p: Puzzle):
    """Мат одним ходом — тема раздела «Мат в 1 ход», а не тактики."""
    return len(p.line) == 1 and p.final.is_checkmate()


def t_fork(p: Puzzle):
    """Вилка: первый ход ученика нападает минимум на две цели, а следующий его ход забирает
    одну из них (или ставит мат)."""
    if mate_in_one(p):
        return False, "мат в 1 ход"
    if len(p.line) < 3:
        return False, "нет хода после вилки"
    m = p.line[0]
    after = p.boards[1]
    ts = targets(after, m.to_square)
    if len(ts) < 2:
        return False, f"целей {len(ts)}"
    m2 = p.line[2]
    if not (m2.to_square in ts or p.boards[3].is_checkmate()):
        return False, "второй ход не забирает цель вилки"
    if not p.final.is_checkmate() and gain(p) < 2:
        return False, f"вилка не выигрывает материал (+{gain(p)})"
    names = [chess.piece_name(after.piece_at(t).piece_type) for t in ts]
    return True, f"{chess.piece_name(after.piece_at(m.to_square).piece_type)}: {', '.join(names)}"


def _ray_behind(b: chess.Board, frm: int, first: int):
    """Следующая фигура за first на линии от frm (или None)."""
    df = chess.square_file(first) - chess.square_file(frm)
    dr = chess.square_rank(first) - chess.square_rank(frm)
    sf, sr = (df > 0) - (df < 0), (dr > 0) - (dr < 0)
    f, r = chess.square_file(first) + sf, chess.square_rank(first) + sr
    while 0 <= f < 8 and 0 <= r < 8:
        sq = chess.square(f, r)
        if b.piece_at(sq):
            return sq
        f, r = f + sf, r + sr
    return None


def pins_by(b: chess.Board, sq: int):
    """Связки, которые создаёт дальнобойная фигура на sq: [(связанная, за ней)]."""
    me = b.piece_at(sq)
    if not me or me.piece_type not in SLIDERS:
        return []
    out = []
    for t in b.attacks(sq):
        x = b.piece_at(t)
        if not x or x.color == me.color or x.piece_type == chess.KING:
            continue
        y_sq = _ray_behind(b, sq, t)
        if y_sq is None:
            continue
        y = b.piece_at(y_sq)
        if y.color == me.color:
            continue
        # проверяем, что фигура на sq бьёт именно по этой линии (ладья — не по диагонали)
        bb = b.copy()
        bb.remove_piece_at(t)
        if y_sq not in bb.attacks(sq):
            continue
        if y.piece_type == chess.KING or VAL[y.piece_type] > VAL[x.piece_type]:
            out.append((t, y_sq))
    return out


def t_pin(p: Puzzle):
    """Связка: первый ход связывает фигуру соперника (с королём или с более ценной фигурой),
    либо нападает на уже связанную фигуру более дешёвой; дальше связанная фигура
    (или та, что за ней) теряется."""
    if mate_in_one(p):
        return False, "мат в 1 ход"
    m, b = p.line[0], p.board
    after = p.boards[1]
    pinned = pins_by(after, m.to_square)
    hit = set()
    for x, y in pinned:
        hit |= {x, y}
    if not pinned:
        # нападение на фигуру, уже связанную с королём, более дешёвой фигурой
        mover = after.piece_at(m.to_square)
        for t in after.attacks(m.to_square):
            x = after.piece_at(t)
            if x and x.color != p.me and x.piece_type != chess.KING and after.is_pinned(not p.me, t) \
                    and VAL[x.piece_type] > VAL[mover.piece_type]:
                hit.add(t)
    if not hit:
        return False, "нет связки"
    later = [mv.to_square for mv in p.student_moves[1:]]
    if not (hit & set(later)) and not (len(p.line) == 1 and gain(p) >= 2):
        return False, "связанная фигура не теряется"
    if not p.final.is_checkmate() and gain(p) < 2:
        return False, f"нет выигрыша материала (+{gain(p)})"
    return True, "связка"


def t_xray(p: Puzzle):
    """Открытое нападение или линейный удар.
    Открытое: ход открывает линию другой фигуре ученика, и та нападает на ценную цель.
    Линейный удар: дальнобойная фигура нападает на короля/ферзя/ладью, за которой стоит
    ещё одна фигура, и следующим ходом её забирают."""
    if mate_in_one(p):
        return False, "мат в 1 ход"
    m, b = p.line[0], p.board
    after = p.boards[1]
    before_att = {s: set(b.attacks(s)) for s in b.pieces(chess.BISHOP, p.me) | b.pieces(chess.ROOK, p.me) | b.pieces(chess.QUEEN, p.me)}
    for s, old in before_att.items():
        if s == m.from_square:
            continue
        for t in set(after.attacks(s)) - old:
            x = after.piece_at(t)
            if x and x.color != p.me and (x.piece_type == chess.KING or VAL[x.piece_type] >= 3):
                if p.final.is_checkmate() or gain(p) >= 2:
                    return True, "открытое нападение"
    mover = after.piece_at(m.to_square)
    if mover.piece_type in SLIDERS and len(p.line) >= 3:
        for t in after.attacks(m.to_square):
            v = after.piece_at(t)
            if not v or v.color == p.me or v.piece_type not in (chess.KING, chess.QUEEN, chess.ROOK):
                continue
            w = _ray_behind(after, m.to_square, t)
            if w is not None and after.piece_at(w).color != p.me and p.line[2].to_square == w:
                if gain(p) >= 2 or p.final.is_checkmate():
                    return True, "линейный удар"
    return False, "нет открытого нападения или линейного удара"


def t_decoy(p: Puzzle):
    """Жертва и отвлечение: первый ход отдаёт материал (минимум 2 пешки по ценности),
    соперник по решению забирает жертву, а итог — мат или решающий перевес (проверяет движок)."""
    if len(p.line) < 3:
        return False, "нет продолжения после жертвы"
    m, b = p.line[0], p.board
    mover = b.piece_at(m.from_square)
    cap = captured_piece(b, m)
    given = VAL[mover.piece_type] - (VAL[cap.piece_type] if cap else 0)
    if mover.piece_type == chess.PAWN or given < 2:
        return False, "первый ход ничего не отдаёт"
    reply = p.line[1]
    if reply.to_square != m.to_square:
        return False, "соперник не принимает жертву"
    # окупается ли жертва (мат, материал или проходная), решает движок: verify(..., by_eval=True)
    return True, f"жертва: {chess.piece_name(mover.piece_type)}"


def t_mate(n):
    def f(p: Puzzle):
        if len(p.line) != 2 * n - 1:
            return False, f"ходов ученика {(len(p.line) + 1) // 2}, нужно {n}"
        if not p.final.is_checkmate():
            return False, "не мат"
        return True, f"мат в {n}"
    return f


def t_endgame(p: Puzzle):
    """Эндшпиль: у каждой стороны кроме пешек не больше двух фигур общей ценностью до 10
    (две ладьи, ладья и лёгкая, ферзь)."""
    b = p.board
    for c in (chess.WHITE, chess.BLACK):
        pieces = material(b, c) - len(b.pieces(chess.PAWN, c))
        count = sum(len(b.pieces(t, c)) for t in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN))
        if pieces > 10 or count > 2:
            return False, "слишком много фигур для эндшпиля"
    if not p.final.is_checkmate() and gain(p) < 1 and len(p.line) < 3:
        return False, "нет результата"
    return True, "эндшпиль"


THEMES = {
    "material": t_material,
    "checkcapture": t_checkcapture,
    "trade": t_trade,
    "fork": t_fork,
    "pin": t_pin,
    "xray": t_xray,
    "decoy": t_decoy,
    "mate1": t_mate(1),
    "mate2": t_mate(2),
    "mate3": t_mate(3),
    "endgame": t_endgame,
}
