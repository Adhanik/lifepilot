import { createServer } from 'node:http';
import { assistantResponseSchema } from '../src/features/assistant/assistant-schema';
import { modelMessages, parseProviderContent } from './prompt';

const port = Number(process.env.AI_GATEWAY_PORT ?? 8787);
const requests = new Map<string, number[]>();
const requestSchemaLimits = { message: 4000, tasks: 50 };

createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET' && req.url === '/health') { res.end(JSON.stringify({ ok: true, providerConfigured: Boolean(process.env.AI_PROVIDER_URL && process.env.AI_PROVIDER_API_KEY && process.env.AI_MODEL) })); return; }
  if (req.method !== 'POST' || req.url !== '/v1/assistant') { res.writeHead(404).end(JSON.stringify({ error: 'Not found' })); return; }
  const key = req.socket.remoteAddress ?? 'unknown';
  const recent = (requests.get(key) ?? []).filter((time) => time > Date.now() - 60000);
  if (recent.length >= 20) { res.writeHead(429).end(JSON.stringify({ error: 'Too many requests. Please wait a moment.' })); return; }
  requests.set(key, [...recent, Date.now()]);
  let raw = '';
  req.on('data', (chunk: Buffer) => {
    raw += chunk.toString();
    if (Buffer.byteLength(raw) > 64 * 1024) { res.writeHead(413).end(JSON.stringify({ error: 'Request too large' })); req.destroy(); }
  });
  req.on('end', async () => {
    try {
      const body = JSON.parse(raw);
      if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > requestSchemaLimits.message || typeof body.now !== 'string' || Number.isNaN(Date.parse(body.now)) || typeof body.timezone !== 'string' || !body.timezone || !Array.isArray(body.tasks) || body.tasks.length > requestSchemaLimits.tasks || !Array.isArray(body.history)) throw new Error('Invalid request');
      const endpoint = process.env.AI_PROVIDER_URL;
      const apiKey = process.env.AI_PROVIDER_API_KEY;
      if (!endpoint || !apiKey || !process.env.AI_MODEL) { res.writeHead(503).end(JSON.stringify({ error: 'The assistant is not configured on the local gateway.' })); return; }
      const response = await fetch(endpoint, {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.AI_MODEL, messages: modelMessages(body), temperature: 0 }),
      });
      if (!response.ok) {
        const providerBody = await response.text();
        let providerMessage = '';
        try { const parsedBody = JSON.parse(providerBody); providerMessage = parsedBody.error?.message ?? parsedBody.message ?? ''; } catch { /* Never log raw upstream responses. */ }
        console.warn(`AI provider request failed with upstream HTTP ${response.status}${providerMessage ? `: ${providerMessage.slice(0, 300)}` : ''}`);
        if (response.status === 401 || response.status === 403) { res.writeHead(401).end(JSON.stringify({ error: 'Provider authentication failed. Check the LifePilot API key in backend/.env and restart the gateway.' })); return; }
        if (response.status === 402) { res.writeHead(402).end(JSON.stringify({ error: 'The provider account has insufficient credits.' })); return; }
        if (response.status === 429) { res.writeHead(429).end(JSON.stringify({ error: 'The provider rate limit was reached. Please wait before retrying.' })); return; }
        if (response.status === 400 || response.status === 404 || response.status === 422) { res.writeHead(400).end(JSON.stringify({ error: `The provider rejected the model or request format${providerMessage ? `: ${providerMessage.slice(0, 300)}` : '.'}` })); return; }
        res.writeHead(502).end(JSON.stringify({ error: `The provider returned HTTP ${response.status}. Try again later.` })); return;
      }
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      const parsed = assistantResponseSchema.safeParse(parseProviderContent(content));
      if (!parsed.success) { res.writeHead(502).end(JSON.stringify({ error: 'The assistant returned an invalid response. No task changes were made.' })); return; }
      res.end(JSON.stringify(parsed.data));

    } catch (error) {
      if (res.headersSent) return;
      console.warn('Gateway request failed:', error instanceof Error ? `${error.name}: ${error.message.slice(0, 300)}` : 'Unknown error');
      if (error instanceof SyntaxError || (error instanceof Error && error.message === 'Invalid request')) { res.writeHead(400).end(JSON.stringify({ error: 'Invalid request' })); return; }
      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) { res.writeHead(504).end(JSON.stringify({ error: 'The provider timed out.' })); return; }
      res.writeHead(502).end(JSON.stringify({ error: 'The provider could not be reached.' }));
    }
  });
}).listen(port, '0.0.0.0', () => console.log(`LifePilot AI gateway listening on http://0.0.0.0:${port} (provider credentials are not logged)`));
