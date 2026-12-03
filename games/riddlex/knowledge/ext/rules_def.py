"""Questions and derivation rules for the Riddlex extension layer.

Not duplicated here (the repo already has them in taxonomy-questions.js and the
animal-ecology / animal-conservation overlays): amphibian, arachnid, mollusc,
crustacean, aquatic habitat, IUCN-threatened, plant, fungus.

Every answer is derived from Wikidata evidence, never invented:
  * "taxon" tokens are scientific names (P225); "class" tokens are Wikidata
    classes checked through instance-of/subclass-of closure.
  * An entity gets Yes when a matching clade/class is present, No only when
    more specific conflicting evidence is present, otherwise stays Unknown.
Edit this file to add questions; nothing else needs to change.
"""
from __future__ import annotations

RANK_QIDS = {"class": "Q37517", "order": "Q36602", "family": "Q35409"}
RANK_LABELS = {"class": ("class",), "order": ("order",), "family": ("family",)}
IUCN_QIDS = {
    "Q211005": ("LC", ("least concern",)), "Q719675": ("NT", ("near threatened",)),
    "Q278113": ("VU", ("vulnerable species", "vulnerable")), "Q11394": ("EN", ("endangered species", "endangered")),
    "Q219127": ("CR", ("critically endangered",)), "Q239509": ("EW", ("extinct in the wild",)),
    "Q237350": ("EX", ("extinct species", "extinct")),
}
REALM_QIDS = {"Q729": ("animalia", "animal"), "Q756": ("plantae", "plant"), "Q764": ("fungi", "fungus")}

# Alternative scientific spellings Wikidata may use for a token used in the rules.
TAXON_ALIASES = {"Crocodylia": ["Crocodilia"]}

# class tokens: key -> (qid, acceptable English labels). Labels are verified by
# `wd_fetch.py resolve`; a mismatch fails the run instead of polluting data.
CLASS_TOKENS = {
    "weapon": ("Q728", ("weapon",)),
    "machine": ("Q11019", ("machine",)),
    "building": ("Q41176", ("building",)),
    "structure": ("Q811979", ("architectural structure", "structure", "built structure")),
    "church": ("Q16970", ("church building", "church")),
    "mosque": ("Q32815", ("mosque",)),
    "temple": ("Q44539", ("temple",)),
    "castle": ("Q23413", ("castle",)),
    "bridge": ("Q12280", ("bridge",)),
    "toy": ("Q11422", ("toy",)),
    "drink": ("Q40050", ("drink", "beverage")),
    "painting": ("Q3305213", ("painting",)),
    "sculpture": ("Q860861", ("sculpture",)),
    "book": ("Q571", ("book",)),
    "ship": ("Q11446", ("ship",)),
    "aircraft": ("Q11436", ("aircraft",)),
    "car": ("Q1420", ("car", "motor car", "automobile")),
    "mineral": ("Q7946", ("mineral",)),
    "rock": ("Q8063", ("rock",)),
    "element": ("Q11344", ("chemical element",)),
    "compound": ("Q11173", ("chemical compound",)),
}
OBJECT_DISJOINT = ["weapon", "building", "bridge", "toy", "drink", "painting", "sculpture", "book",
                   "ship", "aircraft", "car", "mineral", "rock", "element", "compound"]


def Q(id, en, bn, yes=(), no=(), group="animal", parent=None, no_rank=None, yes_wins=False, **extra):
    q = {"id": id, "group": group, "en": en, "bn": bn, "yes": list(yes), "no": list(no)}
    if parent:
        q["parent"] = parent
    if no_rank:
        q["no_rank"] = no_rank
    if yes_wins:
        q["yes_wins"] = True
    q.update(extra)
    return q


def _class_no(rank, *exc):
    return {"rank": rank, "except": list(exc)}


A = lambda *a, **k: Q(*a, group="animal", **k)  # noqa: E731
O = lambda *a, **k: Q(*a, group="object", **k)  # noqa: E731

