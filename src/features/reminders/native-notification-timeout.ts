type QueueOptions = { name?: string; key?: string; joinActive?: boolean; readOnly?: boolean; rejectErrors?: boolean; reason?: string };
export type QueueOperationStatus = { id: number; state: 'queued' | 'running' | 'completed' | 'failed'; queuedAt: string; startedAt?: string; settledAt?: string; error?: string; waitMs?: number; durationMs?: number };
/** One native lane. Caller timeout never advances the lane or cancels native work. */
export function createSerialQueue(timeoutMs = 5000) {
  let tail: Promise<unknown> = Promise.resolve();
  let pending=0, pendingMutations=0, generation=0, lastError:string|null=null, completedAt:string|null=null;
  let active: {id:number;name:string;started:number;queued:number;readOnly:boolean}|null=null;
  const waiting = new Map<number,{id:number;name:string;readOnly:boolean;queuedAt:number;reason?:string}>();
  const keyed = new Map<string, {work:Promise<unknown>;id:number}>();
  const operations = new Map<string, QueueOperationStatus>();
  const events: Record<string, unknown>[] = [];
  function event(value: Record<string, unknown>) {
    events.push({...value,at:new Date().toISOString()}); if(events.length>100)events.shift();
    if(typeof __DEV__!=='undefined'&&__DEV__)console.info('[LifePilot notification queue]',JSON.stringify(value));
  }
  function enqueue<T>(operation: () => Promise<T>, after?: () => Promise<void>, settled?: () => void, options: QueueOptions = {}): Promise<T | undefined> {
    const wait = (work: Promise<T>, id: number) => {
      let done=false;
      const observed=work.then(value=>{done=true;return value;},error=>{done=true;throw error;});
      if (options.rejectErrors) return new Promise<T | undefined>((resolve,reject) => {
        const timer=setTimeout(()=>{event({id,state:'caller-timeout',cancelled:false});resolve(undefined);},timeoutMs);
        observed.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
      });
      return settleNativeNotification(observed,undefined,timeoutMs,()=>{if(!done)event({id,state:'caller-timeout',cancelled:false});});
    };
    if(options.key&&keyed.has(options.key)){const existing=keyed.get(options.key)!;return wait(existing.work as Promise<T>,existing.id);}
    const id=++generation, queuedAt=Date.now(), name=options.name??'native mutation';pending++;if(!options.readOnly)pendingMutations++;
    if(options.key){operations.set(options.key,{id,state:'queued',queuedAt:new Date(queuedAt).toISOString()});if(operations.size>100)operations.delete(operations.keys().next().value!);}
    const update=(patch:Partial<QueueOperationStatus>)=>{if(options.key&&operations.get(options.key)?.id===id)operations.set(options.key,{...operations.get(options.key)!,...patch});};
    waiting.set(id,{id,name,readOnly:!!options.readOnly,queuedAt,reason:options.reason});
    event({id,name,state:'queued',reason:options.reason});
    const queued = tail.catch(() => undefined).then(async () => {
      if(options.key&&!options.joinActive)keyed.delete(options.key);
      waiting.delete(id);
      active={id,name,queued:queuedAt,started:Date.now(),readOnly:!!options.readOnly};
      update({state:'running',startedAt:new Date().toISOString(),waitMs:Date.now()-queuedAt});
      event({id,name,state:'started',waitMs:Date.now()-queuedAt});
      try {
        const result=await operation();if(after)await after();
        if(!options.readOnly){lastError=null;completedAt=new Date().toISOString();}
        update({state:'completed',settledAt:new Date().toISOString(),durationMs:Date.now()-active.started});
        event({id,name,state:'completed',durationMs:Date.now()-active.started});return result;
      } catch(error) {
        update({state:'failed',settledAt:new Date().toISOString(),durationMs:Date.now()-active.started,error:error instanceof Error?error.message:String(error)});
        if(!options.readOnly)lastError=error instanceof Error?error.message:String(error);
        event({id,name,state:'failed',durationMs:Date.now()-active.started,error:error instanceof Error?error.name:'Error',message:error instanceof Error?error.message.slice(0,240):'Unknown error'});throw error;
      } finally {
        pending--;if(!options.readOnly)pendingMutations--;active=null;if(options.key&&options.joinActive)keyed.delete(options.key);
        try{settled?.();}catch{/* Observers cannot change queue outcomes. */}
      }
    });
    if(options.key)keyed.set(options.key,{work:queued,id});
    tail=queued.catch(()=>undefined);
    return wait(queued,id);
  }
  enqueue.operationStatus=(key:string)=>{const value=operations.get(key);return value?{...value}:null;};
  enqueue.status=()=>({state:pending?'pending':lastError?'failed':'completed',pending,pendingMutations,pendingReads:pending-pendingMutations,queued:[...waiting.values()].map(j=>({...j,waitMs:Date.now()-j.queuedAt})),generation,lastError,completedAt,
    active:active?{id:active.id,name:active.name,readOnly:active.readOnly,waitMs:active.started-active.queued,executionMs:Date.now()-active.started}:null,
    recent:[...events]});
  return enqueue;
}
export const NATIVE_NOTIFICATION_TIMEOUT_MS = 5000;
export function settleNativeNotification<T>(operation: Promise<T>, fallback: T, timeoutMs = NATIVE_NOTIFICATION_TIMEOUT_MS, onTimeout?: () => void): Promise<T> {
  return new Promise(resolve => {
    const timeout=setTimeout(()=>{onTimeout?.();resolve(fallback);},timeoutMs);
    operation.then(value=>{clearTimeout(timeout);resolve(value);},()=>{clearTimeout(timeout);resolve(fallback);});
  });
}
