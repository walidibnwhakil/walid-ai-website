#!/usr/bin/env python3
import json,re,sys,os,time
from datetime import datetime,timezone,timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlparse,urlencode,quote as urllib_quote
from urllib.request import Request,urlopen
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]; DATA=ROOT/"data"
FEEDS={"news":[("The Daily Star","https://www.thedailystar.net/rss.xml"),("Prothom Alo English","https://en.prothomalo.com/feed/"),("BBC World","https://feeds.bbci.co.uk/news/world/rss.xml")],"sports":[("BBC Sport","https://feeds.bbci.co.uk/sport/rss.xml"),("The Guardian Football","https://www.theguardian.com/football/rss")]}
OPENLIGA_SEASON_URL="https://api.openligadb.de/getmatchdata/bl1/2026"
# TheSportsDB retired the old public key "3" (it now answers HTTP 403); "123" is the documented free key.
SPORTS={"football":("Football","https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4328","https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4328")}
# Primary football source: ESPN's public scoreboard (no key). One request per league per day.
ESPN_SCOREBOARD="https://site.api.espn.com/apis/site/v2/sports/soccer/{league}/scoreboard?dates={day}"
ESPN_LEAGUES=("eng.1","esp.1","ita.1","ger.1","fra.1","uefa.champions","uefa.europa","uefa.europa.conf",
    "fifa.friendly","fifa.worldq.afc","afc.champions","afc.cup","ind.1")
ESPN_DAYS_BACK=3
ESPN_DAYS_AHEAD=7
# CricketData's free plan has a small daily quota, so cricket is refreshed at most this often.
CRICKET_MIN_REFRESH=timedelta(minutes=55)
# ISO 3166 / flagcdn codes for national sides. Home nations use their own flags, never the UK flag;
# multi-nation sides such as West Indies have no single flag and fall back to the provider logo.
COUNTRY_FLAGS={
    "Afghanistan":"af","Albania":"al","Algeria":"dz","Argentina":"ar","Armenia":"am","Australia":"au","Austria":"at",
    "Azerbaijan":"az","Bahamas":"bs","Bahrain":"bh","Bangladesh":"bd","Belgium":"be","Belize":"bz","Bermuda":"bm",
    "Bhutan":"bt","Bolivia":"bo","Bosnia and Herzegovina":"ba","Botswana":"bw","Brazil":"br","Bulgaria":"bg",
    "Cambodia":"kh","Cameroon":"cm","Canada":"ca","Cayman Islands":"ky","Chile":"cl","China":"cn","China PR":"cn",
    "Chinese Taipei":"tw","Colombia":"co","Costa Rica":"cr","Croatia":"hr","Cyprus":"cy","Czechia":"cz",
    "Czech Republic":"cz","Denmark":"dk","DR Congo":"cd","Ecuador":"ec","Egypt":"eg","England":"gb-eng",
    "Estonia":"ee","Eswatini":"sz","Fiji":"fj","Finland":"fi","France":"fr","Falkland Islands":"fk","Gambia":"gm",
    "Georgia":"ge","Germany":"de","Ghana":"gh","Gibraltar":"gi","Greece":"gr","Guernsey":"gg","Honduras":"hn",
    "Hong Kong":"hk","Hong Kong, China":"hk","Hungary":"hu","Iceland":"is","India":"in","Indonesia":"id","Iran":"ir",
    "Iraq":"iq","Ireland":"ie","Republic of Ireland":"ie","Isle of Man":"im","Israel":"il","Italy":"it",
    "Ivory Coast":"ci","Côte d'Ivoire":"ci","Jamaica":"jm","Japan":"jp","Jersey":"je","Jordan":"jo",
    "Kazakhstan":"kz","Kenya":"ke","Kosovo":"xk","Kuwait":"kw","Kyrgyzstan":"kg","Kyrgyz Republic":"kg","Laos":"la",
    "Lebanon":"lb","Lesotho":"ls","Luxembourg":"lu","Malawi":"mw","Malaysia":"my","Maldives":"mv","Mali":"ml",
    "Malta":"mt","Mexico":"mx","Mongolia":"mn","Montenegro":"me","Morocco":"ma","Mozambique":"mz","Myanmar":"mm",
    "Namibia":"na","Nepal":"np","Netherlands":"nl","New Zealand":"nz","Nigeria":"ng","North Korea":"kp",
    "North Macedonia":"mk","Northern Ireland":"gb-nir","Norway":"no","Oman":"om","Pakistan":"pk","Palestine":"ps",
    "Panama":"pa","Papua New Guinea":"pg","Paraguay":"py","Peru":"pe","Philippines":"ph","Poland":"pl",
    "Portugal":"pt","Qatar":"qa","Romania":"ro","Rwanda":"rw","Samoa":"ws","Saudi Arabia":"sa","Scotland":"gb-sct",
    "Senegal":"sn","Serbia":"rs","Sierra Leone":"sl","Singapore":"sg","Slovakia":"sk","Slovenia":"si",
    "South Africa":"za","South Korea":"kr","Korea Republic":"kr","Spain":"es","Sri Lanka":"lk","Sweden":"se",
    "Switzerland":"ch","Syria":"sy","Tajikistan":"tj","Tanzania":"tz","Thailand":"th","Tunisia":"tn","Turkey":"tr",
    "Türkiye":"tr","Turkmenistan":"tm","UAE":"ae","U.A.E.":"ae","United Arab Emirates":"ae","Uganda":"ug",
    "Ukraine":"ua","United States":"us","United States of America":"us","USA":"us","Uruguay":"uy",
    "Uzbekistan":"uz","Vanuatu":"vu","Venezuela":"ve","Vietnam":"vn","Wales":"gb-wls","Yemen":"ye",
    "Zambia":"zm","Zimbabwe":"zw",
    # Multi-nation cricket side: Cricket West Indies' own (public-domain, pre-1999) flag, served from Wikimedia Commons.
    "West Indies":"wic",
}
_NATIONAL_SUFFIX=re.compile(r"(?:\s+(?:women|men|a|b|xi|national team|emerging|seniors|juniors|legends|u-?\d{2}|under[- ]\d{2}))*$",re.I)
_FLAGS_FOLDED={k.casefold():v for k,v in COUNTRY_FLAGS.items()}
def national_flag(name):
    """Flag code only when the whole team name is a country (plus Women/U19/A-style suffixes)."""
    base=_NATIONAL_SUFFIX.sub("",clean(str(name or ""))).strip().casefold()
    return _FLAGS_FOLDED.get(base)
