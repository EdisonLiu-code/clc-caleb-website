import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {Readable} from 'node:stream';
import {parseArgs} from 'node:util';
import {localDatabase} from './sqlite.mjs';

execFileSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
const {default:worker}=await import('../dist/server/index.js');
const db=localDatabase('caleb-local.sqlite');
const {values}=parseArgs({options:{host:{type:'string'},port:{type:'string'},strictPort:{type:'boolean'}}});
const port=Number(values.port||process.env.PORT||3000);
const localEmail='edison@example.test';
createServer(async (req,res)=>{
  try {
    const headers=new Headers();
    for(const [key,value] of Object.entries(req.headers)) if(value!==undefined) headers.set(key,String(value));
    // Local developer mode uses a fictitious identity. Only the hosted gateway supplies hosted identities.
    headers.set('oai-authenticated-user-id','local-dev');
    headers.set('oai-authenticated-user-email',localEmail);
    const request=new Request('http://'+req.headers.host+req.url,{
      method:req.method,headers,
      ...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})
    });
    const response=await worker.fetch(request,{DB:db,BOOTSTRAP_OWNER:localEmail});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  } catch(error) {
    console.error(error);
    res.writeHead(500).end('Local preview error');
  }
}).listen(port,values.host||'127.0.0.1',()=>console.log('CLC local development on port '+port));
