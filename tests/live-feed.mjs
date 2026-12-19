// Integration test against the same real public FPL feeds already used by the repository.
// No data is persisted and no credentials are required.
import assert from 'node:assert/strict';
import handler from '../api/matchday.js';
let code,body,cache;
await handler({method:'GET'},{setHeader(k,v){if(k==='Cache-Control')cache=v},status(n){code=n;return this},json(v){body=v;return this}});
assert.equal(code,200,body?.error);
assert.ok(Number.isInteger(body.latest_gameweek));
assert.ok(Array.isArray(body.fixtures));
assert.ok(Object.keys(body.players).length>0);
assert.ok(Object.keys(body.live).length>0);
assert.ok(body.entries&&Array.isArray(body.missing_entries));
assert.ok(cache.includes('s-maxage='));
console.log('Verified upstream GW'+body.latest_gameweek+'; '+body.fixtures.length+' fixtures; '+Object.keys(body.entries).length+' of 6 entries available.');
