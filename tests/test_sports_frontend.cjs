const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source=fs.readFileSync(path.join(__dirname,"../sports/sports.js"),"utf8").split("/* Anonymous aggregate page-view and active-time counters; never inspect reading content. */")[0].trimEnd();
assert(source.trimEnd().endsWith("})();"),"sports IIFE shape changed");
const exposed=source.replace(/\}\)\(\);\s*$/, "globalThis.__sportsTest={statusOf,verifiedStatus,cricketFigures,footballScoreValid,timeLabel,pickFeatured,matchRow,flag,logo,featuredCard,resultLine};})();");
const context={
  Date,console,
  document:{hidden:false,body:{dataset:{}},querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}},
  window:{setInterval(){}},
  fetch:async()=>({ok:true,json:async()=>({sports:{}})})
};
vm.runInNewContext(exposed,context,{filename:"sports.js"});
const t=context.__sportsTest;
assert(t,"sports functions exposed in test sandbox");
const now=Date.now();
const iso=(n)=>new Date(n).toISOString();
const fixture={id:"verified",status:"live",homeTeam:"Bangladesh",awayTeam:"India",startTime:iso(now-600000)};
const fresh={updatedAt:iso(now-60000),sports:{cricket:{coverage:"available"},football:{coverage:"available"}}};
const old={updatedAt:iso(now-3*3600000),sports:fresh.sports};
assert.equal(t.verifiedStatus(fixture,fresh,"cricket"),"live");
assert.equal(t.verifiedStatus(fixture,old,"cricket"),"unavailable","stale feeds cannot advertise live");
assert.equal(t.verifiedStatus(fixture,{...fresh,sports:{cricket:{coverage:"stale"}}},"cricket"),"unavailable");
assert.equal(t.verifiedStatus({...fixture,status:"scheduled"} ,fresh,"cricket"),"unavailable","past kickoff is not a future fixture");
assert.equal(t.statusOf({status:"stale"}),"unavailable");
assert.equal(t.statusOf({status:"abandoned"}),"abandoned");
assert.equal(t.statusOf({status:"unrecognized"}),"unavailable");
assert.equal(t.timeLabel("2026-11-21T14:30:00Z").includes("20:30"),true,"UTC must be shown as Bangladesh time");
assert.equal(t.timeLabel("2026-11-21T14:30:00").includes("Time to be announced"),true,"ambiguous local timestamps must be rejected");
assert.equal(t.flag("West Indies"),"","only validated flag codes become flags");
assert.equal(t.flag("gb-sct"),"https://flagcdn.com/gb-sct.svg","Scotland uses its own saltire, not the UK flag");
assert.equal(t.flag("bd"),"https://flagcdn.com/bd.svg");
assert(t.flag("wic").includes("WestIndiesCricketFlagPre1999.svg"),"West Indies uses its cricket board flag");
assert(t.logo({homeTeam:"West Indies Women",homeFlag:"wic"},"home").includes("WestIndiesCricketFlagPre1999.svg"),"West Indies card shows its flag");
// Every team shows its own identity: flag for national sides, crest for clubs, monogram otherwise.
const nat=t.logo({homeTeam:"Bangladesh",homeFlag:"bd",homeLogo:"https://example.test/wrong.png"},"home");
assert(nat.includes("flagcdn.com/bd.svg")&&!nat.includes("wrong.png"),"national flag wins over provider image");
const club=t.logo({homeTeam:"Arsenal",homeLogo:"https://a.espncdn.com/i/teamlogos/soccer/500/359.png"},"home");
assert(club.includes("359.png")&&club.includes("Arsenal logo"),"club crest is shown");
const none=t.logo({homeTeam:"Inter Kashi",homeLogo:"javascript:alert(1)"},"home");
assert(!none.includes("<img")&&none.includes(">IK<"),"unsafe or missing logos fall back to a monogram");
assert.equal(t.resultLine({homeTeam:"A",awayTeam:"B",winner:"Draw"},"football"),"Draw","draws are shown");
assert.equal(t.resultLine({homeTeam:"A",awayTeam:"B",winner:"B",penalties:"4–3"},"football"),"B won on penalties");
assert.equal(t.footballScoreValid({homeScore:0,awayScore:0}),true);
assert.equal(t.footballScoreValid({homeScore:1,awayScore:null}),false);
const cr={
  homeTeam:"Pakistan Women",awayTeam:"Ireland Women",status:"finished",
  startTime:"2026-11-20T09:15:00Z",winner:"Ireland Women",
  innings:[{team:"pakistan women Inning 1",runs:107,wickets:10,overs:18.4},
           {team:"Pakistan Women,Ireland Women Inning 1",runs:111,wickets:1,overs:13.2}]
};
const figures=t.cricketFigures(cr);
assert.equal(figures.homeScore,"107/10");
assert.equal(figures.awayScore,null,"provider combined team labels must not be assigned to away team");
assert.equal(figures.winner,"Ireland Women");
const html=t.matchRow(cr,"cricket","result",fresh);
assert(html.includes("107/10"));
assert(!html.includes("111/1"));
assert(html.includes("Ireland Women won"));
assert(html.includes("Full team-attributed innings scores"));
const fetchedFresh={updatedAt:iso(now-3*3600000),sports:{cricket:{coverage:"available",fetchedAt:iso(now-60000)}}};
assert.equal(t.verifiedStatus(fixture,fetchedFresh,"cricket"),"live","per-sport fetchedAt drives live freshness");
const crLive={...cr,status:"live",winner:null,startTime:iso(now-3600000),innings:[{team:"Pakistan Women Inning 1",runs:107,wickets:10},{team:"Ireland Women Inning 1",runs:60,wickets:1}]};
const home=t.featuredCard("cricket","Cricket","🏏",{updatedAt:iso(now-60000),sports:{cricket:{coverage:"available",matches:[crLive]}}});
assert(home.includes("107/10")&&home.includes("60/1"),"cricket home card shows live scores, not just VS");
const comp=t.matchRow({homeTeam:"A",awayTeam:"B",status:"scheduled",startTime:iso(now+86400000),competition:"Premier League",competitionLogo:"https://a.espncdn.com/i/leaguelogos/soccer/500/23.png"},"football","schedule",fresh);
assert(comp.includes("leaguelogos/soccer/500/23.png"),"league logo is shown next to the competition");
const noFuture=t.pickFeatured([{...fixture,status:"scheduled",startTime:iso(now-180000)}],fresh,"football");
assert.equal(noFuture,null);
console.log("Sports frontend regression tests passed: freshness, classification, BDT, flags, scoring and fallback.");