def https_logo(value):
    value=clean(str(value or ""))
    return value if re.match(r"^https://[^\s\"'<>]+$",value) else None
SEASONAL_EVENTS={
    "olympics":{"label":"Olympics","officialStart":"2028-07-14T00:00:00Z","officialEnd":"2028-07-30T23:59:59Z","sourceHealth":False,"source":"No verified free event feed configured"},
    "commonwealth":{"label":"Commonwealth Games","officialStart":"2026-07-23T00:00:00Z","officialEnd":"2026-08-02T23:59:59Z","sourceHealth":False,"source":"No verified free event feed configured"},
}
def seasonal_visible(event, now=None):
    now=now or datetime.now(timezone.utc)
    start=datetime.fromisoformat(event["officialStart"].replace("Z","+00:00"))
    end=datetime.fromisoformat(event["officialEnd"].replace("Z","+00:00"))
    return bool(event.get("sourceHealth")) and start <= now <= end and bool(event.get("matches"))
def seasonal_payload(previous):
    old=previous.get("seasonal") or {}
    result={}
    for key,base in SEASONAL_EVENTS.items():
        prior=old.get(key,{})
        result[key]={**base,"coverage":"dormant","matches":[],"note":"This event section stays hidden until its official competition window is active and a verified event feed is healthy."}
        if prior.get("sourceHealth") and prior.get("matches"):
            result[key].update({"sourceHealth":True,"coverage":"available","matches":prior["matches"],"note":"Verified event data."})
    return result

def clean(v): return re.sub(r"\s+"," ",re.sub(r"<[^>]+>","",v or "")).strip()
def iso(v):
    if not v:return None
    try:
        text=v.strip().replace("Z","+00:00")
        parsed=datetime.fromisoformat(text)
        if parsed.tzinfo is None: parsed=parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat().replace("+00:00","Z")
    except Exception:
        return None
def dt(v):
    try:return parsedate_to_datetime(v).astimezone(timezone.utc).isoformat()
    except:return v
def category(title,kind):
    if kind=="sports": return "Sports"
    t=title.lower()
    if any(x in t for x in ("bangladesh","dhaka","india","pakistan","nepal","myanmar")): return "Bangladesh"
    if any(x in t for x in ("technology","tech","ai","artificial intelligence","cyber")): return "Technology"
    return "World"
def read_feed(name,url,kind):
    req=Request(url,headers={"User-Agent":"WalidAI-NewsBot/1.0 (+https://walid-ai.com/)"})
    with urlopen(req,timeout=20) as r: root=ET.fromstring(r.read())
    out=[]
    for n in root.findall(".//item")[:12]:
        title,link=clean(n.findtext("title")),clean(n.findtext("link"))
        if title and re.match(r"^https?://",link): out.append({"title":title,"url":link,"source":name,"publishedAt":dt(n.findtext("pubDate")),"category":category(title,kind)})
    return out
def old(kind):
    try:return json.loads((DATA/(kind+".json")).read_text())
    except:return {"items":[]}
