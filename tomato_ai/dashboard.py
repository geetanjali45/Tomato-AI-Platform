DASHBOARD_HTML = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tomato AI Platform</title><style>
:root{font:15px/1.5 system-ui;color:#19251c;background:#f4f7f1}*{box-sizing:border-box}
body{margin:0}.top{background:#173d2b;color:white;padding:22px max(calc((100vw - 1100px)/2),24px);display:flex;justify-content:space-between}
h1{font-size:22px;margin:0}main{max-width:1100px;margin:24px auto;padding:0 20px}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.card,section{background:white;border:1px solid #e1e9df;border-radius:12px;padding:18px;margin-bottom:16px}
.metric{font-size:25px;font-weight:700;color:#1f6039}.muted{color:#66736a}input,select,textarea,button{font:inherit;padding:9px;border:1px solid #ccd7ca;border-radius:7px}
input,textarea{width:100%;margin:5px 0 10px}button{background:#24643d;color:white;border:0;cursor:pointer}button.secondary{background:#e8f0e8;color:#23442d}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;background:#f5f7f5;padding:12px;border-radius:8px}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:8px;border-bottom:1px solid #e9eee8}
@media(max-width:700px){.row{grid-template-columns:1fr 1fr}.grid{grid-template-columns:1fr}}
</style></head><body><header class="top"><h1>Tomato AI Platform</h1><span>Internal LLM gateway · control plane</span></header>
<main><section><b>Admin connection</b><p class="muted">Admin APIs require TOMATO_ADMIN_TOKEN. The token stays in this browser session only.</p>
<input id="token" type="password" placeholder="Admin bearer token"><button onclick="saveToken()">Connect</button>
<div id="status" class="muted" style="margin-top:8px"></div></section>
<div class="row"><div class="card"><div class="muted">Requests (24h)</div><div class="metric" id="requests">—</div></div>
<div class="card"><div class="muted">p50 latency</div><div class="metric" id="p50">—</div></div>
<div class="card"><div class="muted">p95 latency</div><div class="metric" id="p95">—</div></div>
<div class="card"><div class="muted">Spend (24h)</div><div class="metric" id="spend">—</div></div></div>
<section><h2>Teams, policies &amp; limits</h2><div class="grid"><div><label>Name<input id="teamName" value="support-team"></label>
<label>Requests/min<input id="rpm" type="number" value="60"></label><label>Budget (INR)<input id="budget" type="number" value="1000"></label>
<label>Routing<select id="routing"><option>cheapest</option><option>fastest</option><option>best_quality</option></select></label>
<button onclick="createTeam()">Create team + key</button><pre id="newKey">New API key will appear here once; copy it securely.</pre></div>
<div><table><thead><tr><th>Team</th><th>Policy</th><th>Spend / budget</th></tr></thead><tbody id="teams"></tbody></table></div></div></section>
<section><h2>Prompt registry</h2><div class="grid"><div><input id="promptName" value="refund-resolution" placeholder="Prompt name">
<textarea id="template" rows="4">Resolve customer refund questions. Order context: {input}</textarea><button onclick="createPrompt()">Save new version</button></div>
<div><input id="promoteName" value="refund-resolution" placeholder="Prompt name"><button class="secondary" onclick="loadPrompts()">Load versions</button>
<div id="prompts"></div></div></div></section>
<section><h2>Trace explorer</h2><button class="secondary" onclick="loadTraces()">Refresh traces</button><pre id="traces">Connect admin token to view traces.</pre></section>
<section><h2>Refund agent</h2><p class="muted">Uses the OpenAI-compatible gateway, with lookup_order backed by the mock orders database.</p>
<input id="agentKey" type="password" placeholder="Team API key"><input id="agentMessage" value="Where is order T1001?">
<button onclick="askAgent()">Run agent</button><pre id="agentResult"></pre></section>
<section><h2>Provider availability</h2><pre id="providers">Loading…</pre></section></main>
<script>
const $=id=>document.getElementById(id);let admin=sessionStorage.getItem('tomato_admin')||'';
$('token').value=admin;
function auth(){return {Authorization:'Bearer '+admin,'Content-Type':'application/json'}}
function saveToken(){admin=$('token').value.trim();if(!admin){sessionStorage.removeItem('tomato_admin');$('status').textContent='';return}sessionStorage.setItem('tomato_admin',admin);refresh()}
async function api(url,opts={}){return fetch(url,{...opts,headers:{...auth(),...(opts.headers||{})}})}
async function refresh(){try{const p=await fetch('/api/eval/providers');$('providers').textContent=JSON.stringify(await p.json(),null,2);
if(!admin){$('status').textContent='';return}
const r=await api('/api/metrics');if(r.status===401)throw Error('Admin token rejected. Check the token and try again.');
if(r.status===503)throw Error('Admin APIs are disabled on this server.');
if(!r.ok)throw Error(`Unable to load admin data (${r.status}).`);
const m=await r.json();$('requests').textContent=m.requests_24h;$('p50').textContent=(m.p50_ms??'—')+' ms';$('p95').textContent=(m.p95_ms??'—')+' ms';$('spend').textContent='₹'+m.spend_inr_24h;
$('teams').innerHTML=m.teams.map(t=>`<tr><td>${t.name}</td><td>${t.routing}</td><td>₹${Number(t.used_inr).toFixed(3)} / ₹${t.budget_inr}</td></tr>`).join('');
$('status').textContent='Connected';await loadTraces()}catch(e){$('status').textContent=admin?e.message:''}}
async function createTeam(){const r=await api('/api/teams',{method:'POST',body:JSON.stringify({name:$('teamName').value,rpm:+$('rpm').value,budget_inr:+$('budget').value,routing:$('routing').value})});const d=await r.json();$('newKey').textContent=r.ok?`Team ${d.team_id}\n${d.api_key}\nCopy this key now; it cannot be retrieved later.`:JSON.stringify(d);refresh()}
async function createPrompt(){const r=await api('/api/prompts/'+encodeURIComponent($('promptName').value),{method:'POST',body:JSON.stringify({template:$('template').value})});$('prompts').textContent=JSON.stringify(await r.json());loadPrompts()}
async function loadPrompts(){const r=await api('/api/prompts/'+encodeURIComponent($('promoteName').value));const d=await r.json();$('prompts').innerHTML=d.map(p=>`<p>v${p.version} ${p.active?'(active)':''} <button class="secondary" onclick="promote(${p.version})">Promote</button></p>`).join('')}
async function promote(v){await api(`/api/prompts/${encodeURIComponent($('promoteName').value)}/${v}/promote`,{method:'POST'});loadPrompts()}
async function loadTraces(){const r=await api('/api/traces');$('traces').textContent=JSON.stringify(await r.json(),null,2)}
async function askAgent(){const r=await fetch('/api/refund-agent',{method:'POST',headers:{Authorization:'Bearer '+$('agentKey').value,'Content-Type':'application/json'},body:JSON.stringify({message:$('agentMessage').value})});$('agentResult').textContent=JSON.stringify(await r.json(),null,2)}
refresh();setInterval(refresh,15000);
</script></body></html>"""
