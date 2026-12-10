"""Rule-based Bengali-script reading aid generated from the Uthmani (Hafs) Arabic text.

Handles connected reading (hamzat al-wasl), lam shamsiyya/qamariyya, tanwin and
nun-sakin rules (idgham, iqlab, ikhfa), shadda, madd letters, small waw/ya,
silent letters and waqf at verse ends and at pause marks.
"""
import re

CONS = {
    'ب': 'ব', 'ت': 'ত', 'ث': 'স', 'ج': 'জ', 'ح': 'হ', 'خ': 'খ', 'د': 'দ', 'ذ': 'য',
    'ر': 'র', 'ز': 'য', 'س': 'স', 'ش': 'শ', 'ص': 'স', 'ض': 'দ', 'ط': 'ত', 'ظ': 'য',
    'غ': 'গ', 'ف': 'ফ', 'ق': 'ক্ব', 'ك': 'ক', 'ل': 'ল', 'م': 'ম', 'ن': 'ন', 'ه': 'হ',
    'ة': 'ত',
}
GLOTTAL = set('ءأإؤئع')
FATHA, DAMMA, KASRA = 'َ', 'ُ', 'ِ'
TANWIN = {'ً': 'a', 'ࣰ': 'a', 'ٌ': 'u', 'ࣱ': 'u', 'ٍ': 'i', 'ࣲ': 'i'}
SHADDA = 'ّ'
SUKUN = 'ۡ'
SILENT = 'ْ'          # in this edition: letter is not pronounced
RECT_ZERO = '۠'       # silent in wasl, pronounced (long a) in waqf
DAGGER = 'ٰ'
SMALL_WAW, SMALL_YA, SMALL_HIGH_YA = 'ۥ', 'ۦ', 'ۧ'
IQLAB = ('ۢ', 'ۭ')
HAMZA_MARK = ('ٔ', 'ٕ')
STOP = set('ۖۗۘۚ')   # pause → waqf
NOSTOP = set('ۙۛ')
IGNORE = set('ٜۣٓۜۤۨ۬۞۩')
MARKS = set(TANWIN) | {FATHA, DAMMA, KASRA, SHADDA, SUKUN, SILENT, RECT_ZERO, DAGGER,
                       SMALL_WAW, SMALL_YA, SMALL_HIGH_YA, *IQLAB, *HAMZA_MARK} | STOP | NOSTOP | IGNORE

SIGN = {'a': 'া', 'i': 'ি', 'u': 'ু'}
LSIGN = {'a': 'া', 'i': 'ী', 'u': 'ূ'}
IND = {'a': 'আ', 'i': 'ই', 'u': 'উ'}
LIND = {'a': 'আ', 'i': 'ঈ', 'u': 'ঊ'}


def letters(word):
    out = []
    for ch in word:
        if ch in MARKS or ch == 'ـ':
            if ch == 'ـ':
                out.append(['ـ', set()])
            elif out:
                out[-1][1].add(ch)
        else:
            out.append([ch, set()])
    return out


class U:
    def __init__(self, c, v=None, long=False, dbl=False, tan=False, sukun=False, tm=False, ar=''):
        self.c, self.v, self.long, self.dbl, self.tan = c, v, long, dbl, tan
        self.sukun, self.tm, self.ar = sukun, tm, ar
        self.small = False      # length comes from small waw/ya (dropped in waqf)
        self.waqf_long = False  # alif with rectangular zero
        self.iqlab = False
        self.tan_out = None     # filled during sentence pass

    def vowel_of(self, marks):
        for m in marks:
            if m in TANWIN:
                self.v, self.tan = TANWIN[m], True
        if FATHA in marks: self.v = 'a'
        if KASRA in marks: self.v = 'i'
        if DAMMA in marks: self.v = 'u'


