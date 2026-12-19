# Boyos FPL

Mobile-first, dependency-free mini-league match centre for Boyos and the George/Joe/Curlo league.

## Data & scoring

- Existing `/api/boyos`, Cloudflare Worker, `boyos-data.json`, `george-league-data.json` and historical data scripts remain available.
- `/api/matchday` calls the same public FPL bootstrap, current gameweek fixtures, event live and six fixed entry picks endpoints. No secrets, scraping, external account credentials or arbitrary proxy path. A failed or unavailable pick is not treated as a zero score.
- During the gameweek the table uses player points × current FPL pick multiplier less hits. Season totals use the confirmed previous GW total plus that provisional net score. When FPL marks data checked, use the official entry-history points and total. Autosubs, vice captain and bonus may change until FPL finalises the week. Overall rank for provisional rows is the most recent FPL-published rank, not an independently calculated live overall rank.
- Fixture impact uses the fixture-specific `explain` points rather than allocating an entire double gameweek score to each match. Fixture minutes are only shown if supplied by FPL. A FPL squad bench is not the real-world club bench. Real-world starting XI/bench is unavailable in the verified feed; match detail links to official PL team news. No inferred or invented lineups.
- Season chart, statistical leaderboards and newspaper use data-checked gameweeks from the historical snapshot; missing records are shown as unavailable, not zero. Captain efficiency is raw captain points divided by best original starting pick raw points, not a calculation of chip effects. Transfer P/L measures same-GW raw incoming minus outgoing points, minus hits, excluding wildcard/free hit moves. Tied weekly winners share a win. Historical archive only covers the recorded season.
- UK time (Europe/London) for all kickoff groups.

## Refresh and free hosting

The public GitHub Actions job has been running every five minutes Fri–Sun and hourly Mon–Thu. Each historical run performs many repeated FPL requests and may generate a new Git commit. Five-minute commits could cause 288 Vercel deployments/day, exceeding Hobby's 100/day. The recommended/configured archival schedule is at minutes 7 and 37 every hour (48/day, including midweek fixtures). The UI polls the lightweight live route every 120 seconds around fixtures (10 minutes otherwise); hidden tabs and open detail dialogs pause scheduled polling. CDN caches shared live output for two minutes near kickoffs / ten minutes outside match windows. Manual refresh respects caching. A network failure retains latest successful data and labels it. GitHub schedules are best effort; neither polling nor FPL publishing is a guaranteed two-minute SLA.

No paid service is configured. Vercel Hobby deployment quotas and usage apply to the whole account, and canceled builds count. GitHub standard hosted runners are free for public repos. See official docs:
- https://vercel.com/docs/limits
- https://vercel.com/docs/project-configuration/project-settings
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- https://www.premierleague.com/en/news/4081650
- https://www.api-football.com/pricing (optional provider needs a verified current-season plan/key; free allowance 100/day; not integrated)

## Development / tests

Static HTML/CSS/ES modules; no npm build needed on Vercel. `node --test tests/model.test.mjs` verifies calculations and snapshot fallback. `node tests/browser-smoke.mjs` exercises interactions in mobile/desktop Playwright Chromium (requires Playwright and browser installation; `CHROMIUM_PATH` optional). The browser test's mock match data is solely a local test fixture and is not presented as live data.
