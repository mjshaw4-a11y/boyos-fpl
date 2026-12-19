export const fmt=n=>n==null||!Number.isFinite(Number(n))?'—':Number(n).toLocaleString('en-GB');
export const signed=n=>n==null?'—':n>0?'+'+fmt(n):fmt(n);
export const net=g=>g&&g.points!=null?g.points-(g.transfer_cost??0):null;
export const chipName=c=>({wildcard:'Wildcard',freehit:'Free Hit',bboost:'Bench Boost','3xc':'Triple Captain',manager:'Assistant Manager'}[c]||c||'');
export const date=(value,options)=>value?new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...options}).format(new Date(value)):'TBC';
export const time=v=>date(v,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const day=v=>date(v,{weekday:'short',day:'numeric',month:'short'});
export const status=f=>f.finished?'FT':f.finished_provisional?'FT*':f.started?'LIVE':'Upcoming';
export const completed=(snapshot,gw)=>!!snapshot.events?.find(e=>e.id===gw)?.data_checked;
export const latestCompleted=snapshot=>Math.max(0,...(snapshot.events||[]).filter(e=>e.data_checked).map(e=>e.id));
export const prevTotal=(m,gw)=>m.gameweek_history?.filter(g=>g.gameweek<gw).sort((a,b)=>b.gameweek-a.gameweek)[0]?.total_points??null;
export function rankRows(rows,field='total_points'){const sorted=[...rows].sort((a,b)=>(b[field]??-Infinity)-(a[field]??-Infinity)||(a.overall_rank??Infinity)-(b.overall_rank??Infinity)||a.name.localeCompare(b.name));let rank=0;return sorted.map((m,i)=>{if(i===0||m[field]!==sorted[i-1][field]||m.overall_rank!==sorted[i-1].overall_rank)rank=i+1;return {...m,rank};});}
export function merge(snapshot,live) {
  const gw=live?.latest_gameweek??snapshot.latest_gameweek;
  const final=live?.event?.data_checked??completed(snapshot,gw);
  const prior=rankRows(snapshot.managers.map(m=>({...m,total_points:prevTotal(m,gw),overall_rank:m.gameweek_history?.find(g=>g.gameweek===gw-1)?.overall_rank??null})).filter(m=>m.total_points!=null));
  const managers=snapshot.managers.map(m=>{
    let row={...m}; const p=live?.entries?.[m.entry_id];
    if(live&&p?.picks?.length){
      const squad=p.picks.map(x=>{
        const meta=live.players[x.element]||{}, stats=live.live[x.element]?.stats||{};
        const raw=stats.total_points??null;
        return {player:meta.name??'Player '+x.element,player_id:x.element,team:live.teams.find(t=>t.id===meta.team)?.short_name??null,team_id:meta.team,element_type:meta.position,position:x.position,raw_points:raw,counted_points:raw==null?null:raw*x.multiplier,multiplier:x.multiplier,captain:x.is_captain,vice_captain:x.is_vice_captain,bench:x.position>11,minutes:stats.minutes??null,goals:stats.goals_scored??null,assists:stats.assists??null,clean_sheets:stats.clean_sheets??null,bonus:stats.bonus??null,starts:stats.starts};
      });
      const captain=squad.find(x=>x.captain), vice=squad.find(x=>x.vice_captain);
      const hit=p.entry_history?.event_transfers_cost??null;
      const raw=squad.every(x=>x.counted_points!=null)?squad.reduce((s,x)=>s+x.counted_points,0):null;
      const gross=final?(p.entry_history?.points??null):raw;
      const n=gross==null||hit==null?null:gross-hit;
      const prev=prevTotal(m,gw);
      const priorKnown=gw===1?0:(m.gameweek_history?.some(g=>g.gameweek===gw-1)?prev:null);
      row={...row,latest_gameweek:gw,squad,bench:squad.filter(x=>x.bench),captain,vice_captain:vice,active_chip:p.active_chip,gameweek_points:gross,transfer_cost:hit,net_gameweek_points:n,total_points:final?(p.entry_history?.total_points??null):priorKnown==null||n==null?null:priorKnown+n,overall_rank:p.entry_history?.overall_rank??m.overall_rank,points_on_bench:p.entry_history?.points_on_bench??null,automatic_subs:p.automatic_subs,live_picks:true};
      // Historical transfers in the snapshot are only for its stated gameweek.
      if(m.latest_gameweek!==gw)row.transfers=[];
    }else if(live&&m.latest_gameweek!==gw){
      row={...row,squad:[],bench:[],captain:null,vice_captain:null,active_chip:null,gameweek_points:null,net_gameweek_points:null,transfer_cost:null,total_points:null,transfers:[],live_summary:null,live_picks:false};
    }else if(live)row.live_picks=false;
    return row;
  });
  const ranked=rankRows(managers).map((m,i,arr)=>({...m,rank:m.total_points==null?null:m.rank,rank_change:m.total_points==null||!prior.find(x=>x.entry_id===m.entry_id)?null:prior.find(x=>x.entry_id===m.entry_id).rank-m.rank,gap:m.total_points==null||arr[0].total_points==null?null:arr[0].total_points-m.total_points}));
  return {snapshot,live,gw,final,managers:ranked,fixtures:live?.fixtures??snapshot.fixtures??[],teams:live?.teams??snapshot.teams??[],partial:!!live&&ranked.some(m=>!m.live_picks)};
}
export function fixturePlayers(view,fixture) {
  const ids=new Set([fixture.team_h,fixture.team_a]);
  const short=new Set(view.teams.filter(t=>ids.has(t.id)).map(t=>t.short_name));
  const rows=new Map();
  for(const m of view.managers)for(const p of m.squad||[]){
    if(!ids.has(p.team_id)&&!short.has(p.team))continue;
    const explain=view.live?.live?.[p.player_id]?.explain?.find(x=>x.fixture===fixture.id);
    const points=explain?explain.stats.reduce((s,x)=>s+x.points,0):null;
    const mins=explain?.stats.find(s=>s.identifier==='minutes')?.value??null;
    if(!rows.has(p.player_id))rows.set(p.player_id,{...p,fixture_points:points,fixture_minutes:mins,owners:[]});
    rows.get(p.player_id).owners.push({name:m.name,entry_id:m.entry_id,multiplier:p.multiplier,captain:p.captain,bench:p.bench});
  }
  return [...rows.values()].sort((a,b)=>(b.fixture_points??-Infinity)-(a.fixture_points??-Infinity)||b.owners.length-a.owners.length||String(a.player).localeCompare(String(b.player)));
}
export function kickoffGroups(fixtures) {
  const groups=new Map();
  [...fixtures].sort((a,b)=>(Date.parse(a.kickoff_time)||Infinity)-(Date.parse(b.kickoff_time)||Infinity)).forEach(f=>{
    const k=f.kickoff_time||'TBC';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(f);
  });return [...groups.entries()];
}
export function weeklyRows(snapshot,gw){
  return snapshot.managers.map(m=>{const g=m.gameweek_history?.find(x=>x.gameweek===gw);return g?{name:m.name,entry_id:m.entry_id,score:net(g),bench:g.points_on_bench,hit:g.transfer_cost,chip:g.chip,cap:m.captain_history?.find(x=>x.gameweek===gw),transfers:m.transfer_history?.filter(x=>x.gameweek===gw)||[]}:null}).filter(x=>x&&x.score!=null).sort((a,b)=>b.score-a.score);
}
export function seasonStats(snapshot){
  const end=latestCompleted(snapshot);
  const rows=snapshot.managers.map(m=>{
    const hist=(m.gameweek_history||[]).filter(g=>g.gameweek<=end&&completed(snapshot,g.gameweek)&&net(g)!=null);
    const transfers=(m.transfer_history||[]).filter(t=>t.gameweek<=end&&completed(snapshot,t.gameweek));
    const normal=transfers.filter(t=>!['wildcard','freehit'].includes(t.chip));
    const caps=(m.captain_history||[]).filter(c=>c.gameweek<=end&&completed(snapshot,c.gameweek)&&c.captain_points!=null&&c.best_starting_points!=null);
    const hits=hist.reduce((s,g)=>s+(g.transfer_cost||0),0);
    const best=caps.reduce((s,c)=>s+c.best_starting_points,0);
    const raw=caps.reduce((s,c)=>s+c.captain_points,0);
    return {name:m.name,entry_id:m.entry_id,avg:hist.length?Math.round(hist.reduce((s,g)=>s+net(g),0)/hist.length*10)/10:null,best:hist.length?Math.max(...hist.map(net)):null,worst:hist.length?Math.min(...hist.map(net)):null,bench:hist.length&&hist.every(g=>g.points_on_bench!=null)?hist.reduce((s,g)=>s+g.points_on_bench,0):null,hits:hist.length?hits:null,transfers:hist.length?transfers.length:null,normalPL:hist.length&&m.transfer_history&&normal.every(t=>t.gross_pl!=null)?normal.reduce((s,t)=>s+t.gross_pl,0)-hits:null,cap:best>0?Math.round(raw/best*1000)/10:null,regret:caps.length?caps.reduce((s,c)=>s+Math.max(0,c.best_starting_points-c.captain_points),0):null,wins:0};
  });
  for(let gw=1;gw<=end;gw++){if(!completed(snapshot,gw))continue;const scores=weeklyRows(snapshot,gw);for(const w of scores.filter(x=>x.score===scores[0]?.score)){const row=rows.find(r=>r.entry_id===w.entry_id);if(row)row.wins++}}
  return rows;
}
export function playerStatus(view,p){
  const matches=view.fixtures.filter(f=>[f.team_h,f.team_a].includes(p.team_id)||view.teams.some(t=>t.short_name===p.team&&[f.team_h,f.team_a].includes(t.id)));
  if(matches.length){if(matches.some(f=>f.started&&!f.finished&&!f.finished_provisional))return 'Playing';if(matches.some(f=>!f.started&&!f.finished))return 'To play';if(matches.every(f=>f.finished||f.finished_provisional))return p.minutes>0?'Played':p.minutes===0?'No mins':'Finished';}
  const old=view.snapshot.managers.flatMap(m=>Object.values(m.live_summary||{}).filter(Array.isArray).flat()).find(x=>x.player===p.player&&x.team===p.team);
  if(old&&view.gw===view.snapshot.latest_gameweek)return ({played:p.minutes>0?'Played':p.minutes===0?'No mins':'Finished',playing:'Playing',to_play:'To play'}[old.status]||'Unknown');
  return 'Unknown';
}
