import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createHandler } = require('../netlify/functions/submit-love.js');

function makeJsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    },
    async text() {
      return JSON.stringify(data);
    },
  };
}

test('OPTIONS preflight handles allowed and disallowed origins', async () => {
  const handler = createHandler({
    env: { ALLOWED_ORIGINS: 'https://crushcache.netlify.app' },
  });

  const allowedRes = await handler({
    httpMethod: 'OPTIONS',
    headers: { origin: 'https://crushcache.netlify.app' },
  });
  assert.equal(allowedRes.statusCode, 204);
  assert.equal(allowedRes.headers['Access-Control-Allow-Origin'], 'https://crushcache.netlify.app');
  assert.equal(allowedRes.headers['Access-Control-Allow-Methods'], 'POST, OPTIONS');

  const blockedRes = await handler({
    httpMethod: 'OPTIONS',
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(blockedRes.statusCode, 403);
  assert.equal(JSON.parse(blockedRes.body).error, 'Origin not allowed');
});

test('non-POST methods return 405 JSON with Allow header', async () => {
  const handler = createHandler({ env: {} });
  const res = await handler({ httpMethod: 'GET', headers: {} });
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'POST, OPTIONS');
  assert.equal(res.headers['Content-Type'], 'application/json');
  assert.equal(JSON.parse(res.body).error, 'Method Not Allowed');
});

test('invalid payloads and oversized bodies are rejected with 4xx JSON', async () => {
  const handler = createHandler({ env: {} });

  const emptyRes = await handler({ httpMethod: 'POST', headers: {}, body: '' });
  assert.equal(emptyRes.statusCode, 400);

  const badJsonRes = await handler({ httpMethod: 'POST', headers: {}, body: '{bad' });
  assert.equal(badJsonRes.statusCode, 400);

  const arrayRes = await handler({ httpMethod: 'POST', headers: {}, body: '[]' });
  assert.equal(arrayRes.statusCode, 400);

  const oversizedRes = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 80,
      flameCategory: 'Love',
      padding: 'x'.repeat(5000),
    }),
  });
  assert.equal(oversizedRes.statusCode, 413);

  const badNameRes = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha123',
      crushName: 'Rahul',
      lovePercent: 80,
      flameCategory: 'Love',
    }),
  });
  assert.equal(badNameRes.statusCode, 400);

  const badPercentRes = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: '99',
      flameCategory: 'Love',
    }),
  });
  assert.equal(badPercentRes.statusCode, 400);

  const badCategoryRes = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'InvalidCategory',
    }),
  });
  assert.equal(badCategoryRes.statusCode, 400);
});

test('missing Airtable env vars returns 500 without leaking config details', async () => {
  const handler = createHandler({ env: {} });
  const res = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'Love',
    }),
  });
  assert.equal(res.statusCode, 500);
  const body = JSON.parse(res.body);
  assert.equal(body.error, 'Server configuration error');
  assert.equal(JSON.stringify(body).includes('AIRTABLE'), false);
});

test('Redis rate limit uses hashed keys over POST JSON and enforces 429', async () => {
  const redisCalls = [];
  const handler = createHandler({
    env: {
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
      AIRTABLE_BASE_ID: 'appBase',
      AIRTABLE_API_KEY: 'patKey',
    },
    now: () => 10_000,
    fetchImpl: async (url, options) => {
      redisCalls.push({ url, options });
      const cmd = JSON.parse(options.body);
      if (cmd[0] === 'GET' && cmd[1].startsWith('ratelimit:')) {
        return makeJsonResponse(200, { result: '8000' });
      }
      return makeJsonResponse(200, { result: null });
    },
  });

  const res = await handler({
    httpMethod: 'POST',
    headers: { 'X-Forwarded-For': '203.0.113.10, 10.0.0.1' },
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'Love',
    }),
  });

  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['Retry-After'], '3');
  assert.equal(redisCalls.length, 1);
  assert.equal(redisCalls[0].url, 'https://redis.example');
  assert.equal(redisCalls[0].options.method, 'POST');
  const sentCommand = JSON.parse(redisCalls[0].options.body);
  assert.equal(sentCommand[0], 'GET');
  assert.match(sentCommand[1], /^ratelimit:[a-f0-9]{64}$/);
  assert.equal(sentCommand[1].includes('203.0.113.10'), false);
});

