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
      ["Vertebrata"], ["Arthropoda", "Mollusca", "Cnidaria", "Echinodermata", "Annelida", "Nematoda", "Platyhelminthes", "Porifera"]),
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



# ---- animals (plain-language questions; answers hand-written in curated/animals.txt)
CURATED_NEW_ANIMAL = [
    ("legs4", "Does it walk on four legs?", "এটি কি চার পায়ে হাঁটে?"),
    ("legs2", "Does it have two legs?", "এর কি দুটি পা?"),
    ("legs0", "Does it have no legs at all?", "এর কি কোনো পা-ই নেই?"),
    ("legs6", "Does it have six legs?", "এর কি ছয়টি পা?"),
    ("legs8", "Does it have eight legs?", "এর কি আটটি পা?"),
    ("tail", "Does it have a tail?", "এর কি লেজ আছে?"),
    ("wings", "Does it have wings?", "এর কি ডানা আছে?"),
    ("fur", "Is its body covered in fur or hair?", "এর শরীর কি লোম বা পশমে ঢাকা?"),
    ("feathers", "Is it covered in feathers?", "এর শরীর কি পালকে ঢাকা?"),
    ("scales", "Is it covered in scales?", "এর শরীর কি আঁশ বা শল্কে ঢাকা?"),
    ("shell", "Does it have a hard shell?", "এর কি শক্ত খোলস আছে?"),
    ("horns", "Does it have horns, antlers or tusks?", "এর কি শিং, হরিণের শিং বা দাঁত-দাঁড়া আছে?"),
    ("long_body", "Is its body long and thin, like a rope?", "এর শরীর কি দড়ির মতো লম্বা ও সরু?"),
    ("whiskers", "Does it have whiskers?", "এর কি গোঁফের মতো লম্বা শুঁড়/দাড়ি (হুইস্কার) আছে?"),
    ("silver", "Is it silvery in colour?", "এটি কি রুপালি রঙের?"),
    ("sings", "Is it known for singing or a loud call?", "এটি কি গান বা জোরালো ডাকের জন্য পরিচিত?"),
    ("long_legs", "Does it have long legs?", "এর কি লম্বা পা?"),
    ("talks", "Can it copy human speech?", "এটি কি মানুষের কথা নকল করতে পারে?"),
    ("stripes", "Does it have stripes?", "এর গায়ে কি ডোরা আছে?"),
    ("spots", "Does it have spots?", "এর গায়ে কি ফোঁটা বা দাগ আছে?"),
    ("fins", "Does it have fins?", "এর কি পাখনা আছে?"),
    ("beak", "Does it have a beak?", "এর কি ঠোঁট (ঠোঁটের মতো চঞ্চু) আছে?"),
    ("long_neck", "Does it have a long neck?", "এর কি লম্বা গলা আছে?"),
    ("eats_meat", "Does it eat meat?", "এটি কি মাংস খায়?"),
    ("eats_plants", "Does it eat plants (grass, leaves, fruit, seeds)?", "এটি কি উদ্ভিদ (ঘাস, পাতা, ফল, বীজ) খায়?"),
    ("venomous", "Is it venomous or poisonous?", "এটি কি বিষাক্ত?"),
    ("dangerous", "Can it be dangerous to people?", "এটি কি মানুষের জন্য বিপজ্জনক হতে পারে?"),
    ("nocturnal", "Is it mostly active at night?", "এটি কি বেশিরভাগ রাতে সক্রিয় থাকে?"),
    ("herd", "Does it live in groups or herds?", "এটি কি দল বা পালে বাস করে?"),
    ("eggs", "Does it lay eggs?", "এটি কি ডিম পাড়ে?"),
    ("swims", "Can it swim well?", "এটি কি ভালো সাঁতার কাটতে পারে?"),
    ("zoo", "Would you often see it in a zoo?", "চিড়িয়াখানায় কি একে প্রায়ই দেখা যায়?"),
    ("bd", "Is it found in Bangladesh?", "এটি কি বাংলাদেশে পাওয়া যায়?"),
    ("asia", "Is it found in Asia?", "এটি কি এশিয়ায় পাওয়া যায়?"),
    ("africa", "Is it found in Africa?", "এটি কি আফ্রিকায় পাওয়া যায়?"),
    ("australia", "Is it found in Australia?", "এটি কি অস্ট্রেলিয়ায় পাওয়া যায়?"),
    ("america", "Is it found in North or South America?", "এটি কি উত্তর বা দক্ষিণ আমেরিকায় পাওয়া যায়?"),
    ("polar", "Does it live in very cold places (snow and ice)?", "এটি কি খুব ঠান্ডা অঞ্চলে (বরফ ও তুষারে) থাকে?"),
    ("forest", "Does it live in forests?", "এটি কি বনে থাকে?"),
    ("desert", "Does it live in deserts?", "এটি কি মরুভূমিতে থাকে?"),
    ("river", "Does it live in rivers, ponds or lakes?", "এটি কি নদী, পুকুর বা হ্রদে থাকে?"),
    ("sea", "Does it live in the sea?", "এটি কি সমুদ্রে থাকে?"),
    ("milk", "Do people get milk from it?", "এর থেকে কি মানুষ দুধ পায়?"),
    ("food", "Do people commonly eat it?", "মানুষ কি একে সাধারণত খায়?"),
    ("work", "Is it used for riding or carrying loads?", "একে কি চড়া বা বোঝা বহনের কাজে ব্যবহার করা হয়?"),
    ("brown", "Is it mostly brown?", "এটি কি মূলত বাদামী রঙের?"),
    ("green", "Is it mostly green?", "এটি কি মূলত সবুজ রঙের?"),
    ("yellow", "Is it mostly yellow?", "এটি কি মূলত হলুদ রঙের?"),
    ("colourful", "Is it very colourful (many bright colours)?", "এটি কি খুব রঙিন (অনেক উজ্জ্বল রঙ)?"),
    ("small", "Could it sit in the palm of your hand?", "এটি কি হাতের তালুতে বসতে পারে?"),
    ("huge", "Is it as big as a car or bigger?", "এটি কি গাড়ির সমান বা তার চেয়ে বড়?"),
    ("amphibian", "Does it live both in water and on land (like a frog)?", "এটি কি জলে ও স্থলে দুই জায়গাতেই থাকে (ব্যাঙের মতো)?"),
]
CURATED_EXISTING_ANIMAL = {a: "xa_" + a for a in (
    "vertebrate", "arthropod", "snake", "lizard", "turtle", "crocodilian", "butterfly_moth", "beetle", "bee_wasp_ant",
    "fly_mosquito", "spider", "primate", "rodent", "carnivoran", "hoofed", "bat", "whale_dolphin", "marsupial",
    "rabbit_hare", "songbird", "raptor", "waterfowl", "parrot", "extinct")}
CURATED_ANIMAL_PACKED = ["mammal", "bird", "fish", "reptile", "insect", "pet", "farm", "can_fly", "water_life", "wild",
                         "is_cat", "is_dog", "is_mouse", "bigger_than_person", "orange", "grey", "white_color", "black_color"]


def curated_animal_codes():
    codes = {c: "xa_c_" + c for c, _, _ in CURATED_NEW_ANIMAL}
    codes.update(CURATED_EXISTING_ANIMAL)
    codes.update({c: c for c in CURATED_ANIMAL_PACKED})
    codes.update({"black": "black_color", "white": "white_color", "water": "water_life", "fly": "can_fly",
                  "cat": "is_cat", "dog": "is_dog", "bigger": "bigger_than_person"})
    return codes


