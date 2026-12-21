import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionStorage } from './auth-storage';
function fixture() {
 const data = new Map<string,string>(); let fail = false;
 const store = { getItemAsync: async (k:string) => data.get(k) ?? null, setItemAsync: async (k:string,v:string) => { assert.ok(Buffer.byteLength(v)<=1500);if(fail&&k==='session')throw Error('keychain failure');data.set(k,v); }, deleteItemAsync: async(k:string)=>{data.delete(k);} };
 return {data,storage:sessionStorage(store),restart:()=>sessionStorage(store),fail:()=>{fail=true;}};
}
test('secure sessions preserve Unicode and long tokens across restart; signout removes only owned keys',async()=>{
 const f=fixture();f.data.set('unrelated','keep');const value=JSON.stringify({token:'secret'.repeat(1000),name:'अमित 😀'.repeat(90)});
 await f.storage.setItem('session',value);assert.equal(await f.restart().getItem('session'),value);
 await f.storage.removeItem('session');assert.equal(await f.storage.getItem('session'),null);assert.deepEqual([...f.data],[['unrelated','keep']]);
});
test('failed keychain manifest write preserves previous valid session; no plaintext fallback',async()=>{
 const f=fixture();await f.storage.setItem('session','previous');f.fail();await assert.rejects(f.storage.setItem('session','next'.repeat(3000)),/keychain failure/);
 assert.equal(await f.restart().getItem('session'),'previous');assert.equal(f.data.size,2);
});
test('concurrent session writes are serialized; missing or invalid chunks fail closed',async()=>{
 const f=fixture();await Promise.all([f.storage.setItem('session','one'),f.storage.setItem('session','two')]);assert.equal(await f.storage.getItem('session'),'two');
 f.data.delete([...f.data.keys()].find(k=>k!=='session')!);await assert.rejects(f.storage.getItem('session'),/could not be loaded/);
 f.data.set('session','{"generation":"../bad","count":500}');await assert.rejects(f.storage.getItem('session'),/Invalid/);
});
