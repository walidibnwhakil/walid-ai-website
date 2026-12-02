import json
import tempfile
import unittest
from pathlib import Path

from reconcile_animal_conservation import read_snapshot


class DirectP141SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.eligible = {"Q1", "Q2"}

    def write_snapshot(self, value):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "direct.json"
        path.write_text(json.dumps(value), encoding="utf-8")
        return path

    def test_reads_the_existing_raw_direct_mapping(self):
        path = self.write_snapshot({"Q1": ["Q278113", "Q719675"], "Q2": []})
        self.assertEqual(
            read_snapshot(path, self.eligible),
            {"Q1": {"Q278113", "Q719675"}, "Q2": set()},
        )

    def test_reads_a_facts_wrapper(self):
        path = self.write_snapshot({"facts": {"Q1": ["Q219127"]}, "source": "fixture"})
        self.assertEqual(read_snapshot(path, self.eligible), {"Q1": {"Q219127"}})

    def test_rejects_an_unexpected_animal_id(self):
        path = self.write_snapshot({"Q999": ["Q278113"]})
        with self.assertRaises(ValueError):
            read_snapshot(path, self.eligible)

    def test_rejects_malformed_status_ids(self):
        path = self.write_snapshot({"Q1": ["not-a-qid"]})
        with self.assertRaises(ValueError):
            read_snapshot(path, self.eligible)


if __name__ == "__main__":
    unittest.main()