ANIMAL_QUESTIONS += [Q("xa_c_" + c, en, bn, group="animal", curated=True) for c, en, bn in CURATED_NEW_ANIMAL]
ANIMAL_OVERRIDES += [{"id": c, "yes": [], "curated": True} for c in CURATED_ANIMAL_PACKED if c not in {o["id"] for o in ANIMAL_OVERRIDES}]

# ------------------------------------------------------- hand-written everyday facts
# Wikidata has almost no material/size/use data for everyday objects (probe: ~11% material,
# ~10% size, 12% use, 0.5% colour), so these answers are written by hand in
# curated/objects.txt and merged by build_ext.py. Unknown stays Unknown.
CURATED_NEW = [  # code, English, Bangla
    ("home", "Is it usually kept or used inside a home?", "এটি কি সাধারণত বাড়ির ভেতরে রাখা বা ব্যবহার করা হয়?"),
    ("back", "Does it have a back to lean against?", "এর কি হেলান দেওয়ার পিঠ আছে?"),
    ("sleep", "Is it used for sleeping or resting on?", "এটি কি ঘুমানো বা শোয়ার জন্য ব্যবহার হয়?"),
    ("storage", "Does it have drawers, shelves or a space to keep things in?", "এতে কি জিনিস রাখার ড্রয়ার, তাক বা জায়গা আছে?"),
    ("flat_top", "Does it have a flat top to put things on?", "এর কি জিনিস রাখার সমতল উপরিভাগ আছে?"),
    ("elec", "Does it need electricity or a battery to work?", "এটি কি চলতে বিদ্যুৎ বা ব্যাটারি লাগে?"),
    ("sit", "Do people sit or lie on it?", "এতে কি মানুষ বসে বা শোয়?"),
    ("wear", "Do people wear it on their body?", "এটি কি মানুষ শরীরে পরে?"),
    ("head", "Is it worn on the head or face?", "এটি কি মাথায় বা মুখে পরা হয়?"),
    ("foot", "Is it worn on the feet?", "এটি কি পায়ে পরা হয়?"),
    ("legs", "Does it stand on legs?", "এটি কি পায়ার ওপর দাঁড়িয়ে থাকে?"),
    ("wheels", "Does it have wheels?", "এর কি চাকা আছে?"),
    ("two_wheels", "Does it have exactly two wheels?", "এর কি ঠিক দুটো চাকা?"),
    ("rail", "Does it run on rails?", "এটি কি রেললাইনে চলে?"),
    ("screen", "Does it have a screen?", "এর কি পর্দা (স্ক্রিন) আছে?"),
    ("fruit", "Is it a fruit?", "এটি কি ফল?"),
    ("veg", "Is it a vegetable?", "এটি কি সবজি?"),
    ("meat", "Is it meat or made from an animal's body?", "এটি কি মাংস বা প্রাণীর শরীর থেকে তৈরি?"),
    ("dairy", "Is it a dairy product (made from milk)?", "এটি কি দুধজাত খাবার?"),
    ("grain", "Is it made from grain (rice, wheat, corn)?", "এটি কি শস্য (চাল, গম, ভুট্টা) থেকে তৈরি?"),
    ("spice", "Is it a spice or seasoning?", "এটি কি মসলা বা স্বাদ বাড়ানোর উপকরণ?"),
    ("plant", "Does it come from a plant?", "এটি কি উদ্ভিদ থেকে পাওয়া?"),
    ("sweet", "Does it taste sweet?", "এর স্বাদ কি মিষ্টি?"),
    ("hot", "Is it usually eaten, drunk or used hot?", "এটি কি সাধারণত গরম অবস্থায় খাওয়া, পান বা ব্যবহার করা হয়?"),
    ("cold", "Is it usually cold or chilled?", "এটি কি সাধারণত ঠান্ডা অবস্থায় থাকে?"),
    ("liquid", "Is it a liquid?", "এটি কি তরল?"),
    ("alcohol", "Does it contain alcohol?", "এতে কি অ্যালকোহল আছে?"),
    ("opens", "Does it open and close (like a door, lid or drawer)?", "এটি কি খোলা ও বন্ধ করা যায় (দরজা, ঢাকনা বা ড্রয়ারের মতো)?"),
    ("sharp", "Does it have a sharp edge or point?", "এর কি ধারালো প্রান্ত বা তীক্ষ্ণ ডগা আছে?"),
    ("heavy", "Is it too heavy for one person to carry easily?", "এটি কি এত ভারী যে একজনের বহন করা কঠিন?"),
    ("long", "Is it long and thin?", "এটি কি লম্বা ও সরু?"),
    ("round", "Is it round?", "এটি কি গোলাকার?"),
    ("wood", "Is it made of wood?", "এটি কি কাঠের তৈরি?"),
    ("glass", "Is it made of glass?", "এটি কি কাচের তৈরি?"),
    ("plastic", "Is it made of plastic?", "এটি কি প্লাস্টিকের তৈরি?"),
    ("fabric", "Is it made of cloth or fabric?", "এটি কি কাপড়ের তৈরি?"),
    ("paper", "Is it made of paper?", "এটি কি কাগজের তৈরি?"),
    ("light", "Does it give off light?", "এটি কি আলো দেয়?"),
    ("sound", "Does it make sound or music?", "এটি কি শব্দ বা সুর তৈরি করে?"),
    ("string", "Does it have strings?", "এতে কি তার (স্ট্রিং) আছে?"),
    ("wind", "Do you blow air into it to play it?", "এতে কি ফুঁ দিয়ে বাজাতে হয়?"),
    ("office", "Is it used for writing, study or office work?", "এটি কি লেখা, পড়াশোনা বা অফিসের কাজে ব্যবহার হয়?"),
    ("outdoor", "Is it mainly used outdoors?", "এটি কি মূলত বাইরে ব্যবহার করা হয়?"),
    ("medical", "Is it used in medicine or health care?", "এটি কি চিকিৎসা বা স্বাস্থ্যসেবায় ব্যবহার হয়?"),
    ("danger", "Can it seriously hurt someone?", "এটি কি কাউকে গুরুতর আঘাত করতে পারে?"),
    ("firearm", "Is it a gun?", "এটি কি বন্দুক-জাতীয় আগ্নেয়াস্ত্র?"),
    ("explosive", "Does it explode?", "এটি কি বিস্ফোরিত হয়?"),
    ("flies", "Does it fly?", "এটি কি উড়ে?"),
    ("water", "Does it travel on or under water?", "এটি কি পানির ওপরে বা নিচে চলে?"),
]
CURATED_EXISTING = {"drink": "xo_drink", "weapon": "xo_weapon", "toy": "xo_toy", "book": "xo_book",
                    "aircraft": "xo_aircraft", "ship": "xo_ship", "car": "xo_car", "machine": "xo_machine"}
# Existing packed questions the curated file may fill when they are still Unknown.
CURATED_PACKED = ["food", "handheld", "pocket", "metal", "container", "cooking", "soft", "kitchen", "electronic",
                  "daily_use", "sport_item", "music_item", "clothing", "furniture", "tool", "vehicle"]
