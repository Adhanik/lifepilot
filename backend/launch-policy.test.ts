import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {launchPolicy} from './launch-policy';
const config=JSON.parse(readFileSync('backend/config/launch.json','utf8'));
const prices={input:'1000000',output:'1000000'}; // Synthetic $1 / million; not a provider quote.
test('launch allocation reserves ten percent of the combined $20 ceiling',()=>{
 const prod=launchPolicy(config,'production',prices),stage=launchPolicy(config,'staging',prices);
 assert.equal(prod.enabled,false);assert.equal(stage.enabled,false);assert.equal(prod.user_daily_requests,5);
 assert.equal(prod.global_monthly_micros,'17500000');assert.equal(stage.global_monthly_micros,'500000');
 assert.equal(BigInt(prod.global_monthly_micros)+BigInt(stage.global_monthly_micros),18000000n);
 assert.equal(prod.user_daily_micros,'169840');
});
test('launch budgets are configurable with integer arithmetic and retained safety margin',()=>{
 const p=launchPolicy({...config,monthlyCeilingMicros:'30000000'},'production',prices);assert.equal(p.global_monthly_micros,'26500000');
});
test('unknown prices and malformed budget inputs cannot prepare spend-enabled policy',()=>{
 for(const input of ['', '0','NaN','1.5','-1'])assert.throws(()=>launchPolicy(config,'production',{input,output:'1'}));
 for(const patch of [{safetyMarginBasisPoints:0},{stagingMonthlyMicros:'20000000'},{requestsPerUserPerUtcDay:6},{unknown:true}])assert.throws(()=>launchPolicy({...config,...patch},'production',prices));
});
test('environment allocation and expensive models fail safely without silently raising limits',()=>{
 assert.throws(()=>launchPolicy(config,'invalid' as any,prices));
 assert.throws(()=>launchPolicy(config,'staging',{input:'1000000000',output:'1000000000'}));
 assert.throws(()=>launchPolicy({...config,productionDailyMicros:'19000000'},'production',prices));
});
