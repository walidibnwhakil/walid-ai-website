"""Parser for curated/objects.txt (hand-written everyday-object answers).

parse(path, codes) -> ({name_lowercase: {question_id: 1|2}}, warnings)
A code that is not written for an item stays Unknown. Later answers override earlier ones.
"""
from __future__ import annotations

import re
from pathlib import Path

YES, NO = 2, 1
_ITEM = re.compile(r"^(.*?)(?:\{([^}]*)\})?$")


def _answers(text, archetypes, codes, warnings, where):
    out = {}
    for tok in text.split():
        if tok.startswith("@"):
            if tok[1:] not in archetypes:
                warnings.append(f"{where}: unknown archetype {tok}")
            else:
                out.update(archetypes[tok[1:]])
        elif tok[0] in "+-":
            qid = codes.get(tok[1:])
            if qid is None:
                warnings.append(f"{where}: unknown code {tok}")
            else:
                out[qid] = YES if tok[0] == "+" else NO
        else:
            warnings.append(f"{where}: cannot read '{tok}'")
    return out


def parse(path, codes):
    items, _bn, warnings = parse_full(path, codes)
    return items, warnings


def parse_full(path, codes):
    """Like parse, but item names may be written 'english=বাংলা'; also returns {name: bangla}."""
    archetypes, items, warnings, bn = {}, {}, [], {}
    for n, raw in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        where = f"line {n}"
        if line.startswith("@"):
            name, _, body = line[1:].partition(":")
            archetypes[name.strip()] = _answers(body, archetypes, codes, warnings, where)
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 2:
            warnings.append(f"{where}: expected 'archetype | items | extra'")
            continue
        base = _answers(" ".join("@" + a for a in parts[0].split()), archetypes, codes, warnings, where) if parts[0] else {}
        extra = _answers(parts[2], archetypes, codes, warnings, where) if len(parts) > 2 else {}
        for chunk in re.split(r",(?![^{]*\})", parts[1]):
            chunk = chunk.strip()
            if not chunk:
                continue
            m = _ITEM.match(chunk)
            name, own = m.group(1).strip(), m.group(2) or ""
            name, _, bangla = name.partition("=")
            name, bangla = name.strip().lower(), bangla.strip()
            if bangla:
                bn[name] = bangla
            ans = dict(items.get(name, {}))
            ans.update(base)
            ans.update(extra)
            ans.update(_answers(own, archetypes, codes, warnings, f"{where} '{name}'"))
            items[name] = ans
    return items, bn, warnings


# Broad classes an everyday object is NOT in unless the hand-written line says so.
# (A spoon is not food, a chair is not a vehicle.) Ambiguous overlaps - tool, toy, sport item,
# machine, cooking - are deliberately left out and stay Unknown.
OBJECT_NOT_DEFAULTS = ("food", "vehicle", "clothing", "music_item", "xo_weapon", "xo_c_firearm",
                       "xo_c_explosive", "furniture", "xo_book", "xo_c_screen", "xo_c_light", "xo_c_wheels",
                       "xo_c_sit", "xo_c_sharp", "xo_c_liquid", "xo_c_paper", "obj_flower_from_plant")


def with_object_defaults(items):
    """Adds the default "No"s; returns {name: set of question ids that are only defaults}."""
    defaulted = {}
    for name, answers in items.items():
        defaulted[name] = {q for q in OBJECT_NOT_DEFAULTS if q not in answers}
        for q in defaulted[name]:
            answers[q] = 1
    return defaulted


ANIMAL_NOT_DEFAULTS = ("xa_c_nocturnal", "xa_c_venomous", "extinct", "xa_c_long_body", "xa_c_whiskers",
                       "xa_c_silver", "xa_c_sings", "xa_c_talks", "xa_c_long_legs")


def with_animal_defaults(items):
    """Plain traits an animal does not have unless its hand-written line says so."""
    for answers in items.values():
        for q in ANIMAL_NOT_DEFAULTS:
            answers.setdefault(q, 1)
    return items


def load_synonyms(path):
    """File lines: `canonical = other name, other name`. Returns {other name: canonical} (lower case)."""
    out = {}
    path = Path(path)
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if "=" not in line:
            continue
        canon, alts = line.split("=", 1)
        for alt in alts.split(","):
            if alt.strip():
                out[alt.strip().lower()] = canon.strip().lower()
    return out


def apply_synonyms(items, synonyms, defaulted=None):
    """Other names for the same thing get the same hand-written answers (never create new items)."""
    added = set()
    for alt, canon in synonyms.items():
        if canon in items and alt not in items:
            items[alt] = dict(items[canon])
            added.add(alt)
            if defaulted is not None:
                defaulted[alt] = set(defaulted.get(canon, ()))
    return added