CURATED_ALIASES = {"instrument": "music_item", "electric": "elec", "lying": "sit"}


def curated_codes():
    codes = {c: "xo_c_" + c for c, _, _ in CURATED_NEW}
    codes.update(CURATED_EXISTING)
    codes.update({c: c for c in CURATED_PACKED})
    for alias, target in CURATED_ALIASES.items():
        codes[alias] = codes[target]
    return codes


OBJECT_QUESTIONS += [Q("xo_c_" + c, en, bn, group="object", curated=True) for c, en, bn in CURATED_NEW]
OBJECT_OVERRIDES = [{"id": c, "yes": [], "curated": True} for c in CURATED_PACKED]

# ------------------------------------------------------------ person scope
#
# Real people (packed "real" = Yes). Evidence comes from Wikidata "facets":
#   occ    occupation (P106) through subclass-of closure
#   cit    country of citizenship (P27), direct values only
#   award  award received (P166) through instance-of/subclass-of closure
#   founded / work   organisations they founded (P112) / notable works (P800)
# Facet values are verified by English label in `wd_fetch.py resolve`.
#
# No rules, by facet:
#   * occupation: Yes-only, except sports careers, which exclude each other
#     (a tennis player with no football evidence is not answered No unless they
#     have a *different* sports occupation).
#   * citizenship is closed-world: a person with at least one recognised
#     citizenship that is not X is No for X. A predecessor state (British Raj,
#     Soviet Union, ...) listed in `unknown_values` keeps X Unknown instead.
#   * Nobel / Oscar / Grammy / Olympic medal winners are near-complete in
#     Wikidata, so these are No for people with a recognised occupation and no
#     such award. Founded-a-company and wrote-a-book stay Yes-only.

OCC = {
    "actor": ("Q33999", ("actor",)), "singer": ("Q177220", ("singer",)), "politician": ("Q82955", ("politician",)),
    "writer": ("Q36180", ("writer",)), "cricketer": ("Q12299841", ("cricketer",)),
    "footballer": ("Q937857", ("association football player",)), "athlete": ("Q2066131", ("athlete",)),
    "sportsperson": ("Q50995749", ("sportsperson",)), "scientist": ("Q901", ("scientist",)),
    "musician": ("Q639669", ("musician",)), "film_director": ("Q2526255", ("film director",)),
    "businessperson": ("Q43845", ("businessperson",)), "entrepreneur": ("Q131524", ("entrepreneur",)),
    "youtuber": ("Q17125263", ("youtuber",)), "lawyer": ("Q40348", ("lawyer",)), "judge": ("Q16533", ("judge",)),
    "physician": ("Q39631", ("physician",)), "engineer": ("Q81096", ("engineer",)),
    "journalist": ("Q1930187", ("journalist",)), "poet": ("Q49757", ("poet",)), "novelist": ("Q6625963", ("novelist",)),
    "painter": ("Q1028181", ("painter",)), "architect": ("Q42973", ("architect",)),
    "military_officer": ("Q189290", ("military officer",)), "cleric": ("Q2259532", ("cleric",)),
    "religious_leader": ("Q15995642", ("religious leader",)), "model": ("Q4610556", ("model",)),
    "comedian": ("Q245068", ("comedian",)), "tv_presenter": ("Q947873", ("television presenter",)),
    "rapper": ("Q2252262", ("rapper",)), "composer": ("Q36834", ("composer",)), "dancer": ("Q5716684", ("dancer",)),
    "film_producer": ("Q3282637", ("film producer",)), "tennis": ("Q10833314", ("tennis player",)),
    "basketball": ("Q3665646", ("basketball player",)), "boxer": ("Q11338576", ("boxer",)),
    "chess": ("Q10873124", ("chess player",)), "racing_driver": ("Q378622", ("racing driver",)),
    "swimmer": ("Q10843402", ("swimmer",)), "track": ("Q11513337", ("athletics competitor",)),
    "wrestler": ("Q13474373", ("professional wrestler",)), "mma": ("Q11607585", ("mixed martial arts fighter",)),
    "physicist": ("Q169470", ("physicist",)), "chemist": ("Q593644", ("chemist",)),
    "mathematician": ("Q170790", ("mathematician",)), "economist": ("Q188094", ("economist",)),
    "philosopher": ("Q4964182", ("philosopher",)), "historian": ("Q201788", ("historian",)),
    "inventor": ("Q205375", ("inventor",)), "astronaut": ("Q11631", ("astronaut",)), "chef": ("Q3499072", ("chef",)),
    "diplomat": ("Q193391", ("diplomat",)), "activist": ("Q15253558", ("activist",)), "monarch": ("Q116", ("monarch",)),
}

