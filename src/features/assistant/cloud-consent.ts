import type { SQLiteDatabase } from 'expo-sqlite';
const listeners=new Set<()=>void>();
export async function cloudConsentEnabled(db:SQLiteDatabase){const row=await db.getFirstAsync<{enabled:number;policy_version:number}>('SELECT enabled, policy_version FROM cloud_ai_consent WHERE id = 1');return row?.enabled===1&&row.policy_version===1;}
export async function setCloudConsent(db:SQLiteDatabase,enabled:boolean){
 // Abort in-flight transmission immediately; persistence failures remain visible.
 if(!enabled)for(const listener of listeners)listener();
 await db.runAsync('UPDATE cloud_ai_consent SET enabled = ?, policy_version = 1, updated_at = ? WHERE id = 1',enabled?1:0,new Date().toISOString());
}
export function onCloudRevoked(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