def build(word):
    """Return (units, info) for one Arabic word."""
    ls = letters(word)
    units, info = [], {'wasl': False, 'art': None, 'art_at': None, 'voc': word.startswith('يَٰ') and len(word) > 4}
    i = 0
    while i < len(ls):
        ch, mk = ls[i]
        prev = units[-1] if units else None
        if ch == 'ـ':
            if any(m in mk for m in HAMZA_MARK):
                u = U(None, ar='ء'); u.vowel_of(mk); u.dbl = SHADDA in mk; units.append(u)
            elif DAGGER in mk and prev:
                prev.long = True
            elif SMALL_HIGH_YA in mk and prev:
                prev.long = True
            i += 1; continue
        if ch == 'ٱ':
            if not units:
                info['wasl'] = True
            # article detection: ٱ + ل
            if i + 1 < len(ls) and ls[i + 1][0] == 'ل':
                lmk = ls[i + 1][1]
                nxt = ls[i + 2] if i + 2 < len(ls) else None
                if SHADDA in lmk:
                    info['art'] = info['art'] or 'lamlam'
                elif SUKUN in lmk:
                    info['art'], info['art_at'] = 'moon', len(units)
                elif nxt and SHADDA in nxt[1]:
                    if nxt[0] == 'ل':
                        info['art'], info['art_at'] = 'lamlam', len(units)
                        i += 2; continue
                    info['art'], info['art_at'] = 'sun', len(units)
            i += 1; continue
        if SILENT in mk:
            i += 1; continue
        if ch == 'ا':
            if RECT_ZERO in mk:
                if prev: prev.waqf_long = True
            elif prev and prev.tan:
                pass
            elif prev and prev.v == 'a':
                prev.long = True
            elif prev and any(m in mk for m in (FATHA, KASRA, DAMMA)):
                u = U(None, ar='ء'); u.vowel_of(mk); units.append(u)
            i += 1; continue
        if ch == 'ى':
            if prev and prev.tan:
                pass
            elif prev and (DAGGER in mk or prev.v == 'a'):
                prev.v = 'a'; prev.long = True
            elif prev and prev.v == 'i':
                prev.long = True
            i += 1; continue
        if ch in 'وي':
            semi = 'W' if ch == 'و' else 'Y'
            own = {'u' if ch == 'و' else 'i'}
            has_v = any(m in mk for m in (FATHA, KASRA, DAMMA, *TANWIN, SHADDA))
            if DAGGER in mk and not has_v:
                if prev: prev.v = 'a'; prev.long = True
                i += 1; continue
            if has_v:
                u = U(semi, ar=ch); u.vowel_of(mk); u.dbl = SHADDA in mk; units.append(u)
                if SMALL_WAW in mk: u.long = True; u.small = True
                if SMALL_YA in mk: u.long = True; u.small = True
            elif SUKUN in mk:
                if prev and prev.v in own and not prev.long:
                    prev.long = True
                else:
                    units.append(U(semi, None, sukun=True, ar=ch))
            else:
                if prev and prev.v in own:
                    prev.long = True
                elif prev and prev.v == 'a':
                    units.append(U(semi, None, sukun=True, ar=ch))
                elif prev and prev.v is None and prev.c is None:
                    prev.v = 'u' if ch == 'و' else 'i'; prev.long = True
                else:
                    units.append(U(semi, None, ar=ch))
            i += 1; continue
        if ch in GLOTTAL:
            u = U(None, ar=ch)
            u.vowel_of(mk)
            if ch == 'إ' and u.v is None: u.v = 'i'
            if u.v is None and '\u0653' in mk: u.v, u.long = 'a', True
            if u.v is None and ch == 'أ' and SUKUN not in mk: u.v = 'a'
            u.dbl = SHADDA in mk
            u.sukun = SUKUN in mk
        elif ch in CONS:
            u = U(CONS[ch], tm=(ch == 'ة'), ar=ch)
            u.vowel_of(mk)
            u.dbl = SHADDA in mk
            u.sukun = SUKUN in mk
            if ch == 'ن' and any(m in mk for m in IQLAB) and u.v is None:
                u.c = 'ম'
        else:
            i += 1; continue
        if any(m in mk for m in IQLAB) and u.v is not None and u.c != 'ম':
            u.tan = True; u.iqlab = True
        if DAGGER in mk:
            u.v = u.v or 'a'; u.long = True
        if SMALL_WAW in mk: u.long, u.small = True, True
        if SMALL_YA in mk: u.long, u.small = True, True
        if SMALL_HIGH_YA in mk: u.long = True
        units.append(u)
        i += 1
    return units, info


def first_cons(units):
    return units[0] if units else None


def apply_waqf(units):
    if not units: return
    # strip trailing pure-glottal with no vowel after long vowel
    u = units[-1]
    if u.tm:
        u.c, u.v, u.long, u.tan, u.dbl = 'হ', None, False, False, False
        return
    if u.tan:
        u.tan = False
        if u.v == 'a':
            u.long = True
            return
        u.v, u.long = None, False
    elif u.waqf_long:
        u.long = True
    elif u.c in ('Y', 'W') and not u.dbl and u.v and not u.small:
        pass  # هُوَ / هِيَ: keep the vowel so the word stays readable
    elif u.v and (not u.long or u.small):
        u.v, u.long, u.small = None, False, False
    if u.c is None and u.v is None and len(units) > 1 and units[-2].v:
        units.pop()