COUNTRY = {  # code -> (qid, labels)
    "bd": ("Q902", ("bangladesh",)), "in": ("Q668", ("india",)), "pk": ("Q843", ("pakistan",)),
    "us": ("Q30", ("united states", "united states of america")), "gb": ("Q145", ("united kingdom",)),
    "jp": ("Q17", ("japan",)), "kr": ("Q884", ("south korea",)), "cn": ("Q148", ("people's republic of china", "china")),
    "fr": ("Q142", ("france",)), "de": ("Q183", ("germany",)), "ru": ("Q159", ("russia",)), "br": ("Q155", ("brazil",)),
    "ca": ("Q16", ("canada",)), "au": ("Q408", ("australia",)), "es": ("Q29", ("spain",)), "it": ("Q38", ("italy",)),
    "mx": ("Q96", ("mexico",)), "ng": ("Q1033", ("nigeria",)), "eg": ("Q79", ("egypt",)), "tr": ("Q43", ("turkey", "türkiye")),
    "id": ("Q252", ("indonesia",)), "sa": ("Q851", ("saudi arabia",)), "ar": ("Q414", ("argentina",)),
    "za": ("Q258", ("south africa",)),
    "np": ("Q837", ("nepal",)), "lk": ("Q854", ("sri lanka",)), "af": ("Q889", ("afghanistan",)), "ir": ("Q794", ("iran",)),
    "iq": ("Q796", ("iraq",)), "il": ("Q801", ("israel",)), "ae": ("Q878", ("united arab emirates",)), "qa": ("Q846", ("qatar",)),
    "my": ("Q833", ("malaysia",)), "th": ("Q869", ("thailand",)), "ph": ("Q928", ("philippines",)), "vn": ("Q881", ("vietnam",)),
    "sg": ("Q334", ("singapore",)), "mm": ("Q836", ("myanmar",)),
    "nl": ("Q55", ("netherlands",)), "pt": ("Q45", ("portugal",)), "se": ("Q34", ("sweden",)), "no": ("Q20", ("norway",)),
    "pl": ("Q36", ("poland",)), "ua": ("Q212", ("ukraine",)), "be": ("Q31", ("belgium",)), "ch": ("Q39", ("switzerland",)),
    "gr": ("Q41", ("greece",)), "ie": ("Q27", ("ireland",)), "at": ("Q40", ("austria",)), "dk": ("Q35", ("denmark",)),
    "hr": ("Q224", ("croatia",)),
    "ke": ("Q114", ("kenya",)), "gh": ("Q117", ("ghana",)), "et": ("Q115", ("ethiopia",)), "ma": ("Q1028", ("morocco",)),
    "sn": ("Q1041", ("senegal",)), "cm": ("Q1009", ("cameroon",)), "dz": ("Q262", ("algeria",)),
    "co": ("Q739", ("colombia",)), "cl": ("Q298", ("chile",)), "uy": ("Q77", ("uruguay",)), "pe": ("Q419", ("peru",)),
    "jm": ("Q766", ("jamaica",)), "cu": ("Q241", ("cuba",)), "nz": ("Q664", ("new zealand",)),
}
# Predecessor states: recognised (so they count as "citizenship known"), never
# a Yes, and they keep their successors Unknown instead of No.
HISTORIC = {
    "h_soviet": ("Q15180", ("soviet union",)), "h_russian_empire": ("Q34266", ("russian empire",)),
    "h_raj": ("Q129286", ("british raj",)), "h_dominion_india": ("Q1775277", ("dominion of india",)),
    "h_dominion_pakistan": ("Q2006542", ("dominion of pakistan",)), "h_ottoman": ("Q12560", ("ottoman empire",)),
    "h_german_empire": ("Q43287", ("german empire",)), "h_weimar": ("Q41304", ("weimar republic",)),
    "h_nazi_germany": ("Q7318", ("nazi germany",)), "h_west_germany": ("Q713750", ("west germany",)),
    "h_east_germany": ("Q16957", ("east germany",)), "h_prussia": ("Q27306", ("kingdom of prussia",)),
    "h_qing": ("Q8733", ("qing dynasty",)), "h_roc": ("Q13426199", ("republic of china",)),
    "h_austria_hungary": ("Q28513", ("austria–hungary", "austria-hungary")),
    "h_great_britain": ("Q161885", ("kingdom of great britain",)),
    "h_ukgbi": ("Q174193", ("united kingdom of great britain and ireland",)),
    "h_sfr_yugoslavia": ("Q83286", ("socialist federal republic of yugoslavia",)),
    "h_kingdom_yugoslavia": ("Q191077", ("kingdom of yugoslavia",)), "h_czechoslovakia": ("Q33946", ("czechoslovakia",)),
    "h_empire_japan": ("Q188712", ("empire of japan",)),
}
PREDECESSORS = {
    "in": ["h_raj", "h_dominion_india"], "pk": ["h_raj", "h_dominion_india", "h_dominion_pakistan"],
    "bd": ["h_raj", "h_dominion_pakistan"], "lk": ["h_raj"], "mm": ["h_raj"], "np": [],
    "ru": ["h_soviet", "h_russian_empire"], "ua": ["h_soviet", "h_russian_empire", "h_austria_hungary"],
    "pl": ["h_russian_empire", "h_german_empire", "h_prussia", "h_austria_hungary"],
    "de": ["h_german_empire", "h_weimar", "h_nazi_germany", "h_west_germany", "h_east_germany", "h_prussia"],
    "at": ["h_austria_hungary", "h_nazi_germany"], "hr": ["h_sfr_yugoslavia", "h_kingdom_yugoslavia", "h_austria_hungary"],
    "cn": ["h_qing", "h_roc"], "tr": ["h_ottoman"], "eg": ["h_ottoman"], "iq": ["h_ottoman"], "il": ["h_ottoman"],
    "sa": ["h_ottoman"], "gr": ["h_ottoman"], "gb": ["h_great_britain", "h_ukgbi"], "ie": ["h_ukgbi"],
    "jp": ["h_empire_japan"], "kr": ["h_empire_japan"],
}
AWARD = {
    "nobel": ("Q7191", ("nobel prize",)), "oscar": ("Q19020", ("academy awards", "academy award")),
    "grammy": ("Q41254", ("grammy awards", "grammy award")), "olympic_medal": ("Q636830", ("olympic medal",)),
}
ORG = {"business": ("Q4830453", ("business",))}
WORK = {"literary_work": ("Q7725634", ("literary work",))}

# Sport vocab. "label:A|B" ids are looked up by English label at resolve time (the item with the most
# players/clubs pointing at it wins), so no hand-remembered Wikidata id can silently be wrong.
SPORT_FACETS = ("team", "league", "position")


def _L(*labels):
    return ("label:" + "|".join(labels), tuple(l.lower() for l in labels))


CLUBS = {
    "real_madrid": ('Q8682', ('real madrid cf', 'real madrid')), "man_utd": ('Q18656', ('manchester united f.c.', 'manchester united')),
    "liverpool": ('Q1130849', ('liverpool f.c.', 'liverpool')), "man_city": ('Q50602', ('manchester city f.c.', 'manchester city')),
    "chelsea": ('Q9616', ('chelsea f.c.', 'chelsea')), "arsenal": ('Q9617', ('arsenal f.c.', 'arsenal')),
    "psg": ('Q483020', ('paris saint-germain f.c.', 'paris saint-germain fc', 'paris saint-germain')), "juventus": ('Q1422', ('juventus f.c.', 'juventus fc', 'juventus')),
    "bayern": ('Q15789', ('fc bayern munich', 'bayern munich')), "ac_milan": ('Q1543', ('a.c. milan', 'ac milan')),
    "inter": ('Q631', ('inter milan', 'fc internazionale milano', 'internazionale')),
    "atletico": ('Q8701', ('atlético madrid', 'atletico madrid')),
    "tottenham": ('Q18741', ('tottenham hotspur f.c.', 'tottenham hotspur')), "dortmund": ('Q41420', ('borussia dortmund',)),
    "csk": _L("Chennai Super Kings"), "mi": _L("Mumbai Indians"),
    "rcb": _L("Royal Challengers Bengaluru", "Royal Challengers Bangalore"), "kkr": _L("Kolkata Knight Riders"),
}
LEAGUES = {
    "premier_league": ('Q9448', ('premier league',)), "la_liga": ('Q324867', ('la liga',)), "serie_a": ('Q15804', ('serie a',)),
    "bundesliga": ('Q82595', ('bundesliga',)), "ligue1": ('Q13394', ('ligue 1',)), "mls": ('Q18543', ('major league soccer',)),
    "saudi": _L("Saudi Pro League", "Saudi Professional League"),
    "ipl": _L("Indian Premier League"), "bpl": _L("Bangladesh Premier League"),
    "psl": _L("Pakistan Super League"), "bbl": _L("Big Bash League"),
}
POSITIONS = {
    "forward": _L("forward", "association football forward"), "midfielder": _L("midfielder", "association football midfielder"),
    "defender": _L("defender", "association football defender"), "goalkeeper": _L("goalkeeper", "association football goalkeeper"),
}

# Keys whose Wikidata subclass tree is too loose for a full closure (pacifist,
# autobiographer, ... all end up under "scientist" or "historian"): only the
# class itself or a direct subclass counts.
OCC_SHALLOW = ("scientist", "historian")

# facet -> (values, SPARQL pattern linking ?e to ?c). Patterns are fixed text.
# FACET_INTO merges a helper facet's results into another facet.
FACET_INTO = {"occ_shallow": "occ"}
PERSON_FACETS = {
    "occ": ({k: v for k, v in OCC.items() if k not in OCC_SHALLOW}, "?e wdt:P106 ?o . ?o wdt:P279* ?c ."),
    "occ_shallow": ({k: OCC[k] for k in OCC_SHALLOW}, "?e wdt:P106 ?o . ?o wdt:P279? ?c ."),
    "cit": ({**COUNTRY, **HISTORIC}, "?e wdt:P27 ?c ."),
    "award": (AWARD, "?e wdt:P166 ?a . ?a (wdt:P31|wdt:P279)* ?c ."),
    "founded": (ORG, "?o wdt:P112 ?e . ?o wdt:P31/wdt:P279* ?c ."),
    "work": (WORK, "?e wdt:P800 ?w . ?w wdt:P31/wdt:P279* ?c ."),
    "team": (CLUBS, "?e wdt:P54 ?c ."),
    "league": (LEAGUES, "?e wdt:P54 ?t . ?t wdt:P118 ?c ."),
    "position": (POSITIONS, "?e wdt:P413 ?c ."),
}