ANIMAL_QUESTIONS = [
    A("xa_vertebrate", "Does it have a backbone?", "এর কি মেরুদণ্ড আছে?",
      ["Vertebrata", "Craniata"], ["Arthropoda", "Mollusca", "Cnidaria", "Echinodermata", "Annelida", "Nematoda", "Platyhelminthes", "Porifera"]),
    A("xa_arthropod", "Is it an arthropod (jointed legs, hard outer shell)?", "এটি কি সন্ধিপদী প্রাণী (জোড়াযুক্ত পা ও শক্ত বহিরাবরণ)?",
      ["Arthropoda"], ["Chordata", "Mollusca", "Cnidaria", "Echinodermata", "Annelida", "Nematoda", "Platyhelminthes", "Porifera"]),
    A("xa_bony_fish", "Is it a bony fish (carp, salmon, tuna)?", "এটি কি অস্থিযুক্ত মাছ (রুই, স্যামন, টুনা)?",
      ["Actinopterygii"], no_rank=_class_no("class")),
    A("xa_shark_ray", "Is it a shark, ray or similar fish with a cartilage skeleton?", "এটি কি হাঙর, রে বা এ-জাতীয় তরুণাস্থির কাঠামোর মাছ?",
      ["Chondrichthyes"], no_rank=_class_no("class"), parent="fish"),
    A("xa_snake", "Is it a snake?", "এটি কি সাপ?", ["Serpentes"], ["Testudines", "Crocodylia"], parent="reptile"),
    A("xa_lizard", "Is it a lizard (not a snake)?", "এটি কি টিকটিকি-জাতীয় সরীসৃপ (সাপ নয়)?",
      ["Squamata"], ["Serpentes", "Testudines", "Crocodylia"], parent="reptile"),
    A("xa_turtle", "Is it a turtle or tortoise?", "এটি কি কচ্ছপ বা কাছিম?", ["Testudines"], ["Squamata", "Crocodylia"], parent="reptile"),
    A("xa_crocodilian", "Is it a crocodile, alligator or gharial?", "এটি কি কুমির, অ্যালিগেটর বা ঘড়িয়াল?",
      ["Crocodylia"], ["Squamata", "Testudines"], parent="reptile"),
    A("xa_butterfly_moth", "Is it a butterfly or moth?", "এটি কি প্রজাপতি বা মথ?", ["Lepidoptera"], no_rank=_class_no("order"), parent="insect"),
    A("xa_beetle", "Is it a beetle?", "এটি কি গুবরে পোকা বা বিটল?", ["Coleoptera"], no_rank=_class_no("order"), parent="insect"),
    A("xa_bee_wasp_ant", "Is it a bee, wasp or ant?", "এটি কি মৌমাছি, ভিমরুল বা পিঁপড়া-জাতীয়?", ["Hymenoptera"], no_rank=_class_no("order"), parent="insect"),
    A("xa_fly_mosquito", "Is it a fly or mosquito?", "এটি কি মাছি বা মশা-জাতীয়?", ["Diptera"], no_rank=_class_no("order"), parent="insect"),
    A("xa_spider", "Is it a spider?", "এটি কি মাকড়সা?", ["Araneae"], no_rank=_class_no("order"), parent="arachnid"),
    A("xa_primate", "Is it a primate (monkey, ape, lemur)?", "এটি কি প্রাইমেট (বানর, বনমানুষ, লেমুর)?", ["Primates"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_rodent", "Is it a rodent (rat, squirrel, beaver)?", "এটি কি ইঁদুর-জাতীয় প্রাণী (ইঁদুর, কাঠবিড়ালি, বিভার)?", ["Rodentia"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_carnivoran", "Is it a carnivoran (cat, dog, bear, seal, weasel)?", "এটি কি মাংসাশী বর্গের প্রাণী (বিড়াল, কুকুর, ভালুক, সিল, নেউল)?",
      ["Carnivora"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_hoofed", "Is it a hoofed mammal (cow, horse, deer, pig)?", "এটি কি খুরযুক্ত স্তন্যপায়ী (গরু, ঘোড়া, হরিণ, শূকর)?",
      ["Artiodactyla", "Perissodactyla"], ["Cetacea"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_bat", "Is it a bat?", "এটি কি বাদুড়?", ["Chiroptera"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_whale_dolphin", "Is it a whale, dolphin or porpoise?", "এটি কি তিমি, ডলফিন বা পোর্পয়েজ?", ["Cetacea"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_marsupial", "Is it a marsupial (kangaroo, koala, opossum)?", "এটি কি থলিধারী প্রাণী (ক্যাঙ্গারু, কোয়ালা, অপোসাম)?",
      ["Marsupialia", "Diprotodontia", "Dasyuromorphia", "Didelphimorphia", "Peramelemorphia"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_rabbit_hare", "Is it a rabbit or hare?", "এটি কি খরগোশ বা জংলি খরগোশ?", ["Lagomorpha"], no_rank=_class_no("order"), parent="mammal"),
    A("xa_songbird", "Is it a perching bird or songbird (sparrow, crow, finch)?", "এটি কি গানের পাখি বা বসার পাখি (চড়ুই, কাক, ফিঞ্চ)?",
      ["Passeriformes"], no_rank=_class_no("order"), parent="bird"),
    A("xa_raptor", "Is it a bird of prey (eagle, hawk, falcon, owl)?", "এটি কি শিকারি পাখি (ঈগল, বাজ, ফ্যালকন, পেঁচা)?",
      ["Accipitriformes", "Falconiformes", "Strigiformes"], no_rank=_class_no("order"), parent="bird"),
    A("xa_waterfowl", "Is it a duck, goose or swan?", "এটি কি হাঁস, রাজহাঁস বা এ-জাতীয় পাখি?", ["Anseriformes"], no_rank=_class_no("order"), parent="bird"),
    A("xa_parrot", "Is it a parrot?", "এটি কি তোতা বা টিয়া-জাতীয় পাখি?", ["Psittaciformes"], no_rank=_class_no("order"), parent="bird"),
    A("xa_extinct", "Is it extinct?", "এটি কি বিলুপ্ত প্রজাতি?",
      prop="iucn", yes_values=["EX"], no_values=["LC", "NT", "VU", "EN", "CR", "EW"]),
]

# Existing packed questions that taxonomy can fill when they are Unknown
# (or correct when --fix-conflicts is passed). Slot value 0 = "no override".
ANIMAL_OVERRIDES = [
    {"id": "mammal", "yes": ["Mammalia"], "no_rank": _class_no("class")},
    {"id": "bird", "yes": ["Aves"], "no_rank": _class_no("class")},
    {"id": "fish", "yes": ["Actinopterygii", "Chondrichthyes", "Myxini", "Petromyzontida"], "no_rank": _class_no("class")},
    {"id": "insect", "yes": ["Insecta"], "no_rank": _class_no("class")},
    {"id": "reptile", "yes": ["Testudines", "Squamata", "Crocodylia", "Rhynchocephalia"], "no_rank": _class_no("class", "Reptilia")},
]

OBJECT_QUESTIONS = [
    O("xo_organism", "Is it a living thing from nature (a plant or fungus), not made by people?",
      "এটি কি প্রকৃতির কোনো জীব (উদ্ভিদ বা ছত্রাক), মানুষের তৈরি নয়?",
      ["Plantae", "Fungi"], OBJECT_DISJOINT, yes_wins=True),
    O("xo_mushroom", "Is it a mushroom?", "এটি কি মাশরুম বা ব্যাঙের ছাতা?", ["Agaricomycetes"], parent="obj_fungus"),
    O("xo_flowering", "Is it a flowering plant?", "এটি কি ফুলগাছ (সপুষ্পক উদ্ভিদ)?",
      ["Magnoliopsida", "Liliopsida", "Magnoliophyta", "Angiospermae"],
      ["Pinopsida", "Pinophyta", "Polypodiopsida", "Pteridophyta", "Bryophyta", "Marchantiophyta", "Lycopodiopsida", "Cycadopsida", "Ginkgoopsida"],
      parent="obj_plant"),
    O("xo_conifer", "Is it a conifer (pine, fir, cedar)?", "এটি কি শঙ্কুধারী গাছ (পাইন, ফার, সিডার)?",
      ["Pinopsida", "Pinophyta"], ["Magnoliopsida", "Liliopsida", "Magnoliophyta", "Angiospermae", "Polypodiopsida", "Bryophyta"], parent="obj_plant"),
    O("xo_fern", "Is it a fern?", "এটি কি ফার্ন?", ["Polypodiopsida", "Pteridophyta"],
      ["Magnoliopsida", "Liliopsida", "Magnoliophyta", "Angiospermae", "Pinopsida", "Bryophyta"], parent="obj_plant"),
    O("xo_moss", "Is it a moss?", "এটি কি শ্যাওলা-জাতীয় মস?", ["Bryophyta"],
      ["Magnoliopsida", "Liliopsida", "Magnoliophyta", "Angiospermae", "Pinopsida", "Polypodiopsida"], parent="obj_plant"),
    O("xo_grass", "Is it a grass (rice, wheat, bamboo, sugarcane)?", "এটি কি ঘাস-জাতীয় উদ্ভিদ (ধান, গম, বাঁশ, আখ)?",
      ["Poaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_palm", "Is it a palm (coconut, date, betel nut)?", "এটি কি পাম-জাতীয় গাছ (নারকেল, খেজুর, সুপারি)?",
      ["Arecaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_orchid", "Is it an orchid?", "এটি কি অর্কিড?", ["Orchidaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_cactus", "Is it a cactus?", "এটি কি ক্যাকটাস?", ["Cactaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_rose_family", "Is it in the rose family (rose, apple, strawberry, plum)?", "এটি কি গোলাপ-গোত্রের উদ্ভিদ (গোলাপ, আপেল, স্ট্রবেরি, বরই)?",
      ["Rosaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_legume", "Is it a legume (bean, pea, lentil, tamarind)?", "এটি কি শিম-গোত্রের উদ্ভিদ (শিম, মটর, ডাল, তেঁতুল)?",
      ["Fabaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_nightshade", "Is it a nightshade (potato, tomato, eggplant, chilli)?", "এটি কি নাইটশেড-গোত্রের উদ্ভিদ (আলু, টমেটো, বেগুন, মরিচ)?",
      ["Solanaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_daisy", "Is it in the daisy family (sunflower, marigold, lettuce)?", "এটি কি সূর্যমুখী-গোত্রের উদ্ভিদ (সূর্যমুখী, গাঁদা, লেটুস)?",
      ["Asteraceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_citrus", "Is it a citrus plant (orange, lemon, lime)?", "এটি কি লেবু-জাতীয় গাছ (কমলা, লেবু)?",
      ["Rutaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_gourd", "Is it in the gourd family (pumpkin, cucumber, melon)?", "এটি কি কুমড়া-গোত্রের উদ্ভিদ (কুমড়া, শসা, তরমুজ)?",
      ["Cucurbitaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_mint", "Is it in the mint family (basil, mint, lavender)?", "এটি কি পুদিনা-গোত্রের উদ্ভিদ (তুলসী, পুদিনা, ল্যাভেন্ডার)?",
      ["Lamiaceae"], no_rank=_class_no("family"), parent="xo_flowering"),
    O("xo_weapon", "Is it a weapon?", "এটি কি কোনো অস্ত্র?", ["weapon"], [k for k in OBJECT_DISJOINT if k != "weapon"]),
    O("xo_machine", "Is it a machine?", "এটি কি কোনো যন্ত্র?", ["machine"], ["building", "bridge", "painting", "sculpture", "book", "mineral", "rock", "element", "compound", "drink"]),
    O("xo_building", "Is it a building or a large structure?", "এটি কি দালান বা বড় কোনো স্থাপনা?", ["building", "structure"],
      ["weapon", "toy", "drink", "painting", "sculpture", "book", "ship", "aircraft", "car", "mineral", "rock", "element", "compound"]),
    O("xo_place_of_worship", "Is it a place of worship (mosque, church, temple)?", "এটি কি উপাসনালয় (মসজিদ, গির্জা, মন্দির)?",
      ["mosque", "church", "temple"], ["weapon", "toy", "drink", "painting", "sculpture", "book", "ship", "aircraft", "car", "bridge"], parent="xo_building"),
    O("xo_castle", "Is it a castle?", "এটি কি দুর্গ?", ["castle"], ["bridge", "mosque", "church", "temple"], parent="xo_building"),
    O("xo_bridge", "Is it a bridge?", "এটি কি সেতু?", ["bridge"], ["weapon", "toy", "drink", "painting", "sculpture", "book", "ship", "aircraft", "car", "mineral", "rock", "element", "compound", "mosque", "church", "temple", "castle"]),
    O("xo_toy", "Is it a toy?", "এটি কি খেলনা?", ["toy"], [k for k in OBJECT_DISJOINT if k != "toy"]),
    O("xo_drink", "Is it a drink?", "এটি কি পানীয়?", ["drink"], [k for k in OBJECT_DISJOINT if k != "drink"]),
    O("xo_art", "Is it an artwork (a painting or sculpture)?", "এটি কি শিল্পকর্ম (চিত্র বা ভাস্কর্য)?", ["painting", "sculpture"],
      [k for k in OBJECT_DISJOINT if k not in ("painting", "sculpture")]),
    O("xo_book", "Is it a book?", "এটি কি বই?", ["book"], [k for k in OBJECT_DISJOINT if k != "book"]),
    O("xo_ship", "Is it a ship or boat?", "এটি কি জাহাজ বা নৌকা?", ["ship"], ["aircraft", "car", "weapon", "building"], parent="vehicle"),
    O("xo_aircraft", "Is it an aircraft (plane, helicopter)?", "এটি কি আকাশযান (বিমান, হেলিকপ্টার)?", ["aircraft"], ["ship", "car", "building"], parent="vehicle"),
    O("xo_car", "Is it a car?", "এটি কি গাড়ি?", ["car"], ["ship", "aircraft", "building"], parent="vehicle"),
    O("xo_mineral", "Is it a mineral or rock?", "এটি কি খনিজ বা পাথর?", ["mineral", "rock"], [k for k in OBJECT_DISJOINT if k not in ("mineral", "rock")]),
    O("xo_element", "Is it a chemical element?", "এটি কি কোনো মৌলিক পদার্থ (রাসায়নিক মৌল)?", ["element"], [k for k in OBJECT_DISJOINT if k != "element"]),
    O("xo_compound", "Is it a chemical compound?", "এটি কি কোনো রাসায়নিক যৌগ?", ["compound"], [k for k in OBJECT_DISJOINT if k != "compound"]),
]

SCOPES = {
    "animal": {"questions": ANIMAL_QUESTIONS, "overrides": ANIMAL_OVERRIDES, "shard": "animals-x.bin", "prefix": "xa_"},
    "object": {"questions": OBJECT_QUESTIONS, "overrides": [], "shard": "objects-x.bin", "prefix": "xo_"},
}


def question_tokens(q):
    return set(q.get("yes", ())) | set(q.get("no", ())) | set(q.get("no_rank", {}).get("except", ()))


def all_tokens(scope):
    out = set()
    for q in SCOPES[scope]["questions"] + SCOPES[scope]["overrides"]:
        out |= question_tokens(q)
    return out


def split_tokens(tokens):
    classes = {t for t in tokens if t in CLASS_TOKENS}
    return sorted(tokens - classes), sorted(classes)


def validate():
    """Static sanity checks. Raises AssertionError with a readable message."""
    seen = set()
    for scope, spec in SCOPES.items():
        ids = [q["id"] for q in spec["questions"]]
        for q in spec["questions"]:
            assert q["id"].startswith(spec["prefix"]), f"{q['id']}: wrong prefix for {scope}"
            assert q["id"] not in seen, f"duplicate question id {q['id']}"
            seen.add(q["id"])
            assert q["en"].strip() and q["bn"].strip(), f"{q['id']}: missing en/bn text"
            assert any(ord(c) > 0x980 and ord(c) < 0x9ff for c in q["bn"]), f"{q['id']}: bn must be Bangla script"
            assert "prop" in q or q.get("yes"), f"{q['id']}: no yes evidence defined"
            overlap = set(q.get("yes", ())) & set(q.get("no", ()))
            assert not overlap, f"{q['id']}: same token in yes and no: {overlap}"
            parent = q.get("parent")
            assert parent is None or parent in ids or "_" not in parent or not parent.startswith("x"), f"{q['id']}: unknown parent {parent}"
        for q in spec["questions"]:
            p = q.get("parent")
            if p and p.startswith(spec["prefix"]):
                assert p in ids, f"{q['id']}: parent {p} not defined"
    return True
