// netlify/functions/submit-love.js
// Native fetch (Node 18+) – no external dependencies

const crypto = require('node:crypto');
const { isValidName, VALID_FLAME_CATEGORIES } = require('../../src/flames');

const MAX_BODY_BYTES = 4096;
const RATE_LIMIT_WINDOW_MS = 5000;
const RATE_LIMIT_TTL_SECONDS = 6;
const DUPLICATE_TTL_SECONDS = 60;
const REDIS_TIMEOUT_MS = 3000;
const AIRTABLE_TIMEOUT_MS = 5000;

function normalize(str) {
  return String(str).trim().toLowerCase();
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function getHeader(headers, targetName) {
  if (!headers || typeof headers !== 'object') return '';
  const lowerTarget = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowerTarget && typeof value === 'string') {
      return value;
    }
  }
  return '';
}

function extractClientIp(headers) {
  const netlifyIp = getHeader(headers, 'x-nf-client-connection-ip').trim();
  if (netlifyIp) return netlifyIp;

  const forwarded = getHeader(headers, 'x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0].trim();
    if (firstIp) return firstIp;
  }

  return 'unknown';
}

function getAllowedOrigins(env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : '';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function buildSecurityHeaders(origin, allowedOrigins, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }

  return headers;
}

function jsonResponse(statusCode, payload, headers) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(payload),
  };
}

function validateSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Payload must be a JSON object' };
  }

  const { yourName, crushName, lovePercent, flameCategory } = body;

  if (!isValidName(yourName) || !isValidName(crushName)) {
    return {
      valid: false,
      error: 'Names must be 2 to 100 alphabetic characters',
    };
  }

  if (!Number.isInteger(lovePercent) || lovePercent < 0 || lovePercent > 100) {
    return {
      valid: false,
      error: 'lovePercent must be an integer between 0 and 100',
    };
  }

  if (typeof flameCategory !== 'string' || !VALID_FLAME_CATEGORIES.has(flameCategory)) {
    return {
      valid: false,
      error: 'Invalid flameCategory value',
    };
  }

  return {
    valid: true,
    data: {
      yourName: yourName.trim(),
      crushName: crushName.trim(),
      lovePercent,
      flameCategory,
    },
  };
}

async function redisCommand({ fetchImpl, env }, cmd, ...args) {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    return { result: null };
  }

  const cleanUrl = url.replace(/\/+$/, '');
  try {
    const response = await fetchImpl(cleanUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([cmd, ...args.map(String)]),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`Redis HTTP error: ${response.status}`);
      return { result: null };
    }
    return await response.json();
  } catch (err) {
    console.error('Redis error:', err);
    return { result: null };
  }
}