# Wikidata's subclass graph is broad: "academic", "philosopher" and
# "memoirist" all sit under "scientist", and "memoirist" under "historian".
# An occupation reached only through one of these does not count for that key.
# facet -> key -> [(qid, labels)]; ids are label-checked by `resolve`.
FACET_EXCLUDE = {
    "occ_shallow": {
        "scientist": [("Q3400985", ("academic",)), ("Q4964182", ("philosopher",)), ("Q11774156", ("memoirist",))],
        "historian": [("Q11774156", ("memoirist",))],
    },
}

SPORTS = ["cricketer", "footballer", "tennis", "basketball", "boxer", "racing_driver", "swimmer", "track", "wrestler", "mma"]
COMBAT = {"boxer", "wrestler", "mma"}


def _sport_no(key):
    keep = COMBAT if key in COMBAT else {key}
    return [s for s in SPORTS if s not in keep]


# Occupations that Wikidata records reliably for well-known people. For these a person with at
# least one recognised occupation and no match is a No (closed world), so one answer can
# remove a thousand candidates; without it the answer is only ever Yes or Unknown.
CLOSED_JOBS = {
    "xc_lawyer", "xc_judge", "xc_physician", "xc_engineer", "xc_journalist", "xc_painter",
    "xc_architect", "xc_military", "xc_religious", "xc_comedian", "xc_rapper", "xc_composer",
    "xc_dancer", "xc_physicist", "xc_chemist", "xc_mathematician", "xc_economist",
    "xc_philosopher", "xc_astronaut", "xc_chef", "xc_diplomat", "xc_monarch", "xc_chess",
}


def J(id, en, bn, yes, no=(), parent=None, group="job"):
    """Occupation question (facet occ)."""
    extra = {"closed": True} if id in CLOSED_JOBS else {}
    return Q(id, en, bn, group=group, parent=parent, prop="occ", yes_values=list(yes), no_values=list(no), **extra)


def S(code, en, bn, parent=None):
    return Q("xc_from_" + code, en, bn, group="country", parent=parent, prop="cit", yes_values=[code],
             closed=True, unknown_values=PREDECESSORS.get(code, []))


def W_(id, en, bn, facet, yes, parent=None, closed=None):
    extra = {"closed": closed} if closed else {}
    return Q(id, en, bn, group="person", parent=parent, prop=facet, yes_values=list(yes), **extra)


