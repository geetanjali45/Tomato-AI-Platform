DASHBOARD_HTML = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tomato AI Platform</title><style>
:root{color-scheme:dark;font:15px/1.5 Inter,ui-sans-serif,system-ui;color:#f2f0f7;background:#0b0c10;--bg:#0b0c10;--surface:#121319;--raised:#181920;--text:#f2f0f7;--muted:#a5a3b0;--line:#30313b;--violet:#8b78ff;--lilac:#b9a8ff;--yellow:#ffcf5a;--orange:#ff705e;--cyan:#5bd9e8}*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:radial-gradient(ellipse at 50% -18%,#282044 0,transparent 46%),radial-gradient(#ffffff08 .8px,transparent .8px),var(--bg);background-size:auto,18px 18px,auto;background-attachment:fixed}
.top{background:#101116;color:var(--text);padding:16px max(calc((100vw - 1200px)/2),24px);display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:11px;color:var(--text);text-decoration:none;font-weight:800;font-size:20px;letter-spacing:-.04em;white-space:nowrap;flex-shrink:0}.brand-mark{width:34px;height:34px;border:2px solid #0b0c10;border-radius:50% 50% 45% 45%;background:var(--orange);box-shadow:inset 0 -7px #d83a28;position:relative}
.brand-mark:before{content:"";position:absolute;left:11px;top:-7px;width:10px;height:8px;background:var(--cyan);border:2px solid #0b0c10;border-radius:8px 0}
.brand small{display:block;color:#aaa7b7;font-size:9px;letter-spacing:.18em;white-space:nowrap}.top-note{font-size:11px;letter-spacing:.16em;color:#c7c0eb;white-space:nowrap}.live-dot{display:inline-block;width:8px;height:8px;margin-left:8px;border-radius:50%;background:#79edb2;box-shadow:0 0 0 4px #79edb226}
main{max-width:1240px;margin:30px auto;padding:0 22px}
.hero{display:grid;grid-template-columns:1.15fr .85fr;align-items:center;gap:26px;min-height:300px;padding:28px 34px;margin-bottom:24px;background:radial-gradient(ellipse at 88% 40%,#8b78ff20 0,transparent 38%),linear-gradient(135deg,#171820,#111217);border:1px solid #353440;border-radius:18px;box-shadow:0 20px 60px #0006;overflow:hidden}
.eyebrow{font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--cyan)}.hero h2{font-size:clamp(38px,5vw,62px);line-height:.98;letter-spacing:-.06em;margin:15px 0;color:var(--text)}.hero-copy p{max-width:510px;margin:0 0 20px;color:#c0bdca}.hero-cta{display:inline-flex;padding:10px 15px;border:1px solid #a599ff;border-radius:999px;background:var(--violet);color:#fff;text-decoration:none;font-weight:700;box-shadow:0 5px 18px #8b78ff45}
.artboard{height:238px;position:relative;overflow:hidden;border:1px solid #48415f;border-radius:44% 15px 16px 15px;background:radial-gradient(circle at 54% 54%,#28213b,#15151c 70%)}
.art-ring{position:absolute;width:220px;height:220px;right:9%;top:17px;border:38px solid var(--violet);border-radius:50%;box-shadow:0 0 46px #8b78ff55,inset 0 0 0 1px #c1b6ff}
.art-sun{position:absolute;width:132px;height:132px;left:9%;top:27px;border:1px solid #ff9a8c;border-radius:52% 48% 14% 50%;background:linear-gradient(145deg,#ff826e,var(--orange));box-shadow:0 8px 34px #ff705e35;transform:rotate(-18deg)}
.art-card{position:absolute;right:11%;top:28px;padding:11px 15px;background:#15282d;border:1px solid #4bcedd;color:#a6f5fb;font-weight:900;line-height:1.1;transform:rotate(5deg)}
.art-tag{position:absolute;left:13%;bottom:22px;padding:7px 12px;background:#101116;border:1px solid #55515f;color:#e5e0f0;font-size:10px;font-weight:900;letter-spacing:.1em;transform:rotate(-4deg)}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:20px}.card,section{background:linear-gradient(145deg,#15161d,#111217);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:16px;box-shadow:0 10px 28px #0003}
.row .card{margin:0;min-height:112px;border-top:2px solid #777080}.row .card:nth-child(2){border-top-color:var(--cyan)}.row .card:nth-child(3){border-top-color:var(--lilac)}.row .card:nth-child(4){border-top-color:var(--orange)}
.metric{font-size:33px;line-height:1.1;font-weight:850;letter-spacing:-.05em;color:var(--text);margin-top:8px}.row .card:nth-child(2) .metric{color:var(--cyan)}.row .card:nth-child(3) .metric{color:var(--lilac)}.row .card:nth-child(4) .metric{color:#ff9b8b}.muted{color:var(--muted)}
section h2{font-size:22px;letter-spacing:-.04em;margin:0 0 15px;color:var(--text)}input,select,textarea,button{font:inherit;padding:10px 12px;border:1px solid #3a3b46;border-radius:8px;color:var(--text)}
input,select,textarea{width:100%;margin:5px 0 10px;background:#0c0d12}input::placeholder,textarea::placeholder{color:#777583}input:focus,select:focus,textarea:focus{outline:2px solid #8b78ff8c;outline-offset:1px;border-color:var(--violet)}
button{background:var(--violet);color:#fff;border:1px solid #a599ff;font-weight:750;cursor:pointer;box-shadow:0 4px 14px #8b78ff35;transition:transform .15s,filter .15s,box-shadow .15s}
button:hover{transform:translateY(-1px);filter:brightness(1.12);box-shadow:0 7px 18px #8b78ff45}button.secondary{background:#15282d;color:#a6f5fb;border-color:#347e87;box-shadow:0 4px 14px #45c8d522}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;background:#0b0c10;color:#d9d7e2;padding:14px;border:1px solid #30313b;border-radius:9px}
table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:10px;border-bottom:1px solid #292a33}th{font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:#a7a4b2}tbody tr:hover{background:#ffffff08}
label{font-weight:700;font-size:13px;color:#d9d6e1}.hero-pills{display:flex;gap:7px;flex-wrap:wrap}.hero-pills span{padding:5px 9px;border:1px solid #42414d;border-radius:99px;background:#ffffff08;color:#dedbe6;font-size:11px;font-weight:700}
#prompts p{padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:#0c0d12}
a:focus-visible,button:focus-visible{outline:2px solid var(--cyan);outline-offset:3px}
::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track{background:#0b0c10}::-webkit-scrollbar-thumb{background:#373640;border:2px solid #0b0c10;border-radius:99px}
@media(max-width:850px){.hero{grid-template-columns:1fr}.artboard{height:210px}.row{grid-template-columns:repeat(2,1fr)}}
@media(max-width:600px){.top{padding:14px 18px;gap:12px}.brand{font-size:18px}.brand small{font-size:8px}.top-note{font-size:8px;letter-spacing:.07em}main{margin:20px auto;padding:0 14px}.hero{padding:23px 20px}.hero h2{font-size:42px}.row,.grid{grid-template-columns:1fr}.row .card{min-height:90px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style></head><body><header class="top"><a class="brand" href="/"><span class="brand-mark"></span><span>tomato<small>AI PLATFORM</small></span></a><span class="top-note">GATEWAY / CONTROL PLANE <i class="live-dot"></i></span></header>
<main><section class="hero"><div class="hero-copy"><span class="eyebrow">Internal AI operations / live</span><h2>One gateway.<br>Many models.</h2><p>Route every product team's requests through a resilient, observable AI platform.</p><div class="hero-pills"><span>Auto routing</span><span>Live fallbacks</span><span>PII guarded</span></div><p style="margin-top:18px"><a class="hero-cta" href="/docs">Explore the API ↗</a></p></div>
<div class="artboard" aria-hidden="true"><div class="art-ring"></div><div class="art-sun"></div><div class="art-card">ROUTE<br>AUTO</div><div class="art-tag">ROUTE ANY MODEL ↗</div></div></section>
<div id="status" class="muted" role="status" style="margin-bottom:12px"></div>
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
<section><h2>Trace explorer</h2><button class="secondary" onclick="loadTraces()">Refresh traces</button><pre id="traces">Waiting for trace data…</pre></section>
<section><h2>Refund agent</h2><p class="muted">Uses the OpenAI-compatible gateway, with lookup_order backed by the mock orders database.</p>
<input id="agentKey" type="password" placeholder="Team API key"><input id="agentMessage" value="Where is order T1001?">
<button onclick="askAgent()">Run agent</button><pre id="agentResult"></pre></section>
<section><h2>Provider availability</h2><pre id="providers">Loading…</pre></section></main>
<script>
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
async function api(url,opts={}){return fetch(url,{...opts,credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})}})}
async function refresh(){try{const p=await fetch('/api/eval/providers');$('providers').textContent=JSON.stringify(await p.json(),null,2);
const r=await api('/api/metrics');if(r.status===401)throw Error('Admin authentication expired. Reload the page and sign in again.');
if(r.status===503)throw Error('Admin APIs are disabled on this server.');
if(!r.ok)throw Error(`Unable to load admin data (${r.status}).`);
const m=await r.json();$('requests').textContent=m.requests_24h;$('p50').textContent=(m.p50_ms??'—')+' ms';$('p95').textContent=(m.p95_ms??'—')+' ms';$('spend').textContent='₹'+m.spend_inr_24h;
$('teams').innerHTML=m.teams.map(t=>`<tr><td>${escapeHtml(t.name)}</td><td>${escapeHtml(t.routing)}</td><td>₹${Number(t.used_inr).toFixed(3)} / ₹${Number(t.budget_inr).toFixed(2)}</td></tr>`).join('');
$('status').textContent='';await loadTraces()}catch(e){$('status').textContent=e.message}}
async function createTeam(){const r=await api('/api/teams',{method:'POST',body:JSON.stringify({name:$('teamName').value,rpm:+$('rpm').value,budget_inr:+$('budget').value,routing:$('routing').value})});const d=await r.json();if(r.ok){$('agentKey').value=d.api_key;$('newKey').textContent=`Team ${d.team_id}\n${d.api_key}\nThe refund agent is ready with this team key.`}else{$('newKey').textContent=JSON.stringify(d)}refresh()}
async function createPrompt(){const r=await api('/api/prompts/'+encodeURIComponent($('promptName').value),{method:'POST',body:JSON.stringify({template:$('template').value})});$('prompts').textContent=JSON.stringify(await r.json());loadPrompts()}
async function loadPrompts(){const r=await api('/api/prompts/'+encodeURIComponent($('promoteName').value));const d=await r.json();$('prompts').innerHTML=d.map(p=>`<p>v${p.version} ${p.active?'(active)':''} <button class="secondary" onclick="promote(${p.version})">Promote</button></p>`).join('')}
async function promote(v){await api(`/api/prompts/${encodeURIComponent($('promoteName').value)}/${v}/promote`,{method:'POST'});loadPrompts()}
async function loadTraces(){const r=await api('/api/traces');$('traces').textContent=JSON.stringify(await r.json(),null,2)}
async function askAgent(){const r=await fetch('/api/refund-agent',{method:'POST',headers:{Authorization:'Bearer '+$('agentKey').value,'Content-Type':'application/json'},body:JSON.stringify({message:$('agentMessage').value})});$('agentResult').textContent=JSON.stringify(await r.json(),null,2)}
refresh();setInterval(refresh,15000);
</script></body></html>"""