def render(units, initial=True):
    out = []
    for k, u in enumerate(units):
        prev = units[k - 1] if k else None
        start = initial and k == 0
        v = u.v
        if u.c is None:  # hamza / ain
            if v is None:
                out.append('' if k == len(units) - 1 else "'")
            elif prev is not None and prev.c == 'Y' and prev.v is None and v in ('i', 'u'):
                out.append('য়' + (LSIGN if u.long else SIGN)[v])
            elif start and u.dbl:
                out.append((LIND if u.long else IND)[v])
            else:
                out.append(("'" if u.dbl else '') + (LIND if u.long else IND)[v])
        elif u.c == 'Y':
            if v is None and u.dbl:
                out.append('য়্য' if (prev and prev.v == 'i') else 'ইয়্য')
            elif v is None:
                out.append('ই')
            elif u.dbl:
                base = 'য়্য' if ((prev and prev.v == 'i') or getattr(u, 'after_i', False)) else 'ইয়'
                out.append(base + (LSIGN if u.long else SIGN)[v])
            elif start or (prev is not None and prev.v is None and prev.c not in ('Y', 'W')):
                if v == 'u':
                    out.append('ইউ')
                else:
                    out.append('ইয়' + (LSIGN if u.long else SIGN)[v])
            elif v == 'u' and not (prev is not None and prev.v == 'u'):
                out.append('ইউ')
            else:
                out.append('য়' + (LSIGN if u.long else SIGN)[v])
        elif u.c == 'W':
            if v is None and u.dbl:
                out.append('উ' if (prev and prev.v == 'u') else 'ও')
            elif v is None:
                out.append('ও')
            elif u.dbl:
                pre = 'উ' if (prev and prev.v == 'u') else ''
                out.append(pre + 'ওয়' + (LSIGN if u.long else SIGN)[v] if v != 'u' else 'উ')
            elif v == 'u':
                out.append('ঊ' if u.long else 'উ')
            elif v == 'i':
                out.append('উই' if not u.long else 'ওয়ী')
            else:
                out.append('ওয়' + (LSIGN if u.long else SIGN)[v])
        else:
            c = u.c
            nx = units[k + 1] if k + 1 < len(units) else None
            if getattr(u, 'assim', False) and nx is not None and nx.dbl:
                continue
            if u.dbl and not start:
                g = 'ক্বক্ব' if c == 'ক্ব' else c + '্' + c
            else:
                g = c
            out.append(g + ((LSIGN if u.long else SIGN)[v] if v else ''))
        if u.tan and u.tan_out is not None:
            out.append(u.tan_out)
        elif u.tan:
            out.append('ম' if u.iqlab else 'ন')
    s = ''.join(out)
    return s


ASSIM = {'ম': 'ম', 'ন': 'ন', 'ল': 'ল', 'র': 'র', 'W': 'ও', 'Y': 'ই'}


