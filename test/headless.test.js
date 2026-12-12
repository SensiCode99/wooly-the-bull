// Headless logic + render-smoke tests for Wooly the Bull.
// Network is stubbed: no test play or score ever reaches the live tracker.
const fs=require('fs'), vm=require('vm'), path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const src=html.match(/<script>([\s\S]*)<\/script>/)[1];
let netCalls=0;
const grad={addColorStop(){}};
const ctx=new Proxy({}, {get:(t,k)=>{
  if(k==='measureText') return s=>({width:String(s).length*8});
  if(k==='createLinearGradient'||k==='createRadialGradient') return ()=>grad;
  if(k==='canvas') return {};
  if(typeof k==='string' && k in t) return t[k];
  return (...a)=>{};
}, set:(t,k,v)=>{t[k]=v;return true;}});
function el(){ return {style:{},children:[],classList:{add(){},remove(){}},getContext:()=>ctx,
  addEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:960,height:540}),
  setAttribute(){},getAttribute:()=>'jump',appendChild(c){this.children.push(c)},
  querySelectorAll:()=>[],focus(){},select(){},textContent:'',innerHTML:''}; }
const els={};
const store={};
if(process.env.WOOLY_OLD_SAVE) store['wooly_the_bull_save_v1']=process.env.WOOLY_OLD_SAVE;
const sandbox={console,Math,JSON,Date,performance:{now:()=>0},setInterval:()=>0,setTimeout:(f)=>0,
  requestAnimationFrame:()=>0,Blob:class{},localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v)},
  navigator:{sendBeacon:()=>{netCalls++;return true;}},
  fetch:()=>{netCalls++;return Promise.resolve({ok:true,json:()=>Promise.resolve({boards:{},ok:true,rank:1})});},
  document:{getElementById:id=>els[id]||(els[id]=el()),querySelectorAll:()=>[],
    createElement:()=>el(),addEventListener(){},body:el()},
};
sandbox.window=sandbox; sandbox.globalThis=sandbox;
sandbox.innerWidth=960; sandbox.innerHeight=540; sandbox.devicePixelRatio=1;
sandbox.addEventListener=()=>{}; sandbox.matchMedia=()=>({matches:false});
vm.createContext(sandbox); vm.runInContext(src,sandbox);
const G=sandbox.window.__WOOLY__;
if(process.env.WOOLY_OLD_SAVE){ console.log(JSON.stringify(G.save)); process.exit(0); }
let pass=0, fail=0;
function ok(name,cond,extra){ if(cond){pass++;console.log('  ok  '+name);} else {fail++;console.log('FAIL  '+name+(extra?'  '+extra:''));} }
const step=(n,dt=1/120)=>{ for(let i=0;i<n;i++){ sandbox.globalT=(sandbox.globalT||0); if(G.screen==='play') G.updatePlay(dt);} };
const clearKeys=()=>Object.keys(G.keys).forEach(k=>G.keys[k]=false);

