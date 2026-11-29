import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../public/',import.meta.url));
const port=Number(process.env.PORT || 43861);
if (!Number.isInteger(port) || port<1 || port>65535) throw Error('PORT 应为 1–65535');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port || !['GET','HEAD'].includes(req.method)){res.writeHead(403).end();return;}
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    const file=resolve(root,'.'+(['/','/demo/'].includes(url.pathname)?'/index.html':decodeURIComponent(url.pathname)));
    if(!file.startsWith(resolve(root)+sep)){res.writeHead(404).end();return;}
    const bytes=await readFile(file);
    res.writeHead(200,{'Content-Type':types[extname(file)]||'text/plain','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});
    res.end(req.method==='HEAD'?undefined:bytes);
  }catch{res.writeHead(404).end();}
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口已被占用，请关闭旧服务或指定其他 PORT。':e.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log('联系簿  http://127.0.0.1:'+port+'/'));
