import {mount} from './workspace.js';
const host=document.querySelector('#app-root'), lifetime=new AbortController();
const base=new URL('./',import.meta.url);
const instance=await mount(host,{signal:lifetime.signal,route:location.href,onTitle:title=>{document.title=title;},onNavigate:(url,{replace})=>{
  if(location.href!==url) history[replace?'replaceState':'pushState']({},'',url);
}}).catch(error=>{host.textContent=error.message;});
window.addEventListener('popstate',()=>instance?.update({route:location.href}),{signal:lifetime.signal});
window.addEventListener('pagehide',e=>{if(!e.persisted)lifetime.abort();});