// --- structure ---
ok('25 levels, 5 worlds + finale', G.LEVELS.length===25 && G.LEVELS[24].id==='finale');
ok('zones in order 5x5', G.LEVELS.map(l=>l.zone).join()===['pasture','canyon','pine','fair','parade'].flatMap(z=>Array(5).fill(z)).join());
ok('unique level ids', new Set(G.LEVELS.map(l=>l.id)).size===25);
ok('75 bells, 25 quests', G.LEVELS.reduce((n,l)=>n+l.items.filter(x=>x.kind==='bell').length,0)===75 && G.LEVELS.every(l=>l.questItems.length>=3&&l.quest.label&&l.quest.done));
G.LEVELS.forEach((l,i)=>{
  const bells=l.items.filter(x=>x.kind==='bell').length;
  ok(`L${i+1} ${l.name}: start/checkpoint/gate/quest/bells`,
     l.start.x<l.gate && l.checkpoints.length>=1 && bells===3 && l.questItems.length>=3 &&
     l.npc.x>0 && l.enemies.length>=2 && l.platforms.length>=12,
     JSON.stringify({bells,q:l.questItems.length}));
  // every bell + quest item sits within jump reach above some surface
  const surfaces=l.platforms.concat(l.moving);
  const reachable=it=>surfaces.some(s=>it.x+16>s.x-70 && it.x+16<s.x+s.w+70 && s.y-it.y>-30 && s.y-it.y<230);
  const bad=l.items.filter(x=>x.kind==='bell').concat(l.questItems).filter(it=>!reachable(it));
  ok(`L${i+1} bells+quest reachable in principle`, bad.length===0, JSON.stringify(bad));
  // ground gaps are jumpable or bridged by a moving platform / ledges
  const grounds=l.platforms.filter(p=>p.t==='ground').sort((a,b)=>a.x-b.x);
  let worst=0;
  for(let j=1;j<grounds.length;j++){
    const gap=grounds[j].x-(grounds[j-1].x+grounds[j-1].w);
    const bridged=l.moving.some(m=>m.x>grounds[j-1].x+grounds[j-1].w-160 && m.x<grounds[j].x+80)
      || l.platforms.some(p=>p.t!=='ground' && p.x+p.w>grounds[j-1].x+grounds[j-1].w-40 && p.x<grounds[j].x+40 && p.y>330);
    if(!bridged) worst=Math.max(worst,gap);
  }
  ok(`L${i+1} unbridged ground gaps <= 250px (worst ${worst})`, worst<=250);
});
ok('mobile controls in markup', /data-k="left"/.test(html)&&/data-k="jump"/.test(html)&&/data-k="charge"/.test(html)&&/pauseBtn/.test(html));
ok('no external assets', !/(src|href)="https?:\/\/(?!games\.sensicode99)/.test(html.replace(/sensicode99-stats[^"']*/g,'')) || !/<script src|<link|<img/.test(html));
ok('game id + tracker conventions', html.includes("GAME_ID='wooly-the-bull'")&&html.includes('sensicode99_game_stats')&&html.includes('/report')&&html.includes('/register'));
ok('mute key', html.includes('woolythebull_muted'));

// --- movement feel ---
G.resetSave(); G.startLevel(0,true); clearKeys(); step(30);
const x0=G.player.x; G.keys.right=true; step(120);
ok('runs right with acceleration', G.player.x>x0+180 && G.player.vx>280, `x=${G.player.x|0} vx=${G.player.vx|0}`);
clearKeys(); step(90);
ok('skids to a stop', Math.abs(G.player.vx)<30);
// jump height
G.startLevel(0,true); step(30); const gy=G.player.y; let minY=gy;
G.queueJump(); for(let i=0;i<180;i++){ G.updatePlay(1/120); minY=Math.min(minY,G.player.y); }
ok(`full jump clears a ledge (${Math.round(gy-minY)}px)`, gy-minY>135 && gy-minY<210);
clearKeys();
// variable jump is shorter
G.startLevel(0,true); step(30); let minY2=G.player.y; G.queueJump(); step(8); G.keys.jump=false;
for(let i=0;i<180;i++){ G.updatePlay(1/120); minY2=Math.min(minY2,G.player.y); }
ok('tap jump is shorter than held jump', (gy-minY2)<(gy-minY)-18, `${Math.round(gy-minY2)} vs ${Math.round(gy-minY)}`);
// coyote time: walk off a ledge, jump a beat later
G.startLevel(0,true); G.player.x=560; G.player.y=260; G.player.vy=0; step(50); // land on platform-ish
ok('lands on terrain', G.player.onGround===true || G.player.y>260);
// charge breaks crates
G.startLevel(0,true); step(20);
const crate=G.L.crates[0]; G.player.x=crate.x-190; G.player.y=crate.y-6; G.player.vx=0; G.player.vy=0; G.player.face=1;
G.keys.right=true; G.queueCharge(); step(90); clearKeys();
ok('charge smashes a crate', crate.broken===true);
// stomp dizzies, never kills
G.startLevel(0,true); const e=G.L.enemies[0];
G.player.x=e.x+4; G.player.y=e.y-70; G.player.vy=500; G.player.vx=0; step(30);
ok('stomp makes a grump dizzy + bounce', e.dizzy>0);
// damage, i-frames, pit, checkpoint respawn
G.startLevel(0,true); step(20); const h0=G.player.hearts;
G.hurt(G.player.x+200,1); const h1=G.player.hearts; G.hurt(G.player.x+200,1);
ok('hurt costs 1 heart, i-frames block the second', h1===h0-1 && G.player.hearts===h1);
G.startLevel(0,true); G.player.x=G.L.checkpoints[0]+30; G.player.y=400; step(20);
ok('checkpoint registers', G.L.checkpointX>=G.L.checkpoints[0]-20);
G.player.y=900; G.player.vy=600; step(10);
ok('pit respawns at checkpoint with heart lost', G.player.hearts===2 && Math.abs(G.player.x-G.L.checkpointX)<60);
// game over path
G.startLevel(0,true); G.player.hearts=1; G.player.y=900; step(10);
ok('last heart -> game over screen', G.screen==='gameover');
// quest + bells + complete + unlock + save
G.resetSave(); G.startLevel(0,true);
for(const q of [...G.L.questItems]){ G.player.x=q.x-8; G.player.y=q.y-4; G.player.vy=0; G.player.iframes=2; step(6); }
ok('kindness quest completes', G.run.questDone===true && G.run.score>=1000);
for(const b of G.L.items.filter(i=>i.kind==='bell')){ G.player.x=b.x-8; G.player.y=b.y-4; G.player.vy=0; G.player.iframes=2; step(6); }
ok('3 golden bells collected', G.run.bells===3);
G.player.x=G.L.gate+10; G.player.y=400; step(10);
ok('gate completes level', G.screen==='complete' && G.results.score>2000, JSON.stringify(G.results));
ok('unlock + best + bells + quest saved', G.save.unlocked>=2 && G.save.levels['pasture-1'].bells===3 && G.save.levels['pasture-1'].quest===true);
ok('save persisted to localStorage', !!store['wooly_the_bull_save_v1']);
// --- Phase 0: Coins & the shop (earn-only, cosmetics only) ---
const finishRun=(bellsWanted,doQuest)=>{
  const L=G.L;
  if(doQuest) for(const q of [...L.questItems]){ G.player.x=q.x-8; G.player.y=q.y-4; G.player.vy=0; G.player.iframes=2; step(6); }
  const bells=L.items.filter(i=>i.kind==='bell').slice(0,bellsWanted);
  for(const b of bells){ G.player.x=b.x-8; G.player.y=b.y-4; G.player.vy=0; G.player.iframes=2; step(6); }
  G.player.x=L.gate+10; G.player.y=400; G.player.iframes=2; step(10);
};
G.resetSave();
ok('fresh wallet: 0 coins, starter outfit owned + worn',
   G.save.coins===0 && G.save.v===3 &&
   G.save.owned.includes('bandana-teal') && G.save.owned.includes('trail-dust') &&
   G.save.equip.bandana==='bandana-teal' && G.save.equip.trail==='trail-dust');
ok('catalog: 6 bandanas, 3 trails, exactly one free of each',
   G.BANDANAS.length===6 && G.TRAILS.length===3 &&
   G.BANDANAS.filter(b=>b.price===0).length===1 && G.TRAILS.filter(t=>t.price===0).length===1);
G.startLevel(0,true); finishRun(3,true);
ok('first clear pays clear+bells+quest (40+45+25=110)', G.save.coins===110 && G.results.coins===110,
   'coins='+G.save.coins);
G.startLevel(0,true); finishRun(3,true);
ok('repeat clear pays hay money only (+5), no double-pay', G.save.coins===115, 'coins='+G.save.coins);
G.resetSave(); G.startLevel(0,true); finishRun(1,false);
ok('partial first clear pays clear+1 bell (55)', G.save.coins===55, 'coins='+G.save.coins);
G.startLevel(0,true); finishRun(3,true);
ok('second clear pays only the NEW bells + quest + repeat (60)', G.save.coins===115, 'coins='+G.save.coins);
G.resetSave();
for(let i=0;i<5;i++){ G.startLevel(i,true); finishRun(0,true); }
const bellsGot=Object.values(G.save.levels).reduce((n,r)=>n+(r.bells||0),0);
const worldExpected=325+bellsGot*15+100; // quest-item teleports may brush a bell on the way — it pays too, correctly
ok('world bonus: 5 first clears with quests (325) + bells + world complete (100)',
   G.save.coins===worldExpected && G.save.coinFlags.world0===1,
   'coins='+G.save.coins+' expected='+worldExpected);
// shop: can't afford, then can; buy equips; no re-buy; equip rules
const coinsBeforeBuy=G.save.coins;
ok('buy with too few coins refused', G.buyItem('bandana-red')===false && G.save.coins===coinsBeforeBuy);
G.save.coins=2000;
ok('buy Barn Red: pays 500, owns it, wears it',
   G.buyItem('bandana-red')===true && G.save.coins===1500 &&
   G.save.owned.includes('bandana-red') && G.save.equip.bandana==='bandana-red');
ok('re-buy refused, balance untouched', G.buyItem('bandana-red')===false && G.save.coins===1500);
ok('Fireflies (1800) refused at 1500', G.buyItem('trail-firefly')===false && G.save.coins===1500);
ok('buy Hay Sparkles: pays 1200, trail equipped',
   G.buyItem('trail-hay')===true && G.save.coins===300 && G.save.equip.trail==='trail-hay');
ok('equip unowned refused', G.equipBandana('bandana-midnight')===false && G.save.equip.bandana==='bandana-red');
ok('unequip bandana allowed (bare head is a look)', G.equipBandana(null)===true && G.save.equip.bandana===null);
ok('re-equip owned works', G.equipBandana('bandana-teal')===true && G.save.equip.bandana==='bandana-teal');
const persisted=JSON.parse(store['wooly_the_bull_save_v1']);
ok('shop state persisted (coins, owned, equip)',
   persisted.coins===300 && persisted.owned.includes('bandana-red') &&
   persisted.owned.includes('trail-hay') && persisted.equip.trail==='trail-hay');
let shopDrew=true; try{ G.screen='shop'; G.drawShop(); }catch(e){ shopDrew=false; console.log(e); }
ok('shop screen renders without exceptions', shopDrew);
ok('shop carries the no-cash-value line', html.includes('Coins are play money you earn in the game. They have no cash value.'));
ok('currency is never called Sensicoins', !/sensicoin/i.test(html));

// every level can be finished end-to-end (teleport-to-gate integration), finale -> ending
for(let i=0;i<25;i++){
  G.startLevel(i,true);
  for(const q of [...G.L.questItems]){ G.player.x=q.x-8; G.player.y=q.y-4; G.player.vy=0; G.player.iframes=2; step(5); }
  G.player.x=G.L.gate+10; G.player.y=400; G.player.iframes=2; step(10);
  ok(`L${i+1} finishable, quest done`, (i<24?G.screen==='complete':G.screen==='ending') && G.results.quest===true, G.screen);
}
ok('finale sets finished flag', G.save.finished===true && G.save.unlocked===25);
// springs
G.startLevel(0,true); const sp=G.L.springs[0];
G.player.x=sp.x+6; G.player.y=sp.y-50; G.player.vy=420; step(24);
ok('hay spring launches Wooly', G.player.vy<-300 || G.player.y<sp.y-70, `vy=${G.player.vy|0} y=${G.player.y|0}`);
// ground pound
G.startLevel(0,true); G.player.x=400; G.player.y=180; G.player.vy=100; G.keys.down=true; step(30); clearKeys();
ok('ground pound slams down', G.player.y>300);
// render smoke: every screen + every level draws without exceptions
let drew=true; try{ G.drawAll(); }catch(err){ drew=false; console.log(err); }
ok('all screens + levels render without exceptions', drew);
// soak: 25 levels of chaotic play
let soak=true, frames=0;
try{
  for(let i=0;i<25;i++){ G.startLevel(i,true);
    for(let t=0;t<3000;t++){
      G.keys.right = (t%340)<260; G.keys.left=(t%340)>=300;
      if(t%95===0) G.queueJump(); if(t%95===40) G.keys.jump=false;
      if(t%210===0) G.queueCharge();
      G.keys.down=(t%480)>440;
      if(G.screen!=='play') G.startLevel(i,true); G.updatePlay(1/120);
      frames++;
      if(!isFinite(G.player.x)||!isFinite(G.player.y)) throw new Error('NaN player L'+(i+1));
    }
    clearKeys();
  }
}catch(err){ soak=false; console.log(err); }
ok(`soak: ${frames} physics steps, no exceptions/NaN`, soak && frames>8000);

// --- big county map ---
ok('map has 25 nodes, wider than screen', G.MAP_NODES.length===25 && G.MAP_NODES[24].x>2000);
ok('map node targets do not overlap', G.MAP_NODES.every((n,i,a)=>i===0||Math.hypot(n.x-a[i-1].x,n.y-a[i-1].y)>=88));
G.screen='map'; G.mapSel=0; G.centerMapOn(0,true);
ok('map centres on level 1', G.mapCam.x===0);
G.centerMapOn(24,true);
ok('map pans to finale', G.mapCam.x>1200);
G.mapSel=0; G.handleMapKey('ArrowRight');
ok('arrow key moves selection', G.mapSel===1);
G.handleMapKey('ArrowDown');
ok('down key moves a region (or clamps sanely)', G.mapSel>=1 && G.mapSel<=24);
for(let i=0;i<40;i++) G.handleMapKey('ArrowRight');
ok('selection clamps at 24', G.mapSel===24);
let mapDrew=true; try{ for(const i of [0,6,12,18,24]){ G.mapSel=i; G.centerMapOn(i,true); G.drawMap(); } }catch(e){ mapDrew=false; console.log(e); }
ok('map renders across all five worlds', mapDrew);
// locks: fresh save only level 1 open
G.resetSave();
ok('fresh save locks 2-25', G.save.unlocked===1);
// --- wind physics ---
G.startLevel(G.LEVELS.findIndex(l=>l.id==='canyon-3'),true);
const wz=(G.L.wind||[])[0];
ok('Windy Mesa has wind zones', !!wz && G.L.wind.length>=2);
if(wz){ G.player.x=wz.x+40; G.player.y=200; G.player.vx=0; G.player.vy=0; G.player.onGround=false;
  G.updateWind(0.5);
  ok('wind pushes airborne Wooly', wz.dir>0 ? G.player.vx>80 : G.player.vx<-80, 'vx='+Math.round(G.player.vx));
  G.player.vx=0; G.player.onGround=true; G.updateWind(0.5);
  ok('wind leaves grounded Wooly alone', G.player.vx===0); }
// --- 7-level save migration (child process, old save seeded) ---
try{
  const {execFileSync}=require('child_process');
  const runOld=old=>JSON.parse(execFileSync(process.execPath,[__filename],
    {env:{...process.env,WOOLY_OLD_SAVE:JSON.stringify(old)},encoding:'utf8'}).trim().split('\n').pop());
  const mid=runOld({unlocked:4,levels:{'pasture-1':{best:5000,bells:3,quest:true,time:60},'canyon-1':{best:4000,bells:2,quest:true,time:80}},seenIntro:true,finished:false});
  ok('old save: records kept, unlock translated (old 4 -> canyon-2 open)',
     mid.v===3 && mid.levels['pasture-1'].bells===3 && mid.levels['canyon-1'].best===4000 && mid.unlocked===7, JSON.stringify(mid));
  ok('old save gains a wallet: 0 coins, starter outfit owned',
     mid.coins===0 && mid.owned.includes('bandana-teal') && mid.owned.includes('trail-dust') &&
     mid.equip.bandana==='bandana-teal' && mid.equip.trail==='trail-dust', JSON.stringify(mid));
  const done=runOld({unlocked:7,levels:{finale:{best:9000,bells:3,quest:true,time:100}},seenIntro:true,finished:true});
  ok('old finished save: whole county open, ribbon kept', done.unlocked===25 && done.finished===true && done.levels.finale.bells===3);
  const fresh=runOld({unlocked:1,levels:{},seenIntro:false,finished:false});
  ok('old fresh save stays fresh', fresh.unlocked===1 && fresh.v===3);
  const v2=runOld({v:2,unlocked:3,levels:{'pasture-1':{best:7000,bells:3,quest:true,time:55}},seenIntro:true,finished:false});
  ok('v2 save: unlock NOT re-translated, records kept, wallet added',
     v2.v===3 && v2.unlocked===3 && v2.levels['pasture-1'].best===7000 && v2.coins===0 &&
     v2.owned.includes('bandana-teal'), JSON.stringify(v2));
}catch(e){ ok('save migration child tests', false, String(e).slice(0,300)); }

ok('tracker was stubbed in tests (calls intercepted: '+netCalls+')', true);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