def read_events(url,status):
    try:
        with urlopen(Request(url,headers={"User-Agent":"WalidAI-MatchCache/1.0"}),timeout=20) as r: payload=json.load(r)
    except Exception as exc:
        code=getattr(exc,"code",None)
        print("Match feed request failed: "+("http_"+str(code) if code else type(exc).__name__),file=sys.stderr)
        return []
    out=[]
    for e in (payload.get("events") or []):
        home,away,day=clean(e.get("strHomeTeam")),clean(e.get("strAwayTeam")),e.get("dateEvent")
        start=iso(e.get("strTimestamp")) or iso((day or "")+"T"+(e.get("strTime") or "")+"Z")
        if not home or not away or not start: continue
        hs,as_=e.get("intHomeScore"),e.get("intAwayScore")
        provider_status=clean(str(e.get("strStatus") or e.get("strProgress") or "")).lower()
        if any(word in provider_status for word in ("postponed","suspended")): actual="postponed"
        elif any(word in provider_status for word in ("cancelled","canceled","abandoned")): actual="cancelled"
        elif any(word in provider_status for word in ("finished","complete","full time","ft")): actual="finished"
        elif any(word in provider_status for word in ("in progress","live","half time","1st half","2nd half")): actual="live"
        elif any(word in provider_status for word in ("not started","scheduled","upcoming")): actual="scheduled"
        else: actual="scheduled" if status=="scheduled" and datetime.fromisoformat(start.replace("Z","+00:00"))>datetime.now(timezone.utc) else "unavailable"
        winner=None
        if actual=="finished" and hs is not None and as_ is not None:
            try: winner=home if int(hs)>int(as_) else away if int(as_)>int(hs) else "Draw"
            except (TypeError,ValueError): pass
        out.append({"id":str(e.get("idEvent") or ""), "homeTeam":home,"awayTeam":away,"homeScore":hs,"awayScore":as_,"winner":winner,"competition":clean(e.get("strLeague")) or "League match","startTime":start,"status":actual,"source":"TheSportsDB", "homeCountry":clean(e.get("strHomeCountry")) or None, "awayCountry":clean(e.get("strAwayCountry")) or None,
            "homeLogo":https_logo(e.get("strHomeTeamBadge")),"awayLogo":https_logo(e.get("strAwayTeamBadge")),"competitionLogo":https_logo(e.get("strLeagueBadge"))})
    return out
def read_global_soccer_recent():
    out=[]
    now=datetime.now(timezone.utc)
    for offset in (2,1,0):
        day=(now.date()).fromordinal(now.date().toordinal()-offset).isoformat()
        url="https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d="+day+"&s=Soccer"
        try:
            with urlopen(Request(url,headers={"User-Agent":"WalidAI-MatchCache/1.0"}),timeout=20) as r: payload=json.load(r)
        except Exception: continue
        for e in (payload.get("events") or []):
            start=iso(e.get("strTimestamp")) or iso((e.get("dateEvent") or "")+"T"+(e.get("strTime") or "00:00:00")+"Z")
            home,away=clean(e.get("strHomeTeam")),clean(e.get("strAwayTeam"))
            if not home or not away or not start: continue
            hs,as_=e.get("intHomeScore"),e.get("intAwayScore")
            if hs is None or as_ is None: continue
            provider_status=clean(str(e.get("strStatus") or e.get("strProgress") or "")).lower()
            if not any(word in provider_status for word in ("finished","complete","full time","ft","final")): continue
            winner=home if str(hs).isdigit() and str(as_).isdigit() and int(hs)>int(as_) else away if str(hs).isdigit() and str(as_).isdigit() and int(as_)>int(hs) else "Draw"
            out.append({"id":str(e.get("idEvent") or ""), "homeTeam":home,"awayTeam":away,"homeScore":hs,"awayScore":as_,"winner":winner,"competition":clean(e.get("strLeague")) or "Soccer","startTime":start,"status":"finished","source":"TheSportsDB"})
    seen=set(); unique=[]
    for x in sorted(out,key=lambda m:m["startTime"],reverse=True):
        key=(x["homeTeam"],x["awayTeam"],x["startTime"])
        if key not in seen: seen.add(key); unique.append(x)
    return unique

def read_openliga():
    try:
        with urlopen(Request(OPENLIGA_SEASON_URL,headers={"User-Agent":"WalidAI-MatchCache/1.0"}),timeout=20) as r: payload=json.load(r)
    except Exception:return []
    out=[]
    now=datetime.now(timezone.utc)
    for e in payload if isinstance(payload,list) else []:
        home,away=clean((e.get("team1") or {}).get("teamName")),clean((e.get("team2") or {}).get("teamName"))
        # The alternate matchDateTime is local German time; never parse it as UTC.
        start=iso(e.get("matchDateTimeUTC"))
        if not home or not away or not start: continue
        kickoff=datetime.fromisoformat(start.replace("Z","+00:00"))
        finished=bool(e.get("matchIsFinished"))
        if finished and (now-kickoff).total_seconds() > 72*3600: continue
        results=e.get("matchResults") or []
        finals=[r for r in results if isinstance(r,dict) and (
            str(r.get("resultTypeID"))=="2" or clean(r.get("resultName")).casefold()=="endergebnis")]
        final=finals[-1] if finals else {}
        hs,as_=final.get("pointsTeam1"),final.get("pointsTeam2")
        if not finished: hs,as_=None,None
        if not all(isinstance(n,int) and not isinstance(n,bool) and n>=0 for n in (hs,as_)):
            hs,as_=None,None
        winner=None
        if finished and hs is not None:
            winner=home if hs>as_ else away if as_>hs else "Draw"
        out.append({"id":str(e.get("matchID") or ""), "homeTeam":home,"awayTeam":away,
            "homeScore":hs,"awayScore":as_,"winner":winner,
            "competition":clean(e.get("leagueName")) or "1. Bundesliga",
            "startTime":start,
            "finishedAt":iso(e.get("matchEndTime") or e.get("endTime")) if finished else None,
            "status":"finished" if finished else "scheduled","source":"OpenLigaDB",
            "homeCountry":"Germany","awayCountry":"Germany",
            "homeLogo":clean((e.get("team1") or {}).get("teamIconUrl")) or None,
            "awayLogo":clean((e.get("team2") or {}).get("teamIconUrl")) or None})
    return out

