// Medición reproducible de rendimiento (guía de 31 mejoras: «mide antes, cambia, vuelve a medir»).
// Perfil: Moto G4, CPU 4× más lenta, red 1,6 Mbps / 150 ms (4G lenta). Solo lectura: no inicia sesión.
// Uso: node scripts/medir-rendimiento.cjs https://evalia-nine.vercel.app [rutas...] [--veces=3] [--compartir=TOKEN]
const {chromium,devices}=require('playwright');
const args=process.argv.slice(2),base=(args.find(a=>/^https?:/.test(a))||'').replace(/\/$/,'');
const times=Number((args.find(a=>a.startsWith('--veces='))||'--veces=3').split('=')[1]);
const paths=args.filter(a=>a.startsWith('/'));
// Despliegues protegidos (Preview/QA): --compartir=TOKEN abre primero el enlace temporal de Vercel para obtener la cookie.
const share=(args.find(a=>a.startsWith('--compartir='))||'').split('=')[1]||'';
if(!base){console.error('Indica la URL base.');process.exit(1);}
const median=v=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)];};
(async()=>{const browser=await chromium.launch();
 for(const path of paths.length?paths:['/','/catalogo']){
  const runs=[];
  for(let i=0;i<times;i++){
   const ctx=await browser.newContext({...devices['Moto G4']}),page=await ctx.newPage();
   if(share)await page.goto(base+'/?_vercel_share='+share,{waitUntil:'load',timeout:120000});
   const cdp=await ctx.newCDPSession(page);
   await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:1.6*1024*1024/8,uploadThroughput:750*1024/8});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
   let bytes=0,requests=0,external=0;
   cdp.on('Network.loadingFinished',e=>{bytes+=e.encodedDataLength;});
   cdp.on('Network.responseReceived',e=>{requests++;if(!e.response.url.startsWith(new URL(base).origin)&&!e.response.url.startsWith('data:'))external++;});
   await page.addInitScript(()=>{window.__lcp=0;window.__cls=0;
    new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});
    new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__cls+=e.value;}).observe({type:'layout-shift',buffered:true});});
   const t0=Date.now();await page.goto(base+path,{waitUntil:'networkidle',timeout:120000});const load=Date.now()-t0;
   await page.waitForTimeout(1000);
   const m=await page.evaluate(()=>({fcp:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),lcp:Math.round(window.__lcp),cls:+window.__cls.toFixed(3)}));
   runs.push({...m,load,kb:Math.round(bytes/1024),requests,external});await ctx.close();
  }
  const r=k=>median(runs.map(x=>x[k]));
  console.log(JSON.stringify({ruta:path,veces:times,fcp_ms:r('fcp'),lcp_ms:r('lcp'),cls:r('cls'),carga_total_ms:r('load'),kb:r('kb'),peticiones:r('requests'),externas:r('external')}));
 }
 await browser.close();})().catch(e=>{console.error(e);process.exit(1);});
