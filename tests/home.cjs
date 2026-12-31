// "Take me home" on the Next trains tab, the train before, and trains marked as not preferred
const { chromium } = require("playwright"), assert=require("assert"), http=require("http"), fs=require("fs"), path=require("path");
const S=process.env.S||require("os").tmpdir(), T=require("path").join(__dirname,"../train"), W=Number(process.argv[2]||393), PART=process.argv[3]||"all";
const srv=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");if(u.pathname.startsWith("/api/"))return require(T+u.pathname+".js")(q,r);const f=path.join(T,u.pathname==="/"?"index.html":u.pathname);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json"}[path.extname(f)]||"application/octet-stream");r.end(fs.readFileSync(f));});
const L=(a,b)=>({latLng:{latitude:a,longitude:b}}), walk=s=>({travelMode:"WALK",staticDuration:s+"s"}), MIN=6e4;
const ride=(n,color,agency,type,sign,from,fl,to,tl,d,a,stops)=>({travelMode:"TRANSIT",transitDetails:{headsign:sign,stopDetails:{departureStop:{name:from,location:fl},arrivalStop:{name:to,location:tl},departureTime:new Date(d).toISOString(),arrivalTime:new Date(a).toISOString()},stopCount:stops,transitLine:{nameShort:n,name:n,color,textColor:"#fff",agencies:[{name:agency}],vehicle:{type,name:{text:type}}}}});
const MTA="MTA New York City Transit", s167=L(40.833771,-73.91844), s125=L(40.811109,-73.952343), cham=L(40.714111,-74.008585), wtc=L(40.71271,-74.01193), ep=L(40.71676,-74.03238), epl=L(40.716,-74.0339), mlk=L(40.712008,-74.077323), j167=L(40.835537,-73.9214), fulton=L(40.710374,-74.007582);
const HOME=L(40.7125,-74.0785).latLng;
// what Google would say for a trip that starts at some time; its first train is a while off, as it plans with some room
const trip=(line,at)=>{const m=x=>at+x*MIN; return [walk(420),ride(line,line==="B"?"#eb6800":"#eb6800",MTA,"SUBWAY",line==="B"?"Brighton Beach":"Coney Island-Stillwell Av","167 St",s167,"125 St",s125,m(22),m(32),4),walk(60),ride("A","#0062cf",MTA,"SUBWAY","Far Rockaway-Mott Av","125 St",s125,"Chambers St",cham,m(36),m(57),7),walk(420),path2(m(70)),walk(240),ride("HBLR","#000000","NJ TRANSIT RAIL","TRAM","HBLR West Side Avenue","Exchange Place",epl,"MLK Drive",mlk,m(85),m(98),6),walk(180)];};
const path2=(d)=>ride("PATH","#d93a30","Port Authority Trans-Hudson Corporation","HEAVY_RAIL","Newark","World Trade Center",wtc,"Exchange Place",ep,d,d+4*MIN,1);
const onward=(d)=>[ride("HBLR","#000000","NJ TRANSIT RAIL","TRAM","HBLR West Side Avenue","Exchange Place",epl,"MLK Drive",mlk,d,d+13*MIN,6),walk(180)];
const four=(at)=>{const m=x=>at+x*MIN; return [walk(600),ride("4","#00933c",MTA,"SUBWAY","Crown Hts-Utica Av","167 St",j167,"Fulton St",fulton,m(12),m(48),14),walk(420),path2(m(70)),walk(240),ride("HBLR","#000000","NJ TRANSIT RAIL","TRAM","HBLR West Side Avenue","Exchange Place",epl,"MLK Drive",mlk,m(87),m(100),6),walk(180)];};
(async()=>{
  await new Promise(r=>srv.listen(0,r)); const url=`http://localhost:${srv.address().port}/`, b=await chromium.launch(), errs=[]; let asked=0, only=null;
  const open=async({at=[40.8361,-73.9130],keep={},express=true}={})=>{
    const c=await b.newContext({serviceWorkers:"block",viewport:{width:W,height:852},deviceScaleFactor:2,locale:"en-US",timezoneId:"America/New_York",permissions:["geolocation"],geolocation:{latitude:at[0],longitude:at[1]}});
    await c.addInitScript(([keep,HOME])=>{if(localStorage.getItem("trainhome.key"))return;const set=(k,v)=>localStorage.setItem("trainhome."+k,v);set("home","H");set("key","K");set("spots",JSON.stringify({H:[HOME.latitude,HOME.longitude]}));for(const [k,v] of Object.entries(keep))set(k,v);},[keep,HOME]);
    const p=await c.newPage();p.setDefaultTimeout(25000);p.on("pageerror",e=>errs.push(e.message));
    await p.route(/^https:/,async r=>{const q=r.request();if(!q.url().includes("computeRoutes"))return r.abort();const d=q.postDataJSON(); if(d.travelMode==="TRANSIT")asked+=1;
      const from=((d.origin.location||{}).latLng||{}).latitude||0, at=d.departureTime?Date.parse(d.departureTime):Math.ceil(Date.now()/MIN)*MIN;
      if(d.travelMode!=="TRANSIT") return r.fulfill({json:{routes:[{duration:"300s",distanceMeters:400,legs:[{startLocation:s167,endLocation:{latLng:HOME}}]}]}});
      if(Math.abs(from-40.7127)<.0004) return r.fulfill({json:{routes:[4,14,24].map(m=>({legs:[{startLocation:wtc,steps:[path2(at+m*MIN),...(d.destination.address?[walk(240),...onward(at+(m+14)*MIN)]:[])]}]}))}});
      r.fulfill({json:{routes:(only||[trip("B",at),four(at)]).map(steps=>({legs:[{startLocation:s167,steps}]}))}});});
    if(express!==true) await p.route(/api\/express/,r=>express&&r.request().url().includes(express)?r.fallback():r.fulfill({json:{rides:null}})); // a word: only answers that have it
    await p.goto(url,{waitUntil:"domcontentloaded"}); return {c,p};
  };
  const settled=p=>p.waitForFunction(()=>/^Updated/.test(document.querySelector("#status").textContent));
  const text=async(p,s="#best")=>(await p.innerText(s)).replace(/\s*\n+\s*/g," | "), wide=async p=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,"too wide");
  const parts={
    async tab(){
      const {c,p}=await open(); await settled(p); await p.click("#trainsTab"); assert.equal(await p.getAttribute("#boardNear","aria-pressed"),"true"); await p.waitForSelector("#stations .station"); assert(await p.isHidden("#wayHome")); await wide(p); await p.screenshot({path:`${S}/home-near-${W}.png`});
      await p.click("#boardHome"); assert(await p.isHidden("#nearBoard")); await p.waitForSelector("#wayHome .way"); await p.waitForSelector("#wayHome .soon:nth-of-type(2)"); await p.waitForTimeout(2500); console.log(W,"HOME:",await text(p,"#wayHome")); await wide(p); await p.screenshot({path:`${S}/home-tab-${W}.png`,fullPage:true});
      const said=await p.innerText("#wayHome .station:first-of-type .way b"); assert.match(said,/^Home by \d+:\d\d [AP]M$/); assert.match(await text(p,"#wayHome"),/Get on at 167 St, (7|10) min walk/);
      const times=await p.$$eval("#wayHome .soon b",l=>l.map(x=>Date.parse("2026-01-01 "+x.textContent))); assert(times.length>=2); assert(times.every((t,i)=>!i||t>=times[i-1]||times[i-1]-t>6e7),"in order");
      // the other way opens in its place
      const heads=p.locator("#wayHome .way"); {const all=await heads.allInnerTexts(); assert(all.length===2||all.length===3,"ways: "+all.length); assert.equal(new Set(all).size,all.length,"the same way twice");} await heads.nth(1).click(); assert.equal(await heads.nth(0).getAttribute("aria-expanded"),"false"); await p.waitForTimeout(1500); await wide(p); await heads.nth(0).click(); await p.waitForTimeout(800);
      // a tap opens that very train's directions, at once
      asked=0; const row=p.locator("#wayHome .soon").last(), [time,home]=[await row.locator("b").innerText(),(await row.locator(".by").innerText()).replace(/^home | ›$/g,"")]; await row.click(); await settled(p); assert.equal(await p.getAttribute("#homeTab","aria-selected"),"true"); const best=await text(p); console.log(W,"OPENED",time,home,"|",best.slice(0,260)); assert(best.includes(`Get on ${time}`),best.slice(0,600)); assert(best.includes(`home by ${home}`)); const others=await p.$$eval("#others button",l=>l.map(x=>x.innerText.replace(/\s*\n+\s*/g," "))); assert.equal(new Set(others).size,others.length,"twice in the list: "+others); await wide(p); await p.screenshot({path:`${S}/home-opened-${W}.png`,fullPage:true});
      // back on that tab it's still there
      await p.click("#trainsTab"); assert.equal(await p.getAttribute("#boardHome","aria-pressed"),"true"); assert(await p.isVisible("#wayHome .way >> nth=0")); await p.click("#boardNear"); assert(await p.isVisible("#nearBoard")); await c.close();
    },
  };
  Object.assign(parts,{
    // a train that isn't liked: tap it in the directions
    async trains(){
      only=[(at=>trip("B",at))(Math.ceil(Date.now()/MIN)*MIN)]; const {c,p}=await open({express:"without"}); await settled(p); const lines=()=>p.$$eval("#best .steps .station-name .pill",l=>l.map(x=>x.textContent)), prefs=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("trainhome.prefs")||"{}").base||{});
      const tap=async(name)=>{await p.locator("#best .station-name:has(.pill)",{hasText:new RegExp(`^(★ |✕ )?${name}`)}).first().click();};
      assert.equal((await lines())[0],"B"); await tap("B"); await p.waitForSelector("#best .instead .pill"); const box=await text(p,"#best .marks"); console.log(W,"CHOICES:",box); assert.match(box,/★ Preferred \| ✕ Not preferred \| Or prefer another that goes there: \| D \| Preferred: trips with it come first/); await wide(p); await p.locator("#best .steps").screenshot({path:`${S}/home-mark-${W}.png`});
      await p.getByRole("button",{name:"✕ Not preferred"}).click(); await settled(p); let now=await lines(); console.log(W,"WITHOUT B:",now.join(" "),"|",(await text(p)).slice(0,200)); assert(!now.includes("B")); assert.equal((await prefs()).avoidLines,"B"); assert.match(await text(p),/Avoiding the B\./); await wide(p); await p.screenshot({path:`${S}/home-without-${W}.png`});
      // the one with the B is still there to compare, and tapping it again there takes the mark away
      await p.locator("#others button",{has:p.locator(".pill",{hasText:/^B$/})}).first().click(); await tap("B"); assert.equal(await p.getByRole("button",{name:"✕ Not preferred"}).getAttribute("aria-pressed"),"true"); await p.getByRole("button",{name:"✕ Not preferred"}).click(); await settled(p); assert.equal((await prefs()).avoidLines,""); assert.equal((await lines())[0],"B");
      // preferring another one that goes there
      await tap("B"); await p.getByRole("button",{name:"Prefer the D"}).click(); await settled(p); now=await lines(); console.log(W,"PREFER D:",now.join(" ")); assert.equal((await prefs()).lines,"D"); await p.screenshot({path:`${S}/home-prefer-${W}.png`});
      // in the rush the D runs past 167 St: then the B stays, and it says why
      const {trains}=await p.evaluate(()=>fetch(`api/stops?all=1&from=D10&to=A15&at=${Math.round(Date.now()/1000)}`).then(r=>r.json())), soon=trains.some(t=>t.line==="D"&&t.leave>Date.now()/1000+600&&t.leave<Date.now()/1000+2400); console.log(W,"A D within 40 min:",soon);
      if(soon) assert(now.includes("D"),now.join()); if(!now.includes("D")) assert.match(await text(p),/No trip fits all your preferences right now/);
      if(now.includes("D")){ await tap("D"); assert.equal(await p.getByRole("button",{name:"★ Preferred"}).getAttribute("aria-pressed"),"true"); await p.getByRole("button",{name:"★ Preferred"}).click(); }
      else { await tap("B"); assert.equal(await p.getByRole("button",{name:"Prefer the D"}).getAttribute("aria-pressed"),"true"); await p.getByRole("button",{name:"Prefer the D"}).click(); }
      await settled(p); assert.equal((await prefs()).lines,"");
      // no way around it: the closest is shown, and says so
      await tap("PATH"); await p.waitForTimeout(300); assert.equal(await p.locator("#best .instead .pill").count(),0); await p.getByRole("button",{name:"✕ Not preferred"}).click(); await settled(p); assert.match(await text(p),/No trip fits all your preferences right now/); await tap("PATH"); await p.getByRole("button",{name:"✕ Not preferred"}).click(); await settled(p);
      // while holding a route it stays, and says when the mark counts
      await p.locator("#best .hold").click(); await tap("A"); await p.getByRole("button",{name:"✕ Not preferred"}).click(); await p.waitForTimeout(400); assert(await p.locator("#best .hold input").isChecked()); assert.match(await p.innerText("#status"),/New route from here/); await wide(p); await c.close(); only=null;
    },
    // the train before the one it picked
    async before(){
      only=[(at=>trip("B",at))(Math.ceil(Date.now()/MIN)*MIN)]; const {c,p}=await open({express:false}); await settled(p); await p.waitForSelector("#best .backup:not([hidden]):not(:disabled) + .backup:not(:disabled)"); console.log(W,"BEFORE:",(await text(p)).slice(0,420)); const boxes=await p.$$eval("#best .backup:not([hidden])",l=>l.map(x=>x.innerText.replace(/\n+/g," | "))); console.log(W,boxes); assert.equal(boxes.length,2); assert.match(boxes[0],/^One before/); assert.match(boxes[1],/^If you miss it/); await wide(p);
      const planned=await p.innerText("#best .ends .sub"); await p.locator("#best .backup").first().click(); await p.waitForTimeout(600); const time=t=>Date.parse("2026-01-01 "+t.replace("Get on ","")); assert(time(await p.innerText("#best .ends .sub"))<time(planned)||/^12/.test(planned.slice(7))); await wide(p); await p.screenshot({path:`${S}/home-before-${W}.png`}); await c.close(); only=null;
    },
    // at home, or without a location
    async edges(){
      let {c,p}=await open({at:[HOME.latitude,HOME.longitude]}); await p.waitForTimeout(800); await p.click("#trainsTab"); await p.click("#boardHome"); await p.waitForFunction(()=>/You're home/.test(document.querySelector("#wayHome").innerText)); await c.close();
      ({c,p}=await open()); await settled(p); await c.clearPermissions(); await p.evaluate(()=>{navigator.geolocation.getCurrentPosition=(_,no)=>no({code:1});}); await p.click("#trainsTab"); await p.click("#boardHome"); await p.waitForSelector("#wayHome .error"); console.log(W,"LOST:",await text(p,"#wayHome")); await wide(p); await p.getByRole("button",{name:"See my last route home"}).click(); await p.waitForSelector("#best .steps"); await c.close();
    },
    // in every look
    async looks(){
      const {c,p}=await open(); await settled(p); await p.click("#trainsTab"); await p.click("#boardHome"); await p.waitForSelector("#wayHome .soon"); await p.waitForTimeout(1500);
      const looks=[["",""],...["lover","reputation","debut","showgirl","fearless","speaknow","red","1989","folklore","evermore","midnights","ttpd"].map(e=>[e,"taylor"]),...["sur","tomtom","pump","villarosa","paris","dogs"].map(e=>[e,"vanderpump"])];
      for(const [era,kind] of looks){ await p.evaluate(([era,kind])=>{const d=document.documentElement; if(era){d.dataset.era=era;d.dataset.kind=kind;}else{delete d.dataset.era;delete d.dataset.kind;}},[era,kind]); await p.waitForTimeout(120); await wide(p); const out=await p.$$eval("#wayHome *, #board > .tabs *",l=>l.filter(x=>x.scrollWidth>x.clientWidth+1&&x.clientWidth&&getComputedStyle(x).display!=="inline").map(x=>x.className||x.tagName)); assert.deepEqual(out,[],era||"plain"); await p.locator("#finder").screenshot({path:`${S}/home-look-${era||"plain"}-${W}.png`,scale:"css"}); }
      await c.close();
    },
  });
  for(const [name,run] of Object.entries(parts)) if(PART==="all"||PART===name){ await run(); console.log(W,name,"ok"); }
  assert.deepEqual(errs,[]); console.log(W,"ALL OK"); process.exit(0);
})().catch(e=>{console.log(W,"FAILED",e.stack.slice(0,1500));process.exit(1);});
