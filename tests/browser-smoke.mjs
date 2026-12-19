// Run locally with Playwright installed. Uses the committed real snapshots and a clearly
// synthetic matchday response solely for exercising UI paths, not for publishing.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const snapshot=JSON.parse(readFileSync('boyos-data.json'));
const george=JSON.parse(readFileSync('george-league-data.json'));
const teams=[...new Set(snapshot.managers.flatMap(m=>m.squad.map(p=>p.team)).filter(Boolean))].map((t,i)=>({id:i+1,name:t,short_name:t}));
const players={},live={},entries={};
for(const m of [...snapshot.managers,...george.managers]){
 entries[m.entry_id]={picks:m.squad.map(p=>({element:p.player_id,position:p.position,multiplier:p.multiplier,is_captain:p.captain,is_vice_captain:p.vice_captain})),entry_history:{event_transfers_cost:m.transfer_cost,points:m.gameweek_points,total_points:m.total_points},active_chip:m.active_chip};
 for(const p of m.squad){players[p.player_id]??={name:p.player,team:teams.find(t=>t.short_name===p.team)?.id};live[p.player_id]={stats:{total_points:p.raw_points,minutes:p.minutes,goals_scored:p.goals,assists:p.assists,bonus:p.bonus},explain:[]};}
}
const fixtures=[{id:999,team_h:1,team_a:2,kickoff_time:'2026-12-19T15:00:00Z',started:false,finished:false,team_h_score:null,team_a_score:null},{id:998,team_h:3,team_a:4,kickoff_time:'2026-12-19T15:00:00Z',started:false,finished:false,team_h_score:null,team_a_score:null}];
const response={generated_at:new Date().toISOString(),latest_gameweek:snapshot.latest_gameweek,event:{data_checked:false},teams,fixtures,players,live,entries};
let fail=false;
const server=createServer((req,res)=>{
 if(req.url==='/api/matchday'){res.setHeader('Content-Type','application/json');res.statusCode=fail?503:200;return res.end(JSON.stringify(fail?{error:'test failure'}:response))}
 const pathname=req.url==='/'?'index.html':req.url.slice(1).split('?')[0];
 try{const content=readFileSync(resolve(pathname));res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json'})[extname(pathname)]||'text/plain');res.end(content)}catch{res.statusCode=404;res.end('Not found')}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),headless:true,args:['--no-sandbox']});
try{
 for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:900},permissions:['clipboard-read','clipboard-write']});const p=await context.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url);await p.getByRole('heading',{name:'Gameweek '+snapshot.latest_gameweek}).waitFor();
 assert.equal(await p.locator('.scoreboard tbody tr').count(),5);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.screenshot({path:'/tmp/boyos-'+width+'.png',fullPage:true});
 await p.getByRole('button',{name:'Copy WhatsApp'}).click();await p.getByRole('status').filter({hasText:'Copied'}).waitFor();
 const copied=await p.evaluate(()=>navigator.clipboard.readText());assert.ok(copied.includes('Joe'));
 await p.locator('#nav a[data-page=fixtures]').click();
 await p.locator('.match').first().click();await p.getByRole('heading',{name:'Owned players'}).waitFor();await p.locator('#close').click();
 await p.locator('.group-btn').first().click();await p.getByRole('heading',{name:'Manager impact'}).waitFor();await p.locator('#close').click();
 await p.locator('#nav a[data-page=managers]').click();await p.locator('.manager-card').first().click();await p.getByRole('heading',{name:'Gameweek history'}).waitFor();await p.locator('#close').click();
 await p.locator('#nav a[data-page=history]').click();await p.getByRole('button',{name:'League rank'}).click();assert.equal(await p.locator('canvas').count(),1);
 await p.locator('#nav a[data-page=stats]').click();await p.getByRole('heading',{name:'Statistics centre'}).waitFor();assert.equal(await p.locator('.stat-cards article').count(),10);
 await p.locator('#nav a[data-page=newspaper]').click();await p.getByRole('heading',{name:'The Boyos Times'}).waitFor();await p.getByRole('button',{name:'Copy to WhatsApp'}).click();await p.getByRole('status').filter({hasText:'Copied'}).waitFor();
 await p.locator('#edition').selectOption({index:1});await p.getByRole('heading',{name:'The Boyos Times'}).waitFor();
 await p.locator('#league').selectOption('george');await p.getByRole('heading',{name:'The Boyos Times'}).waitFor();await p.locator('#nav a[data-page=dashboard]').click();await p.locator('.scoreboard').waitFor();assert.equal(await p.locator('.scoreboard tbody tr').count(),3);
 fail=true;await p.locator('#refresh').click();await p.getByText('Live feed unavailable',{exact:false}).first().waitFor();fail=false;
 assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await context.close();console.log('PASS viewport '+width+': all views, group/match/profile modal, clipboard, league switch, failure fallback');
 }
}finally{await browser.close();server.close()}