PERSON_QUESTIONS = [
    # what they do
    J("xc_lawyer", "Are they a lawyer?", "তিনি কি আইনজীবী?", ["lawyer"]),
    J("xc_judge", "Have they served as a judge?", "তিনি কি বিচারক হিসেবে কাজ করেছেন?", ["judge"]),
    J("xc_physician", "Are they a medical doctor?", "তিনি কি চিকিৎসক (ডাক্তার)?", ["physician"]),
    J("xc_engineer", "Are they an engineer?", "তিনি কি প্রকৌশলী?", ["engineer"]),
    J("xc_journalist", "Are they a journalist?", "তিনি কি সাংবাদিক?", ["journalist"]),
    J("xc_poet", "Are they a poet?", "তিনি কি কবি?", ["poet"], parent="writer"),
    J("xc_novelist", "Do they write novels?", "তিনি কি উপন্যাস লেখেন?", ["novelist"], parent="writer"),
    J("xc_painter", "Are they a painter?", "তিনি কি চিত্রশিল্পী?", ["painter"]),
    J("xc_architect", "Are they an architect?", "তিনি কি স্থপতি?", ["architect"]),
    J("xc_military", "Have they been a military officer?", "তিনি কি সামরিক কর্মকর্তা ছিলেন?", ["military_officer"]),
    J("xc_religious", "Are they a religious leader or cleric?", "তিনি কি ধর্মীয় নেতা বা ধর্মগুরু?", ["cleric", "religious_leader"]),
    J("xc_model", "Have they worked as a model?", "তিনি কি মডেল হিসেবে কাজ করেছেন?", ["model"]),
    J("xc_comedian", "Are they a comedian?", "তিনি কি কৌতুকশিল্পী?", ["comedian"]),
    J("xc_presenter", "Are they a TV presenter or host?", "তিনি কি টিভি উপস্থাপক?", ["tv_presenter"]),
    J("xc_rapper", "Are they a rapper?", "তিনি কি র‍্যাপার?", ["rapper"]),
    J("xc_composer", "Do they compose music?", "তিনি কি সুরকার?", ["composer"]),
    J("xc_dancer", "Are they a dancer?", "তিনি কি নৃত্যশিল্পী?", ["dancer"]),
    J("xc_producer", "Do they produce films?", "তিনি কি চলচ্চিত্র প্রযোজক?", ["film_producer"]),
    J("xc_tennis", "Do they play tennis professionally?", "তিনি কি পেশাদার টেনিস খেলোয়াড়?", ["tennis"], _sport_no("tennis"), parent="athlete"),
    J("xc_basketball", "Do they play basketball professionally?", "তিনি কি পেশাদার বাস্কেটবল খেলোয়াড়?", ["basketball"], _sport_no("basketball"), parent="athlete"),
    J("xc_boxer", "Are they a boxer?", "তিনি কি মুষ্টিযোদ্ধা (বক্সার)?", ["boxer"], _sport_no("boxer"), parent="athlete"),
    J("xc_wrestler", "Are they a professional wrestler?", "তিনি কি পেশাদার কুস্তিগির?", ["wrestler"], _sport_no("wrestler"), parent="athlete"),
    J("xc_mma", "Do they fight in mixed martial arts (MMA)?", "তিনি কি মিক্সড মার্শাল আর্টস (MMA) যোদ্ধা?", ["mma"], _sport_no("mma"), parent="athlete"),
    J("xc_racing", "Are they a racing driver?", "তিনি কি রেসিং গাড়িচালক?", ["racing_driver"], _sport_no("racing_driver"), parent="athlete"),
    J("xc_swimmer", "Are they a competitive swimmer?", "তিনি কি প্রতিযোগী সাঁতারু?", ["swimmer"], _sport_no("swimmer"), parent="athlete"),
    J("xc_track", "Do they compete in track and field (running, jumping, throwing)?", "তিনি কি দৌড়, লাফ বা নিক্ষেপের মতো অ্যাথলেটিক্সে প্রতিযোগিতা করেন?",
      ["track"], _sport_no("track"), parent="athlete"),
    J("xc_chess", "Are they a chess player?", "তিনি কি দাবাড়ু?", ["chess"]),
    J("xc_physicist", "Are they a physicist?", "তিনি কি পদার্থবিজ্ঞানী?", ["physicist"], parent="scientist"),
    J("xc_chemist", "Are they a chemist?", "তিনি কি রসায়নবিদ?", ["chemist"], parent="scientist"),
    J("xc_mathematician", "Are they a mathematician?", "তিনি কি গণিতবিদ?", ["mathematician"]),
    J("xc_economist", "Are they an economist?", "তিনি কি অর্থনীতিবিদ?", ["economist"]),
    J("xc_philosopher", "Are they a philosopher?", "তিনি কি দার্শনিক?", ["philosopher"]),
    J("xc_historian", "Are they a historian?", "তিনি কি ইতিহাসবিদ?", ["historian"]),
    J("xc_inventor", "Are they known as an inventor?", "তিনি কি উদ্ভাবক হিসেবে পরিচিত?", ["inventor"]),
    J("xc_astronaut", "Have they been an astronaut?", "তিনি কি নভোচারী ছিলেন?", ["astronaut"]),
    J("xc_chef", "Are they a chef?", "তিনি কি রাঁধুনি (শেফ)?", ["chef"]),
    J("xc_diplomat", "Have they been a diplomat?", "তিনি কি কূটনীতিক ছিলেন?", ["diplomat"]),
    J("xc_activist", "Are they known as an activist?", "তিনি কি অ্যাক্টিভিস্ট বা আন্দোলনকর্মী হিসেবে পরিচিত?", ["activist"]),
    J("xc_monarch", "Are they a king, queen or other monarch?", "তিনি কি রাজা, রানি বা অন্য কোনো রাজশাসক?", ["monarch"]),
    # what they achieved / made
    W_("xc_nobel", "Have they won a Nobel Prize?", "তিনি কি নোবেল পুরস্কার পেয়েছেন?", "award", ["nobel"], closed="occ"),
    W_("xc_oscar", "Have they won an Oscar (Academy Award)?", "তিনি কি অস্কার (একাডেমি অ্যাওয়ার্ড) পেয়েছেন?", "award", ["oscar"], closed="occ"),
    W_("xc_grammy", "Have they won a Grammy?", "তিনি কি গ্র্যামি পুরস্কার পেয়েছেন?", "award", ["grammy"], closed="occ"),
    W_("xc_olympic_medal", "Have they won an Olympic medal?", "তিনি কি অলিম্পিক পদক জিতেছেন?", "award", ["olympic_medal"], parent="athlete", closed="occ"),
    W_("xc_founder", "Did they found a company?", "তিনি কি কোনো কোম্পানি প্রতিষ্ঠা করেছেন?", "founded", ["business"]),
    W_("xc_book", "Is a book among their best-known works?", "তাঁর সবচেয়ে পরিচিত কাজগুলোর মধ্যে কি কোনো বই আছে?", "work", ["literary_work"]),
    # where they are from (citizenship); parent = the packed region question
    S("np", "Are they from Nepal?", "তিনি কি নেপালের?", "from_asia"),
    S("lk", "Are they from Sri Lanka?", "তিনি কি শ্রীলঙ্কার?", "from_asia"),
    S("af", "Are they from Afghanistan?", "তিনি কি আফগানিস্তানের?", "from_asia"),
    S("ir", "Are they from Iran?", "তিনি কি ইরানের?", "from_asia"),
    S("iq", "Are they from Iraq?", "তিনি কি ইরাকের?", "from_asia"),
    S("il", "Are they from Israel?", "তিনি কি ইসরায়েলের?", "from_asia"),
    S("ae", "Are they from the United Arab Emirates?", "তিনি কি সংযুক্ত আরব আমিরাতের?", "from_asia"),
    S("qa", "Are they from Qatar?", "তিনি কি কাতারের?", "from_asia"),
    S("my", "Are they from Malaysia?", "তিনি কি মালয়েশিয়ার?", "from_asia"),
    S("th", "Are they from Thailand?", "তিনি কি থাইল্যান্ডের?", "from_asia"),
    S("ph", "Are they from the Philippines?", "তিনি কি ফিলিপাইনের?", "from_asia"),
    S("vn", "Are they from Vietnam?", "তিনি কি ভিয়েতনামের?", "from_asia"),
    S("sg", "Are they from Singapore?", "তিনি কি সিঙ্গাপুরের?", "from_asia"),
    S("mm", "Are they from Myanmar?", "তিনি কি মিয়ানমারের?", "from_asia"),
    S("nl", "Are they from the Netherlands?", "তিনি কি নেদারল্যান্ডসের?", "from_europe"),
    S("pt", "Are they from Portugal?", "তিনি কি পর্তুগালের?", "from_europe"),
    S("se", "Are they from Sweden?", "তিনি কি সুইডেনের?", "from_europe"),
    S("no", "Are they from Norway?", "তিনি কি নরওয়ের?", "from_europe"),
    S("pl", "Are they from Poland?", "তিনি কি পোল্যান্ডের?", "from_europe"),
    S("ua", "Are they from Ukraine?", "তিনি কি ইউক্রেনের?", "from_europe"),
    S("be", "Are they from Belgium?", "তিনি কি বেলজিয়ামের?", "from_europe"),
    S("ch", "Are they from Switzerland?", "তিনি কি সুইজারল্যান্ডের?", "from_europe"),
    S("gr", "Are they from Greece?", "তিনি কি গ্রিসের?", "from_europe"),
    S("ie", "Are they from Ireland?", "তিনি কি আয়ারল্যান্ডের?", "from_europe"),
    S("at", "Are they from Austria?", "তিনি কি অস্ট্রিয়ার?", "from_europe"),
    S("dk", "Are they from Denmark?", "তিনি কি ডেনমার্কের?", "from_europe"),
    S("hr", "Are they from Croatia?", "তিনি কি ক্রোয়েশিয়ার?", "from_europe"),
    S("ke", "Are they from Kenya?", "তিনি কি কেনিয়ার?", "from_africa"),
    S("gh", "Are they from Ghana?", "তিনি কি ঘানার?", "from_africa"),
    S("et", "Are they from Ethiopia?", "তিনি কি ইথিওপিয়ার?", "from_africa"),
    S("ma", "Are they from Morocco?", "তিনি কি মরক্কোর?", "from_africa"),
    S("sn", "Are they from Senegal?", "তিনি কি সেনেগালের?", "from_africa"),
    S("cm", "Are they from Cameroon?", "তিনি কি ক্যামেরুনের?", "from_africa"),
    S("dz", "Are they from Algeria?", "তিনি কি আলজেরিয়ার?", "from_africa"),
    S("co", "Are they from Colombia?", "তিনি কি কলম্বিয়ার?", "from_south_america"),
    S("cl", "Are they from Chile?", "তিনি কি চিলির?", "from_south_america"),
    S("uy", "Are they from Uruguay?", "তিনি কি উরুগুয়ের?", "from_south_america"),
    S("pe", "Are they from Peru?", "তিনি কি পেরুর?", "from_south_america"),
    S("jm", "Are they from Jamaica?", "তিনি কি জ্যামাইকার?", "from_north_america"),
    S("cu", "Are they from Cuba?", "তিনি কি কিউবার?", "from_north_america"),
    S("nz", "Are they from New Zealand?", "তিনি কি নিউজিল্যান্ডের?"),
]

_PACKED_COUNTRIES = ["bd", "in", "pk", "us", "gb", "jp", "kr", "cn", "fr", "de", "ru", "br", "ca", "au", "es", "it",
                     "mx", "ng", "eg", "tr", "id", "sa", "ar", "za"]
