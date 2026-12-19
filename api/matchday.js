// No authentication or third-party keys required. Only fixed, public FPL endpoints.
const BASE = 'https://fantasy.premierleague.com/api';
const ENTRIES = [5568090,3926846,2368930,9314745,4909963,8848218];
const headers = {Accept:'application/json','User-Agent':'Mozilla/5.0'};
async function get(path) {
  const r = await fetch(BASE+path,{headers,signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw new Error('FPL upstream unavailable');
  return r.json();
}
export function buildMatchday(bootstrap, fixtures, live, entries, gw) {
  const event = bootstrap.events.find(e=>e.id===gw);
  return {
    generated_at:new Date().toISOString(), latest_gameweek:gw,
    event:{id:gw,finished:!!event?.finished,data_checked:!!event?.data_checked,deadline_time:event?.deadline_time,average_entry_score:event?.average_entry_score??null},
    teams:bootstrap.teams.map(t=>({id:t.id,name:t.name,short_name:t.short_name,code:t.code})),
    fixtures:fixtures.map(f=>({id:f.id,code:f.code,team_h:f.team_h,team_a:f.team_a,kickoff_time:f.kickoff_time,started:f.started,finished:f.finished,finished_provisional:f.finished_provisional,team_h_score:f.team_h_score,team_a_score:f.team_a_score})),
    players:Object.fromEntries(bootstrap.elements.map(p=>[p.id,{id:p.id,name:p.web_name,team:p.team,position:p.element_type,code:p.code,status:p.status,news:p.news}])),
    live:Object.fromEntries(live.elements.map(p=>[p.id,{stats:{total_points:p.stats.total_points,minutes:p.stats.minutes,goals_scored:p.stats.goals_scored,assists:p.stats.assists,clean_sheets:p.stats.clean_sheets,bonus:p.stats.bonus,bps:p.stats.bps,yellow_cards:p.stats.yellow_cards,red_cards:p.stats.red_cards,starts:p.stats.starts??null},explain:p.explain??[]} ])),
    entries:Object.fromEntries(entries.filter(x=>x.picks).map(({id,picks})=>[id,{picks:picks.picks,entry_history:picks.entry_history,active_chip:picks.active_chip,automatic_subs:picks.automatic_subs??[]} ])),
    missing_entries:entries.filter(x=>!x.picks).map(x=>x.id),
    lineup_source:null
  };
}
export default async function handler(req,res) {
  if(req.method && req.method!=='GET') {res.setHeader('Allow','GET');return res.status(405).json({error:'GET only'});}
  try {
    const bootstrap=await get('/bootstrap-static/');
    const current=bootstrap.events.find(e=>e.is_current) || [...bootstrap.events].reverse().find(e=>Date.parse(e.deadline_time)<=Date.now());
    if(!current) return res.status(503).json({error:'No active gameweek available'});
    const gw=current.id;
    const [fixtures,live,entries]=await Promise.all([
      get('/fixtures/?event='+gw),get('/event/'+gw+'/live/'),
      Promise.all(ENTRIES.map(async id=>{try{return {id,picks:await get('/entry/'+id+'/event/'+gw+'/picks/')}}catch{return {id,picks:null}}}))
    ]);
    if(!Array.isArray(fixtures)||!Array.isArray(live.elements)) throw new Error('Invalid upstream data');
    const active=fixtures.some(f=>!f.finished && f.kickoff_time && (f.started || Math.abs(Date.parse(f.kickoff_time)-Date.now())<2*3600000));
    res.setHeader('Cache-Control','public, s-maxage='+ (active?120:600)+', stale-while-revalidate=60');
    return res.status(200).json(buildMatchday(bootstrap,fixtures,live,entries,gw));
  } catch {
    res.setHeader('Cache-Control','no-store');
    return res.status(503).json({error:'Live FPL feed temporarily unavailable. Use the last verified snapshot.'});
  }
}
