import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import health from '../api/v1/health.js';
import list from '../api/v1/pecas.js';
import detail from '../api/v1/pecas/[id].js';

const files = new Map([
  ['/api/docs',['../public/api/docs.html','text/html']],
  ['/api/consulta.html',['../public/api/consulta.html','text/html']],
  ['/api/copilot.txt',['../PROMPT-INTEGRACAO-COPILOT.md','text/plain']],
  ['/api/integracao.txt',['../docs/INTEGRACAO-HTML.md','text/plain']],
  ['/api/openapi.yaml',['../docs/openapi.yaml','application/yaml']]
]);

export function localServer() {
  return createServer(async (req,res)=>{
    const path = req.url.split('?')[0].replace(/\/$/,'');
    if (path==='/api/v1/health') return health(req,res);
    if (path==='/api/v1/pecas') return list(req,res);
    if (/^\/api\/v1\/pecas\/[^/]+$/.test(path)) return detail(req,res);
    if (files.has(path) && req.method==='GET') {
      const [file,type] = files.get(path);
      try {
        const content = await readFile(new URL(file,import.meta.url));
        res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(content);
        return;
      } catch { /* segue para 404 */ }
    }
    res.writeHead(404,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify({success:false,error:{code:'NOT_FOUND',message:'Rota não encontrada.'}}));
  });
}