function createHandler({
  fetchImpl = globalThis.fetch,
  env = process.env,
  now = () => Date.now(),
} = {}) {
  return async (event = {}) => {
    const headers = event.headers || {};
    const origin = getHeader(headers, 'origin').trim();
    const allowedOrigins = getAllowedOrigins(env);
    const isOriginBlocked = Boolean(origin && allowedOrigins.length > 0 && !allowedOrigins.includes(origin));
    const responseHeaders = buildSecurityHeaders(origin, allowedOrigins);
    const method = String(event.httpMethod || '').toUpperCase();

    if (method === 'OPTIONS') {
      if (isOriginBlocked) {
        return jsonResponse(403, { error: 'Origin not allowed' }, responseHeaders);
      }
      return {
        statusCode: 204,
        headers: buildSecurityHeaders(origin, allowedOrigins, {
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        }),
        body: '',
      };
    }

    if (method !== 'POST') {
      return jsonResponse(
        405,
        { error: 'Method Not Allowed' },
        { ...responseHeaders, Allow: 'POST, OPTIONS' }
      );
    }

    if (isOriginBlocked) {
      return jsonResponse(403, { error: 'Origin not allowed' }, responseHeaders);
    }

    if (typeof event.body !== 'string' || event.body.trim().length === 0) {
      return jsonResponse(400, { error: 'Request body is required' }, responseHeaders);
    }

    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;

    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: 'Payload too large' }, responseHeaders);
    }

    let parsedBody;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: 'Invalid JSON payload' }, responseHeaders);
    }

    const validation = validateSubmission(parsedBody);
    if (!validation.valid) {
      return jsonResponse(400, { error: validation.error }, responseHeaders);
    }

    const { yourName, crushName, lovePercent, flameCategory } = validation.data;
    const ipHash = sha256Hex(extractClientIp(headers));
    const pairHash = sha256Hex(`${normalize(yourName)}|${normalize(crushName)}`);
    const currentMs = now();

    // ----- Optional Redis rate limiting (5 seconds) -----
    const rateKey = `ratelimit:${ipHash}`;
    const lastReq = await redisCommand({ fetchImpl, env }, 'GET', rateKey);
    if (lastReq && lastReq.result) {
      const lastTime = Number.parseInt(lastReq.result, 10);
      if (Number.isFinite(lastTime) && currentMs - lastTime < RATE_LIMIT_WINDOW_MS) {
        const wait = Math.ceil((RATE_LIMIT_WINDOW_MS - (currentMs - lastTime)) / 1000);
        return jsonResponse(
          429,
          { error: `⏳ Too many requests! Please wait ${wait} seconds.` },
          { ...responseHeaders, 'Retry-After': String(wait) }
        );
      }
    }
    await redisCommand({ fetchImpl, env }, 'SETEX', rateKey, RATE_LIMIT_TTL_SECONDS, currentMs);

    // ----- Optional duplicate prevention (same names, same IP, 60 sec) -----
    const dupKey = `duplicate:${ipHash}:${pairHash}`;
    const existing = await redisCommand({ fetchImpl, env }, 'GET', dupKey);
    if (existing && existing.result) {
      return jsonResponse(
        429,
        { error: 'You already tested these names recently. Try something new!' },
        { ...responseHeaders, 'Retry-After': String(DUPLICATE_TTL_SECONDS) }
      );
    }
    await redisCommand({ fetchImpl, env }, 'SETEX', dupKey, DUPLICATE_TTL_SECONDS, '1');

    // ----- Airtable credentials -----
    const AIRTABLE_BASE_ID = env.AIRTABLE_BASE_ID;
    const AIRTABLE_API_KEY = env.AIRTABLE_API_KEY;
    const TABLE_NAME = env.TABLE_NAME || 'LoveTests';
    const STATS_TABLE = env.STATS_TABLE || 'Stats';

    if (!AIRTABLE_BASE_ID || !AIRTABLE_API_KEY) {
      console.error('Missing Airtable configuration');
      return jsonResponse(500, { error: 'Server configuration error' }, responseHeaders);
    }

    const isoTimestamp = new Date(currentMs).toISOString();
    const encodedBase = encodeURIComponent(AIRTABLE_BASE_ID);
    const encodedTable = encodeURIComponent(TABLE_NAME);
    const encodedStatsTable = encodeURIComponent(STATS_TABLE);

    try {
      const addRes = await fetchImpl(
        `https://api.airtable.com/v0/${encodedBase}/${encodedTable}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${AIRTABLE_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            records: [
              {
                fields: {
                  'Your Name': yourName,
                  "Crush's Name": crushName,
                  'Love Percentage': lovePercent,
                  'FLAMES Category': flameCategory,
                  Timestamp: isoTimestamp,
                },
              },
            ],
          }),
          signal: AbortSignal.timeout(AIRTABLE_TIMEOUT_MS),
        }
      );

      if (!addRes.ok) {
        const errText = await addRes.text();
        console.error('Airtable add error:', addRes.status, errText);
        return jsonResponse(502, { error: 'Failed to save submission' }, responseHeaders);
      }

      let newTotal = 1;
      try {
        const statsList = await fetchImpl(
          `https://api.airtable.com/v0/${encodedBase}/${encodedStatsTable}`,
          {
            headers: { Authorization: `Bearer ${AIRTABLE_API_KEY}` },
            signal: AbortSignal.timeout(AIRTABLE_TIMEOUT_MS),
          }
        );

        if (statsList.ok) {
          const statsData = await statsList.json();
          const statsRecord = statsData.records?.[0];

          if (!statsRecord) {
            const createRes = await fetchImpl(
              `https://api.airtable.com/v0/${encodedBase}/${encodedStatsTable}`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${AIRTABLE_API_KEY}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  records: [
                    {
                      fields: {
                        TotalSubmissions: 1,
                        LastUpdated: isoTimestamp,
                      },
                    },
                  ],
                }),
                signal: AbortSignal.timeout(AIRTABLE_TIMEOUT_MS),
              }
            );
            if (createRes.ok) {
              const createData = await createRes.json();
              newTotal = createData.records?.[0]?.fields?.TotalSubmissions ?? 1;
            } else {
              console.error('Failed to create stats record:', createRes.status);
            }
          } else {
            const currentTotal = Number(statsRecord.fields?.TotalSubmissions) || 0;
            newTotal = currentTotal + 1;
            const patchRes = await fetchImpl(
              `https://api.airtable.com/v0/${encodedBase}/${encodedStatsTable}/${encodeURIComponent(statsRecord.id)}`,
              {
                method: 'PATCH',
                headers: {
                  Authorization: `Bearer ${AIRTABLE_API_KEY}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  fields: {
                    TotalSubmissions: newTotal,
                    LastUpdated: isoTimestamp,
                  },
                }),
                signal: AbortSignal.timeout(AIRTABLE_TIMEOUT_MS),
              }
            );
            if (!patchRes.ok) {
              console.error('Failed to update stats record:', patchRes.status);
            }
          }
        } else {
          console.error('Failed to read stats table:', statsList.status);
        }
      } catch (statsErr) {
        console.error('Stats handling error:', statsErr);
      }

      return jsonResponse(200, { success: true, total: newTotal }, responseHeaders);
    } catch (err) {
      console.error('Unexpected error:', err);
      return jsonResponse(500, { error: 'Internal server error' }, responseHeaders);
    }
  };
}

exports.handler = createHandler();
exports.createHandler = createHandler;
exports.validateSubmission = validateSubmission;
exports.extractClientIp = extractClientIp;
exports.normalize = normalize;
exports.sha256Hex = sha256Hex;