LOGO_CACHE=DATA/"team-logos.json"
LOGO_LOOKUPS_PER_RUN=12
LOGO_RETRY_AFTER=timedelta(days=7)
_TEAM_DESCRIPTION=re.compile(r"football club|soccer club|association football|futsal club|cricket (?:team|club)|franchise cricket|sports club",re.I)
def _wikidata(params):
    url="https://www.wikidata.org/w/api.php?"+urlencode({**params,"format":"json"})
    with urlopen(Request(url,headers={"User-Agent":"WalidAI-TeamLogos/1.0 (+https://walid-ai.com/)"}),timeout=20) as r:
        return json.load(r)
_CLUB_WORDS=re.compile(r"\b(?:f\.?c|s\.?c|c\.?f|a\.?f\.?c|club|sports|sporting club|football|fk|sk)\b\.?",re.I)
def _team_key(value):
    text=_CLUB_WORDS.sub(" ",clean(str(value or "")).casefold())
    return " ".join(re.sub(r"[^\w]+"," ",text).split())
def lookup_team_logo(name):
    """Return a Wikimedia Commons logo for a club, only when Wikidata describes the match as a sports team."""
    found=_wikidata({"action":"wbsearchentities","search":name,"language":"en","type":"item","limit":10})
    wanted=_team_key(name)
    ids=[x["id"] for x in found.get("search") or []
         if _TEAM_DESCRIPTION.search(str(x.get("description") or ""))
         and wanted in {_team_key(x.get("label")),_team_key((x.get("match") or {}).get("text"))}]
    # Two clubs share this name (e.g. Al-Shorta in Iraq and Syria): a wrong crest is worse than none.
    if len(ids)!=1: return None
    claims=_wikidata({"action":"wbgetentities","ids":"|".join(ids),"props":"claims"}).get("entities") or {}
    for qid in ids:
        for claim in ((claims.get(qid) or {}).get("claims") or {}).get("P154") or []:
            file=((claim.get("mainsnak") or {}).get("datavalue") or {}).get("value")
            if isinstance(file,str) and file:
                return "https://commons.wikimedia.org/wiki/Special:FilePath/"+urllib_quote(file.replace(" ","_"))+"?width=96"
    return None
def fill_missing_logos(result):
    """Clubs the providers send without a crest get a cached Wikidata logo; misses are retried weekly."""
    try: cache=json.loads(LOGO_CACHE.read_text())
    except Exception: cache={}
    if not isinstance(cache,dict): cache={}
    now=datetime.now(timezone.utc); lookups=0; changed=False
    for entry in result.values():
        for match in entry.get("matches",[]):
            for side in ("home","away"):
                name=clean(str(match.get(side+"Team") or ""))
                if not name or match.get(side+"Logo") or match.get(side+"Flag"): continue
                key=name.casefold(); known=cache.get(key) or {}
                checked=iso(known.get("checkedAt"))
                due=not checked or now-datetime.fromisoformat(checked.replace("Z","+00:00"))>LOGO_RETRY_AFTER
                if due and lookups<LOGO_LOOKUPS_PER_RUN:
                    lookups+=1
                    try:
                        known={"logo":lookup_team_logo(name),"checkedAt":now.isoformat()}
                        cache[key]=known; changed=True
                    except Exception as exc:
                        print("Logo lookup failed for a team: "+type(exc).__name__,file=sys.stderr)
                    time.sleep(1.5)
                if https_logo(known.get("logo")): match[side+"Logo"]=known["logo"]
    if changed:
        LOGO_CACHE.write_text(json.dumps(dict(sorted(cache.items())),ensure_ascii=False,indent=1)+"\n")

ESPN_FINISHED={"STATUS_FULL_TIME","STATUS_FINAL","STATUS_FINAL_AET","STATUS_FINAL_PEN","STATUS_FULL_PEN","STATUS_END_OF_EXTRATIME"}
def espn_status(status):
    kind=(status or {}).get("type") or {}
    name=str(kind.get("name") or "").upper()
    state=str(kind.get("state") or "").lower()
    if "POSTPONED" in name or "DELAYED" in name: return "postponed"
    if "CANCEL" in name: return "cancelled"
    if "ABANDON" in name or "SUSPENDED" in name: return "abandoned"
    if state=="post" and kind.get("completed") or name in ESPN_FINISHED: return "finished"
    if state=="in": return "live"
    if state=="pre": return "scheduled"
    return "unavailable"

