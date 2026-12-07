(() => {
  "use strict";
  const REFRESH_MS = 5 * 60 * 1000;
  const LIVE_FRESH_MS = 95 * 60 * 1000; // Feeds refresh every 30 minutes (cricket hourly); allow for Actions delays.
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const validDate = (value) => { const text=String(value||""); if(!/(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) return null; const time=Date.parse(text); return Number.isFinite(time)?time:null; };
  const timeLabel = (value) => validDate(value)!==null ? new Date(value).toLocaleString("en-GB",{timeZone:"Asia/Dhaka",dateStyle:"medium",timeStyle:"short"})+" BDT" : "Time to be announced";
  // The feed marks national sides with their own flag code (gb-sct for Scotland, never the UK flag).
  // Teams without a country flag of their own use their board's flag (West Indies: public-domain WICB flag on Wikimedia Commons).
  const SPECIAL_FLAGS={wic:"https://commons.wikimedia.org/wiki/Special:FilePath/WestIndiesCricketFlagPre1999.svg?width=160"};
  const flagCode=(match,side)=>{const code=String(match[side+"Flag"]||"").toLowerCase();return (code in SPECIAL_FLAGS)||/^[a-z]{2}(?:-[a-z]{3})?$/.test(code)?code:"";};
  function flag(code) { code=String(code||""); return SPECIAL_FLAGS[code]||(/^[a-z]{2}(?:-[a-z]{3})?$/.test(code)?"https://flagcdn.com/"+code+".svg":""); }
  const safeUrl=(value)=>{const text=String(value||"");return /^https:\/\/[^\s"'<>]+$/i.test(text)?text:"";};
  const initialsOf=(name)=>esc(String(name||"").split(/\s+/).filter(p=>/[\p{L}\p{N}]/u.test(p)).map(p=>[...p][0]).slice(0,2).join("").toUpperCase()||"?");
  function logo(match,side,compact=false) {
    const name=String(match[side+"Team"]||"Team"), code=flagCode(match,side);
    const url=code?flag(code):safeUrl(match[side+"Logo"]);
    const size=compact?"mini-mark":"team-mark", initials=initialsOf(name);
    if(!url) return "<span class='"+size+" no-logo'><span class='logo-fallback' aria-hidden='true'>"+initials+"</span></span>";
    const alt=esc(name)+(code?" flag":" logo");
    return "<span class='"+size+(code?" flag-only":"")+"'><img class='"+(code?"flag-img":"crest-img")+"' src='"+esc(url)+"' alt='"+alt+"' loading='lazy' decoding='async' referrerpolicy='no-referrer' onerror=\"this.hidden=true;this.nextElementSibling.hidden=false;this.parentNode.classList.add('no-logo')\"><span class='logo-fallback' aria-hidden='true' hidden>"+initials+"</span></span>";
  }
  function competitionLabel(match,fallback) {
    const name=esc(match.competition||match.matchType||match.format||fallback), url=safeUrl(match.competitionLogo);
    return (url?"<img class='comp-logo' src='"+esc(url)+"' alt='' loading='lazy' referrerpolicy='no-referrer' onerror='this.remove()'>":"")+"<span>"+name+"</span>";
  }
  function statusOf(match) {
    const status=String(match.status||"").toLowerCase().replace(/[- ]+/g,"_");
    if(["live","in_progress","innings","in_play","1st_innings","2nd_innings"].includes(status)) return "live";
    if(["finished","final","completed","result"].includes(status)) return "finished";
    if(["scheduled","upcoming","not_started","fixture","ns"].includes(status)) return "scheduled";
    if(["postponed","cancelled","canceled","abandoned","suspended"].includes(status)) return status;
    return "unavailable"; // Unknown/stale is never implicitly a scheduled match.
  }
  function verifiedStatus(match,data,sport) {
    const status=statusOf(match),start=validDate(match.startTime);
    if(status==="scheduled"&&start!==null&&start<Date.now()) return "unavailable";
    if(status!=="live") return status;
    const updated=validDate(match.liveCheckedAt)??validDate(data?.sports?.[sport]?.fetchedAt)??validDate(data?.updatedAt);
    const age=updated===null?Infinity:Date.now()-updated;
    const maxDuration=sport==="cricket"?5*86400000:6*3600000;
    if(data?.sports?.[sport]?.coverage!=="available"||age<0||age>LIVE_FRESH_MS||
       start===null||start>Date.now()||Date.now()-start>maxDuration) return "unavailable";
    return "live";
  }
  const matchTime=(match)=>validDate(match.finishedAt||match.endTime||match.startTime)||0;
  function dedupe(matches) {
    const seen=new Set();
    return (Array.isArray(matches)?matches:[]).filter(match=>{
      if(!match||!match.homeTeam||!match.awayTeam) return false;
      if([match.homeTeam,match.awayTeam].some(team=>/^(?:tbc|tbd|to be confirmed|unknown)$/i.test(String(team).trim()))) return false;
      const key=String(match.id||[match.homeTeam,match.awayTeam,match.startTime].join("|")).toLowerCase();
      if(seen.has(key)) return false;
      seen.add(key); return true;
    });
  }
  function countdown(value) {
    const target=validDate(value); if(target===null) return "Time TBA";
    if(target<=Date.now()) return "Awaiting match update";
    const seconds=Math.max(0,Math.floor((target-Date.now())/1000)), days=Math.floor(seconds/86400);
    const hours=String(Math.floor(seconds%86400/3600)).padStart(2,"0"), minutes=String(Math.floor(seconds%3600/60)).padStart(2,"0"), secs=String(seconds%60).padStart(2,"0");
    return days?days+"d "+hours+":"+minutes+":"+secs:hours+":"+minutes+":"+secs;
  }
  function footballScoreValid(match) {
    return [match.homeScore,match.awayScore].every(value=>
      value!==null&&value!==""&&Number.isInteger(Number(value))&&Number(value)>=0);
  }
  function score(match) { return footballScoreValid(match)?esc(match.homeScore)+" – "+esc(match.awayScore):"VS"; }
  const penalties=(match)=>/^\d+–\d+$/.test(String(match.penalties||""))?"<span class='pens'>("+esc(match.penalties)+" pens)</span>":"";
  const liveClock=(match)=>{const text=String(match.clock||"").trim();return text&&text.length<=16?"<span class='live-clock'>"+esc(text)+"</span>":"";};
  function cricketCenter(match){
    const f=cricketFigures(match);
    if(f.homeScore===null&&f.awayScore===null) return "<span class='versus-mark'>VS</span>";
    return "<span class='cricket-mini'><b>"+esc(f.homeScore??"–")+"</b><i>vs</i><b>"+esc(f.awayScore??"–")+"</b></span>";
  }
  function resultLine(match,sport){
    if(sport==="cricket"){const f=cricketFigures(match);return f.winner?(f.resultText||f.winner+" won"):"";}
    const winner=String(match.winner||"").trim();
    if(winner==="Draw") return "Draw";
    const named=[match.homeTeam,match.awayTeam].find(n=>String(n).toLowerCase()===winner.toLowerCase());
    if(!named) return "";
    return named+" won"+(match.penalties?" on penalties":"");
  }
  function pickFeatured(matches,data,sport) {
    const clean=dedupe(matches);
    const live=clean.filter(m=>verifiedStatus(m,data,sport)==="live").sort((a,b)=>matchTime(a)-matchTime(b));
    if(live.length) return live[0];
    const upcoming=clean.filter(m=>verifiedStatus(m,data,sport)==="scheduled"&&validDate(m.startTime)!==null&&validDate(m.startTime)>=Date.now()).sort((a,b)=>validDate(a.startTime)-validDate(b.startTime));
    if(upcoming.length) return upcoming[0];
    return clean.filter(m=>verifiedStatus(m,data,sport)==="finished"&&(sport!=="football"||footballScoreValid(m))).sort((a,b)=>matchTime(b)-matchTime(a))[0]||null;
  }
  // Same wordmarks as the Football and Cricket pages (static here: no animation on the overview cards).
  const SPORT_TITLES={"football": "<span aria-hidden=\"true\">F<svg class=\"ball-o\" viewBox=\"0 0 100 100\" aria-hidden=\"true\" focusable=\"false\"><defs><clipPath id=\"homeballclip1\"><circle cx=\"50\" cy=\"50\" r=\"45\"/></clipPath></defs><circle cx=\"50\" cy=\"50\" r=\"45\" fill=\"#fff\"/><g clip-path=\"url(#homeballclip1)\" fill=\"#173328\"><path d=\"M50 34 65 45 59 62H41L35 45Z\"/><path d=\"M50 -6 64 4 59 20H41L36 4Z\"/><path d=\"M104 36 108 53 95 65 82 57 84 40Z\"/><path d=\"M80 103 63 106 56 92 66 79 82 84Z\"/><path d=\"M20 103 37 106 44 92 34 79 18 84Z\"/><path d=\"M-4 36 -8 53 5 65 18 57 16 40Z\"/></g><g stroke=\"#173328\" stroke-width=\"3\" fill=\"none\" clip-path=\"url(#homeballclip1)\"><path d=\"M50 34V20M65 45 83 49M59 62 66 80M41 62 34 80M35 45 17 49\"/></g><circle cx=\"50\" cy=\"50\" r=\"45\" fill=\"none\" stroke=\"#173328\" stroke-width=\"4\"/></svg><svg class=\"ball-o\" viewBox=\"0 0 100 100\" aria-hidden=\"true\" focusable=\"false\"><defs><clipPath id=\"homeballclip2\"><circle cx=\"50\" cy=\"50\" r=\"45\"/></clipPath></defs><circle cx=\"50\" cy=\"50\" r=\"45\" fill=\"#fff\"/><g clip-path=\"url(#homeballclip2)\" fill=\"#173328\"><path d=\"M50 34 65 45 59 62H41L35 45Z\"/><path d=\"M50 -6 64 4 59 20H41L36 4Z\"/><path d=\"M104 36 108 53 95 65 82 57 84 40Z\"/><path d=\"M80 103 63 106 56 92 66 79 82 84Z\"/><path d=\"M20 103 37 106 44 92 34 79 18 84Z\"/><path d=\"M-4 36 -8 53 5 65 18 57 16 40Z\"/></g><g stroke=\"#173328\" stroke-width=\"3\" fill=\"none\" clip-path=\"url(#homeballclip2)\"><path d=\"M50 34V20M65 45 83 49M59 62 66 80M41 62 34 80M35 45 17 49\"/></g><circle cx=\"50\" cy=\"50\" r=\"45\" fill=\"none\" stroke=\"#173328\" stroke-width=\"4\"/></svg>tball</span>", "cricket": "<span aria-hidden=\"true\">Cricke</span><span class=\"bat-t\" aria-hidden=\"true\"><svg class=\"cs-bat\" viewBox=\"-6 0 42 100\"><defs><linearGradient id=\"willow\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#b98a4a\"/><stop offset=\".18\" stop-color=\"#e8cf98\"/><stop offset=\".55\" stop-color=\"#f3e2b8\"/><stop offset=\".85\" stop-color=\"#d9b676\"/><stop offset=\"1\" stop-color=\"#a97a3c\"/></linearGradient><linearGradient id=\"grip\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#0b2a20\"/><stop offset=\".5\" stop-color=\"#1e5a45\"/><stop offset=\"1\" stop-color=\"#0b2a20\"/></linearGradient></defs><rect x=\"12.2\" y=\"0\" width=\"5.6\" height=\"8\" rx=\"2.4\" fill=\"#0b2a20\"/><rect x=\"11.4\" y=\"5\" width=\"7.2\" height=\"27\" rx=\"3\" fill=\"url(#grip)\"/><path d=\"M11.8 9h6.4M11.8 13h6.4M11.8 17h6.4M11.8 21h6.4M11.8 25h6.4\" stroke=\"#072018\" stroke-width=\".9\" opacity=\".55\"/><path d=\"M12.4 31.5h5.2l.6 3.5H11.8Z\" fill=\"#c9a061\"/><path d=\"M5.5 35.5Q15 33 24.5 35.5L25.6 91Q25.6 98 18.5 99.2H11.5Q4.4 98 4.4 91Z\" fill=\"url(#willow)\" stroke=\"#8c6232\" stroke-width=\"1\"/><path d=\"M-4.6 32.4Q15 28.6 34.6 32.4Q36 37.4 31 39.4Q15 36.6-1 39.4Q-6 37.4-4.6 32.4Z\" fill=\"url(#willow)\" stroke=\"#8c6232\" stroke-width=\"1\"/><path d=\"M15 38V95\" stroke=\"#fff\" stroke-width=\"1.1\" opacity=\".35\"/><path d=\"M7.8 40 8.4 92M22 40l-.4 52\" stroke=\"#9c7139\" stroke-width=\".45\" opacity=\".45\"/></svg></span>"};
  const cardTitle=(id,label)=>"<h2 class='featured-title sport-word' aria-label='"+label+"'>"+(SPORT_TITLES[id]||esc(label))+"</h2>";
  function featuredCard(id,label,icon,data) {
    const matches=dedupe(data?.sports?.[id]?.matches), match=pickFeatured(matches,data,id), target="/sports/"+id+"/";
    if(!match) return "<article class='featured-card'><div class='featured-top'>"+cardTitle(id,label)+"</div><div class='featured-empty'>No verified "+label.toLowerCase()+" fixture is available right now.</div><div class='featured-footer'><span class='featured-time'>Scores and fixtures update automatically</span><a class='view-matches' href='"+target+"'>View All Matches <span aria-hidden='true'>→</span></a></div></article>";
    const status=verifiedStatus(match,data,id), live=status==="live", upcoming=status==="scheduled"&&validDate(match.startTime)!==null&&validDate(match.startTime)>=Date.now();
    // The countdown and footer already say what the match is; only a live match gets a badge.
    const badge=live?"<span class='status-pill live'><i class='status-dot'></i>Live now</span>":"";
    const center=live||status==="finished"?"<div class='versus'>"+(id==="cricket"?cricketCenter(match):"<span class='versus-score'>"+score(match)+"</span>"+penalties(match))+(live?liveClock(match):"")+"</div>":"<div class='versus'><span class='versus-mark'>VS</span><span class='countdown' data-countdown='"+esc(match.startTime)+"'>"+countdown(match.startTime)+"</span></div>";
    const outcome=status==="finished"?resultLine(match,id):"";
    const description=live?"In progress":status==="finished"?(outcome||"Final score"):upcoming?timeLabel(match.startTime):"Schedule to be announced";
    return "<article class='featured-card'><div class='featured-top'>"+cardTitle(id,label)+badge+"</div>"+
      "<div class='featured-comp'>"+competitionLabel(match,"Match centre")+"</div>"+
      "<div class='featured-teams'><div class='featured-team'>"+logo(match,"home")+"<span class='team-name'>"+esc(match.homeTeam)+"</span></div>"+center+
      "<div class='featured-team'>"+logo(match,"away")+"<span class='team-name'>"+esc(match.awayTeam)+"</span></div></div>"+
      "<div class='featured-footer'><span class='featured-time'>"+description+"</span><a class='view-matches' href='"+target+"'>View All Matches <span aria-hidden='true'>→</span></a></div></article>";
  }
  function renderHome(data) {
    const grid=document.querySelector("#featuredMatches"); if(!grid) return;
    grid.innerHTML=featuredCard("football","Football","⚽",data)+featuredCard("cricket","Cricket","🏏",data);
    const updated=validDate(data?.updatedAt), node=document.querySelector("#feedUpdated");
    if(node) node.textContent=data?.fetchFailed?"Showing the last saved match information. It will refresh automatically.":updated?"Updated "+timeLabel(data.updatedAt)+" · All times in Bangladesh time":"Scores and fixtures are temporarily unavailable.";
  }
  function inningsFor(match,side) {
    const team=String(match[side+"Team"]||"").trim().toLowerCase();
    return (Array.isArray(match.innings)?match.innings:[]).filter(inn=>{
      const label=String(inn.team||"").trim().toLowerCase();
      if(label===team) return true;
      if(!team||!label.startsWith(team+" ")) return false;
      // Reject combined/ambiguous cricket labels such as "Team A,Team B Inning 1".
      return /^(?:(?:\d+)(?:st|nd|rd|th)\s+)?innings?(?:\s+\d+)?$/.test(label.slice(team.length+1));
    });
  }
  function inningsScore(inn) {
    if(inn?.runs==null||!Number.isInteger(Number(inn.runs))||Number(inn.runs)<0) return null;
    const wickets=inn.wickets;
    return String(inn.runs)+(wickets==null||!Number.isInteger(Number(wickets))||Number(wickets)<0||Number(wickets)>10?"":"/"+wickets);
  }
  function cricketFigures(match) {
    const homeInnings=inningsFor(match,"home"),awayInnings=inningsFor(match,"away");
    const home=homeInnings.length===1?homeInnings[0]:null;
    const away=awayInnings.length===1?awayInnings[0]:null;
    const winner=String(match.winner||"").trim();
    const winnerName=[match.homeTeam,match.awayTeam].find(n=>String(n).toLowerCase()===winner.toLowerCase())||"";
    const providerText=String(match.resultText||"").trim();
    const resultText=winnerName&&providerText.toLowerCase().startsWith(winnerName.toLowerCase()+" won by ")?providerText:"";
    return {home,away,homeScore:inningsScore(home),awayScore:inningsScore(away),winner:winnerName,resultText};
  }
  function matchRow(match,sport,kind,data) {
    const status=verifiedStatus(match,data,sport),cricket=sport==="cricket",scheduled=kind==="schedule";
    const figures=cricket?cricketFigures(match):null;
    const hScore=cricket?figures.homeScore:match.homeScore,aScore=cricket?figures.awayScore:match.awayScore;
    const team=(side,scoreValue,inn)=>{
      const name=esc(match[side+"Team"]);
      const overs=cricket&&inn?.overs!=null?"<span class='score-overs'>"+esc(inn.overs)+" overs</span>":"";
      const scorers=!cricket&&!scheduled&&Array.isArray(match[side+"Scorers"])&&match[side+"Scorers"].length?"<span class='side-scorers'>"+match[side+"Scorers"].map(esc).join("<br>")+"</span>":"";
      return "<div class='scorecard-team'>"+logo(match,side,true)+"<span class='scorecard-name'>"+name+"</span>"+(cricket&&!scheduled&&scoreValue!=null?"<strong class='scorecard-figures'>"+esc(scoreValue)+"</strong>"+overs:"")+scorers+"</div>";
    };
    const tags=cricket?[match.matchType||match.format?String(match.matchType||match.format).toUpperCase():"",match.stage||""].filter(Boolean):[];
    const meta=competitionLabel(match,"Match")+(tags.length?"<span class='match-type'>"+esc(tags.join(" · "))+"</span>":"");
    const when=esc(timeLabel(match.startTime));
    const line=kind==="result"?resultLine(match,sport):"";
    const result=line?"<div class='scorecard-result'>"+esc(line)+"</div>":"";
    const missingCricket=cricket&&kind!=="schedule"&&(figures.homeScore===null||figures.awayScore===null)&&(Array.isArray(match.innings)&&match.innings.length)?"<div class='scorecard-extra'>Full team-attributed innings scores are not available from this feed.</div>":"";
    const extra=cricket&&match.playerOfMatch?"<div class='scorecard-extra'>Player of the Match: "+esc(match.playerOfMatch)+"</div>":"";
    const sideScorers=Array.isArray(match.homeScorers)||Array.isArray(match.awayScorers);
    const scorers=!cricket&&!sideScorers&&Array.isArray(match.goalScorers)&&match.goalScorers.length?"<div class='scorecard-extra'>"+esc(match.goalScorers.join(" · "))+"</div>":"";
    const label=status==="live"?"● LIVE"+(match.clock?" "+esc(match.clock):""):scheduled?"Upcoming":"Completed";
    const center=scheduled||cricket?"VS":score(match)+penalties(match);
    return "<article class='match-row scorecard"+(status==="live"?" is-live":"")+"'><div class='scorecard-top'><span class='scorecard-comp'>"+meta+"</span><span class='scorecard-status"+(status==="live"?" is-live":"")+"'>"+label+"</span></div>"+
      "<div class='scorecard-board'>"+team("home",hScore,figures?.home)+"<div class='scorecard-vs"+(!scheduled&&!cricket?" has-score":"")+"'>"+center+"</div>"+team("away",aScore,figures?.away)+"</div>"+
      result+missingCricket+extra+scorers+"<div class='scorecard-date'>"+when+"</div></article>";
  }
  const dayKey=(match)=>{const t=validDate(match.startTime);return t===null?"TBA":new Date(t).toLocaleDateString("en-GB",{timeZone:"Asia/Dhaka",weekday:"long",day:"numeric",month:"long"});};
  function withDayHeadings(list,render){
    let last="";
    return list.map(m=>{const day=dayKey(m),head=day!==last?"<h3 class='day-heading'>"+esc(day==="TBA"?"Date to be announced":day)+"</h3>":"";last=day;return head+render(m);}).join("");
  }
  let scheduleLimit=12,resultLimit=8,competitionFilter="all";
  function competitionChips(matches){
    const seen=new Map();
    matches.forEach(m=>{const name=String(m.competition||"").trim();if(name&&!seen.has(name))seen.set(name,safeUrl(m.competitionLogo));});
    if(seen.size<2) return "";
    if(competitionFilter!=="all"&&!seen.has(competitionFilter)) competitionFilter="all";
    const chip=(value,label,url)=>"<button type='button' class='comp-chip"+(competitionFilter===value?" active":"")+"' data-comp='"+esc(value)+"' aria-pressed='"+(competitionFilter===value)+"'>"+(url?"<img src='"+esc(url)+"' alt='' loading='lazy' referrerpolicy='no-referrer' onerror='this.remove()'>":"")+esc(label)+"</button>";
    return chip("all","All competitions","")+[...seen].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,url])=>chip(name,name,url)).join("");
  }
  function renderDetail(data) {
    const sport=document.body.dataset.sportDetail; if(!sport) return;
    const current=data?.sports?.[sport]||{}, all=dedupe(current.matches);
    const filterEl=document.querySelector("#competitionFilter");
    if(filterEl){
      const chips=competitionChips(all.filter(m=>verifiedStatus(m,data,sport)!=="unavailable"));
      filterEl.innerHTML=chips; filterEl.hidden=!chips;
      filterEl.querySelectorAll("[data-comp]").forEach(btn=>btn.addEventListener("click",()=>{competitionFilter=btn.dataset.comp;scheduleLimit=12;resultLimit=8;renderDetail(data);}));
    }
    const matches=competitionFilter==="all"?all:all.filter(m=>String(m.competition||"").trim()===competitionFilter);
    const live=matches.filter(m=>verifiedStatus(m,data,sport)==="live").sort((a,b)=>matchTime(a)-matchTime(b));
    const results=matches.filter(m=>verifiedStatus(m,data,sport)==="finished"&&(sport!=="football"||footballScoreValid(m))).sort((a,b)=>matchTime(b)-matchTime(a));
    const schedule=matches.filter(m=>verifiedStatus(m,data,sport)==="scheduled"&&(validDate(m.startTime)===null||validDate(m.startTime)>=Date.now())).sort((a,b)=>(validDate(a.startTime)||Number.MAX_SAFE_INTEGER)-(validDate(b.startTime)||Number.MAX_SAFE_INTEGER));
    const updated=validDate(current.fetchedAt)??validDate(data?.updatedAt), note=data?.fetchFailed?"Refresh failed; displaying the last verified snapshot where available.":current.note||(current.coverage==="available"?"Scores and fixtures are supplied by the verified match feed.":"Match feed is temporarily unavailable.");
    void note;
    document.querySelector("#feedStatus").textContent=data?.fetchFailed?"Showing the last saved match information. It will refresh automatically.":updated?"Updated "+timeLabel(new Date(updated).toISOString())+" · All times in Bangladesh time":(current.coverage==="available"?"All times in Bangladesh time":"Match information is temporarily unavailable.");
    const word=sport==="football"?"football":"cricket";
    // Sections appear only when they have matches; an empty "Live Now" box looks unfinished.
    const show=(id,on)=>{const node=document.querySelector(id);if(node)node.hidden=!on;};
    const nothing=!live.length&&!results.length&&!schedule.length;
    show("#liveSection",live.length>0);
    document.querySelector("#liveMatches").innerHTML=live.map(m=>matchRow(m,sport,"live",data)).join("");
    show("#resultsSection",results.length>0);
    const shownResults=results.slice(0,resultLimit);
    document.querySelector("#recentResults").innerHTML=withDayHeadings(shownResults,m=>matchRow(m,sport,"result",data))+(results.length>resultLimit?"<button class='load-more' type='button' id='loadMoreResults'>Show more results</button>":"");
    show("#scheduleSection",schedule.length>0||nothing);
    const shown=schedule.slice(0,scheduleLimit), scheduleEl=document.querySelector("#scheduleMatches");
    scheduleEl.innerHTML=shown.length?withDayHeadings(shown,m=>matchRow(m,sport,"schedule",data))+(schedule.length>scheduleLimit?"<button class='load-more' type='button' id='loadMore'>Show more matches</button>":""):"<div class='empty-state'>No "+word+" matches are listed right now. Fixtures and scores appear here automatically as soon as the verified feed has them.</div>";
    document.querySelector("#scheduleCount").textContent=schedule.length?schedule.length+" scheduled":"";
    const button=document.querySelector("#loadMore");
    if(button) button.addEventListener("click",()=>{scheduleLimit+=12;renderDetail(data);});
    const more=document.querySelector("#loadMoreResults");
    if(more) more.addEventListener("click",()=>{resultLimit+=8;renderDetail(data);});
  }
  function updateCountdowns(){document.querySelectorAll("[data-countdown]").forEach(node=>{node.textContent=countdown(node.dataset.countdown);});}
  const ESPN_LEAGUES={"English Premier League":"eng.1","Spanish LALIGA":"esp.1","Italian Serie A":"ita.1","German Bundesliga":"ger.1","French Ligue 1":"fra.1",
    "UEFA Champions League":"uefa.champions","UEFA Europa League":"uefa.europa","UEFA Conference League":"uefa.europa.conf","International Friendly":"fifa.friendly",
    "AFC Champions League Elite":"afc.champions","AFC Champions League Two":"afc.cup","Indian Super League":"ind.1"};
  const espnState=(status)=>{const t=status?.type||{},n=String(t.name||"").toUpperCase(),st=String(t.state||"");
    if(/POSTPONED|DELAYED/.test(n))return "postponed";if(/CANCEL/.test(n))return "cancelled";if(/ABANDON|SUSPENDED/.test(n))return "abandoned";
    if(st==="post"&&t.completed)return "finished";if(st==="in")return "live";if(st==="pre")return "scheduled";return "unavailable";};
  const ymd=(ms)=>new Date(ms).toISOString().slice(0,10).replace(/-/g,"");
  // Matches near kick-off or in play get live scores straight from the public ESPN scoreboard (CORS-enabled),
  // because GitHub's scheduler only refreshes the published snapshot a few times a day.
  async function overlayLiveFootball(data){
    const football=data?.sports?.football; if(!football||!Array.isArray(football.matches)) return false;
    const now=Date.now(), leagueOf=m=>m.league||ESPN_LEAGUES[m.competition]||"";
    const due=football.matches.filter(m=>String(m.id||"").startsWith("espn-")&&leagueOf(m)&&validDate(m.startTime)!==null&&
      now>=validDate(m.startTime)-10*60000&&now<=validDate(m.startTime)+3.5*3600000&&m.status!=="finished");
    if(!due.length) return false;
    const jobs=new Map(); due.forEach(m=>{const day=ymd(validDate(m.startTime));jobs.set(leagueOf(m)+"|"+day,[leagueOf(m),day]);});
    const byId=new Map(football.matches.map(m=>[String(m.id),m])); let changed=false;
    await Promise.all([...jobs.values()].map(async([league,day])=>{
      try{
        const r=await fetch("https://site.api.espn.com/apis/site/v2/sports/soccer/"+encodeURIComponent(league)+"/scoreboard?dates="+day,{cache:"no-store"});
        if(!r.ok) return; const payload=await r.json();
        for(const e of payload?.events||[]){
          const m=byId.get("espn-"+e.id); if(!m) continue;
          const comp=(e.competitions||[])[0]||{}, sides={}; (comp.competitors||[]).forEach(c=>{sides[c.homeAway]=c;});
          const status=espnState(e.status||comp.status), goal=v=>{const n=Number(v);return v!==""&&v!=null&&Number.isInteger(n)&&n>=0?n:null;};
          m.status=status;
          if(status==="live"||status==="finished"){
            const hs=goal(sides.home?.score),as=goal(sides.away?.score);
            if(hs!==null&&as!==null){m.homeScore=hs;m.awayScore=as;}
            m.clock=status==="live"?String(e.status?.type?.shortDetail||"").slice(0,16):null;
            const ids={[String(sides.home?.team?.id)]:"home",[String(sides.away?.team?.id)]:"away"}, lists={home:[],away:[]};
            (comp.details||[]).filter(d=>d.scoringPlay&&!d.shootout).forEach(d=>{const side=ids[String(d.team?.id)];const who=(d.athletesInvolved||[]).map(a=>a.displayName).filter(Boolean).join(", ");
              if(side&&who) lists[side].push((who+" "+(d.clock?.displayValue||"")).trim()+(d.ownGoal?" (OG)":d.penaltyKick?" (pen)":""));});
            m.homeScorers=lists.home.slice(0,8);m.awayScorers=lists.away.slice(0,8);
            if(status==="finished"&&m.homeScore!=null) m.winner=m.homeScore>m.awayScore?m.homeTeam:m.awayScore>m.homeScore?m.awayTeam:"Draw";
          }
          m.liveCheckedAt=new Date().toISOString(); changed=true;
        }
      }catch(error){/* Keep the published snapshot. */}
    }));
    return changed;
  }
  let inFlight=false,cachedData=null;
  async function refresh(){
    if(inFlight||document.hidden)return; inFlight=true;
    try{
      const response=await fetch("/data/sports.json?ts="+Date.now(),{cache:"no-store"});
      if(!response.ok)throw new Error("HTTP "+response.status);
      const data=await response.json(); if(!data||typeof data!=="object")throw new Error("Invalid sports data");
      cachedData=data;renderHome(data);renderDetail(data);
      if(await overlayLiveFootball(data)&&cachedData===data){renderHome(data);renderDetail(data);}
    }catch(error){
      console.error("Sports data refresh failed",error);
      const updated=document.querySelector("#feedUpdated"),status=document.querySelector("#feedStatus");
      const fallback=cachedData?{...cachedData,fetchFailed:true}:{sports:{},fetchFailed:true};
      if(cachedData||!document.querySelector("[data-static-ready]")){
        renderHome(fallback);renderDetail(fallback);
      }else{
        const info=document.querySelector("#feedUpdated")||document.querySelector("#feedStatus");
        if(info) info.textContent="Live refresh failed. Showing the last verified match snapshot; live status is unavailable.";
      }
      if(updated&&!cachedData)updated.textContent="Sports information is temporarily unavailable. Please try again later.";
      if(status&&!cachedData)status.textContent="Sports information is temporarily unavailable. Please try again later.";
    }finally{inFlight=false;}
  }
  refresh();updateCountdowns();window.setInterval(updateCountdowns,1000);window.setInterval(refresh,REFRESH_MS);
  window.setInterval(async()=>{if(cachedData&&!document.hidden){await overlayLiveFootball(cachedData);renderHome(cachedData);renderDetail(cachedData);}},60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
})();

/* Anonymous aggregate page-view and active-time counters; never inspect reading content. */
(() => {
  if (typeof document.getElementById !== 'function' || typeof document.createElement !== 'function') return;
  if (document.querySelector('script[src^="/usage.js"]') || document.getElementById('walid-section-usage')) return;
  const script = document.createElement('script');
  script.id = 'walid-section-usage';
  script.src = '/usage.js?v=20261122-section-analytics';
  script.async = true;
  document.head.append(script);
})();
