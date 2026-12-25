import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {resolve} from 'node:path';
const config=createRequire(resolve('package.json'))('./app.config.js');
const base={name:'LifePilot',scheme:'lifepilot',ios:{bundleIdentifier:'com.amitdhanik.lifepilot.dev',appleTeamId:'existing'}};
test('release variants preserve development identity and isolate staging from production',()=>{
 const keys=['EXPO_PUBLIC_CLOUD_REGISTRATION','APP_VARIANT','LIFEPILOT_PRODUCTION_BUNDLE_ID','LIFEPILOT_STAGING_BUNDLE_ID','EXPO_PUBLIC_AI_GATEWAY_URL','EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];const old=keys.map(k=>process.env[k]);
 try{
  delete process.env.EXPO_PUBLIC_CLOUD_REGISTRATION;delete process.env.APP_VARIANT;assert.equal(config({config:base}),base);
  Object.assign(process.env,{APP_VARIANT:'staging',LIFEPILOT_PRODUCTION_BUNDLE_ID:'com.example.app',LIFEPILOT_STAGING_BUNDLE_ID:'com.example.staging',EXPO_PUBLIC_AI_GATEWAY_URL:'https://stage.invalid/v1/assistant',EXPO_PUBLIC_SUPABASE_URL:'https://auth.invalid',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'});
  const stage=config({config:base});assert.equal(stage.name,'LifePilot Staging');assert.equal(stage.ios.bundleIdentifier,'com.example.staging');assert.equal(stage.ios.appleTeamId,'existing');
  process.env.EXPO_PUBLIC_CLOUD_REGISTRATION='public';assert.throws(()=>config({config:base}),/invitation-only/);delete process.env.EXPO_PUBLIC_CLOUD_REGISTRATION;
  process.env.APP_VARIANT='production';assert.equal(config({config:base}).name,'LifePilot');assert.equal(config({config:base}).ios.bundleIdentifier,'com.example.app');
  process.env.LIFEPILOT_STAGING_BUNDLE_ID='com.example.app';assert.throws(()=>config({config:base}),/distinct/);
  process.env.APP_VARIANT='typo';assert.throws(()=>config({config:base}),/Unknown/);
 }finally{keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i];});}
});
