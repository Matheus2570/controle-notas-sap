// Demonstração exclusiva para localhost. No sistema externo, use a autorização real de cada usuário.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const digest = text => createHash('sha256').update(text).digest();
const files = new Map([['/','consulta-api.html'],['/consulta-api.html','consulta-api.html'],['/consulta-api.js','consulta-api.js']]);
const host = '127.0.0.1:3100';

export function demoProxy(env, request=fetch) {
  const {NOTAFLOW_API_BASE:base,NOTAFLOW_API_TOKEN:token,DEMO_PASSWORD:password}=env;
  if (!token || !password || password.length<16 || password===token) throw new Error('Confira as credenciais da demonstração.');
  const api = new URL(base);
  if ((api.protocol!=='https:' && api.origin!=='http://127.0.0.1:3000') ||
      api.username || api.password || api.search || api.hash || !/^\/api\/v1\/?$/.test(api.pathname)) {
    throw new Error('Base da API inválida.');
  }
  const login = digest('Basic '+Buffer.from('demo:'+password).toString('base64'));
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    if (req.headers.host!==host) return res.writeHead(403).end();
    if (req.method!=='GET') return res.writeHead(405,{Allow:'GET'}).end();
    if (!timingSafeEqual(login,digest(req.headers.authorization || ''))) {
      return res.writeHead(401,{'WWW-Authenticate':'Basic realm="NotaFlow local"'}).end();
    }
    try {
      const url = new URL(req.url,'http://'+host);
      if (files.has(url.pathname)) {
        const file = files.get(url.pathname);
        const content = await readFile(new URL(file,import.meta.url));
        return res.writeHead(200,{'Content-Type':(file.endsWith('.js')?'text/javascript':'text/html')+'; charset=utf-8'}).end(content);
      }
      if (url.pathname!=='/integracao/pecas') return res.writeHead(404).end();
      if (url.search.length>1800 || [...url.searchParams.keys()].some(k=>
          !['codigo_sap','codigo_forms','descricao','page','limit'].includes(k))) return res.writeHead(400).end();
      const target = new URL('/api/v1/pecas',api);
      target.search = url.search;
      const upstream = await request(target,{
        headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(13000)
      });
      if (!upstream.ok) {
        return res.writeHead([400,403,404,429].includes(upstream.status)?upstream.status:502).end();
      }
      const data = await upstream.json();
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));
    } catch {
      res.writeHead(502).end();
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  demoProxy(process.env).listen(3100,'127.0.0.1',()=>console.log('Demonstração em http://'+host));
}