# Packed questions this layer may fill when they are Unknown (conflicts are reported).
# Hand-written questions about FICTIONAL characters (answers come from curated/characters.txt only).
FICTION_NEW = [
    ("human", "Is the character a human?", "চরিত্রটি কি মানুষ?"),
    ("beast", "Is the character an animal (or animal-like)?", "চরিত্রটি কি প্রাণী (বা প্রাণীর মতো)?"),
    ("robot", "Is the character a robot or machine?", "চরিত্রটি কি রোবট বা যন্ত্র?"),
    ("creature", "Is the character a monster, god, alien or other supernatural being?", "চরিত্রটি কি দানব, দেবতা, এলিয়েন বা অতিপ্রাকৃত কিছু?"),
    ("good", "Is the character a good guy, a hero?", "চরিত্রটি কি ভালো মানুষ, নায়ক?"),
    ("villain", "Is the character a villain?", "চরিত্রটি কি খল চরিত্র, ভিলেন?"),
    ("powers", "Does the character have special powers?", "চরিত্রটির কি বিশেষ ক্ষমতা আছে?"),
    ("magic", "Does the character use magic?", "চরিত্রটি কি জাদু ব্যবহার করে?"),
    ("costume", "Does the character wear a costume, mask or uniform that makes them famous?", "চরিত্রটি কি বিখ্যাত কোনো পোশাক বা মুখোশ পরে?"),
    ("weapon", "Does the character carry a weapon?", "চরিত্রটির কাছে কি অস্ত্র থাকে?"),
    ("young", "Is the character a child or teenager?", "চরিত্রটি কি শিশু বা কিশোর?"),
    ("school", "Does the character go to school (is a student)?", "চরিত্রটি কি স্কুলে পড়ে?"),
    ("w_hp", "Is the character from the Harry Potter stories?", "চরিত্রটি কি হ্যারি পটার গল্পের?"),
    ("w_sw", "Is the character from Star Wars?", "চরিত্রটি কি স্টার ওয়ার্সের?"),
    ("w_marvel", "Is the character from Marvel (Avengers, X-Men...)?", "চরিত্রটি কি মার্ভেলের (অ্যাভেঞ্জার্স, এক্স-মেন...)?"),
    ("w_dc", "Is the character from DC (Batman, Superman...)?", "চরিত্রটি কি ডিসি কমিক্সের (ব্যাটম্যান, সুপারম্যান...)?"),
    ("w_disney", "Is the character a Disney character?", "চরিত্রটি কি ডিজনির চরিত্র?"),
    ("w_lotr", "Is the character from The Lord of the Rings or The Hobbit?", "চরিত্রটি কি লর্ড অব দ্য রিংস বা হবিটের?"),
    ("w_mario", "Is the character from the Mario games?", "চরিত্রটি কি মারিও গেমসের?"),
    ("myth", "Is the character from mythology, legend or folklore?", "চরিত্রটি কি পুরাণ, কিংবদন্তি বা লোককথার?"),
    ("classic", "Is the character from a classic play or old famous book?", "চরিত্রটি কি কোনো ক্লাসিক নাটক বা পুরোনো বিখ্যাত বইয়ের?"),
]
PERSON_QUESTIONS += [Q("xc_f_" + c, en, bn, group="fiction", curated=True) for c, en, bn in FICTION_NEW]
# Hand-written questions about famous FOOTBALLERS (answers come from curated/footballers.txt only).
FOOTBALL_NEW = [
    ("real_madrid", "Have they played for Real Madrid?", "তিনি কি রিয়াল মাদ্রিদে খেলেছেন?"),
    ("man_utd", "Have they played for Manchester United?", "তিনি কি ম্যানচেস্টার ইউনাইটেডে খেলেছেন?"),
    ("liverpool", "Have they played for Liverpool?", "তিনি কি লিভারপুলে খেলেছেন?"),
    ("man_city", "Have they played for Manchester City?", "তিনি কি ম্যানচেস্টার সিটিতে খেলেছেন?"),
    ("chelsea", "Have they played for Chelsea?", "তিনি কি চেলসিতে খেলেছেন?"),
    ("arsenal", "Have they played for Arsenal?", "তিনি কি আর্সেনালে খেলেছেন?"),
    ("psg", "Have they played for Paris Saint-Germain (PSG)?", "তিনি কি প্যারিস সেন্ট-জার্মেইনে (পিএসজি) খেলেছেন?"),
    ("juventus", "Have they played for Juventus?", "তিনি কি জুভেন্টাসে খেলেছেন?"),
    ("bayern", "Have they played for Bayern Munich?", "তিনি কি বায়ার্ন মিউনিখে খেলেছেন?"),
    ("ac_milan", "Have they played for AC Milan?", "তিনি কি এসি মিলানে খেলেছেন?"),
    ("inter", "Have they played for Inter Milan?", "তিনি কি ইন্টার মিলানে খেলেছেন?"),
    ("atletico", "Have they played for Atlético Madrid?", "তিনি কি অ্যাটলেটিকো মাদ্রিদে খেলেছেন?"),
    ("tottenham", "Have they played for Tottenham Hotspur?", "তিনি কি টটেনহ্যাম হটস্পারে খেলেছেন?"),
    ("dortmund", "Have they played for Borussia Dortmund?", "তিনি কি বরুসিয়া ডর্টমুন্ডে খেলেছেন?"),
    ("premier_league", "Have they played in the English Premier League?", "তিনি কি ইংলিশ প্রিমিয়ার লিগে খেলেছেন?"),
    ("la_liga", "Have they played in La Liga (Spain)?", "তিনি কি স্পেনের লা লিগায় খেলেছেন?"),
    ("serie_a", "Have they played in Serie A (Italy)?", "তিনি কি ইতালির সিরি এ-তে খেলেছেন?"),
    ("bundesliga", "Have they played in the Bundesliga (Germany)?", "তিনি কি জার্মানির বুন্দেসলিগায় খেলেছেন?"),
    ("ligue1", "Have they played in Ligue 1 (France)?", "তিনি কি ফ্রান্সের লিগ ওয়ানে খেলেছেন?"),
    ("mls", "Have they played in Major League Soccer (USA)?", "তিনি কি আমেরিকার মেজর লিগ সকারে খেলেছেন?"),
    ("saudi", "Have they played in the Saudi Pro League?", "তিনি কি সৌদি প্রো লিগে খেলেছেন?"),
    ("striker", "Are they a striker or forward?", "তিনি কি স্ট্রাইকার বা ফরোয়ার্ড?"),
    ("midfielder", "Are they a midfielder?", "তিনি কি মিডফিল্ডার?"),
    ("defender", "Are they a defender?", "তিনি কি ডিফেন্ডার?"),
    ("goalkeeper", "Are they a goalkeeper?", "তিনি কি গোলকিপার?"),
    ("wc_winner", "Have they won the FIFA World Cup?", "তিনি কি ফিফা বিশ্বকাপ জিতেছেন?"),
    ("cl_winner", "Have they won the UEFA Champions League?", "তিনি কি উয়েফা চ্যাম্পিয়নস লিগ জিতেছেন?"),
]
_FB_FACET = {**{k: "team" for k in CLUBS}, **{k: "league" for k in LEAGUES}}
_FB_POS = {"striker": "forward", "midfielder": "midfielder", "defender": "defender", "goalkeeper": "goalkeeper"}
for _c, _en, _bn in FOOTBALL_NEW:
    if _c in _FB_FACET:
        PERSON_QUESTIONS.append(Q("xc_fb_" + _c, _en, _bn, group="job", parent="footballer", prop=_FB_FACET[_c],
                                  yes_values=[_c], closed=_FB_FACET[_c]))
    elif _c in _FB_POS:
        PERSON_QUESTIONS.append(Q("xc_fb_" + _c, _en, _bn, group="job", parent="footballer", prop="position",
                                  yes_values=[_FB_POS[_c]], closed="position"))
    else:   # world cup / champions league winners: hand-written only
        PERSON_QUESTIONS.append(Q("xc_fb_" + _c, _en, _bn, group="job", parent="footballer", curated=True))

