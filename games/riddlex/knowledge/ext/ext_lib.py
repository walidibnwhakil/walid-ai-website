"""Shared helpers for the Riddlex extension layer (RXEX shards).

RXEX is a *sidecar* format. The legacy RXKB shards are never modified, so old
clients keep working. An RXEX shard stores 2-bit answers (0 unknown, 1 no,
2 yes) for a separate, growable list of questions, keyed by entity id.

Layout (little endian):
  "RXEX" u16 version(=1) u16 width u32 count u32 schema_crc
  then per record: u32 qnum | (qnum==0: u8 len + id utf8) | attrs[width]
schema_crc = crc32("\\n".join(question ids)) so a stale shard/question-list
pair is detected by both Python and JavaScript instead of silently misreading.
"""
from __future__ import annotations

import mmap
import struct
import zlib
from pathlib import Path

UNKNOWN, NO, YES = 0, 1, 2


def schema_crc(qids):
    return zlib.crc32("\n".join(qids).encode("utf-8")) & 0xFFFFFFFF


def get_bit(attrs, slot):
    byte = slot >> 2
    if byte >= len(attrs):
        return 0
    return (attrs[byte] >> ((slot & 3) << 1)) & 3


def set_bit(raw, slot, value):
    byte = slot >> 2
    shift = (slot & 3) << 1
    raw[byte] = (raw[byte] & ~(3 << shift)) | ((value & 3) << shift)


def _id_bytes(entity_id):
    s = str(entity_id)
    if s.startswith("Q") and s[1:].isdigit() and 0 < int(s[1:]) <= 0xFFFFFFFF:
        return struct.pack("<I", int(s[1:]))
    raw = s.encode("utf-8")[:200]
    return struct.pack("<IB", 0, len(raw)) + raw


def write_ext(path, qids, rows):
    """rows: iterable of (entity_id, {question_id: 1|2}). Returns record count.

    Entities with no known answer are skipped: absence already means unknown."""
    slot = {q: i for i, q in enumerate(qids)}
    width = (len(qids) + 3) // 4
    body = bytearray()
    count = 0
    for entity_id, answers in rows:
        raw = bytearray(width)
        used = False
        for qid, value in answers.items():
            if value in (NO, YES) and qid in slot:
                set_bit(raw, slot[qid], value)
                used = True
        if used:
            body += _id_bytes(entity_id) + raw
            count += 1
    out = b"RXEX" + struct.pack("<HHII", 1, width, count, schema_crc(qids)) + bytes(body)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_bytes(out)
    return count


def read_ext(path):
    """Returns (schema_crc, width, {entity_id: attrs bytes})."""
    data = Path(path).read_bytes()
    if data[:4] != b"RXEX":
        raise ValueError(f"{path}: not an RXEX shard")
    version, width, count, crc = struct.unpack_from("<HHII", data, 4)
    if version != 1:
        raise ValueError(f"{path}: unsupported RXEX version {version}")
    off, out = 16, {}
    for _ in range(count):
        (number,) = struct.unpack_from("<I", data, off)
        off += 4
        if number:
            ident = f"Q{number}"
        else:
            n = data[off]
            ident = data[off + 1:off + 1 + n].decode("utf-8")
            off += 1 + n
        out[ident] = data[off:off + width]
        off += width
    if off != len(data):
        raise ValueError(f"{path}: {len(data) - off} trailing bytes")
    return crc, width, out


def iter_main_shard(path):
    """Yield dicts for every record of a legacy RXKB shard (read only)."""
    with open(path, "rb") as handle:
        buf = mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ)
        try:
            if buf[:4] != b"RXKB":
                raise ValueError(f"{path}: not an RXKB shard")
            version, width, count = struct.unpack_from("<HHI", buf, 4)
            if version != 1:
                raise ValueError(f"{path}: unsupported version {version}")
            off = 12
            for _ in range(count):
                (number,) = struct.unpack_from("<I", buf, off)
                off += 4
                if number:
                    ident = f"Q{number}"
                else:
                    n = buf[off]
                    ident = bytes(buf[off + 1:off + 1 + n]).decode("utf-8", "replace")
                    off += 1 + n
                pop, flags = struct.unpack_from("<HB", buf, off)
                off += 3
                (n,) = struct.unpack_from("<H", buf, off)
                en = bytes(buf[off + 2:off + 2 + n]).decode("utf-8", "replace")
                off += 2 + n
                (n,) = struct.unpack_from("<H", buf, off)
                bn = bytes(buf[off + 2:off + 2 + n]).decode("utf-8", "replace")
                off += 2 + n
                attrs = bytes(buf[off:off + width])
                off += width
                if flags & 2:
                    for _ in range(2):
                        (n,) = struct.unpack_from("<H", buf, off)
                        off += 2 + n
                yield {"id": ident, "pop": pop, "flags": flags, "en": en, "bn": bn, "attrs": attrs}
        finally:
            buf.close()


# ---------------------------------------------------------------- rule engine

def decide(q, rec, depth):
    """Evaluate one rule question against one entity record.

    rec = {"tokens": set, "ranks": {"class": set(names), ...}, "props": {"iucn": set}}
    Returns 0 (unknown), 1 (no) or 2 (yes). Unknown is the default: a No is only
    produced from positive evidence (a conflicting, more specific clade/class,
    or a resolved rank whose name differs), never from missing data.
    """
    if "prop" in q:
        have = rec.get("props", {}).get(q["prop"], set())
        if have & set(q.get("yes_values", ())):
            return YES
        if have & set(q.get("no_values", ())):
            return NO
        closed = q.get("closed")
        if closed:
            # Closed world: the facet named by `closed` (True = this facet) has
            # recognised evidence, none of it is a Yes, and no predecessor
            # value asks to keep the answer Unknown.
            context = have if closed is True else rec.get("props", {}).get(closed, set())
            if context and not (have & set(q.get("unknown_values", ()))):
                return NO
        return UNKNOWN
    tokens = rec.get("tokens", set())
    yes_d = max((depth.get(t, 0) for t in q.get("yes", ()) if t in tokens), default=None)
    no_d = max((depth.get(t, 0) for t in q.get("no", ()) if t in tokens), default=None)
    if yes_d is not None and (q.get("yes_wins") or no_d is None or yes_d > no_d):
        return YES
    if no_d is not None and (yes_d is None or no_d > yes_d):
        return NO
    if yes_d is not None:
        return UNKNOWN  # equally specific yes and no evidence
    nr = q.get("no_rank")
    if nr:
        names = rec.get("ranks", {}).get(nr["rank"], set())
        allowed = set(nr.get("except", ())) | set(q.get("yes", ()))
        if names and not (names & allowed):
            return NO
    return UNKNOWN


def derive_row(questions, rec, depth):
    """{question_id: 1|2} for every non-unknown question. A child answered Yes
    under a parent answered No is conflicting evidence: both stay unknown."""
    out = {}
    for q in questions:
        v = decide(q, rec, depth)
        if v:
            out[q["id"]] = v
    by_id = {q["id"]: q for q in questions}
    for qid in list(out):
        parent = by_id[qid].get("parent")
        if parent in out and out[parent] == NO and out.get(qid) == YES:
            out.pop(qid, None)
            out.pop(parent, None)
    return out
