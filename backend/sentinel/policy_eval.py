"""Scores a compiled policy against hand-written gold rules over the whole request space."""
from __future__ import annotations

from itertools import product

from .analysis import analyze
from .compiler import Draft, compile_text
from .policy import LEVEL, Policy, outcome_map


def errors(candidate: Policy | None, gold: Policy) -> dict:
    g = outcome_map(gold)
    c = outcome_map(candidate) if candidate else {f: "deny" for f in g}
    over = [f for f in g if LEVEL[c[f]] > LEVEL[g[f]]]
    under = [f for f in g if LEVEL[c[f]] < LEVEL[g[f]]]
    return {"space": len(g), "wrong": len(over) + len(under), "over_permissive": len(over), "over_restrictive": len(under),
            "granted_in_gold": sum(v != "deny" for v in g.values()), "exact": not over and not under,
            "over_example": min(over).describe() if over else None, "under_example": min(under).describe() if under else None}


def administrator_answers(text: str, gold: Policy, limit: int = 4000) -> tuple[Draft, dict[str, str]]:
    """Stands in for an administrator who knows the intent and answers every question correctly.

    It picks, among the offered options, the combination closest to the gold
    rules. It can only choose offered options, so compiler mistakes remain.
    """
    d = compile_text(text)
    choices = [[(q.id, o.id) for o in q.options] for q in d.questions]
    best = (None, None, 10**9)
    for i, combo in enumerate(product(*choices)):
        if i >= limit:
            break
        a = dict(combo)
        cand = compile_text(text, a)
        wrong = errors(cand.policy, gold)["wrong"]
        if wrong < best[2]:
            best = (cand, a, wrong)
    return best[0], best[1]


def has_conflict(p: Policy | None) -> bool:
    return bool(p) and any(f.kind == "contradiction" for f in analyze(p))
