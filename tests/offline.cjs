process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS="1";
const { chromium } = require("playwright"), assert=require("assert"), http=require("http"), fs=require("fs"), path=require("path"), cp=require("child_process");
const S=process.env.S||require("os").tmpdir(), SRC=require("path").join(__dirname,"../train"), W=Number(process.argv[2]||393), PART=process.argv[3]||"all", T=fs.mkdtempSync(S+"/site-");
for(const f of fs.readdirSync(SRC)) if(!/^(node_modules|streets|api|tools)$/.test(f)) cp.execFileSync("cp",["-r",SRC+"/"+f,T]);
const {stampFiles}=require(SRC+"/lib/version.js"); stampFiles(T); process.on("exit",()=>fs.rmSync(T,{recursive:true}));
let hang=false; const seen=[]; const held=[];
const srv=http.createServer((q,r)=>{const u=new URL(q.url,"http://x"); seen.push(u.pathname+u.search); const go=()=>{ if(u.pathname==="/api/stops"){const s=u.searchParams; r.setHeader("Content-Type","application/json"); if(s.get("next"))return r.end(JSON.stringify({next:Object.fromEntries(s.get("next").split(",").map(k=>[k,[]]))})); const at=Number(s.get("at")); return r.end(JSON.stringify({stops:[{id:s.get("from").split(",")[0],at},{id:s.get("to").split(",")[0],at:at+1500}]}));}
  if(u.pathname.startsWith("/api/")){r.statusCode=503;return r.end("{}");} const f=path.join(T,u.pathname==="/"?"index.html":u.pathname);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json",".svg":"image/svg+xml",".png":"image/png"}[path.extname(f)]||"application/json");r.setHeader("Cache-Control","public, max-age=0, must-revalidate");r.end(fs.readFileSync(f));}; hang?held.push(go):go();});
const rs=fs.readFileSync(SRC+"/roads.js","utf8"), enc=new Function(rs.slice(rs.indexOf("  function encode("),rs.indexOf("  function pointAt("))+"return encode")();
const P={here:[40.7107,-74.0704],fulton:[40.7102,-74.0095],yankee:[40.8279,-73.9257],end:[40.8361,-73.9095]};
const iso=m=>new Date(Math.ceil(Date.now()/60000)*60000+m*6e4).toISOString(), ll=k=>({latLng:{latitude:P[k][0],longitude:P[k][1]}});
const ride=(d,a)=>({travelMode:"TRANSIT",transitDetails:{headsign:"Woodlawn",stopDetails:{departureStop:{name:"Fulton St",location:ll("fulton")},arrivalStop:{name:"161 St-Yankee Stadium",location:ll("yankee")},departureTime:iso(d),arrivalTime:iso(a)},stopCount:14,transitLine:{nameShort:"4",name:"4 train",color:"#00933c",textColor:"#fff",agencies:[{name:"MTA New York City Transit"}],vehicle:{type:"SUBWAY",name:{text:"Subway"}}}}});
const route=(d,a)=>({duration:"600s",polyline:{encodedPolyline:enc([P.here,P.fulton,P.yankee,P.end])},legs:[{startLocation:ll("here"),endLocation:ll("end"),steps:[{travelMode:"WALK",staticDuration:"300s"},ride(d,a),{travelMode:"WALK",staticDuration:"420s"}]}]});
const drive=()=>({duration:"2100s",staticDuration:"1900s",distanceMeters:21000,warnings:[],polyline:{encodedPolyline:enc([P.here,P.fulton,P.yankee,P.end])},legs:[{startLocation:ll("here"),endLocation:ll("end"),steps:[{distanceMeters:900,navigationInstruction:{instructions:"Head north on Garfield Ave"}},{distanceMeters:19000,navigationInstruction:{instructions:"Merge onto I-78 E\nToll road"}},{distanceMeters:120,navigationInstruction:{instructions:"Turn right onto Findlay Ave"}}]}]});
(async()=>{
  await new Promise(r=>srv.listen(0,r)); const url="http://localhost:"+srv.address().port+"/", b=await chromium.launch(), errs=[]; let google="ok", waiting=[], shift=0;
  const ctx=async()=>{const c=await b.newContext({viewport:{width:W,height:852},deviceScaleFactor:2,locale:"en-US",geolocation:{latitude:P.here[0],longitude:P.here[1]},permissions:["geolocation"]});
    await c.addInitScript(()=>{if(!localStorage.getItem("trainhome.key")){localStorage.setItem("trainhome.home","H");localStorage.setItem("trainhome.key","K");localStorage.setItem("trainhome.destinations",JSON.stringify([{name:"Findley",address:"1 Test Ave, Bronx, NY",usual:true},{name:"Site 9",address:"9 Site St, Queens, NY"}]));}});
    await c.route(/^https:/,async r=>{const q=r.request(); if(/fonts\.googleapis/.test(q.url())) return google==="off"?r.abort():r.fulfill({contentType:"text/css",body:"/*font*/"}); if(!q.url().includes("computeRoutes")) return r.abort(); if(google==="off")return r.abort("internetdisconnected"); if(google==="hang") await new Promise(x=>waiting.push(x));
      const d=q.postDataJSON(); if(d.travelMode==="WALK")return r.fulfill({json:{routes:[]}}); if(d.travelMode==="DRIVE")return r.fulfill({json:{routes:[drive()]}}); return r.fulfill({json:{routes:[route(6+shift,40+shift),route(16+shift,50+shift),route(31+shift,65+shift)]}});});
    return c;};
  const open=async c=>{const p=await c.newPage();p.setDefaultTimeout(9000);p.on("pageerror",e=>errs.push(e.message));await p.goto(url,{waitUntil:"domcontentloaded",timeout:12000});return p;};
  const best=async p=>(await p.innerText("#best")).replace(/\n+/g," | "), status=p=>p.innerText("#status"), done=p=>p.waitForFunction(()=>!document.querySelector("#goBtn").disabled&&!document.querySelector("#results").hidden);
  const settled=async p=>{await done(p);await p.waitForFunction(()=>/^Updated/.test(document.querySelector("#status").textContent));await p.waitForTimeout(900);};
  const off=async c=>{google="off";await c.setOffline(true);}, on=async c=>{google="ok";await c.setOffline(false);};
  const kept=p=>p.waitForFunction(async()=>navigator.serviceWorker.controller&&(await (await caches.open("app")).match("/"))&&(await (await caches.open("data")).match("/stations.json")));
  const fits=async p=>assert.deepEqual(await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,[...document.querySelectorAll("#others .times,#others .lines,.backup .lines")].filter(x=>x.scrollWidth>x.clientWidth+1).length]),[0,0]);
  const parts={
    async train(){
      const c=await ctx(); let p=await open(c); await settled(p); await kept(p); await p.getByRole("button",{name:/Findley/}).first().click(); await settled(p); assert(/quickest way to findley/i.test(await best(p))); await p.waitForFunction(()=>caches.open("data").then(x=>x.keys()).then(l=>l.some(r=>/api\/stops\?line/.test(r.url)))); await p.waitForTimeout(600);
      // without service, closed and opened again
      await off(c); await p.close(); const t0=Date.now(); p=await open(c); await done(p); const took=Date.now()-t0; let t=await best(p); console.log(W,"OFFLINE after",took+"ms:",await status(p),"\n   ",t); assert(took<4000,"slow to open: "+took);
      assert(/^your last route to findley/i.test(t)); assert(/Leave at \d/.test(t)&&!/Leave (now|in)/.test(t)); assert(/Saved at \d+:\d\d [AP]M, so times may have changed\. Update/.test(t)); assert(/4 toward Woodlawn/.test(t)); assert(/If you miss it \| 10 min later/.test(t),"no backup"); assert(!/Edit this route/.test(t)); assert.equal(await status(p),"No service right now."); assert(!(await p.isVisible("#map")));
      assert.equal(await p.$$eval("#others button",l=>l.length),3); assert(!/origin=/.test(await p.getAttribute("#best a.btn","href"))); await fits(p);
      await p.locator("#best .stops summary").click(); await p.waitForSelector("#best .calls li"); const calls=await p.$$eval("#best .calls li",l=>l.map(x=>x.innerText.replace(/\n+/g," "))); console.log("    STOPS:",calls); assert.equal(calls.length,2); await p.waitForTimeout(200); await p.screenshot({path:`${S}/offline-${W}.png`,fullPage:true});
      await p.locator("#others button").nth(2).click(); assert(/^your last route/i.test(await best(p))); await p.locator("#others button").nth(0).click(); await p.locator("#best .backup").click(); assert(/^your last route/i.test(await best(p)));
      // the other route kept is there too, and one that isn't says so
      await p.getByRole("button",{name:/Home/}).first().click(); assert(/^your last route home/i.test(await best(p))); await p.click("#placesTab"); await p.locator("#destinations .go",{hasText:"Site 9"}).click(); await p.waitForFunction(()=>/No service/.test(document.querySelector("#status").textContent)&&!document.querySelector("#goBtn").disabled); assert(!(await p.isVisible("#best"))); console.log("    NOT KEPT:",await status(p));
      await p.click("#homeTab"); await done(p); assert(/^your last route to findley/i.test(await best(p)),"the tab shows the newest");
      // a tap on Update without service, then with
      await p.getByRole("button",{name:"Update"}).click(); assert.equal(await status(p),"Still no service."); shift=3; await on(c); await p.waitForFunction(()=>/back online/.test(document.querySelector("#status").textContent)); assert(/^your last route/i.test(await best(p)),"it was replaced by itself"); await p.getByRole("button",{name:"Update"}).click(); await settled(p); t=await best(p); console.log("    ONLINE:",t.slice(0,60)); assert(/^quickest way to findley/i.test(t)&&/Edit this route/.test(t)); shift=0;
      // opened offline with nothing kept, it searches once there's service
      await p.evaluate(()=>localStorage.removeItem("trainhome.saved")); await off(c); await p.close(); p=await open(c); await p.waitForFunction(()=>/No service/.test(document.querySelector("#status").textContent)&&!document.querySelector("#goBtn").disabled); await on(c); await settled(p); assert(/^quickest way home/i.test(await best(p)));
    },
    async weak(){
      const c=await ctx(); let p=await open(c); await settled(p); await kept(p); await p.close();
      hang=true; google="hang"; const t0=Date.now(); p=await open(c); await p.waitForSelector("#finder:not([hidden])"); const opened=Date.now()-t0; assert(opened<6000,"opened after "+opened); await p.waitForFunction(()=>!document.querySelector("#results").hidden,null,{timeout:11000}); const t=await best(p); console.log(W,"WEAK: opened after",opened+"ms, route after",Date.now()-t0+"ms:",await status(p),"|",t.slice(0,60)); assert(/^your last route home/i.test(t)&&/Slow service/.test(await status(p)));
      google="ok"; hang=false; held.splice(0).forEach(x=>x()); waiting.splice(0).forEach(x=>x()); await settled(p); assert(/^quickest way home/i.test(await best(p)),"not replaced"); 
    },
    async car(){
      const c=await ctx(); let p=await open(c); await settled(p); await kept(p); await p.click("#byCar"); await settled(p); assert(/drive home/i.test(await best(p))); await off(c); await p.close(); p=await open(c); await done(p); const t=await best(p); console.log(W,"CAR:",t); assert(/^your last route home/i.test(t)&&/35 min drive · 13\.0 mi/.test(t)&&/Merge onto I-78 E\. Toll road/.test(t)); assert.equal(await p.getAttribute("#byCar","aria-pressed"),"true"); assert(/travelmode=driving/.test(await p.getAttribute("#best a.btn","href"))); await fits(p); await p.screenshot({path:`${S}/offline-car-${W}.png`,fullPage:true});
      await p.click("#byTrain"); await done(p); assert(/4 toward Woodlawn/.test(await best(p)));
    },
    async version(){
      const c=await ctx(); let p=await open(c); await settled(p); await kept(p); await p.close(); fs.copyFileSync(SRC+"/index.html",T+"/index.html"); fs.appendFileSync(T+"/train.js","\nwindow.isNewVersion = true;\n"); stampFiles(T);
      p=await open(c); await settled(p); assert(await p.evaluate(()=>window.isNewVersion),"old version while online"); await p.waitForTimeout(700); await off(c); await p.close(); p=await open(c); await done(p); assert(await p.evaluate(()=>window.isNewVersion),"old version offline"); const files=await p.evaluate(()=>caches.open("app").then(x=>x.keys()).then(l=>l.map(r=>new URL(r.url).pathname))); console.log(W,"VERSION: files kept",files.length,"train.js ×",files.filter(f=>f==="/train.js").length); assert(files.filter(f=>f==="/train.js").length<=2);
      const direct=await c.newPage(); await on(c); const res=await direct.goto(url+"api/live?stops=x"); assert.equal(res.status(),503,"other addresses are left alone");
    },
  };
  for(const [name,run] of Object.entries(parts)) if(PART==="all"||PART===name) await run();
  assert.deepEqual(errs,[]); console.log(W,PART,"ALL OK"); process.exit(0);
})().catch(e=>{console.log(W,PART,"FAILED",e.stack.slice(0,1100));process.exit(1);});
