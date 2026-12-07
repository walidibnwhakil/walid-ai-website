import json, struct, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ext_lib as L, rules_def as R, wd_fetch as W, build_ext as B

DEPTH = {"Mammalia": 3, "Carnivora": 5, "Aves": 3, "Passeriformes": 5, "Amphibia": 3, "Artiodactyla": 5, "Cetacea": 6,
         "Squamata": 5, "Serpentes": 6, "Chordata": 1, "Plantae": 1, "Poaceae": 9}


def rec(tokens=(), ranks=None, props=None):
    return {"tokens": set(tokens), "ranks": {k: set(v) for k, v in (ranks or {}).items()}, "props": props or {}}


def q(qid):
    for s in R.SCOPES.values():
        for x in s["questions"] + s["overrides"]:
            if x["id"] == qid:
                return x
    raise KeyError(qid)


class Rules(unittest.TestCase):
    def test_rules_valid(self):
        self.assertTrue(R.validate())

    def test_unknown_is_never_no(self):
        # nothing known about the entity -> every question stays unknown
        for s in R.SCOPES.values():
            for x in s["questions"]:
                self.assertEqual(L.decide(x, rec(), DEPTH), 0, x["id"])

    def test_order_yes_no_unknown(self):
        cat = rec(["Mammalia", "Carnivora"], {"class": ["Mammalia"], "order": ["Carnivora"]})
        cow = rec(["Mammalia", "Artiodactyla"], {"class": ["Mammalia"], "order": ["Artiodactyla"]})
        broken = rec(["Mammalia"], {"class": ["Mammalia"]})        # chain stops at class: order unknown
        self.assertEqual(L.decide(q("xa_carnivoran"), cat, DEPTH), 2)
        self.assertEqual(L.decide(q("xa_carnivoran"), cow, DEPTH), 1)
        self.assertEqual(L.decide(q("xa_carnivoran"), broken, DEPTH), 0)   # unresolved != No

    def test_whale_is_not_hoofed(self):
        whale = rec(["Mammalia", "Artiodactyla", "Cetacea"], {"order": ["Artiodactyla"]})
        self.assertEqual(L.decide(q("xa_hoofed"), whale, DEPTH), 1)        # deeper Cetacea beats Artiodactyla
        self.assertEqual(L.decide(q("xa_whale_dolphin"), whale, DEPTH), 2)

    def test_lizard_vs_snake(self):
        snake = rec(["Squamata", "Serpentes"])
        gecko = rec(["Squamata"])
        self.assertEqual(L.decide(q("xa_lizard"), snake, DEPTH), 1)
        self.assertEqual(L.decide(q("xa_lizard"), gecko, DEPTH), 2)
        self.assertEqual(L.decide(q("xa_snake"), gecko, DEPTH), 0)         # gecko: snake is Unknown, not No

    def test_reptile_override_birds_are_no(self):
        o = [x for x in R.ANIMAL_OVERRIDES if x["id"] == "reptile"][0]
        self.assertEqual(L.decide(o, rec([], {"class": ["Aves"]}), DEPTH), 1)
        self.assertEqual(L.decide(o, rec([], {"class": ["Reptilia"]}), DEPTH), 0)
        self.assertEqual(L.decide(o, rec(["Testudines"], {"class": ["Reptilia"]}), DEPTH), 2)

    def test_iucn(self):
        probe = {"id": "t", "prop": "iucn", "yes_values": ["EN", "CR"], "no_values": ["LC", "NT", "VU", "EX"]}
        self.assertEqual(L.decide(probe, rec(props={"iucn": {"CR"}}), DEPTH), 2)
        self.assertEqual(L.decide(probe, rec(props={"iucn": {"LC"}}), DEPTH), 1)
        self.assertEqual(L.decide(probe, rec(), DEPTH), 0)

    def test_plant_family_rank_rule(self):
        rice = rec(["Plantae", "Poaceae"], {"family": ["Poaceae"]})
        rose = rec(["Plantae"], {"family": ["Rosaceae"]})
        self.assertEqual(L.decide(q("xo_grass"), rice, DEPTH), 2)
        self.assertEqual(L.decide(q("xo_grass"), rose, DEPTH), 1)
        self.assertEqual(L.decide(q("xo_grass"), rec(["Plantae"]), DEPTH), 0)

    def test_man_made_object_not_organism_only_with_evidence(self):
        self.assertEqual(L.decide(q("xo_organism"), rec(["weapon"]), DEPTH), 1)
        self.assertEqual(L.decide(q("xo_organism"), rec(["weapon", "Plantae"]), DEPTH), 2)  # yes_wins
        self.assertEqual(L.decide(q("xo_organism"), rec(), DEPTH), 0)

    def test_parent_conflict_clears_both(self):
        qs = [{"id": "p", "yes": ["Plantae"], "no": ["Fungi"]}, {"id": "c", "yes": ["Magnoliopsida"], "parent": "p"}]
        out = L.derive_row(qs, rec(["Magnoliopsida", "Fungi"]), {})   # contradictory evidence
        self.assertEqual(out, {})  # child Yes under parent No: both stay Unknown


