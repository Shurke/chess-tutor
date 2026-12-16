// Тренажёр дебютов: небольшой репертуар для начинающих и интервальное повторение линий.
// Только данные и чистые функции (без DOM) — их проверяет test/run.js.
//
// Дебют — это несколько линий (вариантов). Линия — строка ходов в стандартной записи (SAN, латиницей).
// Пояснения к ходам хранятся в notes по ключу «все ходы до этого хода включительно», поэтому общие начала
// линий объясняются один раз. Тест проверяет, что каждый ход легален и у каждого хода есть пояснение.
import * as C from './chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const OPENINGS = [
  {
    id: 'italian', show: 5, side: 'w', icon: '♗', name: 'Итальянская партия',
    text: 'Белые быстро развивают фигуры и нацеливают слона на самое слабое поле чёрных — f7. Спокойный и понятный дебют, с которого начинают почти все.',
    ideas: ['Пешка e4 в центре, позже c3 и d4', 'Слон c4 смотрит на f7', 'Рокировка в первые 6–7 ходов', 'Ладья e1 поддерживает центр'],
    lines: [
      { name: 'Джуоко пиано', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3' },
      { name: 'Защита двух коней: 4.d3', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3' },
      { name: 'Атака на f7: 4.Кg5', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5' },
    ],
    notes: {
      'e4': 'Пешка занимает центр и открывает дорогу ферзю и слону f1. Лучший первый ход для начинающих.',
      'e4 e5': 'Чёрные тоже ставят пешку в центр.',
      'e4 e5 Nf3': 'Конь развивается и сразу нападает на пешку e5. Развитие с угрозой — лучший вид хода в дебюте.',
      'e4 e5 Nf3 Nc6': 'Чёрные защищают пешку конём и сами развиваются.',
      'e4 e5 Nf3 Nc6 Bc4': 'Слон встаёт на c4 и смотрит на f7: это поле защищает только король.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5': 'Чёрные отвечают зеркально: их слон смотрит на слабое поле f2.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3': 'Пешка c3 готовит d4: с ней белые смогут построить большой центр.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6': 'Конь развивается и нападает на пешку e4.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3': 'Спокойно защищаем e4 пешкой. Белые не спешат: сначала закончим развитие.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6': 'Чёрные укрепляют центр и открывают слона c8.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O': 'Рокировка: король уходит в безопасность, ладья подключается к игре.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O': 'Чёрные тоже прячут короля.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1': 'Ладья встаёт на линию e и поддерживает пешку e4.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6': 'Ход a6 оставляет слону отступление на a7: если белые сыграют d4, он не потеряет время.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3': 'Слон заранее уходит с c4: здесь его не разменяет конь a5 и не прогонит пешка d5, а на f7 он смотрит по-прежнему.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7': 'Чёрный слон тоже отходит заранее и сохраняет диагональ на f2.',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3': 'Полезный ход: слон c8 не встанет на g4 и не свяжет коня f3. Развитие закончено, дальше план белых — d4.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6': 'Защита двух коней: чёрные сразу нападают на e4 и выводят второго коня.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3': 'Самое надёжное: пешка защищает e4, и белые не ввязываются в острую игру.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7': 'Скромно, но надёжно: слон освобождает место для рокировки.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O': 'Король — в безопасность.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O': 'Чёрные тоже рокируют.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1': 'Ладья поддерживает центр.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6': 'Чёрные укрепляют пешку e5 и открывают слона c8.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3': 'Пешка c3 готовит d4 и оставляет слону путь отхода b3–c2. Это типичная итальянская расстановка: дальше конь пойдёт b1–d2–f1–g3.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5': 'Острый ход: конь и слон вместе нападают на f7. У чёрных есть хороший ответ, но его надо знать.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5': 'Лучший ответ: пешка перекрывает диагональ слона c4.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5': 'Белые берут пешку, и диагональ на f7 снова открыта.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5': 'Конь нападает на слона. Брать на d5 конём опасно: после Кxf7 начинается атака на короля, «жареная печёнка».',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+': 'Слон уходит с шахом, не теряя времени.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6': 'Чёрные закрываются от шаха пешкой и отдают её ради быстрого развития.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6': 'Белые берут.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6': 'Чёрные отбирают пешку и нападают на слона. У белых пешка лишняя, у чёрных — быстрое развитие.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2': 'Слон отходит домой: здесь он в безопасности и прикрывает короля.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6': 'Конь g5 под ударом пешки.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3': 'Конь отступает.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4': 'Пешка снова гонит коня. За отданную пешку чёрные захватывают пространство.',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6 Nf3 e4 Ne5': 'Конь встаёт в центр, на сильное поле. Главное здесь: за пешку у чёрных инициатива, поэтому белым нужно играть точно.',
    },
  },
  {
    id: 'scotch', show: 5, side: 'w', icon: '♘', name: 'Шотландская партия',
    text: 'Белые сразу вскрывают центр ходом d4. Фигуры получают простор, а удержать пешку e5 чёрным нечем. Открытая и понятная игра.',
    ideas: ['Удар d4 на третьем ходу', 'Конь d4 в центре', 'Быстрое развитие и рокировка'],
    lines: [
      { name: 'Классический: 4…Сc5', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 O-O O-O' },
      { name: 'Вариант Мизеса: 4…Кf6', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6 b3' },
    ],
    notes: {
      'e4': 'Пешка занимает центр и открывает дорогу ферзю и слону.',
      'e4 e5': 'Чёрные тоже ставят пешку в центр.',
      'e4 e5 Nf3': 'Конь развивается и нападает на e5.',
      'e4 e5 Nf3 Nc6': 'Чёрные защищают пешку конём.',
      'e4 e5 Nf3 Nc6 d4': 'Сразу удар в центр: пешка нападает на e5, и белые не дают чёрным спокойно развиваться.',
      'e4 e5 Nf3 Nc6 d4 exd4': 'Чёрные берут: удерживать пешку e5 им неудобно.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4': 'Конь отбирает пешку и встаёт в центр. У белых свободная игра.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5': 'Слон нападает на коня d4.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3': 'Защищаем коня слоном и заодно развиваемся.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6': 'Чёрные добавляют давления: ферзь и слон вместе нападают на d4.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3': 'Пешка c3 надёжно защищает коня — теперь d4 защищён трижды.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7': 'Конь выходит на e7, чтобы не загораживать ферзя f6.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4': 'Слон занимает активную диагональ.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 O-O': 'Чёрные рокируют.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 O-O O-O': 'Белые тоже. Развитие закончено, у белых крепкий центр и больше пространства.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6': 'Чёрные развиваются и нападают на пешку e4.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6': 'Размен коней: у чёрных появятся сдвоенные пешки на линии c.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6': 'Чёрные берут пешкой b — к центру.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5': 'Пешка прогоняет коня f6 с хорошего места.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7': 'Ферзь нападает на пешку e5.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2': 'Защищаем e5 ферзём. Ферзь против ферзя — следи, чтобы линию e не вскрыли с шахом.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5': 'Конь уходит в центр.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4': 'Пешка гонит коня из центра. Белые выигрывают пространство.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6': 'Слон нападает на пешку c4, а за ней стоит ферзь e2 — это связка.',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6 b3': 'Пешка b3 защищает c4. План белых — Сb2 и Кd2, давление пешкой e5.',
    },
  },
  {
    id: 'london', show: 3, side: 'w', icon: '♖', name: 'Лондонская система',
    text: 'Белые строят одну и ту же крепкую расстановку почти против всего: d4, Сf4, e3, Кf3, c3. Мало теории и ясные планы — отличный выбор для начинающих.',
    ideas: ['Слон f4 выходит раньше пешки e3', 'Треугольник пешек c3–d4–e3', 'Конь b1 идёт на d2', 'Если слона меняют — отступить на g3'],
    lines: [
      { name: 'Против 1…d5', moves: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3' },
      { name: 'Против 1…Кf6 и g6', moves: 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5 c3' },
    ],
    notes: {
      'd4': 'Пешка в центр. В Лондонской системе белые строят крепость, и всё начинается с d4.',
      'd4 d5': 'Чёрные ставят пешку напротив.',
      'd4 d5 Bf4': 'Главный ход системы: слон выходит до пешки e3, иначе она его запрёт.',
      'd4 d5 Bf4 Nf6': 'Чёрные развивают коня.',
      'd4 d5 Bf4 Nf6 e3': 'Пешка поддерживает d4 и открывает второго слона.',
      'd4 d5 Bf4 Nf6 e3 e6': 'Чёрные открывают слона f8.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3': 'Конь — на лучшее поле.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5': 'Чёрные атакуют центр сбоку.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3': 'Треугольник c3–d4–e3: центр стоит как скала.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6': 'Ещё одна фигура против d4.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2': 'Конь идёт на d2: поле c3 занято пешкой. С d2 он поддержит продвижение e4.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6': 'Чёрные предлагают разменять слонов.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3': 'Сохраняем слона и отходим на g3. Если чёрные возьмут, после hxg3 у белых откроется линия h.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O': 'Чёрные рокируют.',
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3': 'Слон нацелен на короля чёрных. Дальше рокировка и, при случае, конь на e5.',
      'd4 Nf6': 'Чёрные развивают коня и не спешат с пешками.',
      'd4 Nf6 Bf4': 'Та же идея: слон выходит, пока пешка e3 его не заперла.',
      'd4 Nf6 Bf4 g6': 'Чёрные готовят фианкетто: слон встанет на g7.',
      'd4 Nf6 Bf4 g6 e3': 'Пешка e3 поддерживает d4.',
      'd4 Nf6 Bf4 g6 e3 Bg7': 'Слон на длинной диагонали давит на центр.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3': 'Конь развивается.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O': 'Чёрные рокируют.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2': 'Против фианкетто слону на d3 атаковать нечего, поэтому он скромно встаёт на e2 и освобождает место для рокировки.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6': 'Чёрные готовят e5.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3': 'Норка для слона: если на него нападут конём h5 или пешкой e5, он уйдёт на h2 и не разменяется.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5': 'Чёрные атакуют центр.',
      'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6 h3 c5 c3': 'И снова треугольник c3–d4–e3. Теперь рокировка — и позиция белых очень надёжна.',
    },
  },
  {
    id: 'caro', show: 4, side: 'b', icon: '♟', name: 'Защита Каро-Канн',
    text: 'Надёжный ответ на 1.e4. Ход c6 готовит d5, а слона c8 чёрные выводят раньше, чем запрут его пешкой e6.',
    ideas: ['c6 и d5 — борьба за центр', 'Слон c8 выходит до хода e6', 'Против e5 — удар c5 по пешке d4'],
    lines: [
      { name: 'Классика: 3.Кc3', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6' },
      { name: 'Продвижение: 3.e5', moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3 cxd4 cxd4 Nge7' },
      { name: 'Разменный: 3.exd5', moves: 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7' },
    ],
    notes: {
      'e4': 'Белые начинают с e4.',
      'e4 c6': 'Каро-Канн: пешка c6 готовит d5. Ход скромный, но с глубоким смыслом.',
      'e4 c6 d4': 'Белые занимают центр двумя пешками.',
      'e4 c6 d4 d5': 'Удар по центру: пешка e4 под атакой, а пешка c6 поддерживает d5.',
      'e4 c6 d4 d5 Nc3': 'Белые защищают e4 конём.',
      'e4 c6 d4 d5 Nc3 dxe4': 'Чёрные меняются в центре.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4': 'Белые берут обратно.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5': 'Главная идея Каро-Канн: слон выходит раньше, чем пешка e6 закроет ему дорогу, и сразу нападает на коня.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3': 'Конь уходит и сам нападает на слона.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6': 'Слон отступает, оставаясь на хорошей диагонали.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4': 'Белые грозят h5 и поймать слона.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6': 'Освобождаем слону поле h7: после h5 ему будет куда уйти.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3': 'Белые развиваются.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7': 'Конь не пускает белого коня на e5 и готовит Кgf6.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5': 'Белые выигрывают пространство и гонят слона.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7': 'Слон уходит на h7 — для этого и нужен был ход h6.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3': 'Белые предлагают разменять слонов.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3': 'Меняемся: самый активный слон белых уходит с доски.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3': 'Ферзь берёт обратно.',
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6': 'Теперь, когда слона уже разменяли, пешка спокойно встаёт на e6. У чёрных крепкая позиция без слабостей.',
      'e4 c6 d4 d5 e5': 'Белые продвигают пешку и захватывают пространство.',
      'e4 c6 d4 d5 e5 Bf5': 'Слон выходит до хода e6 — главная идея Каро-Канн.',
      'e4 c6 d4 d5 e5 Bf5 Nf3': 'Белые развиваются.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6': 'Теперь пешка e6: слон уже снаружи цепи.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2': 'Белые готовят рокировку.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5': 'Удар по основанию пешечной цепи, пешке d4. Это главный план против продвижения e5.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O': 'Белые рокируют.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6': 'Ещё одна фигура давит на d4.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3': 'Белые защищают d4 пешкой.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3 cxd4': 'Размен открывает чёрным линию c.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3 cxd4 cxd4': 'Белые берут пешкой.',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O Nc6 c3 cxd4 cxd4 Nge7': 'Конь развивается через e7: на f6 его прогнала бы пешка e5. Дальше он пойдёт на c8–b6 или g6, а цель всех фигур — пешка d4.',
      'e4 c6 d4 d5 exd5': 'Размен: позиция становится симметричной и спокойной.',
      'e4 c6 d4 d5 exd5 cxd5': 'Берём пешкой c — центр остаётся за нами.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3': 'Слон держит поле f5 и не даёт выйти нашему слону c8.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6': 'Конь развивается и давит на d4.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3': 'Белые защищают d4.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6': 'Конь — на лучшее поле.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4': 'Белые развивают слона.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4': 'Слон выходит с темпом: он нападает на ферзя d1.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3': 'Ферзь уходит и сам нападает на пешку b7.',
      'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4 Qb3 Qd7': 'Ферзь защищает b7. Позиция равная, у чёрных удобная игра.',
    },
  },
  {
    id: 'sicilian', show: 2, side: 'b', icon: '♝', name: 'Сицилианская защита',
    text: 'Самый популярный ответ на 1.e4. Чёрные не копируют белых, а бьют по центру сбоку пешкой c5. Игра несимметричная и боевая.',
    ideas: ['c5 борется за поле d4', 'Фланговую пешку меняем на центральную', 'Линия c — для ладьи чёрных'],
    lines: [
      { name: 'Открытый: схема Найдорфа', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O' },
      { name: 'Вариант 2.c3', moves: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7 Nxd7 Qxd7' },
    ],
    notes: {
      'e4': 'Белые начинают с e4.',
      'e4 c5': 'Сицилианская: пешка с фланга борется за поле d4.',
      'e4 c5 Nf3': 'Белые развиваются и готовят d4.',
      'e4 c5 Nf3 d6': 'Чёрные готовят развитие коня и открывают слона c8.',
      'e4 c5 Nf3 d6 d4': 'Белые вскрывают центр.',
      'e4 c5 Nf3 d6 d4 cxd4': 'Меняем фланговую пешку на центральную — в этом главная выгода Сицилианской.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4': 'Конь берёт и встаёт в центр.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6': 'Конь развивается с нападением на e4.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3': 'Белые защищают e4.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6': 'Ход Найдорфа: не пускает фигуры белых на b5 и готовит b5 у чёрных.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2': 'Спокойное развитие: белые готовят рокировку.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5': 'Пешка гонит коня из центра и берёт под контроль поле d4.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3': 'Конь отступает.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7': 'Слон освобождает место для рокировки.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O': 'Белые рокируют.',
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O': 'Чёрные тоже. Позиция равная; план чёрных — Сe6, b5 и борьба за поле d5.',
      'e4 c5 c3': 'Белые хотят построить центр ходом d4 и уйти от острой теории.',
      'e4 c5 c3 Nf6': 'Нападаем на e4: защитить её конём c3 белые уже не могут.',
      'e4 c5 c3 Nf6 e5': 'Пешка прогоняет коня.',
      'e4 c5 c3 Nf6 e5 Nd5': 'Конь встаёт в центр.',
      'e4 c5 c3 Nf6 e5 Nd5 d4': 'Белые строят центр.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4': 'Меняемся в центре.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3': 'Белые не спешат брать: сначала развиваются.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6': 'Конь давит на e5 и d4.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4': 'Белые берут пешкой: теперь у них две центральные пешки.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6': 'Удар по пешке e5 — подрываем центр.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4': 'Слон нападает на коня d5.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6': 'Конь отходит и сам нападает на слона.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5': 'Слон уходит и связывает коня c6.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5': 'Берём пешку.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5': 'Конь берёт обратно и грозит взять на c6.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7': 'Слон снимает связку с коня c6.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7 Nxd7': 'Белые меняются.',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7 Nxd7 Qxd7': 'Ферзь берёт. У чёрных удобная игра против одинокой пешки d4.',
    },
  },
  {
    id: 'qgd', show: 4, side: 'b', icon: '♛', name: 'Ферзевый гамбит отказанный',
    text: 'Классический ответ на 1.d4 и 2.c4. Чёрные держат пешку d5 и строят надёжную позицию: e6, Кf6, Сe7, рокировка.',
    ideas: ['Пешка e6 держит d5', 'Связку Сg5 снимаем ходом Сe7', 'Главная забота — слон c8'],
    lines: [
      { name: 'Главный: 4.Сg5', moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6' },
      { name: 'Разменный: 4.cxd5', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nf3 Re8' },
    ],
    notes: {
      'd4': 'Белые начинают с d4.',
      'd4 d5': 'Ставим пешку напротив.',
      'd4 d5 c4': 'Ферзевый гамбит: белые предлагают пешку, чтобы увести нашу пешку из центра.',
      'd4 d5 c4 e6': 'Гамбит отказан: пешка e6 надёжно поддерживает d5. Брать на c4 тоже можно, но так проще.',
      'd4 d5 c4 e6 Nc3': 'Конь давит на d5.',
      'd4 d5 c4 e6 Nc3 Nf6': 'Конь защищает d5 и развивается.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5': 'Слон связывает коня f6: за ним стоит ферзь.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7': 'Слон закрывает ферзя — простой ответ на связку.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3': 'Белые открывают слона f1.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O': 'Король — в безопасность.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3': 'Белые развиваются.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6': 'Спрашиваем слона: размен или отступление?',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4': 'Слон отступает и сохраняет связку.',
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6': 'Система Тартаковера: слон c8 выйдет на b7, на длинную диагональ. Так решается главная задача этого дебюта — развить «плохого» слона.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5': 'Белые меняются в центре.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5': 'Берём пешкой e: слон c8 получает свободу, а центр остаётся за нами.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5': 'Слон связывает коня.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7': 'Снимаем связку.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3': 'Белые открывают второго слона.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6': 'Пешка c6 держит d5 и открывает ферзю диагональ на a5.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3': 'Слон нацелен на наш королевский фланг.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7': 'Конь развивается на d7: отсюда он поддержит коня f6, а позже сможет перейти на f8.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2': 'Ферзь вместе со слоном смотрит на h7.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O': 'Король уходит: пешку h7 защищает конь f6.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nf3': 'Белые развиваются.',
      'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2 O-O Nf3 Re8': 'Ладья встаёт на открытую линию e, а конь d7 сможет уйти на f8 защищать короля. Это знаменитая карлсбадская структура.',
    },
  },
];

// ---------------- Ходы ----------------
const SAN_RE = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?$/;
/** Найти легальный ход по записи SAN (Nf3, exd5, Nbd7, O-O, e8=Q). null — если ход невозможен. */
export function moveFromSan(st, san) {
  const s = san.replace(/[+#!?]/g, '');
  const moves = C.legalMoves(st);
  if (s === 'O-O' || s === 'O-O-O') {
    const f = s === 'O-O' ? 6 : 2;
    return moves.find((m) => m.castle && (m.to & 7) === f) || null;
  }
  const r = SAN_RE.exec(s);
  if (!r) return null;
  const [, pc = 'P', file, rank, to, promo] = r;
  const found = moves.filter((m) => m.piece.toUpperCase() === pc && C.sqName(m.to) === to
    && (!file || C.sqName(m.from)[0] === file) && (!rank || C.sqName(m.from)[1] === rank)
    && (promo ? m.promo?.toUpperCase() === promo : !m.promo));
  return found.length === 1 ? found[0] : null;
}

const RU = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };
/** Запись хода по-русски: Nf3 → Кf3, Bxc6 → Сxc6. */
export const ruSan = (san) => san.replace(/^[KQRBN]/, (p) => RU[p]).replace(/=([QRBN])/, (_, p) => `=${RU[p]}`);

const cache = new Map();
/** Разобранная линия: [{ san, m, before, after, note }], before/after — позиции до и после хода. */
export function lineSteps(o, k) {
  const key = `${o.id}:${k}`;
  if (cache.has(key)) return cache.get(key);
  const sans = o.lines[k].moves.split(' ');
  let st = C.parseFEN(START_FEN);
  const out = sans.map((san, i) => {
    const m = moveFromSan(st, san);
    if (!m) throw new Error(`${o.name}, ${o.lines[k].name}: ход ${i + 1} «${san}» невозможен`);
    const after = C.makeMove(st, m);
    const step = { san, m, before: st, after, note: o.notes[sans.slice(0, i + 1).join(' ')] || '' };
    st = after;
    return step;
  });
  cache.set(key, out);
  return out;
}

/** Номер хода для записи: 1. e4, 1… e5. */
export const moveNo = (i) => `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'}`;

export const ALL_LINES = OPENINGS.flatMap((o) => o.lines.map((l, k) => ({ id: lineId(o, k), o, k, l })));
export function lineId(o, k) { return `${o.id}:${k}`; }
export const findLine = (id) => ALL_LINES.find((x) => x.id === id) || null;

// ---------------- Интервальное повторение ----------------
// Линия попадает в повторение, когда её изучили. Каждое повторение без ошибок отодвигает следующее:
// 1, 3, 7, 14, 30 дней. Ошибка или подсказка возвращают линию на завтра. С третьего чистого повторения
// (интервал 14 дней и больше) линия считается выученной.
export const KEY = 'chess-tutor-openings';
export const INTERVALS = [1, 3, 7, 14, 30];
export const KNOWN_STAGE = 3;

export const fresh = () => ({ lines: {} });
export function load(raw) {
  let d = null;
  try { d = JSON.parse(raw || 'null'); } catch { d = null; }
  const s = { ...fresh(), ...(d && typeof d === 'object' ? d : {}) };
  if (!s.lines || typeof s.lines !== 'object') s.lines = {};
  return s;
}

/** Начало дня через days дней от t (по местному времени). */
export function dayStart(t, days = 0) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

/** Линию изучили: она встаёт в очередь повторения на завтра (если ещё не там). */
export function learn(s, id, t = Date.now()) {
  if (!s.lines[id]) s.lines[id] = { s: 0, due: dayStart(t, INTERVALS[0]), n: 0 };
  return s.lines[id];
}

/**
 * Итог проверки линии по памяти. mistakes — число ошибок и подсказок.
 * Возвращает { rec, counted }: counted — повторение было по расписанию (а не досрочная тренировка).
 */
export function drill(s, id, mistakes, t = Date.now()) {
  const was = s.lines[id];
  const rec = learn(s, id, t);
  const counted = !!was && was.due <= t;
  rec.n++;
  if (mistakes) { rec.s = 0; rec.due = dayStart(t, INTERVALS[0]); }
  else if (counted) {
    rec.s = Math.min(rec.s + 1, INTERVALS.length - 1);
    rec.due = dayStart(t, INTERVALS[rec.s]);
  }
  return { rec, counted };
}

export const isKnown = (rec) => !!rec && rec.s >= KNOWN_STAGE;
/** Линии, которые пора повторить, — сначала самые давние. */
export const dueLines = (s, t = Date.now()) => ALL_LINES.filter((x) => s.lines[x.id] && s.lines[x.id].due <= t)
  .sort((a, b) => s.lines[a.id].due - s.lines[b.id].due);

/** Сводка по дебюту: сколько линий изучено, выучено и ждёт повторения. */
export function openingStats(s, o, t = Date.now()) {
  const recs = o.lines.map((_, k) => s.lines[lineId(o, k)]);
  return {
    total: recs.length,
    learned: recs.filter(Boolean).length,
    known: recs.filter(isKnown).length,
    due: recs.filter((r) => r && r.due <= t).length,
  };
}

/** Для достижений: дебютов, где изучены все линии, и выученных линий всего. */
export function summary(s) {
  return {
    openings: OPENINGS.filter((o) => o.lines.every((_, k) => s.lines[lineId(o, k)])).length,
    linesKnown: ALL_LINES.filter((x) => isKnown(s.lines[x.id])).length,
    linesLearned: ALL_LINES.filter((x) => s.lines[x.id]).length,
    sides: new Set(ALL_LINES.filter((x) => s.lines[x.id]).map((x) => x.o.side)).size,
  };
}
