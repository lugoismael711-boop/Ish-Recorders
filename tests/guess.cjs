// where nothing is saved: the guess of where to stand, from the stations' entrances. node tests/guess.cjs <width> [known|trip|looks]
const { chromium } = require("playwright"), assert=require("assert"), http=require("http"), fs=require("fs"), path=require("path");
const S=process.env.S||require("os").tmpdir(), T=path.join(__dirname,"../train"), W=Number(process.argv[2]||393), PARTS=process.argv[3]?[process.argv[3]]:["known","trip","looks"];
const srv=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");if(u.pathname.startsWith("/api/")){r.statusCode=404;return r.end();}const f=path.join(T,u.pathname==="/"?"index.html":u.pathname);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader("Content-Type",{".css":"text/css",".js":"text/javascript",".json":"application/json",".html":"text/html"}[path.extname(f)]||"application/octet-stream");r.end(fs.readFileSync(f));});
const base=Math.ceil(Date.now()/6e4)*6e4, iso=(m)=>new Date(base+m*6e4).toISOString(), walk=(s)=>({travelMode:"WALK",staticDuration:s+"s"});
const COLOR={1:"#d82233",2:"#d82233",4:"#009952",A:"#0062cf",D:"#eb6800",L:"#7c858c"};
const DOORS={driggs:[40.71675,-73.9553],bedford:[40.7178,-73.9583],firstAv:[40.7312,-73.9833],avenueA:[40.7296,-73.9805],n96:[40.7946,-73.972],s94:[40.7928,-73.9736]};
(async()=>{
  await new Promise((r)=>srv.listen(0,r)); const url=`http://localhost:${srv.address().port}/`, b=await chromium.launch(), errs=[];
  const open=async(route,home)=>{ const c=await b.newContext({serviceWorkers:"block",viewport:{width:W,height:852},deviceScaleFactor:2,locale:"en-US",timezoneId:"America/New_York",geolocation:{latitude:40.80,longitude:-73.97},permissions:["geolocation"]});
    await c.addInitScript((home)=>{if(localStorage.getItem("trainhome.key"))return;localStorage.setItem("trainhome.home","H");localStorage.setItem("trainhome.key","K");if(home)localStorage.setItem("trainhome.spots",JSON.stringify({H:home}));},home);
    const p=await c.newPage();p.setDefaultTimeout(20000);p.on("pageerror",(e)=>errs.push(e.message)); const state={route,masks:[]};
    await p.route(/^https:/,(r)=>{const q=r.request();if(!state.route||!q.url().includes("computeRoutes"))return r.abort();state.masks.push(q.headers()["x-goog-fieldmask"]);r.fulfill({json:{routes:q.postDataJSON().travelMode==="TRANSIT"?[state.route]:[]}});});
    await p.goto(url,{waitUntil:"load"}); return {p,c,state}; };
  // rides by station name: [line, from, to]
  const ask=(p,cases)=>p.evaluate(async(cases)=>{const data=await window.trainLive.kit.loadStations(), L=(s)=>({name:s.name,location:{latLng:{latitude:s.at[0],longitude:s.at[1]}}}), at=(line,name)=>{const s=data.stations.find((x)=>x.name===name&&x.lines.includes(line));if(!s)throw new Error(`${line} ${name}`);return L(s);};
    const ride=([line,from,to,type="SUBWAY"])=>({headsign:"x",stopDetails:{departureStop:Array.isArray(from)?{name:"x",location:{latLng:{latitude:from[0],longitude:from[1]}}}:at(line,from),arrivalStop:Array.isArray(to)?{name:"y",location:{latLng:{latitude:to[0],longitude:to[1]}}}:at(line,to)},transitLine:{nameShort:line,agencies:[{name:line==="PATH"?"PATH":"MTA New York City Transit"}],vehicle:{type}}});
    const said=[]; for(const {r,next,end} of cases){const t=ride(r), n=next&&{t:ride(next)}; const {on}=window.trainSpots.spotsFor(t,n,{home:true},end); await window.trainGuess.placeFor(t,n,end).catch(()=>{}); await new Promise((d)=>setTimeout(d));
      document.body.append(on); said.push(on.innerText.replace(/\n+/g," | ")+(on.querySelector(".train")?" "+[...on.querySelectorAll(".train > *")].map((x)=>x.className?"X":"-").join(""):"")); on.remove();} return said;},cases);
  if(PARTS.includes("known")){ const {p}=await open(null);
    const FROM=" | Our guess from the map: ", want=[
      // which end of these stations has which street is well known
      [{r:["L","1 Av","Bedford Av"],end:DOORS.driggs},`Try cars 1–3 of 8 for your exit${FROM}toward the front. XXX-----`],[{r:["L","1 Av","Bedford Av"],end:DOORS.bedford},`Try cars 6–8 of 8 for your exit${FROM}toward the back. -----XXX`],
      [{r:["L","Lorimer St","Bedford Av"],end:DOORS.driggs},`Try cars 6–8 of 8 for your exit${FROM}toward the back. -----XXX`],[{r:["L","Bedford Av","1 Av"],end:DOORS.firstAv},`Try cars 1–3 of 8 for your exit${FROM}toward the front. XXX-----`],
      [{r:["L","Bedford Av","1 Av"],end:DOORS.avenueA},`Try cars 6–8 of 8 for your exit${FROM}toward the back. -----XXX`],[{r:["1","103 St","96 St"],end:DOORS.s94},`Try cars 1–3 of 10 for your exit${FROM}toward the front. XXX-------`],
      // changing across the platform, by a crossing, and where it's too big to say
      [{r:["D","167 St","125 St"],next:["A","125 St","Chambers St"]},"Any car works for the A, at the same platform"],[{r:["2","Chambers St","96 St"],next:["1","96 St","103 St"]},"Any car works for the 1, at the same platform"],
      [{r:["M","Myrtle Av","Marcy Av"],next:["J","Marcy Av","Bowery"]},"Any car works for the J, at the same platform"],[{r:["A","59 St-Columbus Circle","14 St"],next:["L","8 Av","Bedford Av"]},`Try cars 1–3 of 10 for the L${FROM}toward the front. XXX-------`],
      [{r:["2","Chambers St","Fulton St"],next:["A","Fulton St","High St"]},""],[{r:["2","14 St","Chambers St"],next:["PATH",[40.71271,-74.01193],[40.71676,-74.03238]]},""],[{r:["PATH",[40.71271,-74.01193],[40.71676,-74.03238]],end:[40.717,-74.033]},""],
      // the way out by the bus, and nothing without a place to go
      [{r:["L","1 Av","Bedford Av"],next:["B62",DOORS.driggs,[40.72,-73.95],"BUS"]},`Try cars 1–3 of 8 for the B62 bus${FROM}toward the front. XXX-----`],[{r:["L","1 Av","Bedford Av"]},""],
    ];
    const got=await ask(p,want.map(([c])=>c)); want.forEach(([c,text],i)=>assert.equal(got[i],text,JSON.stringify(c)));
    const [d]=await ask(p,[{r:["D","Fordham Rd","Tremont Av"],end:[40.8520,-73.9040]}]); console.log(W,"a train that comes in two sizes:",d); assert(/^Try cars \d–\d of 8 for your exit \| Our guess from the map: .* If it has 10 cars, try \d+–\d+\. /.test(d));
    console.log(W,"known OK"); }
  if(PARTS.includes("trip")||PARTS.includes("looks")){
    const L=([latitude,longitude])=>({latLng:{latitude,longitude}}), ride=(n,from,fl,to,tl,d,a)=>({travelMode:"TRANSIT",transitDetails:{headsign:"x",stopDetails:{departureStop:{name:from,location:L(fl)},arrivalStop:{name:to,location:L(tl)},departureTime:iso(d),arrivalTime:iso(a)},stopCount:4,transitLine:{nameShort:n,color:COLOR[n],textColor:"#fff",agencies:[{name:"MTA New York City Transit"}],vehicle:{type:"SUBWAY"}}}});
    const route=(end)=>({legs:[{startLocation:L([40.8,-73.97]),...(end&&{endLocation:L(end)}),steps:[walk(200),ride("A","59 St-Columbus Circle",[40.768296,-73.981736],"14 St",[40.740893,-74.00169],12,20),walk(120),ride("L","8 Av",[40.739777,-74.002578],"1 Av",[40.730953,-73.981628],24,33),walk(240)]}]});
    const stands=(p)=>p.$$eval("#best .ends .stand",(l)=>l.map((x)=>[...x.childNodes].map((n)=>(n.className==="sub"?" | ":"")+n.textContent).join(""))), ready=(p)=>p.waitForFunction(()=>[...document.querySelectorAll("#best .stand")].filter((s)=>s.textContent).length===2);
    const toL="Try cars 1–3 of 10 for the L | Our guess from the map: toward the front.", out=(n)=>`Try cars ${n} of 8 for your exit | Our guess from the map: toward the ${n==="1–3"?"front":"back"}.`;
    const {p,state}=await open(route(DOORS.avenueA)); await ready(p); assert.deepEqual(await stands(p),[toL,out("1–3")]); assert(state.masks.some((m)=>m.includes("routes.legs.endLocation")));
    if(PARTS.includes("trip")){
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0); const bars=await p.$$eval("#best .stand .maybe",(l)=>l.map((x)=>getComputedStyle(x).backgroundImage.slice(0,25))); assert.equal(bars.length,6); assert(bars.every((x)=>x==="repeating-linear-gradient"));
      await p.locator("#best").screenshot({path:`${S}/guess-${W}.png`});
      // saving a spot takes the guess's place, and taking it away brings the guess back
      const off=p.locator("#best .ends").nth(1).locator(".end").nth(1); await off.locator(".link",{hasText:"Save where to stand"}).click(); assert.equal(await off.locator('.picker a[href*="openstreetmap.org/copyright"]').count(),1); await p.locator("#best .ends").nth(1).screenshot({path:`${S}/guess-open-${W}.png`}); await off.locator(".picker .cars button").nth(1).click(); assert(/^Board car 2 of 8 for your exit/.test((await stands(p))[1])); await off.locator(".picker .cars button").nth(1).click(); assert.equal((await stands(p))[1],out("1–3")); await off.locator(".link",{hasText:"Done"}).click();
      // on hold it stays, also after the app is opened again without service
      await p.locator("#best .hold").click(); await p.waitForSelector("#heldBar:not([hidden]), #best .tick"); await ready(p); assert.deepEqual(await stands(p),[toL,out("1–3")]); state.route=null; await p.reload({waitUntil:"load"}); await ready(p); assert.deepEqual(await stands(p),[toL,out("1–3")]);
      // without an end in Google's answer, by where home is
      const {p:q}=await open(route(null),DOORS.firstAv); await ready(q); assert.deepEqual(await stands(q),[toL,out("6–8")]);
      // the station lists can't be reached: the directions work as before
      const {p:r,c}=await open(null); await c.route("**/platforms.json",(x)=>x.abort()); assert.deepEqual(await ask(r,[{r:["L","1 Av","Bedford Av"],end:DOORS.driggs}]),[""]);
      console.log(W,"trip OK"); }
    if(PARTS.includes("looks")){ const looks=[...new Set(fs.readdirSync(T).filter((f)=>f.endsWith(".css")).flatMap((f)=>[...fs.readFileSync(`${T}/${f}`,"utf8").matchAll(/data-era="([\w-]+)"/g)].map((m)=>m[1])))]; assert.equal(looks.length,18); console.log(W,looks.length,"looks");
      const lum=(c)=>{const [r,g,b]=c.map((v)=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}, worst=[];
      for(const look of ["",...looks]){ const seen=await p.evaluate((look)=>{ if(look)document.documentElement.dataset.era=look; else delete document.documentElement.dataset.era; const rgb=(c)=>{const x=document.createElement("canvas").getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,1,1);x.fillStyle=c;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].slice(0,3);}; const m=document.querySelector("#best .stand .maybe"), root=getComputedStyle(m); return {accent:rgb(root.getPropertyValue("--accent")),car:rgb(getComputedStyle(m.parentElement.lastChild).backgroundColor)}; },look); const [x,y]=[lum(seen.accent),lum(seen.car)].sort((a,b)=>b-a); worst.push([(x+.05)/(y+.05),look||"plain"]); await p.locator("#best .stand").first().screenshot({path:`${S}/guess-look-${look||"plain"}.png`}); }
      worst.sort((a,b)=>a[0]-b[0]); console.log(W,"accent against the other cars, least:",worst.slice(0,4).map(([n,l])=>`${l} ${n.toFixed(1)}`).join(", ")); console.log(W,"looks OK"); }
  }
  assert.deepEqual(errs,[]); console.log(W,"ALL OK"); process.exit(0);
})().catch((e)=>{console.log(W,"FAILED",e.stack.slice(0,1200));process.exit(1);});
