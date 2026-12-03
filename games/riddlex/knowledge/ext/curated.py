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
    archetypes, items, warnings = {}, {}, []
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
            name, own = m.group(1).strip().lower(), m.group(2) or ""
            ans = dict(items.get(name, {}))
            ans.update(base)
            ans.update(extra)
            ans.update(_answers(own, archetypes, codes, warnings, f"{where} '{name}'"))
            items[name] = ans
    return items, warnings