def read_espn_day(league,day):
    url=ESPN_SCOREBOARD.format(league=league,day=day)
    try:
        with urlopen(Request(url,headers={"User-Agent":"WalidAI-MatchCache/1.0","Accept-Encoding":"identity"}),timeout=20) as r:
            payload=json.load(r)
    except Exception as exc:
        code=getattr(exc,"code",None)
        print("ESPN "+league+" "+day+" failed: "+("http_"+str(code) if code else type(exc).__name__),file=sys.stderr)
        return None
    if not isinstance(payload,dict): return None
    info=(payload.get("leagues") or [{}])[0] if isinstance(payload.get("leagues"),list) else {}
    league_name=clean(str(info.get("name") or "")) or league
    league_logo=https_logo(((info.get("logos") or [{}])[0] or {}).get("href")) if isinstance(info.get("logos"),list) else None
    out=[]
    for e in payload.get("events") or []:
        if not isinstance(e,dict): continue
        comp=(e.get("competitions") or [{}])[0] or {}
        sides={c.get("homeAway"):c for c in comp.get("competitors") or [] if isinstance(c,dict)}
        home,away=sides.get("home"),sides.get("away")
        start=iso(e.get("date"))
        if not home or not away or not start: continue
        hn,an=(clean(str((x.get("team") or {}).get("displayName") or "")) for x in (home,away))
        if not hn or not an: continue
        status=espn_status(e.get("status") or comp.get("status"))
        def goals(x):
            try:
                value=int(str(x.get("score")))
                return value if value>=0 else None
            except (TypeError,ValueError): return None
        hs,as_=(goals(home),goals(away)) if status in ("live","finished") else (None,None)
        if hs is None or as_ is None: hs=as_=None
        winner=None
        if status=="finished" and hs is not None:
            if hs>as_: winner=hn
            elif as_>hs: winner=an
            elif home.get("winner") is True: winner=hn
            elif away.get("winner") is True: winner=an
            else: winner="Draw"
        shootout=None
        hp,ap=home.get("shootoutScore"),away.get("shootoutScore")
        if status=="finished" and isinstance(hp,(int,float)) and isinstance(ap,(int,float)):
            shootout=str(int(hp))+"–"+str(int(ap))
        scorers=[]; side_scorers={"home":[],"away":[]}
        team_side={str((x.get("team") or {}).get("id")):k for k,x in (("home",home),("away",away))}
        if status in ("live","finished"):
            for d in comp.get("details") or []:
                if not isinstance(d,dict) or not d.get("scoringPlay") or d.get("shootout"): continue
                who=", ".join(clean(str(a.get("displayName") or "")) for a in d.get("athletesInvolved") or [] if isinstance(a,dict))
                minute=clean(str((d.get("clock") or {}).get("displayValue") or ""))
                if not who: continue
                tag=" (OG)" if d.get("ownGoal") else " (pen)" if d.get("penaltyKick") else ""
                line=(who+" "+minute).strip()+tag
                scorers.append(line)
                side=team_side.get(str((d.get("team") or {}).get("id")))
                if side: side_scorers[side].append(line)
        clock=clean(str(((e.get("status") or {}).get("type") or {}).get("shortDetail") or "")) if status=="live" else None
        out.append({"id":"espn-"+str(e.get("id") or ""),"homeTeam":hn,"awayTeam":an,
            "homeScore":hs,"awayScore":as_,"winner":winner,"penalties":shootout,
            "competition":league_name,"competitionLogo":league_logo,"league":league,
            "startTime":start,"finishedAt":None,"status":status,"clock":clock or None,
            "goalScorers":scorers[:12],"homeScorers":side_scorers["home"][:8],"awayScorers":side_scorers["away"][:8],"source":"ESPN",
            "homeLogo":https_logo((home.get("team") or {}).get("logo")),
            "awayLogo":https_logo((away.get("team") or {}).get("logo"))})
    return out

def read_espn_football(now=None):
    """Recent results, live matches and the coming week across the leagues fans here follow."""
    now=now or datetime.now(timezone.utc)
    jobs=[(league,(now+timedelta(days=offset)).strftime("%Y%m%d"))
          for league in ESPN_LEAGUES for offset in range(-ESPN_DAYS_BACK,ESPN_DAYS_AHEAD+1)]
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=6) as pool:
        results=list(pool.map(lambda job:read_espn_day(*job),jobs))
    answered=sum(r is not None for r in results)
    events=[event for r in results if r for event in r]
    cutoff=now-timedelta(hours=72)
    events=[e for e in events if e["status"]!="finished" or datetime.fromisoformat(e["startTime"].replace("Z","+00:00"))>=cutoff]
    return events, answered

def event_key(event):
    """Use source plus team/time identity so ID-less duplicates collapse too."""
    source=str(event.get("source") or "").strip()
    home=clean(event.get("homeTeam")).casefold()
    away=clean(event.get("awayTeam")).casefold()
    start=str(event.get("startTime") or "").strip()
    if home and away and start:
        return (source, home, away, start)
    identifier=str(event.get("id") or "").strip()
    return (source, identifier)

