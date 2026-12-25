import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { assistantResponseSchema } from '../src/features/assistant/assistant-schema';
import { modelMessages, parseProviderContent } from './prompt';
import { requestSchema, MAX_BODY_BYTES, MAX_OUTPUT_TOKENS, boundedResponse } from './request-policy';
import { AdmissionError, MAX_INPUT_TOKENS, type Admission, type Identity, type Usage } from './admission';
import type { Authenticate } from './auth';
import type { Accounts } from './accounts';
import { z } from 'zod';

export function createGateway(options: {
  environment?: NodeJS.ProcessEnv; fetch?: typeof fetch; deadlineMs?: number;
  security?: { authenticate: Authenticate; admission: Admission; accounts?:Accounts };
} = {}) {
  const environment = options.environment ?? process.env;
  const production = environment.NODE_ENV === 'production';
  const security = options.security;
  if (production && (environment.GATEWAY_ENABLED !== 'true' || !security)) {
    throw new Error('Production gateway disabled: authenticated durable quota admission and explicit enablement required.');
  }
  const endpoint = environment.AI_PROVIDER_URL;
  if (endpoint && new URL(endpoint).protocol !== 'https:') throw new Error('AI provider requires HTTPS');
  const requests = new Map<string, number[]>();
  let inFlight = 0;
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
    const started = Date.now();
    res.once('finish', () => { if (production) console.log(JSON.stringify({ event: 'gateway_response', status: res.statusCode, durationMs: Date.now() - started })); });
    const send = (status: number, error: string) => { if (!res.destroyed && !res.writableEnded) res.writeHead(status).end(JSON.stringify({ error })); };
    if (req.method === 'GET' && req.url === '/health') { res.end(JSON.stringify({ ok: true })); return; }
    if (req.method === 'GET' && req.url === '/ready') {
      let ready = false;
      try { ready = Boolean(endpoint && environment.AI_PROVIDER_API_KEY && environment.AI_MODEL) && (!security || await security.admission.ready()); } catch { /* unavailable, never ready */ }
      res.writeHead(ready ? 200 : 503).end(JSON.stringify({ ready })); return;
    }
    if (req.method !== 'POST' || !['/v1/assistant', '/v1/session/revoke','/v1/account/deletion/prepare','/v1/account/deletion/confirm','/v1/account/deletion/status'].includes(req.url ?? '')) { send(404, 'Not found'); return; }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) { send(415, 'JSON required'); return; }
    const now = Date.now();
    for (const [key, times] of requests) if (times.every(t => t <= now - 60000)) requests.delete(key);
    const key = req.socket.remoteAddress ?? 'unknown';
    const recent = (requests.get(key) ?? []).filter(t => t > now - 60000);
    // This is ingress protection only, never the user's durable quota. Proxy headers are untrusted.
    if (recent.length >= 60 || requests.size >= 1000 || inFlight >= 16) { send(429, 'Please wait before trying again.'); return; }
    requests.set(key, [...recent, now]); inFlight++;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.deadlineMs ?? 30000);
    const disconnect = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close', disconnect); req.on('aborted', () => controller.abort());
    const abort = () => {
      send(504, req.url?.startsWith('/v1/account/')?'Account request is still unconfirmed. Check deletion status before retrying.':'Cloud request timed out. Its outcome may be uncertain; retrying the same request will not make another provider call.');
      if (!req.complete) req.destroy();
    };
    controller.signal.addEventListener('abort', abort, { once: true });
    let identity: Identity | undefined;
    let requestId = ''; let reserved = false; let dispatched = false; let providerComplete = false;
    let usage: Usage | undefined;
    const settle = async () => {
      if (reserved && identity && security) {
        await security.admission.settle(identity, requestId, { dispatched, providerComplete, usage });
        reserved = false;
      }
    };
    try {
      if (security && req.url !== '/v1/account/deletion/status') {
        const header = req.headers.authorization;
        if (!header || header.length > 8192 || !/^Bearer [^\s]+$/.test(header)) throw new AdmissionError(401, 'sign_in_required');
        identity = await security.authenticate(header.slice(7), controller.signal);
        controller.signal.throwIfAborted();
      }
      const chunks: Buffer[] = []; let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > MAX_BODY_BYTES) { send(413, 'Request too large'); return; }
        chunks.push(chunk);
      }
      if(req.url?.startsWith('/v1/account/deletion/')){
        if(!security?.accounts){send(503,'account_service_unavailable');return;}
        let payload;
        try{payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{send(400,'Invalid request');return;}
        const isPrepare=req.url.endsWith('/prepare'), isConfirm=req.url.endsWith('/confirm');
        const schema=isPrepare?z.object({}).strict():isConfirm?z.object({receipt:z.string().regex(/^[a-f0-9]{64}$/),confirmation:z.literal('DELETE')}).strict():z.object({receipt:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
        if(!schema.safeParse(payload).success){send(400,'Invalid deletion confirmation');return;}
        const result=isPrepare?await security.accounts.prepare(identity!):isConfirm?await security.accounts.confirm(identity!,payload.receipt):await security.accounts.status(payload.receipt);
        if(!res.destroyed&&!res.writableEnded)res.end(JSON.stringify(result));return;
      }
      if (req.url === '/v1/session/revoke') {
        if (!security || !identity) { send(404, 'Not found'); return; }
        await security.admission.revoke(identity); res.end(JSON.stringify({ revoked: true })); return;
      }
      let body;
      try { body = requestSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { send(400, 'Invalid request'); return; }
      const apiKey = environment.AI_PROVIDER_API_KEY; const model = environment.AI_MODEL;
      if (!endpoint || !apiKey || !model) { send(503, 'Cloud assistant is unavailable. Local tasks and reminders still work.'); return; }
      const messages = modelMessages(body);
      // Conservative UTF-8 byte bound plus protocol overhead. Provider/model pricing and tokenizer
      // contract must be accepted before enablement; abnormal usage trips the durable kill switch.
      if (Buffer.byteLength(JSON.stringify(messages)) > MAX_INPUT_TOKENS - 2048) { send(413, 'Context too large'); return; }
      if (security && identity) {
        const header = req.headers['idempotency-key'];
        if (typeof header !== 'string' || !/^[A-Za-z0-9:_-]{8,128}$/.test(header)) { send(400, 'A stable request identity is required'); return; }
        requestId = header;
        await security.admission.reserve(identity, requestId, createHash('sha256').update(JSON.stringify(body)).digest('hex'));
        reserved = true;
        controller.signal.throwIfAborted();
        await security.admission.dispatch(identity, requestId);
      }
      controller.signal.throwIfAborted();
      dispatched = true;
      const response = await (options.fetch ?? fetch)(endpoint, {
        method: 'POST', signal: controller.signal, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages, temperature: 0, max_tokens: MAX_OUTPUT_TOKENS }),
      });
      if (!response.ok) {
        // A complete error response ends this upstream request, but missing usage is not a refund.
        await response.body?.cancel(); providerComplete = true; await settle();
        send(response.status === 429 ? 429 : 502, 'Cloud assistant is temporarily unavailable.'); return;
      }
      const data = await boundedResponse(response) as { choices?: { message?: { content?: unknown } }[]; usage?: Usage };
      providerComplete = true; usage = data.usage;
      // Account even malformed provider output; no task is executed by this gateway.
      await settle();
      controller.signal.throwIfAborted();
      const result = assistantResponseSchema.parse(parseProviderContent(data.choices?.[0]?.message?.content));
      if (result.type === 'proposal' && result.action.type === 'create_task' && result.action.linkedTaskId) throw new Error('Invalid linked create');
      if (!res.destroyed && !res.writableEnded) res.end(JSON.stringify(result));
    } catch (error) {
      try { await settle(); } catch { if (production) console.error(JSON.stringify({ event: 'gateway_settlement_failed', reservationRetained: true })); }
      send(error instanceof AdmissionError ? error.status : controller.signal.aborted ? 504 : 502,
        error instanceof AdmissionError ? error.code : 'Cloud assistant could not complete this request. No task changes were made.');
    } finally {
      clearTimeout(timeout); res.off('close', disconnect); controller.signal.removeEventListener('abort', abort); inFlight--;
    }
  });
  server.requestTimeout = 30000; server.headersTimeout = 10000; server.maxHeadersCount = 30;
  return server;
}
if (require.main === module) {
  try { require('./runtime').startGateway(); }
  catch { console.error('Gateway startup refused. Check protected configuration and explicit production enablement.'); process.exitCode = 1; }
}
