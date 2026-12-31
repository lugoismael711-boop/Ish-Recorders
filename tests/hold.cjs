// holding on to a route: it stays, its steps are checked off by hand and by location, and it moves to the next trains after a missed one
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
  const hidden=async p=>{assert(await p.isHidden("#othersWrap"));assert(await p.isHidden("#moreWays"));};
  const back=async p=>{await p.evaluate(()=>{const set=v=>{Object.defineProperty(document,"visibilityState",{value:v,configurable:true});document.dispatchEvent(new Event("visibilitychange"));};set("hidden");window.__set=set;});};
  const parts={
    async steps(){
      const {c,p}=await open(); await settled(p); assert.equal(await box(p).isChecked(),false); assert.equal(await p.locator("#best .tick").count(),0); assert(await p.isHidden("#heldBar")); await wide(p); await p.screenshot({path:`${S}/hold-off-${W}.png`}); console.log(W,"OFF:",(await text(p)).slice(0,330));
      await p.locator("#best .hold").click(); assert.equal(await box(p).isChecked(),true); assert.equal(await steps(p),"-! - - - - - - -"); await hidden(p); assert.match(await text(p),/^HOLDING YOUR ROUTE HOME \| Leave in \d min · home by/i); assert(await p.isHidden("#heldBar")); await wide(p); await p.waitForSelector("#best .ends .live, #best .ends .timetable");
      await p.locator("#best").screenshot({path:`${S}/hold-on-${W}.png`});
      // closed and opened again: it's there at once, without asking Google
      asked=0; await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); assert.equal(await steps(p),"-! - - - - - - -"); await p.waitForTimeout(800); assert.equal(asked,0,"asked Google");
      // at the station, the walk is checked off by itself; one with a poor fix isn't
      c.where={...at(s125),accuracy:900}; await p.clock.fastForward(61000); await p.waitForTimeout(500); assert.equal(await steps(p),"-! - - - - - - -");
      c.where=at(s167); await p.clock.fastForward(61000); await p.waitForFunction(()=>document.querySelector("#best .tick").checked); assert.equal(await steps(p),"x -! - - - - - -"); assert.match(await head(p),/^Home by /); assert.match(await p.innerText("#best .now"),/NOW\s+D toward/i); await p.locator("#best").screenshot({path:`${S}/hold-ride-${W}.png`}); await wide(p);
      // the check circles are in line, don't cover any text, and leave the train to pick a car from its full width
      const looks=await p.evaluate(()=>[...document.querySelectorAll("#best .steps > li")].map(li=>{const t=li.querySelector(".tick").getBoundingClientRect(), r=document.createRange(); let hit=false; const w=document.createTreeWalker(li,NodeFilter.SHOW_TEXT); while(w.nextNode()){r.selectNodeContents(w.currentNode); for(const x of r.getClientRects()) if(x.right>t.left&&x.left<t.right&&x.bottom>t.top&&x.top<t.bottom) hit=true;} return [Math.round(t.right),Math.round(t.width),hit];})); assert(looks.every(l=>l[0]===looks[0][0]&&l[1]===34&&!l[2]),JSON.stringify(looks));
      await p.locator("#best .now .link",{hasText:"Save where to stand"}).click(); const [card,cars]=await p.evaluate(()=>["#best .now","#best .now .train.cars"].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.left,r.right];})); assert(cars[0]>=card[0]&&cars[1]<=card[1]&&cars[1]-cars[0]>card[1]-card[0]-30,JSON.stringify([card,cars])); await p.locator("#best .now .train.cars button").nth(2).click(); await p.locator("#best .now").screenshot({path:`${S}/hold-picker-${W}.png`}); await wide(p); await p.locator("#best .now .picker .link",{hasText:"Done"}).click(); assert.match(await p.innerText("#best .now"),/Board car 3 of 8/);
      // unchecked by hand, it stays that way until the next station
      await tick(p,0); assert.equal(await steps(p),"-! - - - - - - -"); await p.clock.fastForward(61000); await p.waitForTimeout(500); assert.equal(await steps(p),"-! - - - - - - -");
      c.where=at(s125); await p.clock.fastForward(61000); await p.waitForFunction(()=>document.querySelectorAll("#best .tick:checked").length===2); assert.equal(await steps(p),"x x -! - - - - -","the walk of 20 seconds isn't shown"); assert.match(await text(p,"#best .done:nth-child(2)"),/D 167 St → 125 St/);
      // by hand: a later step checks those before it, and the rest of the rides keep their times
      await tick(p,4); assert.equal(await steps(p),"x x x x x -! - -"); await tick(p,3); assert.equal(await steps(p),"x x x -! - - - -"); await p.locator("#best").screenshot({path:`${S}/hold-mid-${W}.png`}); await wide(p);
      await tick(p,7); assert.equal(await steps(p),"x x x x x x x x"); assert.equal(await head(p),"You're there"); await p.locator("#best").screenshot({path:`${S}/hold-done-${W}.png`});
      // done: the next time the app is opened it's let go
      asked=0; await p.reload({waitUntil:"domcontentloaded"}); await settled(p); assert.equal(await box(p).isChecked(),false); assert(asked>0); assert.equal(await p.evaluate(()=>localStorage.getItem("trainhome.held")),null); await c.close();
    },
    async around(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); await tick(p,0);
      // elsewhere in the app there's a way back
      await p.click("#trainsTab"); await p.waitForSelector("#heldBar:not([hidden])"); assert.match(await text(p,"#heldBar"),/✓ Holding your route home.*Show/); await wide(p); await p.screenshot({path:`${S}/hold-bar-${W}.png`}); await p.click("#heldBar"); assert.equal(await steps(p),"x -! - - - - - -"); assert.equal(await p.getAttribute("#homeTab","aria-selected"),"true");
      await p.click("#placesTab"); assert(await p.isVisible("#heldBar")); await p.locator("#destinations .go",{hasText:"Site 9"}).click(); await settled(p); assert.match(await text(p),/^QUICKEST WAY TO SITE 9/i); assert.equal(await box(p).isChecked(),false); assert(await p.isVisible("#heldBar")); await wide(p);
      asked=0; await p.click("#homeTab"); await p.waitForSelector("#best .tick"); assert.equal(await steps(p),"x -! - - - - - -"); assert.equal(asked,0);
      await p.click("#toUsual"); await settled(p); assert.match(await text(p),/findley/i); await p.click("#toHome"); assert.equal(await steps(p),"x -! - - - - - -"); await p.click("#byCar"); await p.waitForTimeout(700); assert(await p.isVisible("#heldBar")); await p.click("#byTrain"); assert.equal(await steps(p),"x -! - - - - - -");
      // marking a station, and preferences, leave it there
      await p.locator("#best .station-name",{hasText:"Chambers St"}).first().click(); await p.getByRole("button",{name:"★ Preferred"}).click(); assert.equal(await steps(p),"x -! - - - - - -"); assert.match(await text(p),/★ Chambers St/); await p.click("#editPrefs"); await p.click("#cancelPrefs"); assert.equal(await steps(p),"x -! - - - - - -");
      // away for longer: still there, with what they had open
      await p.locator("#best .now .stops summary").click(); await back(p); await p.clock.fastForward(300000); asked=0; await p.evaluate(()=>window.__set("visible")); await p.waitForTimeout(500); assert.equal(await steps(p),"x -! - - - - - -"); assert.equal(asked,0); assert(await p.locator("#best .now .stops").evaluate(d=>d.open));
      // new options from here, which leaves the held one a tap away
      await p.getByRole("button",{name:"New route from here"}).click(); await settled(p); assert.equal(await box(p).isChecked(),false); assert(await p.isVisible("#heldBar")); await p.click("#heldBar"); assert.equal(await steps(p),"x -! - - - - - -");
      // unchecked: back to searching
      asked=0; await p.locator("#best .hold").click(); await settled(p); assert(asked>0); assert.equal(await box(p).isChecked(),false); assert(await p.isHidden("#heldBar")); await p.reload({waitUntil:"domcontentloaded"}); await settled(p); assert.equal(await p.locator("#best .tick").count(),0);
      // held to a place that isn't on the first tab, then opened again
      await p.click("#placesTab"); await p.locator("#destinations .go",{hasText:"Site 9"}).click(); await settled(p); await p.locator("#best .hold").click(); await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); assert.match(await text(p),/^HOLDING YOUR ROUTE TO SITE 9/i); assert.equal(await p.getAttribute("#placesTab","aria-selected"),"true"); await p.click("#homeTab"); await settled(p); assert(await p.isVisible("#heldBar")); assert.match(await text(p),/home by/); await c.close();
    },
    async early(){
      // held while it's still looking for more options: they don't take its place
      const {c,p}=await open(); await p.waitForSelector("#best .hold"); let go; slow=new Promise(r=>{go=r;}); await p.locator("#best .hold").click(); assert.equal(await steps(p),"-! - - - - - - -"); slow=null; go(); await p.waitForTimeout(3000); assert.equal(await steps(p),"-! - - - - - - -"); assert.equal(await p.innerText("#status"),""); await hidden(p);
      // unchecked while the first search may still run, then let go of hours later
      await p.locator("#best .hold").click(); await settled(p); await p.locator("#best .hold").click(); await tick(p,0); await back(p); await p.clock.fastForward(4*3600000+88*60000); await p.evaluate(()=>window.__set("visible")); await settled(p); assert.equal(await box(p).isChecked(),false); assert.equal(await p.evaluate(()=>localStorage.getItem("trainhome.held")),null); await c.close();
    },
    async later(){
      // held for a trip that's hours away: nothing is checked off or live until it's close
      const {c,p}=await open(-3); await settled(p); await p.locator("#best .hold").click(); assert.equal(await steps(p),"-! - - - - - - -"); assert(!/ \| NOW \| /i.test(await text(p))); c.where=at(s167); await p.clock.fastForward(61000); await p.waitForTimeout(400); assert.equal(await steps(p),"-! - - - - - - -");
      await p.clock.fastForward(2*3600000); await p.waitForFunction(()=>/NOW/i.test(document.querySelector("#best .now").innerText)); assert.equal(await steps(p),"-! - - - - - - -"); await p.waitForSelector("#best .ends .live, #best .ends .timetable"); await p.clock.fastForward(40*60000); await p.waitForFunction(()=>document.querySelector("#best .tick").checked); assert.equal(await steps(p),"x -! - - - - - -");
      // a new route asked for while the first search may still be going
      await p.locator("#best .hold").click(); await p.waitForSelector("#best .hold"); await p.locator("#best .hold").click(); await p.getByRole("button",{name:"New route from here"}).click(); await settled(p); assert.equal(await box(p).isChecked(),false); assert(await p.isVisible("#heldBar")); await c.close();
    },
    async walk(){
      near=true; const {c,p}=await open(); await settled(p); assert.match(await text(p),/^CLOSE ENOUGH TO WALK/i); await p.locator("#best .hold").click(); assert.equal(await steps(p),"-! - -"); await wide(p); await tick(p,1); assert.equal(await steps(p),"x x -!"); await p.locator("#best").screenshot({path:`${S}/hold-walk-${W}.png`}); console.log(W,await text(p)); await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); assert.equal(await steps(p),"x x -!"); assert.match(await text(p),/Use caution/);
      await back(p); await p.clock.fastForward(50*60000); await p.evaluate(()=>window.__set("visible")); await settled(p); assert.equal(await box(p).isChecked(),false); near=false;
      // by car there's nothing to hold
      await p.click("#byCar"); await p.waitForTimeout(600); assert.equal(await p.locator("#best .hold").isVisible(),false); await c.close();
    },
    async stop(){
      // the stop they're at stands out in the ride's list of stops, by location or by when the train gets there
      const ids=["D10","D11","D12","D13","A14","A15"], when=[14,16,18,20,22,24], asks=[], s145=L(40.824783,-73.944216), poor={...at(s167),accuracy:900}; let late=0, isDown=false;
      const answer=async r=>{ const q=new URL(r.request().url()).searchParams; if(isDown) return r.abort(); if(q.has("next")) return r.fulfill({json:{next:Object.fromEntries(q.get("next").split(",").map(k=>[k,["A","B","C"].map((line,i)=>({line,dir:"S",at:Number(k.split(".")[1])+120*(i+1),to:line==="A"?"H11":line==="B"?"D40":"A55"}))])),down:[]}});
        if(!q.get("from").startsWith("D10")) return r.continue(); asks.push(r.request().url()); const run=q.get("run")||(q.has("seen")?"20261231_050000_D..S":"20261231_040000_D..S"), more=run.includes("050000")?5:late;
        r.fulfill({json:{line:"D",dir:"S",ends:"D43",run,stops:ids.map((id,i)=>({id,at:(base+(when[i]+more)*6e4)/1000}))}}); };
      const {c,p}=await open(); await p.route(/api\/stops/,answer); await settled(p); const go=async m=>{await p.clock.fastForward(Math.round(m*60000));await p.waitForTimeout(250);}, here=()=>p.$$eval("#best .calls > .here",l=>l.map(x=>[x.querySelector(".where").innerText,x.querySelector(".station-name").innerText].join(" | ")).join(" & ")), nth=()=>p.$$eval("#best .steps .calls > li",l=>l.map(x=>x.className||"-").join(" "));
      const to=async m=>go(m-(await p.evaluate(()=>Date.now())-base)/6e4), list=()=>p.locator("#best .stops[open]");
      await p.locator("#best .stops summary").first().click(); await p.waitForSelector("#best .calls > li"); assert.equal(await here(),"","only a held route is followed"); assert.equal(await p.locator("#best .passed").count(),0);
      await p.locator("#best .hold").click(); await p.locator("#best .stops summary").first().click(); await p.waitForSelector("#best .here"); assert.match(await here(),/^Get on here · 1[2-5] min \| 167 St$/); assert.equal(await p.locator("#best .here").count(),1);
      // at the station: the list stays open when the walk is checked off
      c.where=at(s167); await go(1.1); await p.waitForFunction(()=>document.querySelector("#best .tick").checked&&document.querySelector("#best .now .here")); assert.match(await here(),/^You're here · train in 1\d min \| 167 St$/); await wide(p); assert(!asks.some(u=>/run=|seen=/.test(u)),"it can still be another train");
      // underground, without a place: by the train's own times, and only that train's from here on
      c.where=poor; await to(15.2); assert.equal(await here(),"Next stop · 1 min | 161 St-Yankee Stadium"); await to(17.2); assert.equal(await here(),"Next stop · 1 min | 155 St"); assert.equal(await nth(),"passed passed here - - -"); assert.match(asks.at(-1),/&run=20261231_040000_D\.\.S$/);
      assert.equal(await p.locator("#best .passed .way").count(),0); assert(await p.locator("#best .here .way").count()>0); await wide(p); await p.locator("#best .now").screenshot({path:`${S}/hold-stop-${W}.png`});
      const looks=[["",""],...["lover","reputation","debut","showgirl","fearless","speaknow","red","1989","folklore","evermore","midnights","ttpd"].map(e=>[e,"taylor"]),...["sur","tomtom","pump","villarosa","paris","dogs"].map(e=>[e,"vanderpump"])], was=await p.evaluate(()=>({...document.documentElement.dataset}));
      const dress=([era,kind])=>p.evaluate(([era,kind])=>{const d=document.documentElement; if(era){d.dataset.era=era;d.dataset.kind=kind;}else{delete d.dataset.era;delete d.dataset.kind;}},[era,kind]);
      for(const look of looks){ await dress(look); await p.waitForTimeout(60); await wide(p); const got=await p.evaluate(()=>{ const cv=document.createElement("canvas"); cv.width=cv.height=1; const x=cv.getContext("2d",{willReadFrequently:true}), box=document.querySelector("#best .now .here"), under=[]; for(let e=box;e;e=e.parentElement) under.unshift(getComputedStyle(e).backgroundColor);
          const rgb=c=>{x.fillStyle="#fff";x.fillRect(0,0,1,1);for(const v of [...under,c]){x.fillStyle=v;x.fillRect(0,0,1,1);}return [...x.getImageData(0,0,1,1).data].slice(0,3);}, lum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0), bg=lum(rgb("transparent")), r=box.getBoundingClientRect(), card=document.querySelector("#best .now").getBoundingClientRect();
          return {inside:r.right<=card.right-3&&r.left>=card.left+3, ...Object.fromEntries([".where","time",".station-name",".way"].map(q=>{const c=getComputedStyle(box.querySelector(q)), back=/rgba\(.*, 0\)|transparent/.test(c.backgroundColor)?bg:lum(rgb(c.backgroundColor)), f=lum(rgb(c.color));return [q,Math.round((Math.max(f,back)+.05)/(Math.min(f,back)+.05)*10)/10];}))}; });
        console.log(W,(look[0]||"plain").padEnd(11),JSON.stringify(got)); assert(got.inside); await p.locator("#best .now .calls").screenshot({path:`${S}/hold-stop-${look[0]||"plain"}-${W}.png`,scale:"css"}); }
      await dress([was.era||"",was.kind||""]); await to(18.2); assert.equal(await here(),"Now here | 155 St");
      // held up on the way
      late=3; await to(19.4); assert.equal(await here(),"Now here | 161 St-Yankee Stadium"); await to(20); assert.equal(await here(),"Next stop · 1 min | 155 St"); late=0; await to(20.6);
      // at a stop, and no service from there on: it goes on by the times it had
      c.where=at(s145); await go(1.1); await p.waitForFunction(()=>/You're here/.test(document.querySelector("#best .here").innerText)); assert.equal(await here(),"You're here | 145 St"); c.where=poor; isDown=true; await to(22.9); await go(.2); assert.equal(await here(),"Get off next · 1 min | 125 St"); await to(24.3); assert.equal(await here(),"Get off here | 125 St"); await to(29); assert.equal(await here(),"Get off here | 125 St"); isDown=false;
      // closed and opened again: still open, on the same train
      await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .here"); assert.equal(await here(),"Get off here | 125 St"); assert.match(asks.at(-1),/run=20261231_040000/);
      // the next ride's list opens by itself, and closed it stays closed
      c.where=at(s125); await go(1.1); await p.waitForFunction(()=>document.querySelectorAll("#best .tick:checked").length===2); await list().waitFor(); await p.waitForFunction(()=>document.querySelector("#best .now .here")||/Couldn't get/.test(document.querySelector("#best .now").innerText)); console.log(W,"next ride:",await here()); await p.locator("#best .now .stops summary").click(); await p.waitForTimeout(200); await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); await p.waitForTimeout(500); assert.equal(await list().count(),0); await c.close();
      // on the train after the one it thought: found by the stop they're at
      { const {c,p}=await open(); await p.route(/api\/stops/,answer); await settled(p); await p.locator("#best .hold").click(); await p.locator("#best .tick").first().click(); await p.locator("#best .now .stops summary").click(); await p.waitForSelector("#best .here"); c.where=poor; await p.clock.fastForward(17*60000); await p.waitForTimeout(300); asks.length=0;
        c.where=at(s145); await p.clock.fastForward(8*60000); await p.waitForTimeout(300); await p.clock.fastForward(11000); await p.waitForTimeout(400); const seen=asks.find(u=>/seen=D13\.\d{10}$/.test(u)); assert(seen,asks.join("\n")); c.where=poor; await p.clock.fastForward(31000); await p.waitForTimeout(400); assert.match(asks.at(-1),/run=20261231_050000/);
        const text=await p.innerText("#best .now .calls"); console.log(W,"other train:",text.replace(/\s*\n+\s*/g," | ").slice(0,160)); await c.close(); }
      // PATH has no times of its own for each stop
      { const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); const n=await p.$$eval("#best .steps > li",l=>l.findIndex(x=>/Port Authority|PATH/.test(x.innerText))); await p.locator("#best .tick").nth(n-1).click(); await p.locator("#best .now .stops summary").click(); await p.waitForSelector("#best .now .here"); const text=await p.innerText("#best .now .here .where"); assert.match(text,/^Get on here · about \d+ min$/); await wide(p); await c.close(); }
    },
    async missed(){
      const {c,p}=await open(); await settled(p); await p.locator("#best .hold").click(); const times=()=>p.$$eval("#best .steps .ends",l=>l.map(x=>x.innerText.match(/\d+:\d\d [AP]M/g)).map(t=>[t[0],t.at(-1)].join("-"))), plan=await times(), gone=p.locator("#best .now .link",{hasText:/^Missed the/});
      assert.equal(await gone.count(),0); await tick(p,0); assert.equal(await gone.count(),0); await p.clock.fastForward(16*60000); await gone.waitFor(); console.log(W,await gone.innerText()); await p.locator("#best").screenshot({path:`${S}/hold-missed-${W}.png`}); await wide(p); const by=await head(p);
      await gone.click(); await p.waitForFunction(b=>Date.parse(JSON.parse(localStorage.getItem("trainhome.held")).trip.parts.find(x=>x.t).t.stopDetails.departureTime)>b,base+15*60000); const moved=await times(); console.log(W,"PLAN",plan.join(" "),"| MOVED",moved.join(" "),"|",by,"→",await head(p)); assert.equal(moved.length,4); assert.notDeepEqual(moved,plan); assert.equal(await gone.count(),0); assert.equal(await steps(p),"x -! - - - - - -"); const list=await p.evaluate(()=>JSON.parse(localStorage.getItem("trainhome.held")).trip.parts.filter(x=>x.t).flatMap(x=>[x.t.stopDetails.departureTime,x.t.stopDetails.arrivalTime]).map(Date.parse)); assert(list.every((t,i)=>!i||t>=list[i-1]),"out of order"); assert(list[0]>base+15*60000);
      await p.reload({waitUntil:"domcontentloaded"}); await p.waitForSelector("#best .tick"); assert.deepEqual(await times(),moved);
      // reaching a station after its train has gone moves on by itself
      c.where=at(s125); await p.clock.fastForward(26*60000); await p.waitForFunction(()=>document.querySelectorAll("#best .tick:checked").length===2); await p.waitForFunction(m=>!document.querySelector("#best .now").innerText.includes(m),moved[1].split("-")[0]); const again=await times(); console.log(W,"AT 125 St LATER",again.join(" ")); assert.equal(again.length,3); assert.equal(await gone.count(),0); await c.close();
    },
  };
  for(const [name,run] of Object.entries(parts)) if(PART==="all"||PART===name) await run();
  assert.deepEqual(errs,[]); console.log(W,PART,"ALL OK"); process.exit(0);
})().catch(e=>{console.log(W,PART,"FAILED",e.stack.slice(0,900));process.exit(1);});
