import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {merge,fixturePlayers,kickoffGroups,seasonStats,weeklyRows,latestCompleted,net,playerStatus} from '../assets/model.mjs';
import {buildMatchday} from '../api/matchday.js';
const snapshot=JSON.parse(readFileSync(new URL('../boyos-data.json',import.meta.url)));
test('existing real snapshot preserves manager roster and totals',()=>{
 const v=merge(snapshot,null);
 assert.equal(v.managers.length,5);assert.equal(v.gw,snapshot.latest_gameweek);
 assert.deepEqual(v.managers.map(x=>x.name),snapshot.standings.map(x=>x.name));
 assert.deepEqual(v.managers.map(x=>x.total_points),snapshot.standings.map(x=>x.total_points));
});
test('completed weekly paper excludes unfinished current week',()=>{
 const end=latestCompleted(snapshot);assert.ok(end>0);assert.ok(snapshot.events.find(e=>e.id===end).data_checked);
 const rows=weeklyRows(snapshot,end);assert.equal(rows[0].score,Math.max(...rows.map(r=>r.score)));
 const stats=seasonStats(snapshot);assert.equal(stats.length,5);assert.ok(stats.every(s=>s.avg!=null));
});
test('live points use captain multiplier and hits exactly once; per-fixture points not whole GW',()=>{
 const m=snapshot.managers[0],p=m.squad[0],gw=snapshot.latest_gameweek;
 const bootstrap={events:[{id:gw,data_checked:false}],teams:[{id:1,name:'A',short_name:'A'},{id:2,name:'B',short_name:'B'}],elements:[{id:p.player_id,web_name:p.player,team:1,element_type:1}]};
 const fixture={id:71,team_h:1,team_a:2,kickoff_time:'2026-12-19T15:00:00Z',started:true,finished:false};
 const live=buildMatchday(bootstrap,[fixture],{elements:[{id:p.player_id,stats:{total_points:12,minutes:90},explain:[{fixture:71,stats:[{identifier:'minutes',value:90,points:2},{identifier:'goals_scored',value:1,points:4}]}]}]},[{id:m.entry_id,picks:{picks:[{element:p.player_id,position:1,multiplier:3,is_captain:true}],entry_history:{event_transfers_cost:4}}}],gw);
 const v=merge(snapshot,live),row=v.managers.find(x=>x.entry_id===m.entry_id);
 assert.equal(row.gameweek_points,36);assert.equal(row.net_gameweek_points,32);
 assert.equal(row.total_points,m.previous_gameweek.total_points+32);
 assert.equal(fixturePlayers(v,fixture)[0].fixture_points,6);
 assert.equal(fixturePlayers(v,fixture)[0].fixture_minutes,90);
 assert.equal(playerStatus(v,row.squad[0]),'Playing');
 assert.equal(v.partial,true);
});
test('confirmed totals are official, not double counted; missing points stay null',()=>{
 const m=snapshot.managers[0],gw=snapshot.latest_gameweek,p=m.squad[0];
 const live={latest_gameweek:gw,event:{data_checked:true},players:{[p.player_id]:{name:p.player,team:1}},live:{},teams:[],fixtures:[],entries:{[m.entry_id]:{picks:[{element:p.player_id,position:1,multiplier:2}],entry_history:{points:50,event_transfers_cost:4,total_points:999}}}};
 const row=merge(snapshot,live).managers.find(x=>x.entry_id===m.entry_id);
 assert.equal(row.gameweek_points,50);assert.equal(row.net_gameweek_points,46);assert.equal(row.total_points,999);assert.equal(row.squad[0].raw_points,null);
});
test('new gameweek without complete previous total or picks does not invent scores',()=>{
 const v=merge(snapshot,{latest_gameweek:snapshot.latest_gameweek+2,event:{data_checked:false},entries:{},fixtures:[],teams:[]});
 assert.ok(v.managers.every(m=>m.total_points===null&&m.squad.length===0));
});
test('kickoffs group simultaneous matches and retain missing kickoff',()=>{
 const f=[{id:1,kickoff_time:'2026-01-01T15:00:00Z'},{id:2,kickoff_time:'2026-01-01T15:00:00Z'},{id:3,kickoff_time:null}];
 assert.deepEqual(kickoffGroups(f).map(x=>x[1].length),[2,1]);assert.equal(net({points:10,transfer_cost:4}),6);
});
