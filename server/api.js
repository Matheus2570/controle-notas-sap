import { ApiError, authorize, checkOrigin, rateLimit } from './access.js';
import { parameters } from './query.js';
import { consult } from './materials.js';

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.end(body ? JSON.stringify(body) : undefined);
}

export function handler(route, {env=process.env, query, request}={}) {
  return async function handle(req,res) {
    const started = Date.now();
    res.setHeader('Cache-Control','private, no-store, max-age=0');
    res.setHeader('CDN-Cache-Control','no-store');
    res.setHeader('Vercel-CDN-Cache-Control','no-store');
    res.setHeader('Vary','Origin, Authorization');
    res.setHeader('X-Content-Type-Options','nosniff');
    try {
      if (!['GET','OPTIONS'].includes(req.method)) {
        res.setHeader('Allow','GET, OPTIONS');
        throw new ApiError(405,'METHOD_NOT_ALLOWED','Método não permitido.');
      }
      checkOrigin(req.headers,env,res,req.method);
      if (req.method==='OPTIONS') return send(res,204);
      const permissions = authorize(req.headers,env);
      const params = parameters(route,req.url);
      await rateLimit(env,request);
      const result = await consult(route,params,permissions,query);
      send(res,200,{success:true,...result});
    } catch (error) {
      const safe = error instanceof ApiError ? error :
        new ApiError(500,'INTERNAL_ERROR','Consulta indisponível. Tente novamente mais tarde.');
      if (safe.status===401) res.setHeader('WWW-Authenticate','Bearer');
      if (safe.status===429) res.setHeader('Retry-After','60');
      send(res,safe.status,{success:false,error:{code:safe.code,message:safe.message}});
    } finally {
      if (env.NOTAFLOW_LOG_REQUESTS==='true' || res.statusCode>=500) {
        console.info(JSON.stringify({route,status:res.statusCode,duration_ms:Date.now()-started}));
      }
    }
  };
}