# Cricket (clubs and leagues come from Wikidata team membership).
CRICKET_NEW = [
    ("ipl", "Have they played in the IPL (Indian Premier League)?", "তিনি কি আইপিএলে (ইন্ডিয়ান প্রিমিয়ার লিগ) খেলেছেন?"),
    ("bpl", "Have they played in the BPL (Bangladesh Premier League)?", "তিনি কি বিপিএলে (বাংলাদেশ প্রিমিয়ার লিগ) খেলেছেন?"),
    ("psl", "Have they played in the PSL (Pakistan Super League)?", "তিনি কি পিএসএলে (পাকিস্তান সুপার লিগ) খেলেছেন?"),
    ("bbl", "Have they played in the Big Bash League (Australia)?", "তিনি কি অস্ট্রেলিয়ার বিগ ব্যাশ লিগে খেলেছেন?"),
    ("csk", "Have they played for Chennai Super Kings?", "তিনি কি চেন্নাই সুপার কিংসে খেলেছেন?"),
    ("mi", "Have they played for Mumbai Indians?", "তিনি কি মুম্বাই ইন্ডিয়ানসে খেলেছেন?"),
    ("rcb", "Have they played for Royal Challengers Bengaluru (RCB)?", "তিনি কি রয়্যাল চ্যালেঞ্জার্স বেঙ্গালুরুতে (আরসিবি) খেলেছেন?"),
    ("kkr", "Have they played for Kolkata Knight Riders?", "তিনি কি কলকাতা নাইট রাইডার্সে খেলেছেন?"),
]
CRICKET_NEW += [
    ("batter", "Are they mainly a batter?", "তিনি কি মূলত ব্যাটার?"),
    ("bowler", "Are they mainly a bowler?", "তিনি কি মূলত বোলার?"),
    ("keeper", "Are they a wicketkeeper?", "তিনি কি উইকেটকিপার?"),
    ("allrounder", "Are they an all-rounder?", "তিনি কি অলরাউন্ডার?"),
    ("captain", "Have they captained their national team?", "তিনি কি জাতীয় দলের অধিনায়ক ছিলেন?"),
    ("wc_winner", "Have they won a cricket World Cup?", "তিনি কি ক্রিকেট বিশ্বকাপ জিতেছেন?"),
]
for _c, _en, _bn in CRICKET_NEW:   # answers come from curated/cricketers.txt only
    PERSON_QUESTIONS.append(Q("xc_cr_" + _c, _en, _bn, group="job", parent="cricketer", curated=True))


def cricket_codes():
    return {c: "xc_cr_" + c for c, _, _ in CRICKET_NEW} | {"male": "male"}


def football_codes():
    codes = {c: "xc_fb_" + c for c, _, _ in FOOTBALL_NEW}
    codes.update({"ballon_dor": "ballon_dor", "male": "male", "played_barcelona": "played_barcelona"})
    return codes


FICTION_PACKED = ["male", "female", "from_cartoon", "from_comics", "from_film", "from_game", "from_anime", "from_novel",
                  "from_bengali_lit", "superhero", "talks", "detective_role"]


def fiction_codes():
    codes = {c: "xc_f_" + c for c, _, _ in FICTION_NEW}
    codes.update({c: c for c in FICTION_PACKED})
    return codes


PERSON_OVERRIDES = [
    {"id": "actor", "prop": "occ", "yes_values": ["actor"]},
    {"id": "singer", "prop": "occ", "yes_values": ["singer"]},
    {"id": "politician", "prop": "occ", "yes_values": ["politician"]},
    {"id": "writer", "prop": "occ", "yes_values": ["writer"]},
    {"id": "cricketer", "prop": "occ", "yes_values": ["cricketer"], "no_values": _sport_no("cricketer")},
    {"id": "footballer", "prop": "occ", "yes_values": ["footballer"], "no_values": _sport_no("footballer")},
    {"id": "athlete", "prop": "occ", "yes_values": ["athlete", "sportsperson"] + SPORTS},
    {"id": "scientist", "prop": "occ", "yes_values": ["scientist", "physicist", "chemist"]},
    {"id": "musician", "prop": "occ", "yes_values": ["musician"]},
    {"id": "director", "prop": "occ", "yes_values": ["film_director"]},
    {"id": "business", "prop": "occ", "yes_values": ["businessperson", "entrepreneur"]},
    {"id": "youtube", "prop": "occ", "yes_values": ["youtuber"]},
] + [{"id": "from_" + c, "prop": "cit", "yes_values": [c], "closed": True, "unknown_values": PREDECESSORS.get(c, [])}
     for c in _PACKED_COUNTRIES]

SCOPES = {
    "animal": {"questions": ANIMAL_QUESTIONS, "overrides": ANIMAL_OVERRIDES, "shard": "animals-x.bin", "prefix": "xa_"},
    "object": {"questions": OBJECT_QUESTIONS, "overrides": OBJECT_OVERRIDES, "shard": "objects-x.bin", "prefix": "xo_"},
    "person": {"questions": PERSON_QUESTIONS, "overrides": PERSON_OVERRIDES, "shard": "people-x.bin", "prefix": "xc_"},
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
            assert "prop" in q or q.get("yes") or q.get("curated"), f"{q['id']}: no yes evidence defined"
            overlap = set(q.get("yes", ())) & set(q.get("no", ()))
            assert not overlap, f"{q['id']}: same token in yes and no: {overlap}"
            parent = q.get("parent")
            assert parent is None or parent in ids or "_" not in parent or not parent.startswith("x"), f"{q['id']}: unknown parent {parent}"
        for q in spec["questions"] + spec["overrides"]:
            if scope == "person" and q.get("curated"):
                continue   # hand-written fiction questions have no Wikidata facet
            if scope == "person":
                facet = PERSON_FACETS.get(q.get("prop"))
                assert facet and q["prop"] not in FACET_INTO, f"{q['id']}: unknown person facet {q.get('prop')}"
                vocab = dict(facet[0])
                for helper, target in FACET_INTO.items():
                    if target == q["prop"]:
                        vocab.update(PERSON_FACETS[helper][0])
                for v in list(q.get("yes_values", ())) + list(q.get("no_values", ())) + list(q.get("unknown_values", ())):
                    assert v in vocab, f"{q['id']}: unknown {q['prop']} value {v}"
                assert q.get("closed") in (None, True) or q["closed"] in PERSON_FACETS, f"{q['id']}: bad closed facet"
        for q in spec["questions"]:
            p = q.get("parent")
            if p and p.startswith(spec["prefix"]):
                assert p in ids, f"{q['id']}: parent {p} not defined"
    return True