test('valid submission writes to Airtable, increments Stats, and returns 200', async () => {
  const calls = [];
  const handler = createHandler({
    env: {
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
      AIRTABLE_BASE_ID: 'appBase',
      AIRTABLE_API_KEY: 'patKey',
      ALLOWED_ORIGINS: 'https://crushcache.netlify.app',
    },
    now: () => 1_700_000_000_000,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url === 'https://redis.example') {
        const cmd = JSON.parse(options.body);
        assert.equal(cmd.join(' ').includes('Sneha'), false);
        assert.equal(cmd.join(' ').includes('Rahul'), false);
        return makeJsonResponse(200, { result: null });
      }
      if (url.endsWith('/LoveTests') && options.method === 'POST') {
        return makeJsonResponse(200, { records: [{ id: 'recLove1' }] });
      }
      if (url.endsWith('/Stats') && (!options.method || options.method === 'GET')) {
        return makeJsonResponse(200, {
          records: [{ id: 'recStats1', fields: { TotalSubmissions: 41 } }],
        });
      }
      if (url.endsWith('/Stats/recStats1') && options.method === 'PATCH') {
        return makeJsonResponse(200, { id: 'recStats1', fields: { TotalSubmissions: 42 } });
      }
      throw new Error(`Unexpected fetch call: ${url}`);
    },
  });

  const payload = JSON.stringify({
    yourName: '  Sneha ',
    crushName: 'Rahul',
    lovePercent: 88,
    flameCategory: 'Love',
  });

  const res = await handler({
    httpMethod: 'POST',
    headers: {
      Origin: 'https://crushcache.netlify.app',
      'X-NF-Client-Connection-IP': '198.51.100.4',
    },
    isBase64Encoded: true,
    body: Buffer.from(payload, 'utf8').toString('base64'),
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://crushcache.netlify.app');
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.deepEqual(JSON.parse(res.body), { success: true, total: 42 });

  const loveInsert = calls.find((c) => c.url.endsWith('/LoveTests'));
  const sentBody = JSON.parse(loveInsert.options.body);
  assert.equal(sentBody.records[0].fields['Your Name'], 'Sneha');
  assert.equal(sentBody.records[0].fields["Crush's Name"], 'Rahul');
  assert.equal(sentBody.records[0].fields['Love Percentage'], 88);
  assert.equal(sentBody.records[0].fields['FLAMES Category'], 'Love');
  assert.equal(sentBody.records[0].fields.Timestamp, '2023-11-14T22:13:20.000Z');
});

test('Airtable write failure returns 502 without leaking upstream details', async () => {
  const handler = createHandler({
    env: {
      AIRTABLE_BASE_ID: 'appBase',
      AIRTABLE_API_KEY: 'patKey',
    },
    fetchImpl: async () => makeJsonResponse(422, { error: { type: 'INVALID_PERMISSIONS', message: 'Secret table schema' } }),
  });

  const res = await handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'Love',
    }),
  });

  assert.equal(res.statusCode, 502);
  const body = JSON.parse(res.body);
  assert.deepEqual(body, { error: 'Failed to save submission' });
});

test('Redis duplicate submission check enforces 429 and Redis outage fails open gracefully', async () => {
  const dupHandler = createHandler({
    env: {
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
      AIRTABLE_BASE_ID: 'appBase',
      AIRTABLE_API_KEY: 'patKey',
    },
    now: () => 50_000,
    fetchImpl: async (_url, options) => {
      const cmd = JSON.parse(options.body);
      if (cmd[0] === 'GET' && cmd[1].startsWith('duplicate:')) {
        return makeJsonResponse(200, { result: '1' });
      }
      return makeJsonResponse(200, { result: null });
    },
  });

  const dupRes = await dupHandler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'Marriage',
    }),
  });
  assert.equal(dupRes.statusCode, 429);
  assert.equal(dupRes.headers['Retry-After'], '60');

  const outageHandler = createHandler({
    env: {
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
      AIRTABLE_BASE_ID: 'appBase',
      AIRTABLE_API_KEY: 'patKey',
    },
    fetchImpl: async (url, options) => {
      if (url === 'https://redis.example') {
        throw new Error('Redis connection refused');
      }
      if (url.endsWith('/LoveTests') && options.method === 'POST') {
        return makeJsonResponse(200, { records: [{ id: 'rec1' }] });
      }
      if (url.endsWith('/Stats')) {
        return makeJsonResponse(200, { records: [] });
      }
      return makeJsonResponse(200, { records: [{ fields: { TotalSubmissions: 1 } }] });
    },
  });

  const outageRes = await outageHandler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({
      yourName: 'Sneha',
      crushName: 'Rahul',
      lovePercent: 88,
      flameCategory: 'Marriage',
    }),
  });
  assert.equal(outageRes.statusCode, 200);
  assert.deepEqual(JSON.parse(outageRes.body), { success: true, total: 1 });
});
