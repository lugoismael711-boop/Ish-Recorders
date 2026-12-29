// the trip in the user's screenshot: where to get on and off each ride
const { chromium } = require("playwright"), assert=require("assert"), http=require("http"), fs=require("fs"), path=require("path");
const S=process.env.S||require("os").tmpdir(), T=require("path").join(__dirname,"../train"), W=Number(process.argv[2]||393);
const srv=http.createServer((q,r)=>{const u=new URL(q.url,"http://x");if(u.pathname.startsWith("/api/"))return require(T+u.pathname+".js")(q,r);const f=path.join(T,u.pathname==="/"?"index.html":u.pathname);if(!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"text/javascript",".json":"application/json"}[path.extname(f)]||"application/octet-stream");r.end(fs.readFileSync(f));});
const L=(a,b)=>({latLng:{latitude:a,longitude:b}}), base=Math.ceil(Date.now()/6e4)*6e4, iso=m=>new Date(base+m*6e4).toISOString(), walk=s=>({travelMode:"WALK",staticDuration:s+"s"});
const ride=(n,color,agency,type,sign,from,fl,to,tl,d,a,stops)=>({travelMode:"TRANSIT",transitDetails:{headsign:sign,stopDetails:{departureStop:{name:from,location:fl},arrivalStop:{name:to,location:tl},departureTime:iso(d),arrivalTime:iso(a)},stopCount:stops,transitLine:{nameShort:n,name:n,color,textColor:"#fff",agencies:[{name:agency}],vehicle:{type,name:{text:type}}}}});
const MTA="MTA New York City Transit", s167=L(40.833771,-73.91844), s125=L(40.811109,-73.952343), cham=L(40.714111,-74.008585), wtc=L(40.71271,-74.01193), ep=L(40.71676,-74.03238), epl=L(40.716,-74.0339), mlk=L(40.712008,-74.077323), mott=L(40.7106,-74.0772);
const rides=()=>[walk(720),ride("D","#eb6800",MTA,"SUBWAY","Coney Island-Stillwell Av","167 St",s167,"125 St",s125,14,24,4),walk(60),ride("A","#0062cf",MTA,"SUBWAY","Far Rockaway-Mott Av","125 St",s125,"Chambers St",cham,26,47,7),walk(420),ride("PATH","#65c100","Port Authority Trans-Hudson Corporation","HEAVY_RAIL","Hoboken","World Trade Center",wtc,"Exchange Place",ep,62,65,1),walk(240),ride("HBLR","#007c85","NJ TRANSIT RAIL","TRAM","HBLR West Side Avenue","Exchange Place",epl,"MLK Drive",mlk,75,88,6),walk(180)];
(async()=>{
  await new Promise(r=>srv.listen(0,r)); const url=`http://localhost:${srv.address().port}/`, b=await chromium.launch(), errs=[];
  const c=await b.newContext({serviceWorkers:"block",viewport:{width:W,height:852},deviceScaleFactor:2,locale:"en-US",timezoneId:"America/New_York",geolocation:{latitude:40.8327,longitude:-73.9112},permissions:["geolocation"]});
  await c.addInitScript(()=>{if(localStorage.getItem("trainhome.key"))return;localStorage.setItem("trainhome.home","H");localStorage.setItem("trainhome.key","K");localStorage.setItem("trainhome.prefs",JSON.stringify({base:{stations:"World Trade Center, Exchange Place",avoidStations:"33rd st",lines:"",avoidLines:""},places:[]}));});
  const p=await c.newPage();p.setDefaultTimeout(20000);p.on("pageerror",e=>errs.push(e.message));
  await p.route(/^https:/,r=>{const q=r.request();if(!q.url().includes("computeRoutes"))return r.abort();const d=q.postDataJSON();r.fulfill({json:{routes:d.travelMode==="TRANSIT"?[{legs:[{startLocation:s167,steps:rides()}]}]:[]}});});
  await p.goto(url,{waitUntil:"domcontentloaded"}); await p.waitForFunction(()=>/^Updated/.test(document.querySelector("#status").textContent)); await p.waitForSelector("#best .ends .live, #best .ends .timetable"); await p.waitForTimeout(900);
  const ends=p.locator("#best .ends"), stands=()=>p.$$eval("#best .ends",l=>l.map(x=>x.querySelector(".stand").innerText)), wide=()=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.deepEqual(await stands(),["","","",""]); assert.equal(await p.locator("#best .ends .link",{hasText:"Save where to stand"}).count(),4); assert.equal(await p.locator("#best .steps .chips").count(),0);
  const off=(i)=>ends.nth(i).locator(".end").nth(1);
  const asks=[]; for(let i=0;i<4;i++){await off(i).locator(".link").click(); assert.equal(await p.locator("#best .steps .chips").count(),1,"one at a time"); asks.push(await off(i).locator(".sub").nth(1).innerText());}
  console.log(W,asks.join(" / ")); assert.deepEqual(asks.map(x=>x.replace("Which part of the train was closest to ","")),["the A?","the PATH?","the light rail?","your exit?"]);
  assert.equal(await wide(),0); await p.locator("#best").screenshot({path:`${S}/spots-open-${W}.png`});
  const pick=async(i,name)=>{if(!(await off(i).locator(".chips").count()))await off(i).locator(".link").click(); await off(i).locator(".chips button",{hasText:name}).click();};
  await pick(3,"Back"); await pick(0,"Front"); await pick(1,"Middle"); await pick(2,"Back");
  const want=["Stand toward the front for the A","Stand in the middle for the PATH","Stand toward the back for the light rail","Stand toward the back for your exit"];
  assert.deepEqual(await stands(),want); assert.equal(await p.locator("#best .steps .chips").count(),0); assert.equal(await off(0).locator(".link").innerText(),"Best spot: front"); assert.equal(await wide(),0); await p.locator("#best").screenshot({path:`${S}/spots-${W}.png`});
  // still there after the app is opened again, and when the steps are redrawn
  const again=async()=>{await p.reload({waitUntil:"domcontentloaded"}); await p.waitForFunction(()=>/^Updated/.test(document.querySelector("#status").textContent)); await p.waitForSelector("#best .ends");};
  await again(); assert.deepEqual(await stands(),want);
  await off(1).locator(".link").click(); await p.locator("#others button").first().click().catch(()=>{}); 
  // the same train from an earlier stop, the 3 for the 2, the other way, and another place to get off for
  const R=(n,from,fl,to,tl,v="SUBWAY",a=MTA)=>ride(n,"#333",a,v,"x",from,fl,to,tl,0,9,3).transitDetails;
  const ford=L(40.861296,-73.897749), t96=L(40.793919,-73.972323), t72=L(40.778453,-73.98197), pen=L(40.750373,-73.991057);
  const see=await p.evaluate(([d1,a1,d2,a3,up,bus,two,three,oneNext])=>{const f=window.trainSpots.spotsFor, home={home:true}, on=(...x)=>{const s=f(...x);return s&&s.on.textContent;};
    const first=f(two,{t:oneNext},home); const box=first.after; box.querySelector("button").click(); [...box.querySelectorAll(".chips button")].find(b=>b.textContent==="Back").click();
    return {earlier:on(d1,{t:a1},home), other:on(d2,{t:a1},home), dToC:on(d1,{t:a3},home), back:on(up,{t:a1},home), bus, three:on(three,{t:oneNext},home), end:on(d1,null,home), place:on(d1,null,{address:"Site 9"}), isBus:f(bus,null,home), toBus:f(d1,{t:bus},home).after.querySelector("button")&&(()=>{const x=f(d1,{t:bus},home).after;x.querySelector("button").click();const s=x.querySelector(".sub").textContent;x.querySelector("button").click();return s;})()};},
    [R("D","Fordham Rd",ford,"125 St",s125),R("A","125 St",s125,"Chambers St",cham),R("B","167 St",s167,"125 St",s125),R("C","125 St",s125,"Chambers St",cham),R("D","59 St",L(40.768296,-73.981736),"125 St",s125),R("Bx35","167 St",s167,"x",s125,"BUS"),R("2","Chambers St",cham,"96 St",t96),R("3","72 St",t72,"96 St",t96),R("1","96 St",t96,"103 St",L(40.799446,-73.968379))]);
  delete see.bus; console.log(W,JSON.stringify(see));
  assert.deepEqual(see,{earlier:want[0],other:"",dToC:"",back:"",three:"Stand toward the back for the 1",end:"",place:"",isBus:null,toBus:"Which part of the train was closest to the Bx35 bus?"});
  // tapping the same one takes it away
  await again(); await off(0).locator(".link").click(); assert.equal(await off(0).locator('.chips [aria-pressed="true"]').innerText(),"Front"); await off(0).locator(".chips button",{hasText:"Front"}).click(); assert.equal((await stands())[0],""); await again(); assert.deepEqual(await stands(),["",...want.slice(1)]);
  assert.deepEqual(errs,[]); console.log(W,"ALL OK"); process.exit(0);
})().catch(e=>{console.log(W,"FAILED",e.stack.slice(0,900));process.exit(1);});
