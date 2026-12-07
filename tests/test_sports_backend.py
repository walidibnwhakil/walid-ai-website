import importlib.util
import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "fetch_updates.py"
spec = importlib.util.spec_from_file_location("fetch_updates", SCRIPT)
fetch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fetch)


class Response:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode()

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return self.payload


class SportsBackendTests(unittest.TestCase):
    def test_only_supported_sports_are_published(self):
        self.assertEqual(set(fetch.SPORTS), {"football"})

    def test_seasonal_sections_are_hidden_outside_window_without_verified_data(self):
        dormant = fetch.seasonal_payload({})
        now = fetch.datetime(2026, 11, 16, tzinfo=fetch.timezone.utc)
        self.assertFalse(fetch.seasonal_visible(dormant["olympics"], now))
        self.assertFalse(fetch.seasonal_visible(dormant["commonwealth"], now))

    def test_seasonal_section_requires_active_window_health_and_data(self):
        now = fetch.datetime(2028, 7, 20, tzinfo=fetch.timezone.utc)
        event = {**fetch.SEASONAL_EVENTS["olympics"], "sourceHealth": True,
                 "matches": [{"id": "verified-event"}]}
        self.assertTrue(fetch.seasonal_visible(event, now))
        self.assertFalse(fetch.seasonal_visible({**event, "sourceHealth": False}, now))
        self.assertFalse(fetch.seasonal_visible({**event, "matches": []}, now))
        self.assertFalse(fetch.seasonal_visible(event, fetch.datetime(2028, 8, 1, tzinfo=fetch.timezone.utc)))

    def test_event_feed_has_no_arbitrary_forty_match_cap_and_keeps_ids(self):
        events = [{
            "idEvent": str(i), "strHomeTeam": "Home " + str(i), "strAwayTeam": "Away",
            "dateEvent": "2026-11-15", "strTimestamp": "2026-11-15T12:00:00Z",
            "strLeague": "League", "intHomeScore": None, "intAwayScore": None
        } for i in range(60)]
        with patch.object(fetch, "urlopen", return_value=Response({"events": events})):
            parsed = fetch.read_events("https://example.test/feed", "scheduled")
        self.assertEqual(len(parsed), 60)
        self.assertEqual(parsed[-1]["id"], "59")

    def test_cricket_innings_runs_wickets_overs_and_final_status(self):
        payload = {"status": "success", "data": [{
            "id": "match-1", "name": "Test series", "matchType": "test",
            "teams": ["Bangladesh", "India"], "dateTimeGMT": "2026-11-15T03:00:00Z",
            "matchStarted": True, "matchEnded": True,
            "status": "Bangladesh won by 3 wickets",
            "score": [
                {"inning": "India 1st Innings", "r": 300, "w": 10, "o": 88.2},
                {"inning": "Bangladesh 1st Innings", "r": 301, "w": 7, "o": 92.1},
                {"inning": "India 2nd Innings", "r": 100, "w": 4, "o": 32}
            ]
        }]}
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY": "test-secret"}), patch.object(fetch, "urlopen", return_value=Response(payload)):
            matches, error = fetch.read_cricketdata()
        self.assertIsNone(error)
        self.assertEqual(matches[0]["status"], "finished")
        self.assertEqual(matches[0]["id"], "match-1")
        self.assertEqual(matches[0]["source"], "CricketData")
        self.assertEqual(matches[0]["innings"][2], {
            "team": "India 2nd Innings", "runs": 100, "wickets": 4, "overs": 32
        })
        self.assertEqual(matches[0]["winner"], "Bangladesh")

    def test_cricket_empty_response_is_distinguished_from_missing_key(self):
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY": "test-secret"}), patch.object(fetch, "urlopen", return_value=Response({"status": "success", "data": []})):
            rows, reason = fetch.read_cricketdata()
        self.assertEqual(rows, [])
        self.assertEqual(reason, "empty")

    def test_deduplicates_by_source_id_and_legacy_identity(self):
        rows = [
            {"id": "x", "source": "feed", "homeTeam": "A", "awayTeam": "B", "startTime": "t"},
            {"id": "x", "source": "feed", "homeTeam": "A", "awayTeam": "B", "startTime": "t", "homeScore": 1},
            {"homeTeam": "C", "awayTeam": "D", "startTime": "u"},
            {"homeTeam": "C", "awayTeam": "D", "startTime": "u"}
        ]
        result = fetch.dedupe_events(rows)
        self.assertEqual(len(result), 2)
        self.assertEqual(next(x for x in result if x.get("id") == "x")["homeScore"], 1)

    def test_deduplicates_id_and_idless_copy_of_same_event(self):
        rows = [
            {"id": "source-id", "source": "feed", "homeTeam": "A", "awayTeam": "B", "startTime": "2026-11-20T12:00:00Z"},
            {"source": "feed", "homeTeam": "A", "awayTeam": "B", "startTime": "2026-11-20T12:00:00Z", "homeScore": 2, "awayScore": 1}
        ]
        result = fetch.dedupe_events(rows)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["homeScore"], 2)

    def test_failed_cricket_refresh_preserves_last_known_good_data(self):
        previous = {"sports": {"cricket": {
            "label": "Cricket", "coverage": "available",
            "matches": [{"id": "known", "homeTeam": "A", "awayTeam": "B", "status": "finished", "startTime": "2026-11-15T00:00:00Z"}]
        }}}
        with patch.object(fetch, "read_events", return_value=[]), \
             patch.object(fetch, "read_espn_football", return_value=([], 0)), \
             patch.object(fetch, "fill_missing_logos"), \
             patch.object(fetch, "read_global_soccer_recent", return_value=[]), \
             patch.object(fetch, "read_openliga", return_value=[]), \
             patch.object(fetch, "read_cricketdata", return_value=([], "http_403")):
            result = fetch.scores(previous)
        self.assertEqual(result["cricket"]["coverage"], "stale")
        self.assertEqual(result["cricket"]["matches"][0]["id"], "known")

    def test_recent_cache_expires_results_at_seventy_two_hours(self):
        now = fetch.datetime(2026, 11, 15, 12, 0, tzinfo=fetch.timezone.utc)
        rows = [
            {"id": "old", "homeTeam": "A", "awayTeam": "B", "status": "finished",
             "startTime": "2026-11-12T11:59:59Z"},
            {"id": "fresh", "homeTeam": "C", "awayTeam": "D", "status": "finished",
             "startTime": "2026-11-12T12:00:00Z"}
        ]
        kept = fetch.recent_cache_matches([], rows, now)
        self.assertEqual([x["id"] for x in kept], ["fresh"])

    def test_cached_live_is_not_kept_as_live_after_refresh(self):
        now = fetch.datetime(2026, 11, 15, 12, 0, tzinfo=fetch.timezone.utc)
        rows = [{"id": "live", "homeTeam": "A", "awayTeam": "B", "status": "live",
                 "startTime": "2026-11-15T11:00:00Z"}]
        kept = fetch.recent_cache_matches([], rows, now)
        self.assertEqual(kept[0]["status"], "stale")

    def test_expired_schedule_is_removed_and_future_schedule_is_kept(self):
        now = fetch.datetime(2026, 11, 15, 12, 0, tzinfo=fetch.timezone.utc)
        rows = [
            {"id": "past", "homeTeam": "A", "awayTeam": "B", "status": "scheduled",
             "startTime": "2026-11-15T11:00:00Z"},
            {"id": "future", "homeTeam": "C", "awayTeam": "D", "status": "scheduled",
             "startTime": "2026-11-15T13:00:00Z"}
        ]
        kept = fetch.recent_cache_matches([], rows, now)
        self.assertEqual([x["id"] for x in kept], ["future"])

    def test_key_is_never_written_to_normalized_match_data(self):
        payload = {"status": "success", "data": [{
            "id": "id", "teams": ["A", "B"], "dateTimeGMT": "2026-11-15T03:00:00Z",
            "score": [], "matchStarted": False, "matchEnded": False
        }]}
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY": "private-value"}), patch.object(fetch, "urlopen", return_value=Response(payload)):
            rows, _ = fetch.read_cricketdata()
        self.assertNotIn("private-value", json.dumps(rows))


    def test_openliga_uses_full_time_result_even_when_halftime_is_last(self):
        row = {
            "matchID": 1, "team1": {"teamName": "A"}, "team2": {"teamName": "B"},
            "matchDateTimeUTC": "2026-11-21T12:00:00Z",
            "matchDateTime": "2026-11-21T13:00:00",
            "matchIsFinished": True,
            "matchResults": [
                {"resultTypeID": 2, "pointsTeam1": 3, "pointsTeam2": 1},
                {"resultTypeID": 1, "pointsTeam1": 0, "pointsTeam2": 1}
            ]
        }
        with patch.object(fetch, "urlopen", return_value=Response([row])), \
             patch.object(fetch, "datetime") as clock:
            clock.now.return_value = fetch.timezone and __import__("datetime").datetime(2026, 11, 21, 14, tzinfo=fetch.timezone.utc)
            clock.fromisoformat = __import__("datetime").datetime.fromisoformat
            data = fetch.read_openliga()
        self.assertEqual((data[0]["homeScore"], data[0]["awayScore"]), (3, 1))
        self.assertEqual(data[0]["startTime"], "2026-11-21T12:00:00Z")

    def test_openliga_does_not_pass_off_halftime_as_final(self):
        row = {
            "matchID": 2, "team1": {"teamName": "A"}, "team2": {"teamName": "B"},
            "matchDateTimeUTC": "2026-11-21T12:00:00Z", "matchIsFinished": True,
            "matchResults": [{"resultTypeID": 1, "pointsTeam1": 1, "pointsTeam2": 0}]
        }
        # Hold the clock at the match day: read_openliga deliberately discards
        # completed matches older than 72 hours. The halftime-vs-final
        # assertion must not expire as wall time advances.
        with patch.object(fetch, "urlopen", return_value=Response([row])), \
             patch.object(fetch, "datetime") as clock:
            clock.now.return_value = __import__("datetime").datetime(2026, 11, 21, 14, tzinfo=fetch.timezone.utc)
            clock.fromisoformat = __import__("datetime").datetime.fromisoformat
            matches = fetch.read_openliga()
        self.assertEqual(matches[0]["homeScore"], None)
        self.assertEqual(matches[0]["awayScore"], None)

    def test_cricket_does_not_assume_innings_order_matches_teams(self):
        rows = [
            {"id": "good", "teams": ["Scotland Women", "Netherlands Women"],
             "dateTimeGMT": "2026-11-20T05:00:00Z", "matchStarted": True, "matchEnded": True,
             "matchWinner": "Netherlands Women", "status": "Netherlands Women won by 7 wickets",
             "score": [{"inning": "Netherlands Women Inning 1", "r": 155, "w": 3, "o": 19.4},
                       {"inning": "Scotland Women Inning 1", "r": 154, "w": 7, "o": 20}]},
            {"id": "ambiguous", "teams": ["Pakistan Women", "Ireland Women"],
             "dateTimeGMT": "2026-11-20T09:15:00Z", "matchStarted": True, "matchEnded": True,
             "status": "Ireland Women won by 9 wickets",
             "score": [{"inning": "Pakistan Women Inning 1", "r": 107, "w": 10, "o": 18.4},
                       {"inning": "Pakistan Women,Ireland Women Inning 1", "r": 111, "w": 1, "o": 13.2}]},
            {"id": "unknown", "teams": ["Tbc", "Tbc"],
             "dateTimeGMT": "2026-11-21T10:00:00Z", "matchStarted": False, "matchEnded": False}
        ]
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY":"test-secret"}), \
             patch.object(fetch, "urlopen", return_value=Response({"status":"success","data":rows})):
            matches, reason = fetch.read_cricketdata()
        self.assertIsNone(reason)
        self.assertEqual(len(matches), 2)
        good = next(x for x in matches if x["id"]=="good")
        self.assertEqual((good["homeScore"],good["awayScore"]), (154,155))
        self.assertEqual(good["winner"],"Netherlands Women")
        self.assertEqual(good["resultText"],"Netherlands Women won by 7 wickets")
        ambiguous = next(x for x in matches if x["id"]=="ambiguous")
        self.assertEqual((ambiguous["homeScore"],ambiguous["awayScore"]), (None,None))
        self.assertEqual(ambiguous["winner"],"Ireland Women")

    def test_provider_id_duplicate_keeps_real_teams_not_tbc(self):
        rows = [
            {"id":"same", "source":"CricketData","homeTeam":"Bangladesh","awayTeam":"India","startTime":"2026-11-21T08:00:00Z","status":"scheduled"},
            {"id":"same", "source":"CricketData","homeTeam":"Tbc","awayTeam":"Tbc","startTime":"2026-11-21T08:00:00Z","status":"scheduled"}
        ]
        result=fetch.dedupe_events(rows)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["homeTeam"],"Bangladesh")

    def test_outage_downgrades_old_live_and_elapsed_schedules(self):
        rows = [{"id":"a","status":"live","homeTeam":"A","awayTeam":"B","startTime":"2026-11-20T09:00:00Z"},
                {"id":"b","status":"scheduled","homeTeam":"C","awayTeam":"D","startTime":"2026-11-20T09:00:00Z"},
                {"id":"c","status":"finished","homeTeam":"E","awayTeam":"F","startTime":"2026-11-20T09:00:00Z"}]
        result=fetch.safe_outage_matches(rows)
        self.assertEqual([x["status"] for x in result],["stale","stale","finished"])

    def test_every_status_the_fetcher_writes_passes_cache_validation(self):
        # The feed froze for days because validate_updates.py rejected "stale".
        source=(Path(__file__).resolve().parent/"validate_updates.py").read_text()
        for status in ("stale","unavailable","abandoned","postponed","cancelled","live","finished","scheduled"):
            self.assertIn('"'+status+'"', source)

    def test_espn_football_scores_crests_scorers_and_league_logo(self):
        payload = {"leagues":[{"name":"English Premier League","logos":[{"href":"https://a.espncdn.com/league/23.png"}]}],
          "events":[{"id":"1","date":"2026-12-06T14:00Z","status":{"type":{"name":"STATUS_FULL_TIME","state":"post","completed":True}},
            "competitions":[{"competitors":[
              {"homeAway":"home","score":"2","team":{"id":"10","displayName":"Everton","logo":"https://a.espncdn.com/368.png"}},
              {"homeAway":"away","score":"2","team":{"id":"20","displayName":"Fulham","logo":"https://a.espncdn.com/370.png"}}],
             "details":[{"scoringPlay":True,"team":{"id":"20"},"clock":{"displayValue":"19'"},"athletesInvolved":[{"displayName":"Raúl Jiménez"}]},
                        {"scoringPlay":True,"penaltyKick":True,"team":{"id":"10"},"clock":{"displayValue":"60'"},"athletesInvolved":[{"displayName":"Iliman Ndiaye"}]}]}]},
           {"id":"2","date":"2026-12-07T15:00Z","status":{"type":{"name":"STATUS_SECOND_HALF","state":"in","shortDetail":"67'"}},
            "competitions":[{"competitors":[
              {"homeAway":"home","score":"1","team":{"id":"1","displayName":"Bangladesh"}},
              {"homeAway":"away","score":"0","team":{"id":"2","displayName":"India"}}]}]}]}
        with patch.object(fetch, "urlopen", return_value=Response(payload)):
            rows = fetch.read_espn_day("eng.1", "20261206")
        draw, live = rows
        self.assertEqual((draw["homeScore"], draw["awayScore"], draw["winner"]), (2, 2, "Draw"))
        self.assertEqual(draw["homeLogo"], "https://a.espncdn.com/368.png")
        self.assertEqual(draw["competitionLogo"], "https://a.espncdn.com/league/23.png")
        self.assertEqual(draw["awayScorers"], ["Raúl Jiménez 19'"])
        self.assertEqual(draw["homeScorers"], ["Iliman Ndiaye 60' (pen)"])
        self.assertEqual((live["status"], live["clock"], live["homeScore"]), ("live", "67'", 1))

    def test_national_flags_use_own_flag_and_ignore_clubs(self):
        self.assertEqual(fetch.national_flag("Bangladesh Women"), "bd")
        self.assertEqual(fetch.national_flag("Scotland U19"), "gb-sct")
        self.assertEqual(fetch.national_flag("Nepal A"), "np")
        self.assertEqual(fetch.national_flag("United Arab Emirates"), "ae")
        self.assertEqual(fetch.national_flag("West Indies Women"), "wic", "West Indies uses its own cricket flag")
        self.assertIsNone(fetch.national_flag("Mumbai Indians"))

    def test_limited_overs_chase_with_combined_label_is_attributed(self):
        rows = [{"id": "t20", "teams": ["Punjab Titans", "Delhi Royals"], "matchType": "t20",
                 "name": "Punjab Titans vs Delhi Royals, 1st Match, Super 90 League 2026",
                 "dateTimeGMT": "2026-12-03T11:00:00Z", "matchStarted": True, "matchEnded": True,
                 "status": "Delhi Royals won by 4 wkts",
                 "teamInfo": [{"name": "Punjab Titans", "img": "https://g.cricapi.com/iapi/1.png?w=48"},
                              {"name": "Delhi Royals", "img": "https://h.cricapi.com/img/icon512.png"}],
                 "score": [{"inning": "punjab titans Inning 1", "r": 170, "w": 6, "o": 15},
                           {"inning": "Punjab Titans,Delhi Royals Inning 1", "r": 171, "w": 6, "o": 14.1}]}]
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY": "test-secret"}), \
             patch.object(fetch, "urlopen", return_value=Response({"status": "success", "data": rows})):
            matches, _ = fetch.read_cricketdata()
        m = matches[0]
        self.assertEqual((m["homeScore"], m["awayScore"]), (170, 171))
        self.assertEqual(m["innings"][1]["team"], "Delhi Royals Inning 1")
        self.assertEqual(m["competition"], "Super 90 League 2026")
        self.assertEqual(m["stage"], "1st Match")
        self.assertEqual(m["homeLogo"], "https://g.cricapi.com/iapi/1.png?w=48")
        self.assertIsNone(m["awayLogo"], "generic placeholder images are not team logos")

    def test_cricket_series_name_keeps_its_commas(self):
        rows = [{"id": "s", "teams": ["Maldives", "Thailand"], "matchType": "t20",
                 "name": "Maldives vs Thailand, 2nd Match, Gelephu Mens T20I Series, 2026",
                 "dateTimeGMT": "2026-12-08T03:00:00Z", "matchStarted": False, "matchEnded": False}]
        with patch.dict(os.environ, {"CRICKETDATA_API_KEY": "test-secret"}), \
             patch.object(fetch, "urlopen", return_value=Response({"status": "success", "data": rows})):
            matches, _ = fetch.read_cricketdata()
        self.assertEqual((matches[0]["competition"], matches[0]["stage"]), ("Gelephu Mens T20I Series, 2026", "2nd Match"))

    def test_cached_cricket_titles_are_repaired(self):
        rows=[{"competition":"Bhutan vs Thailand, 6th Match, Gelephu Mens T20I Series, 2026"},
              {"competition":"2026","stage":"1st T20I, Uzbekistan tour of Singapore"}]
        fetch.tidy_cricket_titles(rows)
        self.assertEqual((rows[0]["competition"],rows[0]["stage"]),("Gelephu Mens T20I Series, 2026","6th Match"))
        self.assertEqual((rows[1]["competition"],rows[1]["stage"]),("Uzbekistan tour of Singapore, 2026","1st T20I"))

    def test_cricket_quota_is_protected_between_hourly_refreshes(self):
        recent = fetch.datetime.now(fetch.timezone.utc).isoformat()
        previous = {"sports": {"cricket": {"label": "Cricket", "coverage": "available", "fetchedAt": recent,
            "matches": [{"id": "k", "homeTeam": "A", "awayTeam": "B", "status": "live", "startTime": recent}]}}}
        with patch.object(fetch, "read_espn_football", return_value=([], 0)), \
             patch.object(fetch, "read_events", return_value=[]), \
             patch.object(fetch, "read_global_soccer_recent", return_value=[]), \
             patch.object(fetch, "read_openliga", return_value=[]), \
             patch.object(fetch, "fill_missing_logos"), \
             patch.object(fetch, "read_cricketdata") as cricket:
            result = fetch.scores(previous)
        cricket.assert_not_called()
        self.assertEqual(result["cricket"]["matches"][0]["status"], "live")

    def test_logo_lookup_refuses_ambiguous_club_names(self):
        search = {"search": [{"id": "Q1", "label": "Al-Shorta SC", "description": "Iraqi association football club"},
                             {"id": "Q2", "label": "Al-Shorta SC", "description": "Syrian association football club"}]}
        with patch.object(fetch, "_wikidata", return_value=search):
            self.assertIsNone(fetch.lookup_team_logo("Al-Shorta SC"))


if __name__ == "__main__":
    unittest.main()