def dedupe_events(events):
    """Match by provider ID as well as team/date; prefer attributable, complete records."""
    unique=[]
    by_id={}
    by_identity={}
    def useful(event):
        names=(clean(event.get("homeTeam")),clean(event.get("awayTeam")))
        placeholders=sum(n.casefold() in ("tbc","tbd","unknown","to be confirmed") for n in names)
        status={"finished":3,"live":2,"scheduled":1}.get(str(event.get("status") or "").lower(),0)
        valid_scores=sum(x is not None for x in (event.get("homeScore"),event.get("awayScore")))
        return (-placeholders,status,valid_scores,len(event.get("innings") or []))
    for event in events:
        source=clean(str(event.get("source") or ""))
        identifier=clean(str(event.get("id") or ""))
        identity=event_key(event)
        key=(source,identifier)
        index=by_id.get(key) if identifier else None
        if index is None: index=by_identity.get(identity)
        if index is None:
            index=len(unique)
            unique.append(event)
        elif useful(event)>useful(unique[index]):
            unique[index]=event
        if identifier: by_id[key]=index
        by_identity[identity]=index
    return sorted((e for e in unique if clean(e.get("homeTeam")).casefold() not in ("tbc","tbd","unknown","to be confirmed")
        and clean(e.get("awayTeam")).casefold() not in ("tbc","tbd","unknown","to be confirmed")),
        key=lambda x:x.get("startTime") or "")

def recent_cache_matches(events, cached, now=None):
    now=now or datetime.now(timezone.utc)
    cutoff=now.timestamp()-72*3600
    keep=list(events)
    for event in cached or []:
        start=iso(event.get("startTime"))
        if not start: continue
        try: start_dt=datetime.fromisoformat(start.replace("Z","+00:00"))
        except ValueError: continue
        status=str(event.get("status") or "").lower()
        if status=="finished":
            finished=iso(event.get("finishedAt") or event.get("endTime"))
            try: event_dt=datetime.fromisoformat((finished or start).replace("Z","+00:00"))
            except ValueError: continue
            if event_dt.timestamp()<cutoff or event_dt>now: continue
        elif status=="live":
            if start_dt>now or start_dt.timestamp()<cutoff: continue
            # A cached live flag is not proof of current live status after refresh.
            event={**event,"status":"stale"}
        elif status in ("scheduled","upcoming"):
            if start_dt<now: continue
        else: continue
        keep.append(event)
    return dedupe_events(keep)

def safe_outage_matches(events):
    """Keep historical verified results, but never reuse live or elapsed fixture flags."""
    now=datetime.now(timezone.utc)
    safe=[]
    for event in events or []:
        copy=dict(event)
        status=str(copy.get("status") or "").lower()
        start=iso(copy.get("startTime"))
        elapsed=not start or datetime.fromisoformat(start.replace("Z","+00:00"))<=now
        if status=="live" or status in ("scheduled","upcoming") and elapsed:
            copy["status"]="stale"
        safe.append(copy)
    return dedupe_events(safe)

def scores(previous):
    result={}
    old_sports=previous.get("sports") or {}
    fetched_at=datetime.now(timezone.utc).isoformat()
    for key,(name,next_url,past_url) in SPORTS.items():
        old_sport=old_sports.get(key,{})
        events,providers=[],[]
        if key=="football":
            espn,answered=read_espn_football()
            if answered:
                events,providers=espn,["ESPN"]
        if not events:
            # Fallbacks keep the section alive if the primary source is down.
            events=read_events(next_url,"scheduled")+read_events(past_url,"finished")
            if events: providers.append("TheSportsDB")
            if key=="football":
                global_recent=read_global_soccer_recent()
                events += global_recent
                liga=read_openliga()
                events += liga
                if global_recent: providers.append("TheSportsDB")
                if liga: providers.append("OpenLigaDB")
            events=recent_cache_matches(events,old_sport.get("matches",[]))
        else:
            events=dedupe_events(events)
        if events:
            result[key]={"label":name,"coverage":"available","source":" + ".join(dict.fromkeys(providers)),"fetchedAt":fetched_at,"matches":events,"note":"Verified fixtures and recent results; times are stored in UTC and rendered in Bangladesh time."}
        elif old_sport.get("matches"):
            result[key]={**old_sport,"coverage":"stale","matches":recent_cache_matches([],old_sport.get("matches",[])),"note":"Match information could not be refreshed; showing previously verified information."}
        else:
            result[key]={"label":name,"coverage":"unavailable","source":"TheSportsDB","matches":[],"note":"TheSportsDB returned no verified events for this refresh; no matches or scores are shown."}
    old_cricket=old_sports.get("cricket",{})
    last=iso(old_cricket.get("fetchedAt"))
    recent=last and datetime.now(timezone.utc)-datetime.fromisoformat(last.replace("Z","+00:00"))<CRICKET_MIN_REFRESH
    if recent and old_cricket.get("coverage")=="available" and old_cricket.get("matches"):
        # Protect the free CricketData quota: reuse the snapshot (with its own fetchedAt) until it is due.
        result["cricket"]=old_cricket
        cricket=None
    else:
        cricket, cricket_error=read_cricketdata()
    if cricket is None:
        tidy_cricket_titles(result["cricket"].get("matches"))
    elif cricket:
        result["cricket"]={"label":"Cricket","coverage":"available","source":"CricketData","fetchedAt":fetched_at,"matches":tidy_cricket_titles(recent_cache_matches(cricket,old_cricket.get("matches",[]))),"note":"Verified cricket fixtures and scores."}
    elif old_cricket.get("matches"):
        # A failed provider refresh must preserve the last known-good cricket snapshot;
        # expiry filtering applies to normal refreshes, not outage fallback data.
        result["cricket"]={**old_cricket,"coverage":"stale","matches":safe_outage_matches(old_cricket.get("matches",[])),"note":"Cricket information could not be refreshed; showing previously verified information."}
    else:
        result["cricket"]={"label":"Cricket","coverage":"unavailable","source":"","matches":[],"note":"No verified cricket information is available right now."}
    for entry in result.values():
        # Keep provider provenance in the cache so each displayed event remains auditable.
        for match in entry.get("matches",[]):
            match.setdefault("source","unknown")
            for side in ("home","away"):
                code=national_flag(match.get(side+"Team"))
                if code: match[side+"Flag"]=code
                else: match.pop(side+"Flag",None)
    if os.getenv("SPORTS_SKIP_LOGO_LOOKUP")!="1":
        fill_missing_logos(result)
    return result
