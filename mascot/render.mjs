// Mở trang three.js bằng Chromium: "joints" = gắn chuyển động vào linh vật, "k/n" = dựng một phần số khung hình.
import { createServer } from "node:http"; import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { createRequire } from "node:module";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const { chromium }=createRequire(import.meta.url)("playwright"); const HERE=dirname(fileURLToPath(import.meta.url)),D=join(HERE,"build")+"/";
const srv=createServer((q,r)=>{const u=q.url=="/"?join(HERE,process.env.PAGE||"scene.html"):q.url.startsWith("/three/")?join(HERE,"node_modules",q.url):join(D,q.url);try{r.setHeader("content-type",u.endsWith("js")?"text/javascript":u.endsWith("html")?"text/html":"application/json");r.end(readFileSync(u))}catch{r.statusCode=404;r.end()}}).listen(0);
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]}),p=await b.newPage({viewport:{width:760,height:940}}); p.on("console",m=>m.type()=="error"&&console.log(m.text().slice(0,400))); p.on("pageerror",e=>console.log("ERR",e.message));
await p.goto("http://localhost:"+srv.address().port); await p.waitForFunction("window.ready",null,{timeout:60000}); const N=await p.evaluate("N"); mkdirSync(D+"f",{recursive:true});
if(process.argv[2]=="joints"){const o=await p.evaluate(()=>{window.dry=true;const o=[];for(let i=0;i<N;i++){pose(i);o.push(JSON.parse(JSON.stringify(J)))}return o});writeFileSync(D+"joints.json",JSON.stringify(o));await b.close();process.exit()}
if(process.argv[2]=="parts"){writeFileSync(D+"parts.json",JSON.stringify(await p.evaluate(()=>parts())));await b.close();process.exit()}
const a=process.argv[2]; let L; if(a=="test") L=process.argv[3].split(",").map(Number).map(x=>Math.min(N-1,x)); else {const[k,n]=a.split("/").map(Number);L=[...Array(N).keys()].filter(i=>i%n==k)}
const t=Date.now(); for(const i of L) writeFileSync(D+"f/"+String(i).padStart(4,"0")+".jpg",Buffer.from((await p.evaluate(i=>shot(i),i)).split(",")[1],"base64")); console.log(N,L.length,"khung",Date.now()-t,"ms"); await b.close(); srv.close();
