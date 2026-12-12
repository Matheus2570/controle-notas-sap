import { createHash, timingSafeEqual } from 'node:crypto';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const invalid = () => new ApiError(400, 'INVALID_QUERY', 'Confira os parâmetros da consulta.');

export function authorize(headers, env) {
  const token = /^Bearer ([A-Za-z0-9_-]{43,128})$/i.exec(headers.authorization || '')?.[1];
  const denied = new ApiError(401, 'UNAUTHORIZED', 'Autenticação ausente ou inválida.');
  if (!token) throw denied;
  const expected = env.NOTAFLOW_TOKEN_SHA256;
  if (!/^[a-f0-9]{64}$/i.test(expected || '')) throw new Error('Configuração incompleta');
  const digest = createHash('sha256').update(token).digest();
  if (!timingSafeEqual(digest, Buffer.from(expected, 'hex'))) throw denied;
  return {
    financial: env.NOTAFLOW_ALLOW_PRICES === 'true',
    fiscalKey: env.NOTAFLOW_ALLOW_ACCESS_KEY === 'true'
  };
}

export function checkOrigin(headers, env, res, method) {
  const origin = headers.origin;
  if (!origin) return;
  const allowed = (env.NOTAFLOW_ORIGINS || '').split(',').map(s => s.trim());
  // "null" também identifica documentos sandboxed. Nunca confiar na origem,
  // nunca usar cookies. O GET continua exigindo Bearer explícito em authorize().
  const opaque = origin === 'null';
  const permitted = opaque
    ? !headers.cookie && (method === 'GET' || (
        method === 'OPTIONS' && headers['access-control-request-method'] === 'GET' &&
        headers['access-control-request-headers']?.trim().toLowerCase() === 'authorization'
      ))
    : /^https?:\/\//.test(origin) && allowed.includes(origin);
  if (!permitted) {
    throw new ApiError(403, 'FORBIDDEN', 'Origem não autorizada.');
  }
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', opaque ? 'Authorization' : 'Authorization, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
}

// Opcional, compartilhado por todas as instâncias. Sem dados operacionais ou tokens na chave.
export async function rateLimit(env, request = fetch) {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url && !token) return; // Filtro de borda da Vercel configurado à parte.
  if (!/^https:\/\/[a-z0-9.-]+\.upstash\.io\/?$/i.test(url) || !token) throw new Error('Configuração incompleta');
  const minute = Math.floor(Date.now()/60000);
  const key = 'notaflow:v1:' + minute;
  const response = await request(new URL('/multi-exec', url), {
    method:'POST', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(1800),
    headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
    body:JSON.stringify([['INCR',key],['EXPIRE',key,120]])
  });
  if (!response.ok) throw new Error('Limite indisponível');
  const [count,expiry] = await response.json();
  if (!Number.isSafeInteger(count?.result) || expiry?.result !== 1) throw new Error('Limite indisponível');
  if (count.result > 60) throw new ApiError(429,'RATE_LIMITED','Limite atingido. Aguarde a próxima janela de consulta.');
}
