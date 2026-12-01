// Synthetic data only: no real server, DB, audio or external calls.
const {createServer}=require('node:http');
const {readFileSync,existsSync,mkdirSync}=require('node:fs');
const {resolve,extname,join}=require('node:path');
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const APP='groovebox';
const ROOT=resolve(__dirname,'..'), PUBLIC=join(ROOT,'public'), PREFIX='/nested/native/';
const requests=[];
let writes=[],dates=[{id:1,module_id:1,session:'Winter',date:'2026-12-10',days_left:9}];
let mods=[{id:1,name:'Algebra',cfu:6,total_files:1,done_files:0,focus:false,done:false},{id:2,name:'Thesis',cfu:12,total_files:0,done_files:0,focus:false,done:false}];
const album={id:'one',title:'Test Record',artist:'Test Artist',has_vinyl:true,in_collection:true,version_count:1};
function fixture(path,search,method,body){
 if(APP==='university'){
  if(path==='api/scan')return {};
  if(path==='api/progress')return {earned:114,total:180,pct:63};
  if(path==='api/modules')return mods;
  if(path==='api/modules/1' && method==='PUT'){mods[0].focus=body.focus;return {};}
  if(path==='api/modules/1/done' && method==='PUT'){mods[0].done=body.done;return {};}
  if(path.startsWith('api/modules/'))return {module:mods[0],resources:[{filename:'Notes.pdf',status:'todo',url:'/api/files/Algebra/Notes.pdf',size:1024}]};
  if(path==='api/dates' && method==='POST'){dates.push({...body,id:2,days_left:20});return {};}
  if(path==='api/dates')return dates;
  if(path==='api/dates/1' && method==='DELETE'){dates=dates.filter(x=>x.id!==1);return {};}
 }
 if(APP==='groovebox'){
  if(path==='api/playlists')return [{id:'fixture-list',name:'Fixture playlist',cover_art_urls:['/api/local/cover?rel=fixture'],track_count:1}];
  if(path==='api/local/cover')return {};
  if(path==='api/sync/status')return {is_syncing:false,is_tidal_syncing:false};
  if(path==='api/playback/state')return {status:'idle'};
  if(path==='api/albums/counts')return {all:1,collection:1,wantlist:0};
  if(path==='api/albums')return [album];
  if(path==='api/artists')return [{name:'Test Artist',album_count:1}];
  if(path==='api/local/albums' || path==='api/tracks')return [];
 }
 if(APP==='pf'){
  if(path==='api/balances')return {net_worth:1000,currency:(search.get('currency')||'gbp').toUpperCase(),accounts:[{account:'checking',value:1000,assets:[{units:1000,asset:'gbp'}]}]};
  if(path==='api/cashflow')return {columns:['Nov'],rows:[{category:'Food',values:[-100]}],totals:[500]};
  if(path==='api/networth')return {series:[{date:'2026-01-01',net_worth:100},{date:'2026-02-01',net_worth:1000}],change:900};
  if(path==='api/compensation')return {...JSON.parse(readFileSync(join(ROOT,'compensation.json'))),asof:'2026-11-26',realised_income:{2026:10000}};
  if(path==='api/fire')return {asof:'2026-12-01',net_worth:1000,age:25,dob:'2001-01-01',savings_rate:.5,income_monthly:Number(search.get('income')||5000),spend_monthly:Number(search.get('spend')||2500),targets:{'4%':750000},grid:[{scenario:'Today','4%':'20 →45'}],fire_now:[{label:'4%',monthly_spend:3,unreachable_at_income:false}],inflation:.02,real_return:.04,w_tax:.1,c_boost:1.1,missing_data:[]};
 }
 throw Error('Unexpected API '+method+' '+path);
}
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');requests.push(url.pathname);
 if(url.pathname==='/shell'){
  res.setHeader('Content-Type','text/html');res.end('<style>body{margin:0}#outside{color:rgb(200,0,0)}.host{height:600px;width:48%;display:inline-block;vertical-align:top}body{background:#fff}</style><button id="outside">Parent</button><div id="modules">parent sentinel</div><div id="one" class="host"></div><div id="two" class="host"></div>');return;
 }
 if(!url.pathname.startsWith(PREFIX)){res.writeHead(404);res.end('outside app prefix');return;}
 const path=url.pathname.slice(PREFIX.length);
 if(path.startsWith('api/')){
  let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
   try{
    if(req.method!=='GET')writes.push([req.method,path]);
    const data=fixture(path,url.searchParams,req.method,body?JSON.parse(body):{});
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));
   }catch(error){res.writeHead(500);res.end(error.message);}
  });return;
 }
 let file=resolve(PUBLIC,path||'index.html');
 if(!file.startsWith(PUBLIC+'/')){res.writeHead(400);res.end();return;}
 if(!existsSync(file))file=join(PUBLIC,'index.html');
 res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');
 res.end(readFileSync(file));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin=`http://127.0.0.1:${server.address().port}`;
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext();const page=await context.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   await context.route('**/*',async route=>{try{await (route.request().url().startsWith(origin)?route.continue():route.abort());}catch(error){if(!/already handled|Target.*closed/.test(error.message))throw error;}});
   await page.goto(origin+'/shell');
   await page.evaluate(()=>{
    window.nativeFetches=[];window.nativeIntervals=new Set();window.swCalls=0;
    const fetch=window.fetch.bind(window),every=window.setInterval.bind(window),clear=window.clearInterval.bind(window);
    window.fetch=(url,opt={})=>{nativeFetches.push({url:String(url),signal:opt.signal});return fetch(url,opt);};
    window.setInterval=(fn,ms,...args)=>{const id=every(fn,ms,...args);nativeIntervals.add(id);return id;};
    window.clearInterval=id=>{nativeIntervals.delete(id);clear(id);};
    if(navigator.serviceWorker)navigator.serviceWorker.register=()=>{swCalls++;return Promise.resolve({});};
    window.toggleFocus='parent';window.fallbackCover='parent';window.goHome='parent';
   });
   const before=page.url();
   await page.evaluate(async url=>{
    window.module=await import(url);window.abortOne=new AbortController();
    window.first=await module.mount(document.querySelector('#one'),{signal:abortOne.signal,onContext:()=>{}});
    window.second=await module.mount(document.querySelector('#two'));
   },origin+PREFIX+'workspace.js');
   assert.equal(page.url(),before,'mount changed the parent URL');
   assert.equal(await page.locator('#outside').evaluate(e=>getComputedStyle(e).color),'rgb(200, 0, 0)');
   assert.equal(await page.evaluate(()=>document.querySelector('#modules').textContent),'parent sentinel');
   assert.deepEqual(await page.evaluate(()=>[toggleFocus,fallbackCover,goHome,swCalls]),['parent','parent','parent',0]);
   const one=page.locator('#one'),two=page.locator('#two');
   if(APP==='university'){
    assert.equal(await one.locator('#modules .card').count(),2);
    const theme=await two.locator('.app-surface').getAttribute('data-theme');
    await one.locator('#btnTheme').click();assert.equal(await two.locator('.app-surface').getAttribute('data-theme'),theme);
    assert.equal(await one.locator('a.file').first().getAttribute('href'),origin+PREFIX+'api/files/Algebra/Notes.pdf');
    await one.locator('.card[data-mid="1"] h2').click();await one.locator('.fullcard.show').waitFor();
    await one.locator('.fullcard .x').click();assert(!await one.locator('.fullcard').isVisible());
    for(let i=0;i<2;i++){await one.locator('#btnAddDate').click();await one.locator('#ad_mod').waitFor();await one.locator('[data-action="hide-modal"]').click();}
    await one.locator('.star').first().click();await page.waitForFunction(()=>document.querySelector('#one').shadowRoot.querySelector('.star').classList.contains('on'));
    await one.locator('.passed').first().click();await page.waitForFunction(()=>document.querySelector('#one').shadowRoot.querySelector('.passed').classList.contains('on'));
   }else if(APP==='pf'){
    await one.locator('button[data-cur="EUR"]').click();await one.getByText('1,000.00 EUR',{exact:true}).first().waitFor();
    assert(await two.locator('#kpis').innerText().then(x=>x.includes('GBP')));
    await one.locator('[data-view="fire"]').click();await one.locator('#inc').fill('6000');
    await one.locator('#kpis').getByText('£6,000',{exact:true}).waitFor();
    await one.locator('[data-view="compensation"]').click();await one.locator('#timeline table').waitFor();
    await one.locator('[data-view="finance"]').click();await one.locator('#nwSvg').waitFor();
   }else{
    await one.locator('#sidebar-toggle-btn').click();await one.locator('#nav-artists').click();await one.locator('#grid-container').getByText('Test Artist',{exact:true}).waitFor();
    assert.equal(await two.locator('#grid-container').getByText('Test Record',{exact:true}).count(),1);
    await one.locator('#sidebar-toggle-btn').click();await one.locator('#nav-albums').click();await one.locator('#grid-container .grid-card').waitFor();
    await one.locator('#settings-gear-btn').click();assert(await one.locator('#settings-dropdown-menu').isVisible());
    await one.locator('#settings-gear-btn').click();
   }
   await page.evaluate(async()=>{await first.update({route:'/artists'});await first.update({route:'/albums'});});
   assert.equal(page.url(),before,'embedded navigation changed parent history');
   await page.evaluate(async()=>{await first.update();await second.update();window.oldButton=document.querySelector('#one').shadowRoot.querySelector('button');abortOne.abort();second.destroy();first.destroy();const before=nativeFetches.length;oldButton?.click();if(nativeFetches.length!==before)throw Error('Detached listener survived destroy');});
   assert.deepEqual(await page.evaluate(()=>[document.querySelector('#one').shadowRoot.childNodes.length,document.querySelector('#two').shadowRoot.childNodes.length,nativeIntervals.size,nativeFetches.every(x=>x.signal?.aborted),swCalls]),[0,0,0,true,0]);
   // Remounting the same host must work after normal destruction.
   await page.evaluate(async()=>{window.first=await module.mount(document.querySelector('#one'));first.destroy();});
   // Cancel a mounted view while its API refresh is still in flight.
   const blocked=APP==='pf'?'balances':APP==='university'?'modules':'playlists';
   await page.route('**/api/'+blocked+'*',route=>new Promise(resolve=>setTimeout(()=>resolve(route.abort().catch(()=>{})),150)));
   assert.equal(await page.evaluate(async()=>{
    window.apiAbort=new AbortController();
    // Reuse the existing imported module; assets load normally before blocking update.
    const host=document.querySelector('#one');
    const pending=module.mount(host,{signal:apiAbort.signal});
    let timer; const check=()=>{if(nativeFetches.some(x=>x.url.includes('/api/') && !x.signal.aborted))apiAbort.abort();else timer=setTimeout(check,5);};check();
    try{await pending;return false;}catch(error){return error.name==='AbortError' && !host.shadowRoot.childNodes.length;}
    finally{clearTimeout(timer);}
   }),true);
   await page.unrouteAll({behavior:'wait'});
   // Already-aborted lifetimes cannot leave UI, listeners or an active request.
   assert.equal(await page.evaluate(async()=>{const c=new AbortController();c.abort();try{await module.mount(document.querySelector('#one'),{signal:c.signal});return false;}catch(e){return e.name==='AbortError' && !document.querySelector('#one').shadowRoot.childNodes.length;}}),true);
   // Abort during an asset fetch: no partially mounted surface survives.
   await page.route('**/'+(APP==='pf'?'finance.html':'view.html'),route=>new Promise(resolve=>setTimeout(()=>resolve(route.abort().catch(()=>{})),100)));
   assert.equal(await page.evaluate(async()=>{const c=new AbortController();const pending=module.mount(document.querySelector('#one'),{signal:c.signal});c.abort();try{await pending;return false;}catch(e){return e.name==='AbortError' && !document.querySelector('#one').shadowRoot.childNodes.length;}}),true);
   await page.unrouteAll({behavior:'wait'});
   assert.deepEqual(errors,[],'console/page errors');
   assert(requests.every(path=>path==='/shell'||path.startsWith(PREFIX)),'asset or API escaped proxy prefix');
   // Standalone bootstraps use the same shadow app at each historical URL.
   for(const path of (APP==='pf'?['','fire.html','compensation.html']:APP==='groovebox'?['albums','artists']:[''])){
    await page.goto(origin+PREFIX+path);
    await page.locator('#app-root .app-surface').first().waitFor();
    if(APP==='university')await page.locator('#app-root #degreeCfu').getByText('114 / 180 CFU',{exact:true}).waitFor();
    else if(APP==='groovebox')await page.locator('#app-root #grid-container .grid-card').waitFor();
    else await page.locator('#app-root #kpis .kpi').first().waitFor();
   }
   assert.deepEqual(errors,[],'standalone errors');
   assert(requests.every(path=>path==='/shell'||path.startsWith(PREFIX)),'standalone asset escaped proxy prefix');
   console.log(`${APP}: ${engine.name()} native isolation, navigation, prefix, cleanup, abort, remount and standalone passed`);
  }finally{await browser.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
