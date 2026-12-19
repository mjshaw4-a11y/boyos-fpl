import {fmt,signed,net,chipName,date,time,day,status,completed,latestCompleted,merge,fixturePlayers,kickoffGroups,weeklyRows,seasonStats,playerStatus} from './model.mjs';
const $=s=>document.querySelector(s);
const main=$('#main'), dialog=$('#detail'), detail=$('#detail-body');
const colors={Joe:'#367b5b',Ben:'#b46b2c',Manny:'#8056b2',Dave:'#2878bc',Curlo:'#c54b60',George:'#308b93'};
const soft={Joe:'#d6edce',Ben:'#f5ddbd',Manny:'#e9dcfa',Dave:'#d4e8fa',Curlo:'#f7d7df',George:'#cbe9e9'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tag=(s,cls='')=>'<span class="tag '+cls+'">'+esc(s)+'</span>';
const avatar=m=>'<span class="avatar" style="--avatar:'+ (soft[m.name]||'#e6eae4')+'">'+esc(m.name.slice(0,2).toUpperCase())+'</span>';
const btn=(label,action,cls='secondary')=>'<button class="'+cls+'" data-action="'+esc(action)+'">'+esc(label)+'</button>';
const mm=m=>'<button class="namebtn" data-action="manager:'+m.entry_id+'">'+esc(m.name)+'<small>'+esc(m.team_name)+'</small></button>';
let mode='boyos',snapshot=null,live=null,view=null,loading=false,liveError=false,snapError=false,chartMetric='total_points',paperGW=null,chartObserver=null,nextPoll=null,toastTimer=null;
const pages=['dashboard','fixtures','managers','history','stats','newspaper'];
const page=()=>pages.includes(location.hash.slice(1))?location.hash.slice(1):'dashboard';
const leagueName=()=>snapshot?.league?.name||'Boyos FPL';
const fresh=()=>!!live && !liveError && Date.now()-Date.parse(live.generated_at)<15*60*1000;
const phase=()=>view.final?'Final':view.fixtures.some(f=>f.started&&!f.finished&&!f.finished_provisional)?'Matchday live':view.fixtures.length&&view.fixtures.every(f=>f.finished||f.finished_provisional)?'Awaiting FPL confirmation':'Gameweek open';
const timeStamp=()=>live?.generated_at??snapshot?.generated_at;
const age=()=>timeStamp()?Math.max(0,Math.floor((Date.now()-Date.parse(timeStamp()))/60000)):null;
const validDate=x=>Number.isFinite(Date.parse(x));
function warning(){
  const parts=[];
  if(liveError)parts.push('Live feed unavailable — displaying the latest successful '+(live?'live response':'saved snapshot')+'.');
  if(!live&&age()>30)parts.push('Saved data is '+age()+' minutes old.');
  if(view.partial)parts.push('Some picks could not be refreshed; affected rows may be older or unavailable.');
  if(snapError)parts.push('History refresh failed; retaining the previously loaded archive.');
  return parts.length?'<div class="warning" role="status">'+esc(parts.join(' '))+'</div>':'';
}
function heading(title,sub,extra=''){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+extra+'</div>'+warning()}
function block(title,body,extra=''){return '<section class="section"><div class="section-head"><h2>'+esc(title)+'</h2>'+extra+'</div>'+body+'</section>'}
function tile(label,value,text){return '<div class="card tile"><div class="label">'+esc(label)+'</div><div class="value">'+esc(value)+'</div><div class="detail">'+esc(text)+'</div></div>'}
function table(){
  return '<div class="card scoreboard"><table class="table"><thead><tr><th>#</th><th>Manager</th><th>GW net</th><th>Total</th><th>Gap</th><th class="wide-only">Hits</th></tr></thead><tbody>'+view.managers.map(m=>'<tr><td class="rank">'+fmt(m.rank)+'<div class="movement '+(m.rank_change>0?'up':m.rank_change<0?'down':'neutral')+'">'+(m.rank_change>0?'↑ '+m.rank_change:m.rank_change<0?'↓ '+(-m.rank_change):m.rank_change===0?'—':'')+'</div></td><td><div class="manager-cell">'+avatar(m)+mm(m)+'</div></td><td class="points">'+fmt(m.net_gameweek_points)+'</td><td><strong>'+fmt(m.total_points)+'</strong></td><td>'+fmt(m.gap)+'</td><td class="wide-only">'+fmt(m.transfer_cost)+'</td></tr>').join('')+'</tbody></table></div>';
}
const team=id=>view.teams.find(t=>t.id===id)||{name:'Unknown team',short_name:'?'};
const club=t=>'<div class="club"><span class="club-mark">'+esc(t.short_name)+'</span>'+esc(t.short_name)+'</div>';
function match(f){
  const s=status(f),score=f.team_h_score!=null&&f.team_a_score!=null?f.team_h_score+' – '+f.team_a_score:time(f.kickoff_time);
  const picks=fixturePlayers(view,f);
  return '<button class="match" data-action="fixture:'+f.id+'" aria-label="'+esc(team(f.team_h).name+' versus '+team(f.team_a).name+', '+s)+'">'+club(team(f.team_h))+'<div><strong>'+esc(score)+'</strong>'+tag(s,s==='LIVE'?'live':s.startsWith('FT')?'done':'')+'<small>'+picks.length+' owned players</small></div>'+club(team(f.team_a))+'</button>';
}
function fixturesList(limit=Infinity){
  if(!view.fixtures.length)return '<div class="card empty">Full fixture data is unavailable in this snapshot. The existing live feed will load when FPL responds.</div>';
  return kickoffGroups(view.fixtures).slice(0,limit).map(([k,fs])=>'<div class="group"><div class="section-head"><button class="group-btn" data-action="group:'+esc(k)+'">'+esc(k==='TBC'?'Kick-off TBC':day(k)+' · '+time(k))+' <span>›</span></button><span class="subtle">'+fs.length+' '+(fs.length===1?'match':'matches')+'</span></div><div class="grid match-grid">'+fs.map(match).join('')+'</div></div>').join('');
}
function managerCard(m){
  const s=m.squad||[],counted=s.filter(x=>x.multiplier>0),left=counted.filter(x=>playerStatus(view,x)==='To play').length,playing=counted.filter(x=>playerStatus(view,x)==='Playing').length;
  return '<button class="card manager-card" data-action="manager:'+m.entry_id+'"><div class="manager-top">'+avatar(m)+'<div><h3>'+esc(m.name)+'</h3><p>'+esc(m.team_name)+'</p></div>'+(m.active_chip?tag(chipName(m.active_chip),'chip'):tag('#'+fmt(m.rank)))+'</div><div class="manager-metrics"><div><b>'+fmt(m.net_gameweek_points)+'</b><small>GW net pts</small></div><div><b>'+fmt(m.total_points)+'</b><small>Season total</small></div></div><div class="mini-line"><span>Captain <strong>'+esc(m.captain?.player||'—')+'</strong></span><span>'+fmt(m.captain?.raw_points)+' raw</span></div><div class="mini-line"><span>'+ (s.length?playing+' active · '+left+' to play':'Picks unavailable')+'</span><strong>View squad ›</strong></div></button>';
}
function dashboard(){
  const leader=view.managers.find(m=>m.total_points!=null),gw=[...view.managers].filter(m=>m.net_gameweek_points!=null).sort((a,b)=>b.net_gameweek_points-a.net_gameweek_points);
  const winners=gw.filter(m=>m.net_gameweek_points===gw[0]?.net_gameweek_points);
  const active=view.fixtures.filter(f=>f.started&&!f.finished&&!f.finished_provisional).length;
  const next=view.fixtures.filter(f=>!f.started&&!f.finished&&f.kickoff_time).sort((a,b)=>Date.parse(a.kickoff_time)-Date.parse(b.kickoff_time))[0];
  return '<section class="hero"><div class="eyebrow"><span class="live-dot"></span>'+esc(leagueName())+' · '+esc(phase())+'</div><h1>Gameweek <span>'+view.gw+'</span></h1><div class="hero-bottom"><p>'+ (view.final?'Official FPL totals confirmed.':'Provisional points from FPL. Bonus and autosubs may change.')+'<br>'+ (next?'Next kick-off '+esc(day(next.kickoff_time)+' '+time(next.kickoff_time)):'')+'</p><div class="stamp">'+(fresh()?'LIVE FEED':'SAVED DATA')+'<br>'+esc(timeStamp()&&validDate(timeStamp())?day(timeStamp())+' '+time(timeStamp()):'Unknown')+' UK</div></div></section>'+warning()+
  '<div class="grid tiles">'+tile('League leader',leader?.name??'—',leader?fmt(leader.total_points)+' points':'Unavailable')+tile('GW lead',winners.length===1?winners[0].name:winners.length?'Tie':'—',gw.length?fmt(gw[0].net_gameweek_points)+' net points':'Unavailable')+tile('Matches live',view.fixtures.length?fmt(active):'—',view.fixtures.length?view.fixtures.filter(f=>f.finished||f.finished_provisional).length+' of '+view.fixtures.length+' finished':'Fixture feed pending')+'</div>'+
  block('League table',table(),'<span class="subtle">'+(view.final?'Official totals':'Live estimate')+'</span>')+
  '<div class="section-head" style="margin-top:12px"><span class="subtle">Points use FPL multipliers less transfer hits; movement vs previous GW.</span>'+btn('Copy WhatsApp','copy-live','action')+'</div>'+
  block('Match centre',fixturesList(2),'<a href="#fixtures">All fixtures ›</a>')+
  block('The boys','<div class="grid manager-grid">'+view.managers.map(managerCard).join('')+'</div>','<a href="#managers">All managers ›</a>');
}
function fixturesPage(){return heading('Match centre','Gameweek '+view.gw+' · All kick-off times in UK time. Tap a match or kick-off group.')+fixturesList()+ '<p class="subtle">FT* means provisional full time. FPL supplies recorded points and minutes, not a verified team-sheet feed.</p>'}
function managersPage(){return heading('The managers','Tap a manager for their current squad, captain, chips, transfers and season record.')+'<div class="grid manager-grid">'+view.managers.map(managerCard).join('')+'</div>'}
function statsPage(){
  const stats=seasonStats(snapshot);
  const fields=[['Weekly wins','wins','Tied winners each receive a win.'],['Average net GW','avg','After transfer hits.'],['Best gameweek','best','Highest net score.'],['Worst gameweek','worst','Lowest net score.'],['Bench points','bench','FPL-reported unused bench points.'],['Transfer hits','hits','Points deducted.'],['Transfer count','transfers','All recorded moves, including chips.'],['Transfer P/L','normalPL','Same-GW incoming minus outgoing raw points, excluding wildcard/free hit moves, less all hits.'],['Captain efficiency','cap','Raw captain points ÷ best starting-pick raw points, available history.'],['Captain regret','regret','Raw points missed vs best starting pick; not multiplied.']];
  return heading('Statistics centre','Confirmed gameweeks only · through GW '+latestCompleted(snapshot)+'.')+'<div class="grid stat-cards">'+fields.map(([title,key,desc])=>{
    const sorted=[...stats].sort((a,b)=>(b[key]??-Infinity)-(a[key]??-Infinity));const max=Math.max(1,...sorted.map(m=>Math.abs(m[key]??0)));
    return '<article class="card"><h2>'+esc(title)+'</h2><p class="subtle" style="margin-top:4px">'+esc(desc)+'</p>'+sorted.map(m=>'<div class="stat-row"><button class="namebtn" data-action="manager:'+m.entry_id+'">'+esc(m.name)+'</button><div class="bar-bg"><div class="bar" style="width:'+Math.min(100,Math.abs(m[key]??0)/max*100)+'%;background:'+ (m[key]<0?'#c76666':colors[m.name]||'#79a93b')+'"></div></div><b>'+esc(key==='normalPL'?signed(m[key]):fmt(m[key]))+(key==='cap'&&m[key]!=null?'%':'')+'</b></div>').join('')+'</article>';
  }).join('')+'</div>';
}
function historySeries(){
  const gws=(snapshot.events||[]).filter(e=>e.data_checked&&e.id<=latestCompleted(snapshot)).map(e=>e.id);
  const ms=snapshot.managers;const data=ms.map(m=>({name:m.name,color:colors[m.name]||'#444',values:gws.map(gw=>{
    const g=m.gameweek_history.find(x=>x.gameweek===gw);if(!g)return null;
    if(chartMetric==='net')return net(g);
    if(chartMetric==='league_rank'){const totals=ms.map(o=>o.gameweek_history.find(x=>x.gameweek===gw)?.total_points).filter(v=>v!=null);return 1+totals.filter(v=>v>g.total_points).length}
    return g[chartMetric]??null;
  })}));return {gws,data};
}
function history(){
  const {gws,data}=historySeries();
  return heading('Season history','Confirmed gameweeks · compare the managers across the season.')+'<section class="card"><div class="seg">'+[['total_points','Total points'],['net','GW points'],['league_rank','League rank'],['overall_rank','Overall rank']].map(([k,l])=>'<button data-action="chart:'+k+'" aria-pressed="'+(chartMetric===k)+'">'+l+'</button>').join('')+'</div><canvas class="chart" id="chart" role="img" aria-label="Historical '+esc(chartMetric.replaceAll('_',' '))+' line chart. Exact values in data table below."></canvas><div class="legend">'+data.map(m=>'<span><i style="background:'+m.color+'"></i>'+esc(m.name)+'</span>').join('')+'</div><details class="history-data"><summary>View exact data</summary><div class="overflow"><table class="table"><thead><tr><th>GW</th>'+data.map(m=>'<th>'+esc(m.name)+'</th>').join('')+'</tr></thead><tbody>'+gws.map((gw,i)=>'<tr><td>'+gw+'</td>'+data.map(m=>'<td>'+fmt(m.values[i])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details></section>';
}
function drawChart(){
  const canvas=$('#chart');if(!canvas)return;
  const {gws,data}=historySeries(),all=data.flatMap(m=>m.values).filter(x=>x!=null);
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
  if(!all.length){ctx.font='14px system-ui';ctx.fillText('No confirmed gameweek data available',12,30);return}
  const pad={l:chartMetric==='overall_rank'?66:38,r:12,t:12,b:30},cw=w-pad.l-pad.r,ch=h-pad.t-pad.b;
  const reverse=chartMetric.includes('rank'),low=chartMetric==='league_rank'?1:Math.min(...all),high=chartMetric==='league_rank'?snapshot.managers.length:Math.max(...all),range=Math.max(1,high-low);
  const x=i=>pad.l+cw*i/Math.max(1,gws.length-1),y=n=>pad.t+ch*(reverse?(n-low)/range:(high-n)/range);
  ctx.font='11px system-ui';ctx.fillStyle='#627077';ctx.strokeStyle='#e1e8e0';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){let v=reverse?low+range*i/4:high-range*i/4,yy=pad.t+ch*i/4;ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(w-pad.r,yy);ctx.stroke();ctx.fillText(Math.round(v).toLocaleString('en-GB'),1,yy+4)}
  gws.forEach((g,i)=>{if(i===0||i===gws.length-1||i%Math.max(1,Math.ceil(gws.length/7))===0)ctx.fillText(''+g,x(i)-4,h-8)});
  for(const m of data){ctx.strokeStyle=m.color;ctx.fillStyle=m.color;ctx.lineWidth=2.2;ctx.beginPath();let active=false;m.values.forEach((v,i)=>{if(v==null){active=false;return}if(active)ctx.lineTo(x(i),y(v));else ctx.moveTo(x(i),y(v));active=true});ctx.stroke();m.values.forEach((v,i)=>{if(v==null)return;ctx.beginPath();ctx.arc(x(i),y(v),2.5,0,2*Math.PI);ctx.fill()})}
}
function weeklyContent(gw){
  const rows=weeklyRows(snapshot,gw),top=rows.filter(r=>r.score===rows[0]?.score),bottom=rows.filter(r=>r.score===rows.at(-1)?.score);
  const caps=rows.filter(r=>r.cap?.captain_points!=null).sort((a,b)=>b.cap.captain_points-a.cap.captain_points);
  const benches=rows.filter(r=>r.bench!=null).sort((a,b)=>b.bench-a.bench);
  const moves=rows.flatMap(r=>r.transfers.filter(t=>t.gross_pl!=null).map(t=>({...t,manager:r.name}))).sort((a,b)=>b.gross_pl-a.gross_pl);
  const winner=top.map(r=>r.name).join(' & '),loser=bottom.map(r=>r.name).join(' & ');
  const headline=top.length?'GW '+gw+': '+winner+(top.length>1?' share the spoils':' takes the week'):'No scores available';
  const articles=[];
  if(rows.length)articles.push(['The scores',rows.map(r=>r.name+' '+r.score+' pts').join(' · ')+'. '+winner+' finished '+(top[0].score-bottom[0].score)+' points ahead of '+loser+'.']);
  if(caps.length){const leaders=caps.filter(r=>r.cap.captain_points===caps[0].cap.captain_points);articles.push(['Captain watch',leaders.map(r=>r.name+' ('+r.cap.captain+')').join(', ')+' recorded '+caps[0].cap.captain_points+' raw captain points, the joint or outright best in the league.']);}
  if(benches.length)articles.push(['Bench watch',benches.filter(r=>r.bench===benches[0].bench).map(r=>r.name).join(' & ')+' had '+benches[0].bench+' reported bench points.']);
  if(moves.length)articles.push(['Transfer desk',moves[0].manager+' brought in '+moves[0].in+' for '+moves[0].out+' ('+signed(moves[0].gross_pl)+' raw points difference, before hits).']);
  const chips=rows.filter(r=>r.chip);if(chips.length)articles.push(['Chips played',chips.map(r=>r.name+': '+chipName(r.chip)).join(' · ')+'.']);
  return {headline,articles,rows};
}
function newspaper(){
  const gws=(snapshot.events||[]).filter(e=>e.data_checked&&weeklyRows(snapshot,e.id).length).map(e=>e.id).reverse();
  if(!gws.includes(paperGW))paperGW=gws[0]??null;
  if(!paperGW)return heading('The Boyos paper','Weekly reports use only confirmed scores.')+'<div class="card empty">No confirmed gameweek is available yet.</div>';
  const {headline,articles,rows}=weeklyContent(paperGW);
  return heading('The weekly paper','A data-led digest for the group chat.')+'<div class="paper-toolbar"><label for="edition" class="subtle">Edition</label><select id="edition">'+gws.map(gw=>'<option value="'+gw+'" '+(paperGW===gw?'selected':'')+'>Gameweek '+gw+'</option>').join('')+'</select>'+btn('Copy to WhatsApp','copy-paper','action')+'</div><article class="card paper"><header class="paper-mast"><p>'+esc(leagueName())+' · GW '+paperGW+' · Final edition</p><h2>The Boyos Times</h2><p>Fantasy football, facts &amp; bragging rights</p></header><h2 class="paper-headline">'+esc(headline)+'</h2><p>'+esc(rows[0]?.score!=null?rows[0].score+' net points led the way in the confirmed gameweek.':'')+'</p><div class="columns">'+articles.map(([t,p])=>'<article><h3>'+esc(t)+'</h3><p>'+esc(p)+'</p></article>').join('')+'</div></article>';
}
function show(content){detail.innerHTML=content;if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
function playerRow(p){
  const state=playerStatus(view,p);
  return '<div class="detail-row"><div><strong>'+esc(p.player)+'</strong> '+(p.captain?tag('C','chip'):p.vice_captain?tag('VC'):'')+(p.bench?tag('FPL bench'):'')+'<small>'+esc(p.team||'Club unknown')+' · '+esc(state)+' · '+fmt(p.minutes)+' min</small><div class="tags">'+(p.goals?tag(p.goals+' G','done'):'')+(p.assists?tag(p.assists+' A','done'):'')+(p.bonus?tag(p.bonus+' bonus'):'')+'</div></div><div class="points">'+fmt(p.counted_points)+'<small>'+fmt(p.raw_points)+' raw ×'+fmt(p.multiplier)+'</small></div></div>';
}
function managerDetail(id){
  const m=view.managers.find(x=>x.entry_id===id);if(!m)return;
  const s=seasonStats(snapshot).find(x=>x.entry_id===id),history=[...(m.gameweek_history||[])].filter(g=>completed(snapshot,g.gameweek)).reverse();
  show('<h2>'+esc(m.name)+' · '+esc(m.team_name)+'</h2><p class="subtle">'+esc(m.manager)+' · <a href="https://fantasy.premierleague.com/entry/'+m.entry_id+'/event/'+view.gw+'" target="_blank" rel="noopener">Official FPL team ↗</a></p><div class="grid tiles">'+tile('GW net',fmt(m.net_gameweek_points),'Hits '+fmt(m.transfer_cost))+tile('Total',fmt(m.total_points),'League #'+fmt(m.rank))+tile('Captain',m.captain?.player||'—',fmt(m.captain?.raw_points)+' raw pts')+'</div><h3>Current squad · GW '+view.gw+'</h3><p class="subtle">FPL selection, not confirmed Premier League starting XI. '+(m.active_chip?'Active chip: '+esc(chipName(m.active_chip))+'. ':'')+'Counted points reflect current FPL multipliers.</p>'+((m.squad||[]).length?(m.squad.filter(p=>!p.bench).map(playerRow).join('')+'<h3>Bench</h3>'+m.squad.filter(p=>p.bench).map(playerRow).join('')):'<p class="empty">Squad not available for this gameweek.</p>')+'<h3>Gameweek transfers</h3>'+((m.transfers||[]).length?m.transfers.map(t=>'<div class="detail-row"><div><strong>'+esc(t.in)+'</strong> in<small>'+esc(t.out)+' out</small></div><strong>'+signed(t.gross_pl??(t.in_points!=null&&t.out_points!=null?t.in_points-t.out_points:null))+'</strong></div>').join(''):'<p class="subtle">'+(m.latest_gameweek===snapshot.latest_gameweek?'No transfers in loaded archive.':'Current transfer history has not yet been archived.')+'</p>')+'<h3>Season record · confirmed weeks</h3><div class="grid tiles">'+tile('GW wins',fmt(s?.wins),'Shared ties count')+tile('Average',fmt(s?.avg),'Net per GW')+tile('Transfer P/L',signed(s?.normalPL),'Normal moves less hits')+'</div><h3>Chips played</h3><p class="subtle">'+esc((m.season_insights?.chips_used||[]).map(c=>chipName(c.name)+' GW'+c.event).join(' · ')||'None recorded')+'</p><h3>Gameweek history</h3><div class="overflow"><table class="table"><thead><tr><th>GW</th><th>Net</th><th>Total</th><th>Bench</th></tr></thead><tbody>'+history.map(g=>'<tr><td>'+g.gameweek+'</td><td>'+fmt(net(g))+'</td><td>'+fmt(g.total_points)+'</td><td>'+fmt(g.points_on_bench)+'</td></tr>').join('')+'</tbody></table></div><details class="history-data"><summary>Captain history</summary>'+[...(m.captain_history||[])].filter(c=>completed(snapshot,c.gameweek)).reverse().map(c=>'<div class="detail-row"><div><strong>GW'+c.gameweek+' · '+esc(c.captain||'Unknown')+'</strong><small>Best starting pick: '+esc(c.best_starting_player||'—')+' ('+fmt(c.best_starting_points)+')</small></div><strong>'+fmt(c.captain_points)+'</strong></div>').join('')+'</details><details class="history-data"><summary>Transfer history</summary>'+[...(m.transfer_history||[])].filter(t=>completed(snapshot,t.gameweek)).reverse().map(t=>'<div class="detail-row"><div><strong>GW'+t.gameweek+' · '+esc(t.in)+' in</strong><small>'+esc(t.out)+' out · '+esc(chipName(t.chip)||'Normal')+'</small></div><strong>'+signed(t.gross_pl)+'</strong></div>').join('')+'</details>');
}
function matchDetail(f){
  const rows=fixturePlayers(view,f);const name=team(f.team_h).name+' v '+team(f.team_a).name;
  show('<h2>'+esc(name)+'</h2><p class="subtle">'+esc(day(f.kickoff_time)+' · '+time(f.kickoff_time))+' UK · '+esc(status(f))+'</p><div class="hero" style="margin-top:14px"><h2>'+esc(f.team_h_score!=null&&f.team_a_score!=null?f.team_h_score+' – '+f.team_a_score:time(f.kickoff_time))+'</h2><p class="subtle" style="color:#c7d4cd">Match score from FPL</p></div><h3>Owned players</h3><p class="subtle">Actual starting lineups are not available in the verified feed. A recorded appearance is not a confirmed start. <a href="https://www.premierleague.com/" target="_blank" rel="noopener">Official Premier League team news ↗</a></p>'+ (rows.length?rows.map(p=>'<div class="detail-row"><div><strong>'+esc(p.player)+'</strong><small>'+esc(p.team||'')+' · '+(p.fixture_minutes>0?fmt(p.fixture_minutes)+' min recorded':p.fixture_minutes===0?'0 min recorded':'Minutes unavailable')+(p.owners.length===1?' · Differential':'')+'</small><div class="tags">'+p.owners.map(o=>tag(o.name+(o.captain?' C':'')+(o.bench?' bench':'')+' ×'+fmt(o.multiplier),o.captain?'chip':'')).join('')+'</div></div><div class="points">'+fmt(p.fixture_points)+'<small>match pts</small></div></div>').join(''):'<p class="empty">No owned players identified in the available squad data.</p>')+'<h3>Impact on each manager</h3>'+view.managers.map(m=>{
    const owned=rows.flatMap(p=>p.owners.filter(o=>o.entry_id===m.entry_id&&o.multiplier>0).map(o=>({points:p.fixture_points,multiplier:o.multiplier})));
    const points=owned.length&&owned.every(o=>o.points!=null)?owned.reduce((a,o)=>a+o.points*o.multiplier,0):null;
    return '<div class="detail-row"><div><strong>'+esc(m.name)+'</strong><small>'+owned.length+' counted selections</small></div><strong>'+fmt(points)+'</strong></div>';
  }).join('')+'<p class="subtle">Per-match points exclude hits and pending autosubs; unavailable points are shown as —, not zero.</p>');
}
function groupDetail(k){
  const fs=view.fixtures.filter(f=>(f.kickoff_time||'TBC')===k);show('<h2>'+esc(k==='TBC'?'Kick-off TBC':day(k)+' · '+time(k))+'</h2><p class="subtle">'+fs.length+' fixtures in this kick-off group</p><div class="grid match-grid" style="margin:14px 0">'+fs.map(match).join('')+'</div><h3>Manager impact</h3>'+view.managers.map(m=>{
    const picked=fs.flatMap(f=>fixturePlayers(view,f).flatMap(p=>p.owners.filter(o=>o.entry_id===m.entry_id&&o.multiplier>0).map(o=>({p,o}))));
    const points=picked.length&&picked.every(({p})=>p.fixture_points!=null)?picked.reduce((a,{p,o})=>a+p.fixture_points*o.multiplier,0):null;
    return '<div class="detail-row"><div><strong>'+esc(m.name)+'</strong><small>'+esc(picked.map(({p,o})=>p.player+(o.captain?' (C)':'')).join(', ')||'No identified counted picks')+'</small></div><strong>'+fmt(points)+'</strong></div>'
  }).join(''));
}
function liveText(){return '*'+leagueName()+' · GW'+view.gw+'*\n'+(view.final?'Final FPL scores':'Provisional FPL scores')+'\n'+view.managers.map(m=>fmt(m.rank)+'. '+m.name+' — '+fmt(m.net_gameweek_points)+' GW / '+fmt(m.total_points)+' total'+(m.active_chip?' ('+chipName(m.active_chip)+')':'')).join('\n')+'\nUpdated '+day(timeStamp())+' '+time(timeStamp())+' UK'+(liveError?' (last available data)':'')+'\n'+location.origin}
function paperText(){const p=weeklyContent(paperGW);return '*THE BOYOS TIMES — GW'+paperGW+'*\n'+p.headline+'\n\n'+p.articles.map(([t,v])=>'*'+t+'*\n'+v).join('\n\n')+'\n'+location.origin+'/#newspaper'}
function notify(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3200)}
async function copy(str){try{await navigator.clipboard.writeText(str);notify('Copied — ready to paste into WhatsApp')}catch{show('<h2>Copy for WhatsApp</h2><p class="subtle">Select and copy the text below.</p><textarea aria-label="WhatsApp message" style="width:100%;min-height:260px;margin-top:10px">'+esc(str)+'</textarea>');detail.querySelector('textarea').select()}}
function render(){
  if(!snapshot||!view)return;chartObserver?.disconnect();const p=page();document.title=leagueName()+' | '+({dashboard:'Matchday',fixtures:'Fixtures',managers:'Managers',history:'History',stats:'Statistics',newspaper:'Weekly Paper'}[p]);
  document.querySelectorAll('#nav a').forEach(a=>{a.classList.toggle('active',a.dataset.page===p);if(a.dataset.page===p)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  main.innerHTML=({dashboard,fixtures:fixturesPage,managers:managersPage,history,stats:statsPage,newspaper}[p])();
  if(p==='history'){drawChart();chartObserver=new ResizeObserver(drawChart);chartObserver.observe($('#chart'))}
}
async function json(path){const res=await fetch(path,{signal:AbortSignal.timeout(15000)});if(!res.ok)throw new Error('Feed unavailable');return res.json()}
function schedule(){
  clearTimeout(nextPoll);const active=view?.fixtures?.some(f=>!f.finished&&(f.started||f.kickoff_time&&Math.abs(Date.parse(f.kickoff_time)-Date.now())<2*3600000));nextPoll=setTimeout(()=>{if(!document.hidden&&!dialog.open)refresh();else schedule()},active?120000:600000);
}
async function refresh({switching=false}={}){
  if(loading)return;loading=true;$('#refresh').disabled=true;
  const selected=mode;
  const paths={boyos:'/boyos-data.json',george:'/george-league-data.json'};
  const [s,l]=await Promise.allSettled([json(paths[selected]),json('/api/matchday')]);
  if(mode!==selected){loading=false;$('#refresh').disabled=false;return refresh({switching:true})}
  snapError=s.status==='rejected';
  if(s.status==='fulfilled'&&Array.isArray(s.value.managers)){snapshot=s.value}else if(switching){snapshot=null}
  if(l.status==='fulfilled'&&l.value.entries&&Array.isArray(l.value.fixtures)){live=l.value;liveError=false}else liveError=true;
  if(snapshot){
    // Never overlay data from an older gameweek than the verified archive.
    if(live&&live.latest_gameweek<snapshot.latest_gameweek){live=null;liveError=true}
    view=merge(snapshot,live);render();
  }else main.innerHTML='<div class="warning">The league archive could not be loaded. '+btn('Retry','refresh')+'</div>';
  loading=false;$('#refresh').disabled=false;schedule();
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');if(!el)return;
  const action=el.dataset.action;
  if(action==='refresh')refresh();
  else if(action==='copy-live')copy(liveText());
  else if(action==='copy-paper')copy(paperText());
  else if(action.startsWith('manager:'))managerDetail(Number(action.split(':')[1]));
  else if(action.startsWith('fixture:')){const f=view.fixtures.find(x=>x.id===Number(action.split(':')[1]));if(f)matchDetail(f)}
  else if(action.startsWith('group:'))groupDetail(action.slice(6));
  else if(action.startsWith('chart:')){chartMetric=action.slice(6);render()}
});
$('#close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
$('#refresh').addEventListener('click',()=>refresh().then(()=>notify(liveError?'Showing last available data':'Data refreshed')));
$('#league').addEventListener('change',e=>{mode=e.target.value;paperGW=null;dialog.close();snapshot=null;view=null;main.innerHTML='<div class="loading"><div class="spinner"></div><h1>Loading league…</h1></div>';refresh({switching:true})});
document.addEventListener('change',e=>{if(e.target.id==='edition'){paperGW=Number(e.target.value);render()}});
window.addEventListener('hashchange',()=>{dialog.close();render();window.scrollTo(0,0)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!dialog.open)refresh()});
refresh();
