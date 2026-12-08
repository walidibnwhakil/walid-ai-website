/* Walid AI Islam hub — one current prayer countdown; no persistent location tracking. */
(() => {
  'use strict';
  const card = document.getElementById('prayer-widget');
  if (!card) return;
  const $ = id => document.getElementById(id);
  const divisions = {
    dhaka: {name:'ঢাকা',lat:23.8103,lon:90.4125},
    chattogram: {name:'চট্টগ্রাম',lat:22.3569,lon:91.7832},
    rajshahi: {name:'রাজশাহী',lat:24.3745,lon:88.6042},
    khulna: {name:'খুলনা',lat:22.8456,lon:89.5403},
    barishal: {name:'বরিশাল',lat:22.7010,lon:90.3535},
    sylhet: {name:'সিলেট',lat:24.8949,lon:91.8687},
    rangpur: {name:'রংপুর',lat:25.7439,lon:89.2752},
    mymensingh: {name:'ময়মনসিংহ',lat:24.7471,lon:90.4203}
  };
  const prayerNames = {Fajr:'ফজর',Dhuhr:'যোহর',Asr:'আসর',Maghrib:'মাগরিব',Isha:'এশা'};
  const numeral = value => String(value).replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)]);
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}); 
  const dhakaDay = date => {
    const p=Object.fromEntries(parts.formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  };
  const dhakaTimestamp = (day, clock) => {
    const match=String(clock).match(/^(\d{1,2}):(\d{2})/);
    if(!match)throw Error('Invalid prayer time');
    return new Date(day+'T'+match[1].padStart(2,'0')+':'+match[2]+':00+06:00').getTime();
  };
  const nextDay = day => new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const displayDuration = milli => {
    const s=Math.max(0,Math.ceil(milli/1000));
    return numeral([Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(x=>String(x).padStart(2,'0')).join(':'));
  };
  let point={...divisions.dhaka}, label='ঢাকা', source='division', version=0, schedule=null, minuteDay='', pending=null;
  const dropdown=$('prayer-divisions');
  const locationButton=$('prayer-location');
  const gpsButton=$('prayer-gps');
  const warning=$('prayer-warning');
  const prayerSymbol = card.querySelector('.prayer-spark');

  // Prayer icons: one distinct sky scene per waqt with the same mosque silhouette.
  // Display-only inline SVG; ban=true adds the small red "no prayer" mark used
  // for the prohibited periods.
  function prayerIconSVG(phase,size,ban){
    const T={
      fajr:{top:'#0E1D3B',mid:'#3B5C86',bot:'#F0A27E',land:'#1B2A44',glow:{x:50,y:73,r:44,c:'#FFD3A1',o:.75},stars:[[26,22,1.8],[70,16,1.3],[80,34,1.1],[40,34,1]],venus:[58,26]},
      sunrise:{top:'#5E92BD',mid:'#F4B67E',bot:'#FFE5AE',land:'#35505F',sun:{x:50,y:73,r:15},rays:9,glow:{x:50,y:73,r:40,c:'#FFF0C2',o:.7}},
      dhuhr:{top:'#1C74BE',mid:'#58A9DB',bot:'#C6E6F6',land:'#3A6B86',sun:{x:50,y:35,r:12.5},rays:12,glow:{x:50,y:35,r:34,c:'#FFFFFF',o:.45},clouds:true},
      asr:{top:'#4A86B6',mid:'#E5BE8E',bot:'#FBE0AE',land:'#52695F',sun:{x:70,y:41,r:11.5},rays:10,glow:{x:70,y:41,r:32,c:'#FFF0C2',o:.55},clouds:true},
      maghrib:{top:'#2A2D63',mid:'#C24F6B',bot:'#FF9B5E',land:'#26233F',sun:{x:50,y:72,r:15},rays:0,glow:{x:50,y:72,r:42,c:'#FFC27A',o:.7},stars:[[24,20,1.3],[74,14,1.1],[84,30,.9]]},
      isha:{top:'#08122A',mid:'#14264A',bot:'#2D4670',land:'#0F1B33',moon:true,stars:[[24,26,1.9],[40,18,1.2],[78,22,1.6],[84,44,1.1],[30,46,1]]}
    }[phase]; if(!T) return '';
    const id='pi-'+phase+(ban?'b':''), sz=size||72;
    let s='<svg viewBox="0 0 100 100" width="'+sz+'" height="'+sz+'" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>'+
     '<linearGradient id="'+id+'s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+T.top+'"/><stop offset=".6" stop-color="'+T.mid+'"/><stop offset="1" stop-color="'+T.bot+'"/></linearGradient>'+
     '<radialGradient id="'+id+'g"><stop stop-color="'+(T.glow?T.glow.c:'#fff')+'" stop-opacity="'+(T.glow?T.glow.o:0)+'"/><stop offset="1" stop-color="'+(T.glow?T.glow.c:'#fff')+'" stop-opacity="0"/></radialGradient>'+
     '<radialGradient id="'+id+'u" cx=".35" cy=".3" r=".8"><stop stop-color="#FFFFF4"/><stop offset=".6" stop-color="#FFE9A6"/><stop offset="1" stop-color="#F6B450"/></radialGradient>'+
     '<clipPath id="'+id+'c"><circle cx="50" cy="50" r="48"/></clipPath>'+
     '<mask id="'+id+'m"><rect width="100" height="100" fill="#fff"/><circle cx="64" cy="31" r="15" fill="#000"/></mask></defs>'+
     '<g clip-path="url(#'+id+'c)"><rect width="100" height="100" fill="url(#'+id+'s)"/>';
    if(T.glow) s+='<circle cx="'+T.glow.x+'" cy="'+T.glow.y+'" r="'+T.glow.r+'" fill="url(#'+id+'g)"/>';
    (T.stars||[]).forEach(function(q){var x=q[0],y=q[1],r=q[2];s+='<path d="M'+x+' '+(y-r*2)+'Q'+x+' '+y+' '+(x+r*2)+' '+y+'Q'+x+' '+y+' '+x+' '+(y+r*2)+'Q'+x+' '+y+' '+(x-r*2)+' '+y+'Q'+x+' '+y+' '+x+' '+(y-r*2)+'Z" fill="#FFFFFF" opacity=".9"/>';});
    if(T.venus) s+='<circle cx="'+T.venus[0]+'" cy="'+T.venus[1]+'" r="2.6" fill="#FFF7DC"/><circle cx="'+T.venus[0]+'" cy="'+T.venus[1]+'" r="6" fill="#FFF7DC" opacity=".22"/>';
    if(T.clouds) s+='<g fill="#fff" opacity=".85"><path d="M14 58a7 7 0 0 1 13-3 6 6 0 0 1 10 3Z"/><path d="M68 62a5 5 0 0 1 9-2 5 5 0 0 1 8 2Z" opacity=".8"/></g>';
    if(T.sun){var u=T.sun;
      for(var i=0;i<T.rays;i++){var a=(phase==='sunrise'?Math.PI+Math.PI*(i+.5)/T.rays:2*Math.PI*i/T.rays);var c=Math.cos(a),n=Math.sin(a);
        s+='<path d="M'+(u.x+c*(u.r+4.5)).toFixed(1)+' '+(u.y+n*(u.r+4.5)).toFixed(1)+'L'+(u.x+c*(u.r+10)).toFixed(1)+' '+(u.y+n*(u.r+10)).toFixed(1)+'" stroke="#FFEFB8" stroke-width="2.4" stroke-linecap="round"/>';}
      s+='<circle cx="'+u.x+'" cy="'+u.y+'" r="'+u.r+'" fill="url(#'+id+'u)"/>';}
    if(T.moon) s+='<g mask="url(#'+id+'m)"><circle cx="55" cy="38" r="17" fill="#FBF3DC"/></g>';
    // mosque silhouette (same on every icon)
    s+='<path d="M0 100V76H20C20 66 26 62 29 56C32 62 38 66 38 76H48V70H51V76H62V54L64 50L66 54V76H78V74H100V100Z" fill="'+T.land+'"/>'+
       '<path d="M0 100V84C20 80 32 86 50 84S82 80 100 85V100Z" fill="#000" opacity=".18"/>';
    s+='<circle cx="50" cy="50" r="47.6" stroke="#fff" stroke-opacity=".35" stroke-width="1"/></g>';
    if(ban) s+='<circle cx="80" cy="80" r="15" fill="#D63B3B" stroke="#fff" stroke-width="3.2"/><path d="M72.5 80h15" stroke="#fff" stroke-width="4.4" stroke-linecap="round"/>';
    s+='</svg>';
    return s;
  }
  let activeIcon='';
  function showPrayerIcon(phase){
    if(!prayerSymbol||activeIcon===phase)return;
    const svg=prayerIconSVG(phase,72);
    if(!svg)return;
    activeIcon=phase;
    prayerSymbol.dataset.phase=phase;
    prayerSymbol.innerHTML=svg;
  }
  const warningIcon=card.querySelector('.prayer-warning-icon');
  let activeWarningIcon='';
  function showWarningIcon(phase){
    if(!warningIcon||!phase||activeWarningIcon===phase)return;
    activeWarningIcon=phase;
    warningIcon.innerHTML=prayerIconSVG(phase,46,true);
  }
  function showError(message) {
    $('prayer-current').textContent='সময়সূচি পাওয়া যাচ্ছে না';
    $('prayer-countdown').textContent='—';
    $('prayer-countdown-caption').textContent=message;
    warning.hidden=true;
  }
  async function readDay(day,lat,lon) {
    const date=day.split('-').reverse().join('-');
    const url='https://api.aladhan.com/v1/timings/'+date+'?latitude='+encodeURIComponent(lat)+'&longitude='+encodeURIComponent(lon)+'&method=1&school=1&tune=0,0,0,3,0,3,0,2,0&timezonestring=Asia%2FDhaka';
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8500);
    try {
      const response=await fetch(url,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('HTTP '+response.status);
      const json=await response.json();
      if(json.code!==200||!json.data?.timings)throw Error('Invalid response');
      const t=json.data.timings;
      return Object.fromEntries(['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Sunset','Isha'].map(k=>[k,dhakaTimestamp(day,t[k])]));
    } finally {clearTimeout(timeout);}
  }
  async function load() {
    const request=++version, day=dhakaDay(new Date());
    minuteDay=day;
    $('prayer-place').textContent=label;
    $('prayer-current').textContent='ওয়াক্তের সময় নির্ণয় হচ্ছে…';
    $('prayer-countdown').textContent='--:--:--';
    $('prayer-countdown-caption').textContent='বাংলাদেশ সময়';
    warning.hidden=true;
    const lat=point.lat,lon=point.lon;
    try {
      const [today,tomorrow]=await Promise.all([readDay(day,lat,lon),readDay(nextDay(day),lat,lon)]);
      if(request!==version)return;
      schedule={today,tomorrow,day};tick();
    } catch(error) {
      if(request!==version)return;
      schedule=null;
      showError('ইন্টারনেট সংযোগ বা সময়ের উৎস পরীক্ষা করুন');
    }
  }
  function tick() {
    if(!schedule)return;
    if(dhakaDay(new Date())!==schedule.day){schedule=null;load();return;}
    const now=Date.now(),t=schedule.today,tm=schedule.tomorrow;
    // The Hanafi prohibited periods are related to the sun's position, not
    // three identical fixed prayer intervals. Use the API's solar events.
    // Sunrise / sunset margins are conservative twenty-minute approximations.
    // Dhuhr, Maghrib and Isha carry the Islamic Foundation Bangladesh
    // precautionary minutes (tune=…3…3…2) so they never start earlier than
    // the published national schedule.
    // Zenith follows the midpoint of sunrise and sunset, capped at Dhuhr.
    const minute=60000;
    const sunset=Number.isFinite(t.Sunset)?t.Sunset:t.Maghrib;
    const solarNoon=(t.Sunrise+sunset)/2;
    const middayEnd=Math.min(t.Dhuhr,solarNoon+5*minute);
    const prohibited=[
      {start:t.Sunrise,end:t.Sunrise+20*minute,title:'সূর্যোদয়ের নিষিদ্ধ সময়',icon:'sunrise'},
      {start:solarNoon-5*minute,end:middayEnd,title:'মধ্যাহ্নের নিষিদ্ধ সময়',icon:'dhuhr'},
      {start:sunset-20*minute,end:sunset,title:'সূর্যাস্তের নিষিদ্ধ সময়',icon:'maghrib'}
    ].find(x=>x.end>x.start&&now>=x.start&&now<x.end);
    warning.hidden=!prohibited;
    if(prohibited){
      $('prayer-warning-title').textContent=prohibited.title;
      showWarningIcon(prohibited.icon);
      $('prayer-warning-description').textContent='শেষ হতে '+displayDuration(prohibited.end-now)+' বাকি';
    }
    let title,caption,end,phase;
    if(now<t.Fajr){phase='isha';title='এশা';caption='ফজর শুরু হতে বাকি';end=t.Fajr;}
    else if(now<t.Sunrise){phase='fajr';title='ফজর';caption='সূর্যোদয় হতে বাকি';end=t.Sunrise;}
    else if(now<t.Dhuhr){phase='sunrise';title='এখন কোনো ফরজ নামাজের ওয়াক্ত নয়';caption='যোহর শুরু হতে বাকি';end=t.Dhuhr;}
    else if(now<t.Asr){phase='dhuhr';title='যোহর';caption='আসর শুরু হতে বাকি';end=t.Asr;}
    else if(now<sunset){phase='asr';title='আসর';caption='সূর্যাস্ত হতে বাকি';end=sunset;}
    else if(now<t.Maghrib){phase='maghrib';title='সূর্যাস্ত হয়েছে';caption='মাগরিব শুরু হতে বাকি';end=t.Maghrib;}
    else if(now<t.Isha){phase='maghrib';title='মাগরিব';caption='এশা শুরু হতে বাকি';end=t.Isha;}
    else {phase='isha';title='এশা';caption='পরবর্তী ফজর শুরু হতে বাকি';end=tm.Fajr;}
    showPrayerIcon(phase);
    $('prayer-current').textContent=title;
    $('prayer-countdown-caption').textContent=caption;
    $('prayer-countdown').textContent=displayDuration(end-now);
  }
  function chooseDivision(key){
    if(!Object.hasOwn(divisions,key))return;
    point={...divisions[key]};label=point.name;source='division';
    dropdown.hidden=true;locationButton.setAttribute('aria-expanded','false');
    load();
  }
  dropdown.querySelectorAll('button[data-division]').forEach(b=>b.addEventListener('click',()=>chooseDivision(b.dataset.division)));
  locationButton.addEventListener('click',()=>{
    dropdown.hidden=!dropdown.hidden;
    locationButton.setAttribute('aria-expanded',String(!dropdown.hidden));
  });
  document.addEventListener('click',event=>{
    if(!dropdown.hidden&&!dropdown.contains(event.target)&&!locationButton.contains(event.target)){
      dropdown.hidden=true;locationButton.setAttribute('aria-expanded','false');
    }
  });
  function useGPS() {
    if(!navigator.geolocation){$('prayer-gps-status').textContent='এই ব্রাউজারে GPS পাওয়া যায়নি';return;}
    $('prayer-gps-status').textContent='অবস্থান নির্ণয় হচ্ছে…';
    navigator.geolocation.getCurrentPosition(position=>{
      const {latitude,longitude}=position.coords;
      if(latitude<20||latitude>27||longitude<87||longitude>93){
        $('prayer-gps-status').textContent='বাংলাদেশের বাইরে অবস্থান পাওয়া গেছে; বিভাগ বেছে নিন';
        return;
      }
      point={lat:latitude,lon:longitude};label='বর্তমান অবস্থান';source='gps';
      $('prayer-gps-status').textContent='GPS অবস্থান সক্রিয়';
      load();
    },()=>{
      $('prayer-gps-status').textContent='GPS অনুমতি পাওয়া যায়নি · ঢাকা ব্যবহার হচ্ছে';
    },{enableHighAccuracy:false,timeout:9000,maximumAge:300000});
  }
  gpsButton.addEventListener('click',useGPS);
  load();
  // Previously granted location permissions can be used automatically.
  // Never open a permission prompt on page load.
  if(navigator.permissions?.query){
    navigator.permissions.query({name:'geolocation'}).then(permission=>{
      if(permission.state==='granted'&&source==='division')useGPS();
    }).catch(()=>{});
  }
  setInterval(tick,1000);
})();