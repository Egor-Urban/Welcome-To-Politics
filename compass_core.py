# compass_core.py

import json
from pathlib import Path



QUESTIONS_PATH = Path(__file__).resolve().parent / "assets" / "political_compass_questions.json"

CATEGORIES = {
    "economics": ("$", "Экономика", "yellow"),
    "authoritarianism": ("@", "Власть и свободы", "magenta"),
    "mixed": ("~", "Смешанное", "blue"),
    "protest": ("!", "Протест и доверие", "red"),
    "loyalty": ("*", "Отношение к власти", "blue"),
}

QUADRANTS = {
    (True, True): (
        "Авторитарный Левый",
        "red",
        "Сильное государство, равенство, коллективизм. "
        "Примеры: советский социализм, коммунизм.",
    ),
    (True, False): (
        "Авторитарный Правый",
        "blue",
        "Традиции, порядок, сильная власть, рынок. "
        "Примеры: консерватизм, национализм.",
    ),
    (False, True): (
        "Либертарный Левый",
        "green",
        "Личная свобода и социальная справедливость. "
        "Примеры: анархизм, зелёные партии, левый либерализм.",
    ),
    (False, False): (
        "Либертарный Правый",
        "yellow",
        "Минимум государства, свободный рынок. "
        "Примеры: либертарианство, минархизм, классический либерализм.",
    ),
}



class Score:
    def __init__(self, econ=0.0, auth=0.0, protest=0.0, loyalty=0.0):
        self.econ = econ
        self.auth = auth
        self.protest = protest
        self.loyalty = loyalty


    def __eq__(self, other):
        if not isinstance(other, Score):
            return False
        return (self.econ, self.auth, self.protest, self.loyalty) == (
            other.econ,
            other.auth,
            other.protest,
            other.loyalty,
        )



def load_questions(path=QUESTIONS_PATH):
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Questions file not found: {p}")

    with open(p, encoding="utf-8") as f:
        return json.load(f)["questions"]


def get_coords(pairs, loyalty=0.0):
    if not pairs:
        return Score(loyalty=loyalty)

    def axis_max(key):
        s = sum(max(abs(a[key]) for a in q["answers"]) for _, q in pairs)
        return float(s) or 1.0

    e = sum(r[0] for r, _ in pairs)
    a = sum(r[1] for r, _ in pairs)
    p = sum(r[2] for r, _ in pairs)

    def clip(v, m):
        val = round(max(-100.0, min(100.0, v / m * 100.0)), 1)
        return 0.0 if val == 0.0 else val

    return Score(
        econ=clip(e, axis_max("econ")),
        auth=clip(a, axis_max("auth")),
        protest=clip(p, axis_max("protest")),
        loyalty=loyalty,
    )


def compute_from_answers(answers_map, questions):
    by_id = {q["id"]: q for q in questions}
    pairs = []
    loyalty = 0.0

    for qid, ans_idx in answers_map.items():
        if qid not in by_id:
            raise ValueError(f"Unknown question id: {qid}")
        if ans_idx is None:
            continue

        q = by_id[qid]
        if not isinstance(ans_idx, int) or ans_idx < 0 or ans_idx >= len(q["answers"]):
            raise ValueError(f"Invalid answer index {ans_idx} for question {qid}")

        choice = q["answers"][ans_idx]
        if "loyalty" in choice:
            loyalty = float(choice["loyalty"])
        pairs.append(((choice["econ"], choice["auth"], choice["protest"]), q))

    return get_coords(pairs, loyalty=loyalty), len(pairs)


def get_quadrant(score):
    return QUADRANTS[(score.auth >= 0, score.econ <= 0)]