def transliterate(arabic, overrides=None):
    raw = arabic.split()
    words = []
    for w in raw:
        if w in ('۞', '۩'):
            continue
        stop = any(ch in STOP for ch in w)
        key = ''.join(ch for ch in w if ch not in STOP and ch not in NOSTOP)
        if overrides and key in overrides:
            words.append({'fixed': overrides[key], 'stop': stop, 'units': [], 'info': {'wasl': False, 'art': None}})
            continue
        units, info = build(w)
        if not units:
            continue
        words.append({'units': units, 'info': info, 'stop': stop})
    if not words:
        return ''
    words[-1]['stop'] = True

    segs = []  # dicts: units, initial, join, lead, sep

    def add(units, initial=True, join=False, lead='', sep=''):
        segs.append({'units': units, 'initial': initial, 'join': join, 'lead': lead, 'sep': sep})

    for idx, wd in enumerate(words):
        wd['seg_start'] = len(segs)
        fresh = idx == 0 or words[idx - 1]['stop']
        prevw = None if fresh else words[idx - 1]
        if 'fixed' in wd:
            segs.append({'fixed': wd['fixed'], 'join': False}); continue
        units, info = wd['units'], wd['info']
        nxt = words[idx + 1] if idx + 1 < len(words) and not wd['stop'] else None
        nfirst = nxt['units'][0] if nxt and nxt.get('units') else None
        if wd['stop']:
            apply_waqf(units)
        last = units[-1]
        if last.tan and nxt is not None:
            if nxt['info']['wasl']:
                last.tan_out = 'নি'
            elif last.iqlab:
                last.tan_out = 'ম'
            elif nfirst is not None and nfirst.c == 'Y' and last.v == 'i' and not last.long:
                last.tan_out = ''; nfirst.dbl = True; nfirst.after_i = True; nxt['joinprev'] = True
            elif nfirst is not None and nfirst.c in ASSIM:
                last.tan_out = ASSIM[nfirst.c]
            else:
                last.tan_out = 'ন'
        for k, u in enumerate(units):
            if u.c and u.c not in ('Y', 'W') and u.v is None and not u.sukun and not u.dbl and not u.tm:
                follower = units[k + 1] if k + 1 < len(units) else (nfirst if nxt and not nxt['info']['wasl'] else None)
                if (u.c == 'ন' and k == len(units) - 1 and follower is not None and not follower.dbl
                        and follower.c in ('Y', 'W') and follower is nfirst):
                    pv = units[k - 1].v if k else None
                    if follower.c == 'Y' and pv == 'i' and not units[k - 1].long:
                        u.c = ''; follower.dbl = True; follower.after_i = True; nxt['joinprev'] = True
                    else:
                        u.c = 'ই' if follower.c == 'Y' else 'ও'
                    continue
                if follower is not None and follower.dbl and follower.c:
                    tgt = follower.c
                    u.c = {'Y': 'ই', 'W': 'ও'}.get(tgt, tgt); u.assim = True
        art, at = info['art'], info.get('art_at')
        if info['wasl']:
            if fresh:
                if art in ('moon', 'sun', 'lamlam'):
                    lead = 'আ'
                else:
                    v2 = units[1].v if len(units) > 1 else 'i'
                    lead = 'উ' if v2 == 'u' else 'ই'
                if art == 'sun':
                    add([units[0]], False, False, lead, '-'); add(units[1:], True, True)
                elif art == 'lamlam':
                    units[0].dbl = True; add(units, False, False, lead)
                else:
                    add(units, False, False, lead)
                continue
            pu = prevw['units'][-1] if prevw and prevw.get('units') else None
            if pu is not None:
                if pu.tan:
                    pass
                elif pu.v and pu.long:
                    pu.long = False; pu.small = False
                elif pu.v is None and pu.c is not None and pu.c not in ('Y', 'W'):
                    pu.v = 'i'
            if art == 'sun':
                add([units[0]], False, True); add(units[1:], True, False)
            elif art == 'moon':
                add([units[0]], False, True); add(units[1:], True, False)
            elif art == 'lamlam':
                units[0].dbl = True; add(units, False, True)
            else:
                add(units, False, True)
            continue
        if art in ('sun', 'moon') and at is not None and at > 0 and at + 1 < len(units):
            add(units[:at + 1], True); add(units[at + 1:], True, False)
            continue
        if art == 'lamlam' and at is not None and at < len(units):
            units[at].dbl = True
        u0 = units[0]
        if info.get('voc') and len(units) > 1 and not (art and at is not None):
            add([u0], True); add(units[1:], True)
        elif (u0.c == 'W' and u0.v == 'a' and not u0.dbl and not u0.long and not u0.tan and len(units) > 1
                and units[1].c in (None, 'Y') and units[1].v is not None):
            add([u0], True); add(units[1:], True)
        else:
            add(units, True)
    for wd in words:
        if wd.get('joinprev') and wd['seg_start'] < len(segs):
            segs[wd['seg_start']]['join'] = True
    out = ''
    for idx, s in enumerate(segs):
        text = s['fixed'] if 'fixed' in s else s['lead'] + render(s['units'], s['initial']) + s['sep']
        if idx and not s['join'] and not segs[idx - 1].get('sep'):
            out += ' '
        out += text
    return out


def verse_text(arabic, overrides=None):
    # split at stop marks to insert dandas
    parts, cur = [], []
    for w in arabic.split():
        cur.append(w)
        if any(ch in STOP for ch in w):
            parts.append(' '.join(cur)); cur = []
    if cur: parts.append(' '.join(cur))
    text = '। '.join(t for t in (transliterate(p, overrides) for p in parts) if t) + '।'
    return text.replace('ইয়াআইয়ু', 'ইয়া আইয়ু').replace('আইইয়ি', 'আইয়্যি')
