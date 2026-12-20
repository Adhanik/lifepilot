import { createServer } from 'node:http';
import { assistantResponseSchema } from '../src/features/assistant/assistant-schema';
import { modelMessages, parseProviderContent } from './prompt';
import { requestSchema, MAX_BODY_BYTES, MAX_OUTPUT_TOKENS, boundedResponse } from './request-policy';

// Production deliberately fails closed until verified user authentication and durable
// budget admission are integrated. A public static app token is not authentication.
export function createGateway(options: {environment?: NodeJS.ProcessEnv; fetch?: typeof fetch; deadlineMs?: number} = {}) {
const environment=options.environment ?? process.env;
if (environment.NODE_ENV === 'production') throw new Error('Production gateway disabled: authenticated durable quota admission is required. See backend/RELEASE.md.');
const endpoint=environment.AI_PROVIDER_URL;
if(endpoint && new URL(endpoint).protocol!=='https:')throw new Error('AI provider requires HTTPS');
const requests=new Map<string,number[]>(); let inFlight=0;
const server=createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json'); res.setHeader('Cache-Control','no-store');
  const send=(status:number,error:string)=>{if(!res.destroyed&&!res.writableEnded)res.writeHead(status).end(JSON.stringify({error}));};
  if(req.method==='GET'&&req.url==='/health'){res.end(JSON.stringify({ok:true,mode:'development'}));return;}
  if(req.method!=='POST'||req.url!=='/v1/assistant'){send(404,'Not found');return;}
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??'')){send(415,'JSON required');return;}
  const now=Date.now();
  for(const [key,times] of requests)if(times.every(t=>t<=now-60000))requests.delete(key);
  const key=req.socket.remoteAddress??'unknown'; const recent=(requests.get(key)??[]).filter(t=>t>now-60000);
  if(recent.length>=20||requests.size>=1000||inFlight>=4){send(429,'Please wait before trying again.');return;}
  requests.set(key,[...recent,now]); inFlight++;
  const controller=new AbortController(); const timeout=setTimeout(()=>controller.abort(),options.deadlineMs ?? 30000);
  const disconnect=()=>{if(!res.writableEnded)controller.abort();}; res.on('close',disconnect);
  req.on('aborted',()=>controller.abort());
  const abortBody=()=>{if(!req.complete){send(408,'Request timed out.');req.destroy();}};
  controller.signal.addEventListener('abort',abortBody,{once:true});
  try {
    const chunks:Buffer[]=[];let bytes=0;
    for await(const chunk of req){bytes+=chunk.length;if(bytes>MAX_BODY_BYTES){send(413,'Request too large');return;}chunks.push(chunk);}
    let body;try{body=requestSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{send(400,'Invalid request');return;}
    const apiKey=environment.AI_PROVIDER_API_KEY;const model=environment.AI_MODEL;
    if(!endpoint||!apiKey||!model){send(503,'Cloud assistant is unavailable. Your local tasks and reminders still work.');return;}
    const response=await (options.fetch ?? fetch)(endpoint,{method:'POST',signal:controller.signal,headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify({model,messages:modelMessages(body),temperature:0,max_tokens:MAX_OUTPUT_TOKENS})});
    if(!response.ok){await response.body?.cancel();send(response.status===429?429:502,'Cloud assistant is temporarily unavailable. Please try again later.');return;}
    const data=await boundedResponse(response) as {choices?:{message?:{content?:unknown}}[]};
    const result=assistantResponseSchema.parse(parseProviderContent(data.choices?.[0]?.message?.content));
    // Provider output cannot attach a create operation to an existing local task.
    if(result.type==='proposal'&&result.action.type==='create_task'&&result.action.linkedTaskId)throw new Error('Invalid linked create');
    if(!res.destroyed)res.end(JSON.stringify(result));
  }catch{send(controller.signal.aborted?504:502,'Cloud assistant could not complete this request. No task changes were made.');}
  finally{clearTimeout(timeout);res.off('close',disconnect);inFlight--;}
});
server.requestTimeout=30000;server.headersTimeout=10000;server.maxHeadersCount=30;
return server;
}
if (require.main === module) createGateway().listen(Number(process.env.PORT??process.env.AI_GATEWAY_PORT??8787),process.env.AI_GATEWAY_HOST??'127.0.0.1',()=>console.log('LifePilot development gateway ready'));
