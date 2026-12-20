import { z } from 'zod';
const task = z.object({
  id: z.string().min(1).max(128), title: z.string().max(200),
  status: z.enum(['active','waiting','completed']), dueAt: z.string().datetime().nullable(),
  dueHasTime: z.boolean(), revision: z.number().int().nonnegative(),
}).strict();
export const requestSchema = z.object({
  message: z.string().trim().min(1).max(4000), now: z.string().datetime(),
  timezone: z.string().min(1).max(100).refine(value => { try { new Intl.DateTimeFormat('en',{timeZone:value}); return true; } catch { return false; } }),
  tasks: z.array(task).max(50),
  history: z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(4000)}).strict()).max(8),
}).strict().refine(value => Buffer.byteLength(JSON.stringify(value)) <= 24000, 'Context budget exceeded');
export const MAX_BODY_BYTES = 32768;
export const MAX_PROVIDER_BYTES = 65536;
export const MAX_OUTPUT_TOKENS = 1200;
export async function boundedResponse(response: Response): Promise<unknown> {
  if (!response.body) throw new Error('Empty response');
  const reader=response.body.getReader(); const chunks:Uint8Array[]=[]; let size=0;
  try { for (;;) { const part=await reader.read(); if(part.done)break; size+=part.value.byteLength;
    if(size>MAX_PROVIDER_BYTES)throw new Error('Response limit exceeded'); chunks.push(part.value); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(()=>undefined); }
}