LIMITED_OVERS={"t20","t20i","odi","t10","list a","the hundred","100-ball"}
GENERIC_CRICKET_IMG=re.compile(r"/img/icon512\.png|placeholder|default",re.I)
def cricket_logo(value):
    url=https_logo(value)
    return url if url and not GENERIC_CRICKET_IMG.search(url) else None
def tidy_cricket_titles(matches):
    """Repair titles cached by older fetcher versions: full "A vs B, stage, series" names or a bare-year series."""
    for m in matches or []:
        comp=clean(str(m.get("competition") or "")); parts=[p.strip() for p in comp.split(",")]
        if len(parts)>=3 and " vs " in parts[0].casefold():
            m["competition"]=", ".join(parts[2:]); m["stage"]=m.get("stage") or parts[1]
        elif re.fullmatch(r"\d{4}",comp) and m.get("stage") and "," in str(m["stage"]):
            stage,series=str(m["stage"]).split(",",1)
            m["stage"]=stage.strip(); m["competition"]=series.strip()+", "+comp
    return matches
def read_cricketdata():
    """Combine provider responses without guessing a team's score from innings order."""
    key=os.getenv("CRICKETDATA_API_KEY","").strip()
    if not key:
        print("Cricket feed unavailable: CRICKETDATA_API_KEY is missing from this workflow process.",file=sys.stderr)
        return [], "missing_key"
    out=[]
    errors=[]
    for endpoint in ("matches","cricScore"):
        params={"apikey":key}
        if endpoint=="matches": params["offset"]=0
        url="https://api.cricapi.com/v1/"+endpoint+"?"+urlencode(params)
        try:
            with urlopen(Request(url,headers={"User-Agent":"WalidAI-MatchCache/1.0"}),timeout=20) as response:
                payload=json.load(response)
        except Exception as exc:
            code=getattr(exc,"code",None)
            reason="http_"+str(code) if code else type(exc).__name__
            print("Cricket "+endpoint+" request failed: "+reason,file=sys.stderr)
            errors.append(reason)
            continue
        if not isinstance(payload,dict):
            print("Cricket "+endpoint+" response invalid: expected object.",file=sys.stderr)
            errors.append("invalid_response")
            continue
        if payload.get("status") != "success":
            detail=(str(payload.get("status") or "")+" "+str(payload.get("message") or "")).lower()
            if any(term in detail for term in ("quota","rate limit","limit exceeded","requests exhausted")):
                reason="quota"
            elif any(term in detail for term in ("unauthorized","invalid api key","api key invalid","authentication")):
                reason="rejected_key"
            elif any(term in detail for term in ("permission","plan does not","not allowed")):
                reason="permission"
            else:
                reason="rejected"
            print("Cricket "+endpoint+" rejected response: "+reason,file=sys.stderr)
            errors.append(reason)
            continue
        rows=payload.get("data")
        if not isinstance(rows,list):
            print("Cricket "+endpoint+" response invalid: data is not a list.",file=sys.stderr)
            errors.append("invalid_data")
            continue
        for e in rows:
            if not isinstance(e,dict): continue
            teams=[clean(str(t)) for t in (e.get("teams") or [])]
            start=iso(e.get("dateTimeGMT"))
            if len(teams)<2 or not start or not all(teams[:2]): continue
            if any(n.casefold() in ("tbc","tbd","unknown","to be confirmed") for n in teams[:2]): continue
            raw_scores=e.get("score") or []
            innings=[]
            for item in raw_scores if isinstance(raw_scores,list) else []:
                if not isinstance(item,dict): continue
                innings.append({"team":clean(str(item.get("inning") or "")),
                    "runs":item.get("r"),"wickets":item.get("w"),"overs":item.get("o")})
            def team_innings(name):
                prefix=name.casefold()+" "
                def belongs(i):
                    label=i["team"].casefold()
                    if label==name.casefold():return True
                    if not label.startswith(prefix):return False
                    suffix=label[len(prefix):]
                    return bool(re.fullmatch(r"(?:(?:\d+)(?:st|nd|rd|th)\s+)?innings?(?:\s+\d+)?",suffix))
                return [i for i in innings if belongs(i)]
            home_rows,away_rows=team_innings(teams[0]),team_innings(teams[1])
            match_type=clean(str(e.get("matchType") or "")).casefold()
            if match_type in LIMITED_OVERS and len(innings)==2 and len(home_rows)+len(away_rows)==1:
                # Limited-overs sides bat once each. When the provider labels the chase with both
                # team names ("A,B Inning 1"), the unclaimed innings belongs to the other side.
                known=(home_rows or away_rows)[0]
                other=next(i for i in innings if i is not known)
                label=other["team"].casefold()
                if all(t.casefold() in label for t in teams[:2]) or not other["team"]:
                    owner=teams[1] if home_rows else teams[0]
                    other["team"]=owner+" Inning 1"
                    other["teamInferred"]=True
                    home_rows,away_rows=team_innings(teams[0]),team_innings(teams[1])
            scores_unambiguous=len(innings)==2 and len(home_rows)==1 and len(away_rows)==1 and home_rows[0] is not away_rows[0]
            home_score=home_rows[0].get("runs") if scores_unambiguous else None
            away_score=away_rows[0].get("runs") if scores_unambiguous else None
            status_text=clean(str(e.get("status") or ""))
            lowered=status_text.casefold()
            cancelled=any(x in lowered for x in ("abandoned","no result","cancelled","canceled","postponed","suspended"))
            ended=bool(e.get("matchEnded")) or any(x in lowered for x in ("match ended","completed","finished","won by","drawn","tied"))
            started=bool(e.get("matchStarted"))
            kickoff=datetime.fromisoformat(start.replace("Z","+00:00"))
            ongoing=started and not ended and not cancelled and kickoff<=datetime.now(timezone.utc) and datetime.now(timezone.utc)-kickoff<=timedelta(days=5)
            status="abandoned" if cancelled else "finished" if ended else "live" if ongoing else "scheduled"
            winner=clean(str(e.get("matchWinner") or ""))
            winner=next((t for t in teams[:2] if t.casefold()==winner.casefold()),None)
            if not winner and ended:
                possible=re.match(r"^(.+?)\s+won by\b",status_text,re.I)
                if possible:
                    candidate=clean(possible.group(1))
                    winner=next((t for t in teams[:2] if t.casefold()==candidate.casefold()),None)
            result_text=status_text if status=="finished" and winner and lowered.startswith(winner.casefold()+" won by ") else None
            info={clean(str(t.get("name") or "")).casefold():t for t in e.get("teamInfo") or [] if isinstance(t,dict)}
            logos=[cricket_logo((info.get(teams[0].casefold()) or {}).get("img") or e.get("t1img")),
                   cricket_logo((info.get(teams[1].casefold()) or {}).get("img") or e.get("t2img"))]
            # Provider names read "A vs B, 3rd Match, Series 2026"; show the series as the competition.
            title=clean(str(e.get("name") or ""))
            parts=[p.strip() for p in title.split(",")]
            # Series names can contain commas ("Gelephu Mens T20I Series, 2026"): stage is the 2nd part only.
            series=", ".join(parts[2:]) if len(parts)>=3 and " vs " in parts[0].casefold() else ""
            stage=parts[1] if series else ""
            out.append({"id":str(e.get("id") or ""),
                "homeTeam":teams[0],"awayTeam":teams[1],
                "homeLogo":logos[0],"awayLogo":logos[1],"stage":stage or None,
                "homeScore":home_score,"awayScore":away_score,
                "innings":innings,"winner":winner if status=="finished" else None,
                "resultText":result_text,"competition":series or clean(str(e.get("series") or e.get("name") or e.get("matchType") or "Cricket match")),
                "matchType":clean(str(e.get("matchType") or "")),
                "startTime":start,
                "finishedAt":iso(e.get("matchEndedAt") or e.get("endTime")) if ended else None,
                "status":status,"source":"CricketData"})
    normalized=dedupe_events(out)
    if normalized: return normalized, None
    reason=errors[0] if errors else "empty"
    if not errors: print("Cricket feeds returned valid empty data.",file=sys.stderr)
    return [], reason

