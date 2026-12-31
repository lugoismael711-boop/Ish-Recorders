// following a train the timetable doesn't know, as on a day of changes: made-up trains, no browser. node tests/trains.cjs
const assert=require("assert"), T=require("path").join(__dirname,"../train/"); const { withLiveTimes }=require(T+"lib/express"), { stopsBetween }=require(T+"api/stops");
const DAY=1798693200, WAY=["D01","D10","D11","D12","D13","A15","A24","D14","D15"], PACE=[0,960,1080,1200,1320,1560,2040,2160,2220]; // Norwood-205 St, 167 St ... 59 St, 7 Av
const date="20261231", idOf=(leave)=>`${String(Math.round(leave/.6)).padStart(6,"0")}_D..S`, plan=(leave,way=WAY)=>({id:idOf(leave),date,line:"D",start:DAY,calls:way.map((stop)=>({stop,dir:"S",arrive:leave+PACE[WAY.indexOf(stop)],leave:leave+PACE[WAY.indexOf(stop)]}))});
const live=(leave,now,{late=0,from="D01",end="D15",suffix="07R"}={})=>({id:idOf(leave)+suffix,date,line:"D",calls:WAY.slice(WAY.indexOf(from),WAY.indexOf(end)+1).map((stop)=>({stop,dir:"S",at:DAY+leave+PACE[WAY.indexOf(stop)]+late})).filter((c)=>c.at>now)});
const at=(h,m)=>h*3600+m*60, now=DAY+at(14,3)+20, clock=(t)=>{const s=t-DAY;return `${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,"0")}`;};
const ask=(runs,leaves,which={})=>{const f=stopsBetween(runs,["D"],"D10","D14",DAY+leaves,now,which);return f&&{run:f.run,sure:!f.scheduled,times:f.stops.map((s)=>clock(s.at)).join(" ")};};
const only=new Set(["D"]);
// the timetable has trains at 13:20, 13:36, 13:52, 14:10; running are the 13:29:30, 13:38 and 13:53
const planned=[at(13,20),at(13,36),at(13,52),at(14,10)].map((t)=>plan(t)), running=[live(at(13,29)+30,now),live(at(13,38),now),live(at(13,53),now)], runs=withLiveTimes(planned,running,only,now);
const first=runs.find((r)=>r.key===`${date}_${idOf(at(13,29)+30)}`); assert.deepEqual(first.before.map((c)=>c.stop),["D01","D10","D11","D12","D13","A15"]); assert.equal(first.calls[0].stop,"A24");
// the one meant to leave 167 St at 13:48 left at 13:45, and was at 59 St at 14:03
const theirs={run:`${date}_${idOf(at(13,29)+30)}`,sure:true,times:"13:45 13:47 13:49 13:51 13:55 14:03 14:05"}; assert.deepEqual(ask(runs,at(13,48)),theirs);
assert.deepEqual(ask(runs,at(13,48),{seen:["A24",DAY+at(14,3)]}),theirs); assert.deepEqual(ask(runs,at(13,48),{key:theirs.run}),theirs);
// nobody was at 125 St at 14:06 within five minutes but the next one: that's it; at 14:20 there's none
assert.equal(ask(runs,at(13,48),{seen:["A15",DAY+at(14,3)]}).run,`${date}_${idOf(at(13,38))}`); assert.equal(ask(runs,at(13,48),{seen:["A15",DAY+at(14,28)]}),null);
// when theirs isn't in the feed at all, not the one twenty minutes later: the usual pace from when they left, and no train to follow
const without=withLiveTimes(planned,[live(at(13,53),now)],only,now); assert.deepEqual(ask(without,at(13,48)),{run:undefined,sure:false,times:"13:48 13:50 13:52 13:54 13:58 14:06 14:08"}); assert.equal(ask(without,at(13,48),{seen:["A24",DAY+at(14,3)]}),null);
// still to come it's looked for as before, also a while later
assert.equal(ask(without,at(14,4)).run,`${date}_${idOf(at(13,53))}`);
// one in the timetable is known by its number, and moved by how late it is
const late=withLiveTimes(planned,[live(at(13,36),now,{late:180})],only,now).find((r)=>r.key); assert.equal(clock(late.before.find((c)=>c.stop==="D10").leave),"13:55");
// a train that set out along the way was never at the stops before that; one sent another way from here on still came the usual way
const short=withLiveTimes(planned,[live(at(13,50),now,{from:"A15"})].map((t)=>({...t,id:idOf(at(14,14))})),only,now).find((r)=>r.key); assert.equal(short.before.length,0);
const other=withLiveTimes(planned,[{id:idOf(at(13,40))+"07R",date,line:"D",calls:[{stop:"A15",dir:"S",at:now+60},{stop:"F12",dir:"S",at:now+400}]}],only,now).find((r)=>r.key); assert.deepEqual(other.before.map((c)=>c.stop),["D01","D10","D11","D12","D13"]);
// points that aren't stations are no stops, also when it's the next one
const odd=withLiveTimes(planned,[{id:idOf(at(13,38))+"07R",date,line:"D",calls:[{stop:"A29",dir:"S",at:now+20},{stop:"A24",dir:"S",at:now+60},{stop:"D14",dir:"S",at:now+180}]}],only,now,new Set(WAY)).find((r)=>r.key); assert.deepEqual([...odd.before,...odd.calls].map((c)=>c.stop),["D10","D11","D12","D13","A15","A24","D14"]);
console.log("ALL OK");