class Person(unittest.TestCase):
    def p(self, **props):
        return rec(props={k: set(v) for k, v in props.items()})

    def test_unknown_person_is_never_no(self):
        for x in R.PERSON_QUESTIONS + R.PERSON_OVERRIDES:
            self.assertEqual(L.decide(x, self.p(), {}), 0, x["id"])

    def test_occupation_yes_only_except_sports(self):
        messi = self.p(occ=["footballer", "athlete", "sportsperson"], cit=["ar", "es"])
        self.assertEqual(L.decide(q("xc_lawyer"), messi, {}), 1)          # reliable job, recognised other jobs: No
        self.assertEqual(L.decide(q("xc_lawyer"), self.p(), {}), 0)       # nothing recognised at all: Unknown
        self.assertEqual(L.decide(q("xc_poet"), messi, {}), 0)            # loosely recorded job stays Unknown
        self.assertEqual(L.decide(q("xc_tennis"), messi, {}), 1)          # a different sports career: No
        self.assertEqual(L.decide(q("xc_tennis"), self.p(occ=["tennis"]), {}), 2)
        self.assertEqual(L.decide(q("xc_boxer"), self.p(occ=["mma"]), {}), 0)  # combat sports overlap

    def test_citizenship_closed_world(self):
        messi = self.p(cit=["ar", "es"])
        self.assertEqual(L.decide(q("xc_from_pt"), messi, {}), 1)
        self.assertEqual(L.decide(q("xc_from_cl"), self.p(cit=["cl"]), {}), 2)
        self.assertEqual(L.decide(q("xc_from_pt"), self.p(occ=["footballer"]), {}), 0)  # citizenship unknown

    def test_predecessor_state_keeps_successor_unknown(self):
        tagore = self.p(cit=["h_raj"])
        from_in = [x for x in R.PERSON_OVERRIDES if x["id"] == "from_in"][0]
        self.assertEqual(L.decide(from_in, tagore, {}), 0)               # British Raj is not "No" for India
        self.assertEqual(L.decide(q("xc_from_np"), tagore, {}), 1)        # but is evidence against Nepal
        soviet = self.p(cit=["h_soviet"])
        self.assertEqual(L.decide(q("xc_from_ua"), soviet, {}), 0)

    def test_awards_closed_over_known_occupation(self):
        self.assertEqual(L.decide(q("xc_nobel"), self.p(award=["nobel"]), {}), 2)
        self.assertEqual(L.decide(q("xc_nobel"), self.p(occ=["actor"]), {}), 1)
        self.assertEqual(L.decide(q("xc_nobel"), self.p(), {}), 0)
        self.assertEqual(L.decide(q("xc_founder"), self.p(occ=["actor"]), {}), 0)   # Yes-only

    def test_person_facets_reach_records(self):
        resolved = {"taxa": {}, "classes": {}, "ranks": {}, "iucn": {},
                    "facets": {"occ": {"lawyer": "Q40348", "politician": "Q82955"}, "cit": {"bd": "Q902"}}}
        qs = W.batch_queries("person", ["Q1"], resolved)
        self.assertIn("f:occ", qs); self.assertIn("wdt:P106", qs["f:occ"])
        e = lambda v: {"value": "http://www.wikidata.org/entity/" + v}
        recs = W.assemble("person", ["Q1"], resolved, {"f:occ": [{"e": e("Q1"), "c": e("Q40348")}],
                                                       "f:cit": [{"e": e("Q1"), "c": e("Q902")}]})
        self.assertEqual(recs["Q1"]["props"], {"occ": {"lawyer"}, "cit": {"bd"}})