def build(kind):
    items=[]; sources=[]; errors=[]
    for name,url in FEEDS[kind]:
        try: got=read_feed(name,url,kind); items+=got; sources.append({"name":name,"url":url,"host":urlparse(url).netloc,"ok":bool(got)})
        except Exception as e: sources.append({"name":name,"url":url,"host":urlparse(url).netloc,"ok":False}); errors.append(name+": "+type(e).__name__)
    seen=set(); unique=[]
    for x in sorted(items,key=lambda z:z.get("publishedAt") or "",reverse=True):
        if x["url"] not in seen: seen.add(x["url"]); unique.append(x)
    previous=old(kind); final=unique[:24] or previous.get("items",[])[:24]
    payload={"kind":kind,"updatedAt":datetime.now(timezone.utc).isoformat(),"status":"ok" if unique else ("stale" if final else "error"),"items":final,"sources":sources,"errors":errors}
    if kind=="sports": payload.update({"scoreSupport":"partial","scoreNote":"Only sports with verified provider responses are shown.","sports":scores(previous),"seasonal":seasonal_payload(previous)})
    DATA.mkdir(exist_ok=True); (DATA/(kind+".json")).write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n")
    return bool(unique) or bool(final)
if __name__=="__main__":
    news_ok=build("news")
    sports_ok=build("sports")
    sys.exit(0 if news_ok or sports_ok else 1)
