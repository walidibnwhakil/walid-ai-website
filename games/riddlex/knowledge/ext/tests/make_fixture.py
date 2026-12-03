"""Writes the tiny cross-language fixture used by tests/ext.test.mjs."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ext_lib as L

out = Path(__file__).resolve().parents[3] / "tests" / "fixtures"
out.mkdir(parents=True, exist_ok=True)
qids = ["xa_primate", "xa_bat", "xa_rodent", "xa_aquatic", "xa_snake", "mammal"]   # 'mammal' = override slot
rows = [("Q7", {"xa_primate": 2, "xa_bat": 1, "mammal": 2}), ("Q11", {"xa_bat": 2, "xa_aquatic": 1}), ("c-pikachu", {"xa_rodent": 2})]
L.write_ext(out / "animals-x.bin", qids, rows)
index = {"version": 1, "scopes": {"animal": {"shard": "animals-x.bin", "questions": qids}}, "questions": {"animal": qids}}
qfile = {"version": 1, "questions": [
    {"id": "xa_primate", "group": "animal", "en": "p", "bn": "প", "parent": "mammal"},
    {"id": "xa_bat", "group": "animal", "en": "b", "bn": "ব"}, {"id": "xa_rodent", "group": "animal", "en": "r", "bn": "র"},
    {"id": "xa_aquatic", "group": "animal", "en": "a", "bn": "জ"}, {"id": "xa_snake", "group": "animal", "en": "s", "bn": "স"},
    {"id": "mammal", "group": "animal", "override": True}]}
(out / "index.json").write_text(json.dumps(index), encoding="utf-8")
(out / "questions-x.json").write_text(json.dumps(qfile, ensure_ascii=False), encoding="utf-8")
(out / "crc.json").write_text(json.dumps({"crc": L.schema_crc(qids)}), encoding="utf-8")
print("fixture written", L.schema_crc(qids))