class Format(unittest.TestCase):
    def test_roundtrip_and_unknown_default(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.bin"
            qids = [f"xa_{i}" for i in range(9)]
            n = L.write_ext(p, qids, [("Q42", {"xa_0": 2, "xa_8": 1}), ("c-pikachu", {"xa_3": 2}), ("Q7", {})])
            self.assertEqual(n, 2)                              # empty row skipped
            crc, width, data = L.read_ext(p)
            self.assertEqual(crc, L.schema_crc(qids)); self.assertEqual(width, 3)
            self.assertEqual(L.get_bit(data["Q42"], 0), 2); self.assertEqual(L.get_bit(data["Q42"], 8), 1)
            self.assertEqual(L.get_bit(data["Q42"], 4), 0)      # untouched slot is Unknown, not No
            self.assertEqual(L.get_bit(data["c-pikachu"], 3), 2)
            self.assertNotIn("Q7", data)

    def test_trailing_garbage_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.bin"; L.write_ext(p, ["a"], [("Q1", {"a": 2})])
            p.write_bytes(p.read_bytes() + b"\0")
            with self.assertRaises(ValueError): L.read_ext(p)


def write_main(path, qids, recs):
    w = (len(qids) + 3) // 4
    out = bytearray(b"RXKB" + struct.pack("<HHI", 1, w, len(recs)))
    for ident, yes, no in recs:
        out += struct.pack("<I", int(ident[1:])) + struct.pack("<HB", 5, 0)
        for t in (ident, "বাংলা"):
            b = t.encode(); out += struct.pack("<H", len(b)) + b
        raw = bytearray(w)
        for k in yes: L.set_bit(raw, qids.index(k), 2)
        for k in no: L.set_bit(raw, qids.index(k), 1)
        out += raw
    Path(path).write_bytes(out)


class FakeQLever:
    """Answers the exact query kinds wd_fetch emits, from a tiny in-memory world."""
    TAXA = {"Mammalia": "Q7377", "Carnivora": "Q25306", "Aves": "Q5113", "Squamata": "Q20738"}
    def __init__(self): self.calls = 0
    def __call__(self, query):
        self.calls += 1
        b = lambda **kw: {k: {"value": v if k in ("n", "l", "name") else "http://www.wikidata.org/entity/" + v} for k, v in kw.items()}
        if "riddlex:names" in query:
            return [{"name": {"value": n}, "c": {"value": "http://www.wikidata.org/entity/" + q}} for n, q in self.TAXA.items() if f'"{n}"' in query]
        if "riddlex:amb" in query:
            return [{"c": {"value": "http://www.wikidata.org/entity/Q25522"}, "n": {"value": "9000"}},
                    {"c": {"value": "http://www.wikidata.org/entity/Q119788827"}, "n": {"value": "2"}}]
        if "riddlex:realm" in query:
            return [b(c=q) for q in self.TAXA.values()]
        if "riddlex:labels" in query:
            labels = {"Q37517": "class", "Q36602": "order", "Q35409": "family", "Q729": "animalia", "Q756": "plantae", "Q764": "fungi"}
            labels.update({q: v[1][0] for q, v in R.IUCN_QIDS.items()}); labels.update({q: v[1][0] for q, v in R.CLASS_TOKENS.items()})
            return [{"c": {"value": "http://www.wikidata.org/entity/" + q}, "l": {"value": lab}} for q, lab in labels.items() if q in query]
        if "riddlex:depth" in query:
            return [b(a="Q25306", b="Q7377")] if "P171" in query else []
        if "riddlex:taxa" in query:
            return [b(e="Q100", c="Q7377"), b(e="Q100", c="Q25306"), b(e="Q200", c="Q5113")]
        if "riddlex:ranks" in query:
            return [{"e": {"value": "http://www.wikidata.org/entity/Q100"}, "r": {"value": "http://www.wikidata.org/entity/Q37517"}, "n": {"value": "Mammalia"}},
                    {"e": {"value": "http://www.wikidata.org/entity/Q100"}, "r": {"value": "http://www.wikidata.org/entity/Q36602"}, "n": {"value": "Carnivora"}},
                    {"e": {"value": "http://www.wikidata.org/entity/Q200"}, "r": {"value": "http://www.wikidata.org/entity/Q37517"}, "n": {"value": "Aves"}},
                    {"e": {"value": "http://www.wikidata.org/entity/Q200"}, "r": {"value": "http://www.wikidata.org/entity/Q36602"}, "n": {"value": "Passeriformes"}}]
        if "riddlex:iucn" in query:
            return [b(e="Q100", s="Q219127")]
        return []


class Pipeline(unittest.TestCase):
    def test_end_to_end(self):
        fake = FakeQLever()
        sp = W.Sparql(run=fake, pause=0)
        resolved = W.resolve(sp, scopes=("animal",))
        self.assertEqual(resolved["errors"], [])
        self.assertEqual(resolved["taxa"]["Carnivora"], "Q25306")
        self.assertEqual(resolved["depth"]["Carnivora"], 1)
        with tempfile.TemporaryDirectory() as d:
            d = Path(d); kb = d / "kb"; kb.mkdir()
            qids = ["real", "fictional", "animal", "object", "mammal", "bird", "fish", "reptile", "insect"]
            json.dump({"questions": [{"id": i, "group": "x", "en": i, "bn": i} for i in qids]}, open(kb / "manifest.json", "w"))
            # Q100: a cat the packed data wrongly calls "bird=yes"; Q200 a bird with mammal unknown
            write_main(kb / "animals.bin", qids, [("Q100", ["animal", "bird"], ["object"]), ("Q200", ["animal"], ["object"]), ("Q300", ["animal"], [])])
            ents, qindex = B.scope_entities(kb)
            self.assertEqual(set(ents["animal"]), {"Q100", "Q200", "Q300"})
            recs = W.fetch_records(sp, "animal", list(ents["animal"]), resolved, d / "cache", log=lambda *_: None)
            calls = fake.calls
            W.fetch_records(sp, "animal", list(ents["animal"]), resolved, d / "cache", log=lambda *_: None)
            self.assertEqual(fake.calls, calls)                   # second run is fully cached
            info = B.build_scope("animal", ents["animal"], qindex, recs, resolved, kb / "ext", d / "rep", fix_conflicts=False)
            self.assertEqual(info["conflicts"], 1)                # Q100: packed bird=yes vs taxonomy bird=no
            crc, width, data = L.read_ext(kb / "ext" / "animals-x.bin")
            order = info["questions"]
            bit = lambda e, q: L.get_bit(data[e], order.index(q))
            self.assertEqual(bit("Q100", "xa_carnivoran"), 2)
            self.assertEqual(bit("Q200", "xa_carnivoran"), 1)
            self.assertEqual(bit("Q100", "bird"), 0)              # conflict NOT applied by default
            self.assertEqual(bit("Q200", "mammal"), 1)            # Unknown filled with taxonomy No
            self.assertNotIn("Q300", data)                        # no evidence -> stays out, i.e. Unknown
            info2 = B.build_scope("animal", ents["animal"], qindex, recs, resolved, kb / "ext", d / "rep", fix_conflicts=True)
            _, _, data2 = L.read_ext(kb / "ext" / "animals-x.bin")
            self.assertEqual(L.get_bit(data2["Q100"], order.index("bird")), 1)  # --fix-conflicts corrects it

    def test_duplicate_clade_items_resolved_by_descendants(self):
        class Dup(FakeQLever):
            def __call__(self, query):
                if "riddlex:names" in query and '"Mammalia"' in query:
                    return [{"name": {"value": "Mammalia"}, "c": {"value": "http://www.wikidata.org/entity/Q25522"}},
                            {"name": {"value": "Mammalia"}, "c": {"value": "http://www.wikidata.org/entity/Q119788827"}}]
                if "riddlex:realm" in query:
                    return [{"c": {"value": "http://www.wikidata.org/entity/" + q}} for q in ("Q25522", "Q119788827", "Q25306", "Q5113", "Q20738")]
                return super().__call__(query)
        res = W.resolve(W.Sparql(run=Dup(), pause=0), scopes=("animal",))
        self.assertEqual(res["taxa"]["Mammalia"], "Q25522")
        self.assertFalse([e for e in res["errors"] if "Mammalia" in e])

    def test_crocodylia_alias_is_looked_up(self):
        class Alias(FakeQLever):
            def __call__(self, query):
                if "riddlex:names" in query and '"Crocodilia"' in query:
                    return [{"name": {"value": "Crocodilia"}, "c": {"value": "http://www.wikidata.org/entity/Q25363"}}]
                if "riddlex:realm" in query:
                    return [{"c": {"value": "http://www.wikidata.org/entity/Q25363"}}]
                return super().__call__(query)
        res = W.resolve(W.Sparql(run=Alias(), pause=0), scopes=("animal",))
        self.assertEqual(res["taxa"].get("Crocodylia"), "Q25363")

    def test_wrong_hardcoded_id_fails_loudly(self):
        class Bad(FakeQLever):
            def __call__(self, query):
                if "riddlex:labels" in query:
                    return [{"c": {"value": "http://www.wikidata.org/entity/Q728"}, "l": {"value": "banana"}}]
                return super().__call__(query)
        res = W.resolve(W.Sparql(run=Bad(), pause=0), scopes=("object",))
        self.assertTrue(any("Q728" in e for e in res["errors"]))



class HandWrittenDataTests(unittest.TestCase):
    """The real hand-written files must always parse cleanly and never contradict themselves."""

    def test_animals_file_has_no_warnings_and_no_double_class(self):
        import curated, rules_def as R
        from pathlib import Path
        base = Path(__file__).resolve().parents[1] / "curated"
        items, bn, warn = curated.parse_full(base / "animals.txt", R.curated_animal_codes())
        self.assertEqual(warn, [])
        self.assertGreater(len(items), 150)
        classes = ("mammal", "bird", "fish", "reptile", "insect")
        for name, a in items.items():
            yes = [c for c in classes if a.get(c) == 2]
            self.assertLessEqual(len(yes), 1, f"{name} is in several classes: {yes}")
            self.assertTrue(bn.get(name), f"{name} has no Bangla name")

    def test_objects_file_has_no_warnings(self):
        import curated, rules_def as R
        from pathlib import Path
        base = Path(__file__).resolve().parents[1] / "curated"
        items, bn, warn = curated.parse_full(base / "objects.txt", R.curated_codes())
        self.assertEqual(warn, [])
        self.assertGreater(len(items), 600)

    def test_object_defaults_never_override_hand_written(self):
        import curated
        items = {"spoon": {"food": 2}, "chair": {}}
        defaulted = curated.with_object_defaults(items)
        self.assertEqual(items["spoon"]["food"], 2)
        self.assertNotIn("food", defaulted["spoon"])
        self.assertEqual(items["chair"]["vehicle"], 1)
        self.assertIn("vehicle", defaulted["chair"])

if __name__ == "__main__":
    unittest.main()


class CuratedTests(unittest.TestCase):
    def setUp(self):
        import tempfile
        import curated
        import rules_def
        self.curated, self.R = curated, rules_def
        self.dir = tempfile.mkdtemp()

    def parse(self, text):
        from pathlib import Path
        p = Path(self.dir) / "o.txt"
        p.write_text(text, encoding="utf-8")
        return self.curated.parse(p, self.R.curated_codes())

    def test_archetype_line_extra_and_item_override(self):
        items, warn = self.parse("@cloth: +wear -elec\ncloth | shirt, hat{+head -wear} | +sit\n")
        self.assertEqual(warn, [])
        self.assertEqual(items["shirt"]["xo_c_wear"], 2)
        self.assertEqual(items["shirt"]["xo_c_sit"], 2)
        self.assertEqual(items["hat"]["xo_c_wear"], 1)       # item answer wins
        self.assertEqual(items["hat"]["xo_c_head"], 2)

    def test_unknown_code_warns_and_is_ignored(self):
        items, warn = self.parse("@a: +elec\na | thing | +nonsense\n")
        self.assertTrue(any("nonsense" in w for w in warn))
        self.assertNotIn("nonsense", str(items))

    def test_unwritten_code_stays_absent(self):
        items, _ = self.parse("@a: +elec\na | thing\n")
        self.assertNotIn("xo_c_wear", items["thing"])         # Unknown, never No

    def test_repository_file_parses_without_warnings(self):
        from pathlib import Path
        items, warn = self.curated.parse(Path(__file__).resolve().parents[1] / "curated" / "objects.txt", self.R.curated_codes())
        self.assertEqual(warn, [])
        self.assertGreater(len(items), 300)


def test_team_and_league_closed_world():
    qs = [q for q in R.PERSON_QUESTIONS if q["id"] in ("xc_fb_real_madrid", "xc_fb_man_utd", "xc_fb_premier_league", "xc_cr_ipl")]
    rec = {"tokens": set(), "ranks": {}, "props": {"team": {"real_madrid"}, "league": {"la_liga"}}}
    row = L.derive_row(qs, rec, {})
    assert row["xc_fb_real_madrid"] == L.YES
    assert row["xc_fb_man_utd"] == L.NO
    assert row["xc_fb_premier_league"] == L.NO
    assert row["xc_cr_ipl"] == L.NO
    # a player with no recorded team or league stays Unknown
    assert L.derive_row(qs, {"tokens": set(), "ranks": {}, "props": {}}, {}) == {}
