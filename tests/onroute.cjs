// "Trains on your route": while a route is held, the trains that fit it are at the top of Next trains, and tapping one puts it in the route
const { chromium } = require("playwright"), assert=require("assert"), http=require("http"), fs=require("fs"), path=require("path");
const S=process.env.S||require("os").tmpdir(), T=require("path").join(__dirname,"../train"), W=Number(process.argv[2]||393), PART=process.argv[3]||"all";
const srv=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");if(u.pathname.startsWith("/api/"))return require(T+u.pathname+".js")(q,r);const f=path.join(T,u.pathname==="/"?"index.html":u.pathname);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json"}[path.extname(f)]||"application/octet-stream");r.end(fs.readFileSync(f));});
const L=(a,b)=>({latLng:{latitude:a,longitude:b}}), base=Math.ceil(Date.now()/6e4)*6e4, iso=m=>new Date(base+m*6e4).toISOString(), walk=s=>({travelMode:"WALK",staticDuration:s+"s"});
const ride=(n,color,agency,type,sign,from,fl,to,tl,d,a,stops)=>({travelMode:"TRANSIT",transitDetails:{headsign:sign,stopDetails:{departureStop:{name:from,location:fl},arrivalStop:{name:to,location:tl},departureTime:iso(d),arrivalTime:iso(a)},stopCount:stops,transitLine:{nameShort:n,name:n,color,textColor:"#fff",agencies:[{name:agency}],vehicle:{type,name:{text:type}}}}});
const MTA="MTA New York City Transit", s167=L(40.833771,-73.91844), s125=L(40.811109,-73.952343), cham=L(40.714111,-74.008585), wtc=L(40.71271,-74.01193), ep=L(40.71676,-74.03238), epl=L(40.716,-74.0339), mlk=L(40.712008,-74.077323);
const path2=(d)=>ride("PATH","#65c100","Port Authority Trans-Hudson Corporation","HEAVY_RAIL","Hoboken","World Trade Center",wtc,"Exchange Place",ep,d,d+3,1);
const rides=()=>[walk(720),ride("D","#eb6800",MTA,"SUBWAY","Coney Island-Stillwell Av","167 St",s167,"125 St",s125,14,24,4),walk(20),ride("A","#0062cf",MTA,"SUBWAY","Far Rockaway-Mott Av","125 St",s125,"Chambers St",cham,26,47,7),walk(420),path2(62),walk(240),ride("HBLR","#007c85","NJ TRANSIT RAIL","TRAM","HBLR West Side Avenue","Exchange Place",epl,"MLK Drive",mlk,75,88,6),walk(180)];
const at=(x)=>({latitude:x.latLng.latitude,longitude:x.latLng.longitude,accuracy:20});
(async()=>{
  await new Promise(r=>srv.listen(0,r)); const url=`http://localhost:${srv.address().port}/`, b=await chromium.launch(), errs=[]; let asked=0, slow=null;
  let near=false; const open=async(hours=0)=>{
    const c=await b.newContext({serviceWorkers:"block",viewport:{width:W,height:852},deviceScaleFactor:2,locale:"en-US",timezoneId:"America/New_York",permissions:["geolocation"]});
    c.where={latitude:40.8361,longitude:-73.9095,accuracy:20}; await c.exposeFunction("__where",()=>c.where); // the browser's own keeps a place for a minute of real time
    await c.addInitScript(()=>{navigator.geolocation.getCurrentPosition=(ok)=>window.__where().then(coords=>ok({coords})); if(localStorage.getItem("trainhome.key"))return;localStorage.setItem("trainhome.home","H");localStorage.setItem("trainhome.key","K");localStorage.setItem("trainhome.destinations",JSON.stringify([{name:"Findley",address:"1 Test Ave, Bronx, NY",usual:true},{name:"Site 9",address:"9 Site St, Queens, NY"}]));});
    const p=await c.newPage();p.setDefaultTimeout(15000);p.on("pageerror",e=>errs.push(e.message)); await p.clock.install({time:new Date(Date.now()+hours*36e5)});
    await p.route(/^https:/,async r=>{const q=r.request();if(!q.url().includes("computeRoutes"))return r.abort();const d=q.postDataJSON(); if(d.travelMode==="TRANSIT")asked+=1; if(slow&&d.travelMode==="TRANSIT")await slow;
      const from=((d.origin.location||{}).latLng||{}).latitude, isPath=d.travelMode==="TRANSIT"&&Math.abs((from||0)-40.7127)<.002; const now=d.departureTime?Math.ceil((Date.parse(d.departureTime)-base)/6e4):0;
      if(near) return r.fulfill({json:{routes:d.travelMode==="TRANSIT"?[]:[{duration:"900s",distanceMeters:1200,warnings:["Use caution"],legs:[{startLocation:L(40.8361,-73.9095),endLocation:L(40.83,-73.918),steps:["Head north on Findlay Ave","Turn left onto E 167 St","Turn right onto Grand Concourse"].map(t=>({distanceMeters:400,navigationInstruction:{instructions:t}}))}]}]}});
      r.fulfill({json:{routes:d.travelMode!=="TRANSIT"?[]:isPath?[{legs:[{startLocation:wtc,steps:[path2(now+4)]}]}]:[{legs:[{startLocation:s167,steps:rides()}]}]}});});
    await p.route(/api\/express/,r=>r.fulfill({json:{rides:null}})); // no quicker way, so the trip is always the same one
    await p.goto(url,{waitUntil:"domcontentloaded"}); return {c,p};
  };
  const settled=p=>p.waitForFunction(()=>/^Updated/.test(document.querySelector("#status").textContent));
  const text=async(p,s="#best")=>(await p.innerText(s)).replace(/\s*\n+\s*/g," | "), wide=async p=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,"too wide");
  const steps=p=>p.$$eval("#best .steps > li",l=>l.map(x=>(x.querySelector(".tick").checked?"x":"-")+(x.className==="now"?"!":"")).join(" "));
  const tick=(p,i)=>p.locator("#best .tick").nth(i).click(), box=p=>p.locator("#best .hold input"), head=p=>p.innerText("#best .leave");
  const board=async p=>{await p.click("#trainsTab"); await p.waitForSelector("#onRoute .pick",{timeout:40000});};
  const rows=p=>p.$$eval("#onRoute .pick",l=>l.map(x=>({line:x.querySelector(".pill").textContent,at:x.querySelector("b").textContent,about:x.querySelector("small").textContent,by:x.querySelector(".by").textContent,own:x.ariaPressed==="true"})));
  const say=l=>l.map(r=>`${r.line} ${r.at} (${r.about}) ${r.by}`).join(" | "), cards=p=>p.$$eval("#onRoute .leg",l=>l.map(x=>x.innerText.replace(/\s*\n+\s*/g," ")+(x.ariaExpanded==="true"?" [open]":"")));
  const held=p=>p.evaluate(()=>JSON.parse(localStorage.getItem("trainhome.held"))), stops=h=>h.trip.parts.filter(x=>x.t).map(x=>({line:x.t.transitLine.nameShort,from:x.t.stopDetails.departureStop.name,to:x.t.stopDetails.arrivalStop.name,leave:Date.parse(x.t.stopDetails.departureTime),arrive:Date.parse(x.t.stopDetails.arrivalTime)}));
  const inOrder=list=>assert(list.every((r,i)=>r.arrive>=r.leave&&(!i||r.leave>=list[i-1].arrive)),"out of order "+JSON.stringify(list));
  // the held trip some minutes earlier, as if they're on their way
  const earlier=async(p,min)=>{await p.evaluate(m=>{const h=JSON.parse(localStorage.getItem("trainhome.held"))||{}, back=v=>new Date(Date.parse(v)-m*6e4).toISOString(); for(const x of h.trip.parts) if(x.t){const d=x.t.stopDetails;d.departureTime=back(d.departureTime);d.arrivalTime=back(d.arrivalTime);} h.trip.leaveBy=back(h.trip.leaveBy);h.trip.arriveBy=back(h.trip.arriveBy); localStorage.setItem("trainhome.held",JSON.stringify(h));},min); await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick");};
  const parts={
    async choose(){
      const {c,p}=await open(); await settled(p); await p.click("#trainsTab"); assert(await p.isHidden("#onRoute"),"nothing is held"); await p.click("#homeTab"); await settled(p); await p.locator("#best .hold").click(); await board(p);
      const list=await rows(p); console.log(W,say(list)); console.log(W,(await cards(p)).join(" | ")); assert(list.length>=2); for(const r of list) assert.match(r.by,/home \d+:\d\d/); assert(list.filter(r=>r.own).length<=1); assert.equal((await cards(p)).length,4); assert.match((await cards(p))[0],/167 St .*\[open\]$/);
      await wide(p); await p.locator("#finder").screenshot({path:`${S}/onroute-${W}.png`});
      const i=list.findLastIndex(r=>!r.own), before=await held(p); await p.locator("#onRoute .pick").nth(i).click(); assert.match(await text(p,"#onRoute"),new RegExp(`Your route now has the ${list[i].line} at ${list[i].at}`));
      const after=await held(p); assert.notDeepEqual(stops(after),stops(before)); inOrder(stops(after)); assert.equal(stops(after)[0].line,list[i].line); assert.equal(await p.evaluate(v=>new Date(v).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}),stops(after)[0].leave),list[i].at); assert.equal(after.done,0);
      const own=(await rows(p)).filter(r=>r.own); assert.equal(own.length,1); assert.equal(own[0].at,list[i].at); assert.match(own[0].by,/^✓ home/);
      await p.waitForTimeout(3500); const now=(await rows(p)).filter(r=>r.own); assert.equal(now.length,1,"its check is gone after a refresh"); assert.equal(now[0].line,list[i].line); console.log(W,"CHOSE",say(now));
      // its directions have that train, also after opening the app again
      await p.click("#heldBar"); assert.match(await text(p),new RegExp(`Get on ${list[i].at}`)); await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); assert.match(await text(p),new RegExp(`Get on ${list[i].at}`)); await wide(p);
      // the other tab hides it, and it's gone once they let go
      await board(p); await p.click("#boardHome"); assert(await p.isHidden("#onRoute")); await p.click("#boardNear"); assert(await p.isVisible("#onRoute")); await p.click("#heldBar"); await p.locator("#best .hold").click(); await settled(p); await p.click("#trainsTab"); assert(await p.isHidden("#onRoute")); await c.close();
    },
    // on the D since 167 St, now at 145 St: the trains there that go on to 125 St or straight to Chambers St
    async along(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); await earlier(p,22); c.where={latitude:40.8245,longitude:-73.9446,accuracy:30}; await board(p);
      const list=await rows(p); console.log(W,"AT 145",say(list)); console.log(W,(await cards(p)).join(" | ")); assert.match((await cards(p))[0],/145 St/); assert(list.some(r=>/A|C/.test(r.line)),"no A or C"); assert(list.every(r=>!/hurry/.test(r.about))); const [soonest]=await p.evaluate(()=>fetch("api/live?stops=A12,D13&feeds=ace,bdfm&calls=1").then(r=>r.json()).then(j=>Object.values(j.departures).flat().filter(d=>d.calls.includes("A15")&&d.at>Date.now()/1000).map(d=>d.at).sort((a,b)=>a-b))); const first=await p.evaluate(v=>new Date(v*1000).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}),soonest); assert.equal(list[0].at,first,"left out a train that comes before"); await wide(p); await p.locator("#finder").screenshot({path:`${S}/onroute-along-${W}.png`});
      const i=list.findIndex(r=>/one less change/.test(r.about)); assert(i>=0,"nothing straight there"); await p.locator("#onRoute .pick").nth(i).click(); const h=await held(p), s=stops(h); console.log(W,"NOW",s.map(r=>`${r.line} ${r.from}>${r.to}`).join(", ")); inOrder(s);
      assert.deepEqual(s.slice(0,2).map(r=>[r.line,r.from,r.to]),[["D","167 St","145 St"],[list[i].line,"145 St","Chambers St"]]); assert.equal(s[2].line,"PATH"); assert.equal(h.done,2); await p.waitForTimeout(3000); assert.equal((await rows(p)).filter(r=>r.own).length,1);
      await p.click("#heldBar"); assert.equal(await steps(p),"x x -! - - - - -"); await p.locator("#best").screenshot({path:`${S}/onroute-held-${W}.png`}); await wide(p); await c.close();
    },
    // underground between stations: the ride after this one is what they need
    async later(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); await earlier(p,20); c.where={latitude:40.79,longitude:-73.9,accuracy:2000}; await board(p); const all=await cards(p); console.log(W,all.join(" | ")); assert.match(all[1],/125 St .*\[open\]$/); console.log(W,"AFTER",say(await rows(p)));
      // PATH: opened by hand, it stays open, and another one is taken
      await p.locator("#onRoute .leg",{hasText:"WTC"}).click(); await p.waitForFunction(()=>document.querySelector("#onRoute .pick .pill")?.textContent==="PATH",null,{timeout:30000}); const list=await rows(p); console.log(W,"PATH",say(list)); await p.clock.fastForward(61000); await p.waitForTimeout(3000); assert.match((await cards(p))[2],/\[open\]$/); assert(list.length>=3); assert(list.every(r=>r.line==="PATH"));
      { const now=await rows(p); await p.locator("#onRoute .pick").last().click(); const s=stops(await held(p)); inOrder(s); assert.equal(s.length,4); assert.equal(s[0].line,"D"); assert.equal(await p.evaluate(v=>new Date(v).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}),s[2].leave),now.at(-1).at); }
      // closed by hand, it stays closed
      await p.locator('#onRoute .leg[aria-expanded="true"]').click(); await p.clock.fastForward(61000); await p.waitForTimeout(1500); assert.equal(await p.locator('#onRoute .leg[aria-expanded="true"]').count(),0); await wide(p); await c.close();
    },
    // no times to be had, nothing that fits, a train marked not preferred, long names
    async edges(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); await p.route(/api\/stops\?all/,r=>r.abort()); await p.click("#trainsTab"); await p.waitForFunction(()=>/Couldn't get the times/.test(document.querySelector("#onRoute").innerText)); assert.equal((await rows(p)).length,0);
      await p.unroute(/api\/stops\?all/); await p.route(/api\/stops\?all/,r=>r.fulfill({json:{trains:[]}})); await p.clock.fastForward(61000); await p.waitForFunction(()=>/Nothing that fits/.test(document.querySelector("#onRoute").innerText));
      const now=Math.floor(Date.now()/1000), train=(line,from,to,a,b)=>({line,ends:to,from,to,leave:now+a*60,arrive:now+b*60,stops:3}); await p.unroute(/api\/stops\?all/); const two=u=>/to=A15/.test(u); // 125 St, else Chambers St
      await p.route(/api\/stops\?all/,r=>r.fulfill({json:{trains:two(r.request().url())?[train("B","D11","A15",7,16),train("D","D11","A15",14,24),train("B","D11","A15",22,31)]:[train("D","D11","A36",14,40)]}}));
      await p.route(/api\/stops\?line=/,r=>{const q=new URL(r.request().url()).searchParams, at=Number(q.get("at")); return r.fulfill({json:{line:q.get("line").split(",")[0],ends:q.get("to"),stops:[{id:q.get("from"),at:at+60},{id:q.get("to"),at:at+20*60}]}});});
      await p.clock.fastForward(61000); await p.waitForSelector("#onRoute .pick"); const list=await rows(p); console.log(W,"PRETEND",say(list)); assert.deepEqual(list.map(r=>r.line),["B","D","D","B"]); assert.match(list[0].about,/if you hurry/); assert.deepEqual(list.map(r=>r.own),[false,true,false,false]); assert.match(list[2].about,/one less change/);
      // a train they don't like is left out, except the one they're on
      await p.click("#heldBar"); await p.locator("#best .station-name:has(.pill)",{hasText:"D"}).first().click(); await p.locator("#best").getByRole("button",{name:"✕ Not preferred"}).click(); await board(p); await p.waitForTimeout(1500); assert.deepEqual((await rows(p)).map(r=>r.line),["B","D","B"]); await wide(p); await c.close();
    },
    // in every look
    async looks(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); await board(p); await p.waitForTimeout(1000);
      const looks=[["",""],...["lover","reputation","debut","showgirl","fearless","speaknow","red","1989","folklore","evermore","midnights","ttpd"].map(e=>[e,"taylor"]),...["sur","tomtom","pump","villarosa","paris","dogs"].map(e=>[e,"vanderpump"])];
      for(const [era,kind] of looks){ await p.evaluate(([era,kind])=>{const d=document.documentElement; if(era){d.dataset.era=era;d.dataset.kind=kind;}else{delete d.dataset.era;delete d.dataset.kind;}},[era,kind]); await p.waitForTimeout(120); await wide(p); const out=await p.$$eval("#onRoute *",l=>l.filter(x=>x.scrollWidth>x.clientWidth+1&&x.clientWidth&&getComputedStyle(x).display!=="inline").map(x=>`${x.className||x.tagName} ${x.textContent} ${x.scrollWidth}>${x.clientWidth}`)); assert.deepEqual(out,[],`${era||"plain"}: ${out}`); await p.locator("#finder").screenshot({path:`${S}/onroute-look-${era||"plain"}-${W}.png`,scale:"css"}); }
      await c.close();
    },
  };
  for(const [name,run] of Object.entries(parts)) if(PART==="all"||PART===name){ await run(); console.log(W,name,"ok"); }
  assert.deepEqual(errs,[]); console.log(W,"ALL OK"); process.exit(0);
})().catch(e=>{console.log(W,"FAILED",e.stack.slice(0,1500));process.exit(1);});
