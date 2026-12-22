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
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}section:not(.hero){padding:24px;min-width:0}
.section-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin-bottom:20px}.section-heading h2{margin:2px 0 4px}.section-heading p{margin:0;color:var(--muted);max-width:680px}.section-kicker{font-size:10px;color:var(--cyan);font-weight:800;letter-spacing:.14em;text-transform:uppercase}
.section-nav{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 18px}.section-links{display:flex;gap:8px;flex-wrap:wrap}.section-nav a{padding:7px 11px;border:1px solid var(--line);border-radius:999px;background:#121319;color:#c9c5d5;text-decoration:none;font-size:12px;font-weight:650}.section-nav a:hover{border-color:var(--violet);color:#fff}.nav-toggle{display:none;align-items:center;gap:10px;background:#15161d;color:#e5e2ed;border-color:#393945;box-shadow:none}.hamburger{display:grid;gap:4px;width:16px}.hamburger i{display:block;width:16px;height:2px;border-radius:2px;background:currentColor}
.field-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 14px}.field-grid label{display:block;min-width:0}.field-grid .wide{grid-column:1/-1}.team-provision .field-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.team-provision .field-grid .wide{grid-column:span 2}.team-provision .field-grid label:last-child{grid-column:1/-1}
.surface-card{min-width:0;padding:18px;border:1px solid var(--line);border-radius:12px;background:#0e0f14}.surface-card h3,.inline-panel h3{margin:0 0 12px;font-size:15px;color:#e8e5ef}.surface-card>p{margin:0 0 14px;color:var(--muted);font-size:13px}
input,select,textarea,pre{min-width:0;max-width:100%}textarea{resize:vertical}button:disabled{opacity:.48;cursor:not-allowed;transform:none;box-shadow:none}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;background:#0b0c10;color:#d9d7e2;padding:14px;border:1px solid #30313b;border-radius:9px}
.table-wrap{width:100%;min-width:0;overflow-x:auto;border:1px solid var(--line);border-radius:10px}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:11px 12px;border-bottom:1px solid #292a33;vertical-align:middle}th{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#a7a4b2;white-space:nowrap}tbody tr:last-child td{border-bottom:0}tbody tr:hover{background:#ffffff08}.team-name{font-weight:750;color:#f2f0f7}.subline{display:block;margin-top:3px;color:#92909d;font-size:11px}
.inline-panel{margin-top:16px;padding:18px;border:1px solid #393447;border-radius:12px;background:linear-gradient(135deg,#17151f,#101116)}.hidden{display:none!important}.button-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:8px}.inline-status{min-height:20px;margin:9px 0 0;color:var(--muted);font-size:12px}.key-list{display:grid;gap:8px;margin-top:12px}.key-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:#0b0c10}.key-item span{min-width:0;overflow-wrap:anywhere}.key-item button{flex-shrink:0}.key-display{display:flex;align-items:flex-start;gap:10px;min-width:0}.key-display pre{flex:1;min-width:0;margin:8px 0 0;overflow-wrap:anywhere}.key-display button{margin-top:8px;white-space:nowrap}
.metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:0 0 18px}.metric-grid .card{margin:0;min-height:96px;padding:15px}.metric-grid .metric{font-size:27px}.table-note{margin:12px 0 0;color:var(--muted);font-size:12px}.empty-state{margin:12px 0 0;padding:13px;border:1px dashed #353440;border-radius:9px;color:var(--muted);font-size:13px}.status-error{color:#ff9285}.status-ok{color:#8be8bd}
.eval-result{margin-top:14px}.eval-result table{min-width:560px}.eval-result pre{margin-bottom:0}.provider-list{display:flex;gap:10px;flex-wrap:wrap}.provider-chip{display:flex;align-items:center;gap:9px;padding:12px 15px;border:1px solid #353441;border-radius:10px;background:#0d0e13;color:#e7e4ee;font-weight:700}.provider-chip i{width:8px;height:8px;border-radius:50%;background:var(--yellow);box-shadow:0 0 0 4px #ffcf5a22}.provider-note{margin-top:14px;padding:12px 14px;border-left:2px solid var(--cyan);background:#5bd9e80b;color:#b9b6c3;font-size:13px}
.agent-layout{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:18px;align-items:start}.agent-output{min-width:0}.agent-output pre{min-height:130px}.agent-key-state{display:flex;align-items:center;gap:9px;margin:10px 0 14px;color:var(--muted);font-size:12px}.agent-key-state i{width:8px;height:8px;border-radius:50%;background:#777583}.agent-key-state.ready i{background:#79edb2;box-shadow:0 0 0 4px #79edb222}
.trace-table{min-width:850px}.trace-error{color:#ff9285}.trace-ok{color:#8be8bd}section p{overflow-wrap:anywhere}
.hero-pills{display:flex;gap:7px;flex-wrap:wrap}.hero-pills span{padding:5px 9px;border:1px solid #42414d;border-radius:99px;background:#ffffff08;color:#dedbe6;font-size:11px;font-weight:700}
#prompts p{padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:#0c0d12}
a:focus-visible,button:focus-visible{outline:2px solid var(--cyan);outline-offset:3px}
::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-track{background:#0b0c10}::-webkit-scrollbar-thumb{background:#373640;border:2px solid #0b0c10;border-radius:99px}
@media(max-width:850px){.hero{grid-template-columns:1fr}.artboard{height:210px}.row{grid-template-columns:repeat(2,1fr)}.agent-layout{grid-template-columns:1fr}.team-provision .field-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.top{padding:14px 18px;gap:12px}.brand{font-size:18px}.brand small{font-size:8px}.top-note{font-size:8px;letter-spacing:.07em}main{margin:20px auto;padding:0 14px}.hero{padding:23px 20px}.hero h2{font-size:42px}.row,.grid,.field-grid,.team-provision .field-grid{grid-template-columns:1fr}.field-grid .wide,.team-provision .field-grid .wide{grid-column:auto}.team-provision .field-grid label:last-child{grid-column:auto}.row .card{min-height:90px}section:not(.hero){padding:17px}.section-heading{display:block}.section-nav{position:relative;display:block}.nav-toggle{display:inline-flex}.section-links{display:none;position:absolute;z-index:20;top:calc(100% + 6px);left:0;right:0;padding:8px;flex-direction:column;gap:5px;border:1px solid var(--line);border-radius:12px;background:#14151b;box-shadow:0 14px 34px #0009}.section-links.open{display:flex}.section-links a{border-radius:8px}.key-item{align-items:flex-start}.key-item button{font-size:12px;padding:8px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style></head><body><header class="top"><a class="brand" href="/"><span class="brand-mark"></span><span>tomato<small>AI PLATFORM</small></span></a><span class="top-note">GATEWAY / CONTROL PLANE <i class="live-dot"></i></span></header>
<main><section class="hero"><div class="hero-copy"><span class="eyebrow">Internal AI operations / live</span><h2>One gateway.<br>Many models.</h2><p>Route every product team's requests through a resilient, observable AI platform.</p><div class="hero-pills"><span>Auto routing</span><span>Live fallbacks</span><span>PII guarded</span></div><p style="margin-top:18px"><a class="hero-cta" href="/docs">Explore the API ↗</a></p></div>
<div class="artboard" aria-hidden="true"><div class="art-ring"></div><div class="art-sun"></div><div class="art-card">ROUTE<br>AUTO</div><div class="art-tag">ROUTE ANY MODEL ↗</div></div></section>
<nav class="section-nav" aria-label="Dashboard sections"><button id="navToggle" class="nav-toggle" aria-expanded="false" aria-controls="sectionLinks" onclick="toggleNavigation()"><span class="hamburger" aria-hidden="true"><i></i><i></i><i></i></span><span>Navigate</span></button><div id="sectionLinks" class="section-links"><a href="#teams-section">Teams &amp; keys</a><a href="#prompts-section">Prompts &amp; evals</a><a href="#traces-section">Traces</a><a href="#agent-section">Refund agent</a><a href="#providers-section">Providers</a></div></nav>
<div id="status" class="inline-status" role="status" aria-live="polite"></div>
<div class="metric-grid" id="overview">
<div class="card"><div class="muted">Requests / 24h</div><div class="metric" id="requests">—</div></div>
<div class="card"><div class="muted">p50 latency</div><div class="metric" id="p50">—</div></div>
<div class="card"><div class="muted">p95 latency</div><div class="metric" id="p95">—</div></div>
<div class="card"><div class="muted">Spend / 24h</div><div class="metric" id="spend">—</div></div>
<div class="card"><div class="muted">Error rate</div><div class="metric" id="errorRate">—</div></div>
<div class="card"><div class="muted">Cache hit rate</div><div class="metric" id="cacheRate">—</div></div>
<div class="card"><div class="muted">Trace queue drops</div><div class="metric" id="traceDrops">—</div></div></div>
<section id="teams-section"><div class="section-heading"><div><span class="section-kicker">Control plane / 01</span><h2>Teams, keys &amp; policies</h2><p>Create per-team credentials, set route and spending guardrails, and revoke keys without a deploy.</p></div></div>
<div class="surface-card team-provision"><h3>Provision a team</h3><div class="field-grid">
<label class="wide">Team name<input id="teamName" value="support-team" maxlength="100"></label>
<label>Requests / minute<input id="rpm" type="number" min="1" value="60"></label>
<label>Budget (INR)<input id="budget" type="number" min="0.01" step="0.01" value="1000"></label>
<label>Token budget<input id="tokenBudget" type="number" min="0" value="250000"></label>
<label>Route policy<select id="routing"><option value="cheapest">Cheapest</option><option value="fastest">Fastest</option><option value="best_quality">Best quality</option></select></label>
<label>Cache similarity<input id="cacheThreshold" type="number" min="0.5" max="1" step="0.01" value="0.96"></label>
<label>Cache TTL (seconds)<input id="cacheTtl" type="number" min="1" value="300"></label>
<label class="wide">Blocked topics (comma-separated)<input id="blockedTopics" placeholder="e.g. medical advice, gambling"></label></div>
<div class="button-row"><button onclick="createTeam()">Create team + key</button></div>
<div class="key-display"><pre id="newKey" role="status">A new key is shown once after team creation.</pre><button id="copyNewKey" class="secondary" onclick="copyKey('team')" disabled>Copy key</button></div></div>
<div class="surface-card team-directory" style="margin-top:16px"><h3>Team directory</h3><div class="table-wrap"><table><thead><tr><th>Team</th><th>Route</th><th>Usage</th><th>Manage</th></tr></thead><tbody id="teams"><tr><td colspan="4" class="muted">Loading teams…</td></tr></tbody></table></div></div>
<div id="teamManager" class="inline-panel hidden"><div class="section-heading"><div><span class="section-kicker">Team settings</span><h3 id="teamManagerTitle">Manage team</h3></div><button class="secondary" onclick="closeTeamManager()">Close</button></div>
<div class="field-grid">
<label class="wide">Name<input id="editTeamName" maxlength="100"></label>
<label>Requests / minute<input id="editRpm" type="number" min="1"></label>
<label>Budget (INR)<input id="editBudget" type="number" min="0.01" step="0.01"></label>
<label>Token budget (0 = unlimited)<input id="editTokenBudget" type="number" min="0"></label>
<label>Route policy<select id="editRouting"><option value="cheapest">Cheapest</option><option value="fastest">Fastest</option><option value="best_quality">Best quality</option></select></label>
<label>Cache similarity<input id="editCacheThreshold" type="number" min="0.5" max="1" step="0.01"></label>
<label>Cache TTL (seconds)<input id="editCacheTtl" type="number" min="1"></label>
<label class="wide">Blocked topics<input id="editBlockedTopics" placeholder="Comma-separated"></label>
</div><div class="button-row"><button onclick="saveTeamSettings()">Save settings</button></div><p id="teamStatus" class="inline-status" role="status"></p>
<div class="key-management"><h3>Team API keys</h3><div class="button-row"><input id="keyLabel" aria-label="New key label" value="team-key" maxlength="100"><button class="secondary" onclick="createTeamKey()">Create key</button></div><div id="keyList" class="key-list"></div><div id="keyRevealWrap" class="key-display hidden"><pre id="keyReveal"></pre><button id="copyManagedKey" class="secondary" onclick="copyKey('managed')">Copy key</button></div><p class="table-note">Key hashes are stored server-side. A newly created key is only revealed once.</p></div></div></section>
<section id="prompts-section"><div class="section-heading"><div><span class="section-kicker">Prompt operations / 02</span><h2>Prompt registry &amp; evaluations</h2><p>Version prompts, promote them instantly, and compare versions across configured providers.</p></div></div>
<div class="grid"><div class="surface-card"><h3>Save a prompt version</h3><label>Prompt name<input id="promptName" value="refund-resolution" maxlength="100"></label>
<label>Template<textarea id="template" rows="4">Resolve customer refund questions. Order context: {input}</textarea></label><div class="button-row"><button onclick="createPrompt()">Save new version</button></div><p id="promptStatus" class="inline-status" role="status">Versions are immutable; save edits as a new version, then promote when ready.</p></div>
<div class="surface-card"><h3>Versions &amp; promotion</h3><label>Prompt name<input id="promoteName" value="refund-resolution" maxlength="100"></label><div class="button-row"><button class="secondary" onclick="loadPrompts()">Load versions</button></div><div id="prompts"></div></div></div>
<div class="surface-card" style="margin-top:16px"><h3>Run a cross-model evaluation</h3><p>Save a dataset, then compare at least two prompt versions across two configured provider names.</p>
<div class="field-grid"><label>Dataset name<input id="evalDatasetName" value="refund-smoke"></label><label>Prompt registry name<input id="evalPromptName" value="refund-resolution"></label>
<label>Prompt versions<input id="evalVersions" value="1,2" placeholder="1,2"></label><label>Providers<input id="evalModels" value="groq,openai" placeholder="groq,openai"></label>
<label class="wide">Evaluation cases (JSON array)<textarea id="evalCases" rows="3">[{"prompt":"Where is order T1001?","expected":"delivered"}]</textarea></label></div>
<div class="button-row"><button class="secondary" onclick="saveEvalDataset()">Save dataset</button><button onclick="runEval()">Run comparison</button></div><p id="evalStatus" class="inline-status" role="status" aria-live="polite">Results compare accuracy, latency and cost for each prompt-version/provider pair.</p><div id="evalResult" class="eval-result"><p class="empty-state">No run yet. Save the dataset and start a comparison to see results here.</p></div></div></section>
<section id="traces-section"><div class="section-heading"><div><span class="section-kicker">Observability / 03</span><h2>Trace explorer</h2><p>Provider, route, usage, cost, latency, fallback, cache and error metadata. Request content is not stored.</p></div><button class="secondary" onclick="loadTraces()">Refresh traces</button></div>
<div class="table-wrap"><table class="trace-table"><thead><tr><th>Time</th><th>Team</th><th>Route</th><th>Provider</th><th>Tokens</th><th>Cost</th><th>Latency</th><th>Result</th></tr></thead><tbody id="traceRows"><tr><td colspan="8" class="muted">Loading traces…</td></tr></tbody></table></div></section>
<section id="agent-section"><div class="section-heading"><div><span class="section-kicker">Reference app / 04</span><h2>Refund-resolution agent</h2><p>Uses the OpenAI-compatible gateway and the mock orders tool. Create a team key once, then run end-to-end without pasting credentials.</p></div></div>
<div class="agent-layout"><div class="surface-card"><h3>Run a real request</h3><div id="agentKeyState" class="agent-key-state"><i></i><span>No team key linked yet.</span></div>
<div class="button-row"><button class="secondary" onclick="createAgentTeam()">Create demo team + connect key</button></div>
<label>Customer message<input id="agentMessage" value="Where is order T1001?"></label><div class="button-row"><button id="runAgentButton" onclick="askAgent()" disabled>Run refund agent</button></div>
<p id="agentStatus" class="inline-status" role="status" aria-live="polite"></p></div>
<div class="surface-card agent-output"><h3>Agent response</h3><pre id="agentResult">Create a demo team key to enable the reference agent. The key stays in this browser session and is sent only to the Tomato gateway.</pre></div></div></section>
<section id="providers-section"><div class="section-heading"><div><span class="section-kicker">Model access / 05</span><h2>Configured providers</h2><p>These are the provider routes the gateway can use for routing and chaos fallback.</p></div></div><div id="providers" class="provider-list"><span class="muted">Loading configured providers…</span></div>
<div class="provider-note">Provider API keys belong in the deployment secret manager, not this public dashboard. A key being present is not a health check; successful gateway requests verify provider access, and failures appear in trace details. Team API keys are created, shown once, and revoked in the control plane above.</div></section></main>
<script>
const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
async function api(url,opts={}){return fetch(url,{...opts,credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})}})}
let configuredProviders=[];
let teamsData=[];
let selectedTeamId=null;
let agentApiKey='';
let lastCreatedKey='';
let managedApiKey='';
async function responseData(response){
 const text=await response.text();let data={};
 if(text){try{data=JSON.parse(text)}catch(error){throw new Error(`Server returned invalid JSON (HTTP ${response.status}).`)}}
 if(!response.ok)throw new Error(data.detail||(data.error&&data.error.message)||`Request failed (${response.status}).`);
 return data
}
function setMessage(id,message,kind=''){
 const element=$(id);element.textContent=message;element.classList.toggle('status-error',kind==='error');element.classList.toggle('status-ok',kind==='ok')
}
function setAgentKey(key,teamId){
 agentApiKey=key;$('runAgentButton').disabled=!key;
 const state=$('agentKeyState');state.classList.toggle('ready',Boolean(key));
 state.querySelector('span').textContent=key?`Connected to team #${teamId}; key remains in this browser session.`:'No team key linked yet.'
}
function renderProviders(data){
 configuredProviders=Array.isArray(data.providers)?data.providers:[];
 $('providers').innerHTML=configuredProviders.length?configuredProviders.map(name=>`<span class="provider-chip"><i></i>${escapeHtml(name)}<span class="subline">Key present · not health-checked</span></span>`).join(''):'<span class="muted">No provider secrets are configured.</span>';
}
function renderTeams(teams){
 teamsData=teams;
 if(!teams.length){$('teams').innerHTML='<tr><td colspan="4" class="muted">No teams yet. Create one to provision a key.</td></tr>';return}
 $('teams').innerHTML=teams.map(team=>{
  const id=Number(team.id),tokenLimit=Number(team.budget_tokens)>0?Number(team.budget_tokens).toLocaleString():'Unlimited';
  return `<tr><td><span class="team-name">${escapeHtml(team.name)}</span><span class="subline">Team #${id} · ${Number(team.rpm)} req/min</span></td><td>${escapeHtml(team.routing)}</td><td>₹${Number(team.used_inr).toFixed(2)} / ₹${Number(team.budget_inr).toFixed(2)}<span class="subline">${Number(team.used_tokens).toLocaleString()} / ${tokenLimit} tokens</span></td><td><button class="secondary" onclick="openTeamManager(${id})">Manage</button></td></tr>`
 }).join('')
}
function renderTraces(traces){
 if(!traces.length){$('traceRows').innerHTML='<tr><td colspan="8" class="muted">No traces yet. Run the refund agent or call the gateway to populate this view.</td></tr>';return}
 $('traceRows').innerHTML=traces.map(trace=>{
  const result=trace.error?`<span class="trace-error">${escapeHtml(trace.error)}</span>`:`<span class="trace-ok">${trace.cache_hit?'Cache hit':trace.fallback?'Fallback':'Success'}</span>`;
  const flags=[trace.cache_hit?'cache':'',trace.fallback?'fallback':''].filter(Boolean).join(' · ');
  return `<tr><td>${escapeHtml(new Date(trace.created_at).toLocaleString())}</td><td>#${Number(trace.team_id)}</td><td>${escapeHtml(trace.route||'—')}</td><td>${escapeHtml(trace.provider||'—')}</td><td>${Number(trace.input_tokens).toLocaleString()} in / ${Number(trace.output_tokens).toLocaleString()} out</td><td>₹${Number(trace.cost_inr).toFixed(5)}</td><td>${Number(trace.latency_ms).toFixed(0)} ms</td><td>${result}${flags?`<span class="subline">${escapeHtml(flags)}</span>`:''}</td></tr>`
 }).join('')
}
async function refresh(){
 try{
  const [providerResponse,metricResponse,teamResponse]=await Promise.all([fetch('/api/eval/providers'),api('/api/metrics'),api('/api/teams')]);
  const providerData=await responseData(providerResponse),metrics=await responseData(metricResponse),teams=await responseData(teamResponse);
  renderProviders(providerData);renderTeams(teams);
  $('requests').textContent=Number(metrics.requests_24h).toLocaleString();
  $('p50').textContent=(metrics.p50_ms===null?'—':metrics.p50_ms)+' ms';
  $('p95').textContent=(metrics.p95_ms===null?'—':metrics.p95_ms)+' ms';
  $('spend').textContent='₹'+Number(metrics.spend_inr_24h).toFixed(2);
  $('errorRate').textContent=(Number(metrics.error_rate)*100).toFixed(2)+'%';
  $('cacheRate').textContent=(Number(metrics.cache_hit_rate)*100).toFixed(1)+'%';
  $('traceDrops').textContent=Number(metrics.trace_queue_drops).toLocaleString();
  setMessage('status','');await loadTraces()
 }catch(error){setMessage('status',error.message,'error')}
}
function parseTopics(value){return value.split(',').map(topic=>topic.trim()).filter(Boolean)}
async function createTeam(nameOverride=''){
 try{
  setMessage('newKey','Creating team and key…');
  const body={name:nameOverride||$('teamName').value.trim(),rpm:Number($('rpm').value),budget_inr:Number($('budget').value),budget_tokens:Number($('tokenBudget').value),routing:$('routing').value,blocked_topics:parseTopics($('blockedTopics').value),cache_threshold:Number($('cacheThreshold').value),cache_ttl:Number($('cacheTtl').value)};
  const data=await responseData(await api('/api/teams',{method:'POST',body:JSON.stringify(body)}));
  lastCreatedKey=data.api_key;$('copyNewKey').disabled=false;$('copyNewKey').textContent='Copy key';
  $('newKey').textContent=`Team #${data.team_id} created. Copy this key now; it is only shown once:\n${data.api_key}`;
  setAgentKey(data.api_key,data.team_id);await refresh();await openTeamManager(data.team_id,false);
  setMessage('teamStatus','Team created. Key linked to the refund agent.','ok');return data
 }catch(error){setMessage('newKey',error.message,'error');return null}
}
async function createAgentTeam(){await createTeam(`refund-demo-${Date.now()}`)}
function closeTeamManager(){$('teamManager').classList.add('hidden');selectedTeamId=null}
async function openTeamManager(id,scroll=true){
 const team=teamsData.find(item=>Number(item.id)===Number(id));if(!team){setMessage('status','Team data is stale; refresh and try again.','error');return}
 selectedTeamId=Number(id);$('teamManagerTitle').textContent=`${team.name} · #${team.id}`;
 $('editTeamName').value=team.name;$('editRpm').value=team.rpm;$('editBudget').value=team.budget_inr;$('editTokenBudget').value=team.budget_tokens;
 $('editRouting').value=team.routing;$('editCacheThreshold').value=team.cache_threshold;$('editCacheTtl').value=team.cache_ttl;
 let topics=[];try{topics=JSON.parse(team.blocked_topics||'[]')}catch(error){setMessage('teamStatus','Stored blocked-topic policy is invalid.','error')}
 $('editBlockedTopics').value=Array.isArray(topics)?topics.join(', '):'';
 $('teamManager').classList.remove('hidden');$('keyRevealWrap').classList.add('hidden');$('copyManagedKey').disabled=true;managedApiKey='';
 await loadTeamKeys(selectedTeamId);if(scroll)$('teamManager').scrollIntoView({behavior:'smooth',block:'center'})
}
async function saveTeamSettings(){
 if(!selectedTeamId)return;
 try{
  const body={name:$('editTeamName').value.trim(),rpm:Number($('editRpm').value),budget_inr:Number($('editBudget').value),budget_tokens:Number($('editTokenBudget').value),routing:$('editRouting').value,cache_threshold:Number($('editCacheThreshold').value),cache_ttl:Number($('editCacheTtl').value),blocked_topics:parseTopics($('editBlockedTopics').value)};
  await responseData(await api(`/api/teams/${selectedTeamId}`,{method:'PATCH',body:JSON.stringify(body)}));
  setMessage('teamStatus','Team limits and policy saved.','ok');await refresh();await openTeamManager(selectedTeamId,false)
 }catch(error){setMessage('teamStatus',error.message,'error')}
}
async function loadTeamKeys(id){
 try{
  const keys=await responseData(await api(`/api/teams/${id}/keys`));
  $('keyList').innerHTML=keys.length?keys.map(key=>`<div class="key-item"><span><strong>${escapeHtml(key.label)}</strong><span class="subline">Key #${Number(key.id)} · ${Number(key.rpm)} req/min · created ${escapeHtml(new Date(key.created_at).toLocaleDateString())}</span></span><button class="secondary" onclick="revokeTeamKey(${Number(key.id)})">Revoke</button></div>`).join(''):'<p class="muted">No active keys.</p>'
 }catch(error){$('keyList').textContent=error.message}
}
async function createTeamKey(){
 if(!selectedTeamId)return;
 try{
  const data=await responseData(await api(`/api/teams/${selectedTeamId}/keys`,{method:'POST',body:JSON.stringify({label:$('keyLabel').value.trim()||'team-key'})}));
  managedApiKey=data.api_key;$('keyReveal').textContent=`New key — copy it now; it cannot be retrieved later:\n${managedApiKey}`;$('keyRevealWrap').classList.remove('hidden');$('copyManagedKey').disabled=false;$('copyManagedKey').textContent='Copy key';
  if(!agentApiKey)setAgentKey(data.api_key,selectedTeamId);
  await loadTeamKeys(selectedTeamId)
 }catch(error){setMessage('teamStatus',error.message,'error')}
}
async function copyKey(kind){
 const key=kind==='team'?lastCreatedKey:managedApiKey;if(!key)return;
 const button=$(kind==='team'?'copyNewKey':'copyManagedKey');
 try{await navigator.clipboard.writeText(key);button.textContent='Copied'}
 catch(error){button.textContent='Copy manually';button.title='Clipboard access was denied. Select the displayed key and copy it manually.'}
}
async function revokeTeamKey(keyId){
 if(!selectedTeamId||!confirm('Revoke this API key? Existing clients using it will stop working.'))return;
 try{await responseData(await api(`/api/teams/${selectedTeamId}/keys/${keyId}`,{method:'DELETE'}));await loadTeamKeys(selectedTeamId);setMessage('teamStatus','API key revoked.','ok')}
 catch(error){setMessage('teamStatus',error.message,'error')}
}
async function createPrompt(){
 try{
  const name=$('promptName').value.trim();const data=await responseData(await api('/api/prompts/'+encodeURIComponent(name),{method:'POST',body:JSON.stringify({template:$('template').value})}));
  $('promoteName').value=name;setMessage('promptStatus',`Saved version ${data.version}.`,'ok');await loadPrompts()
 }catch(error){setMessage('promptStatus',error.message,'error')}
}
async function loadPrompts(){
 try{
  const data=await responseData(await api('/api/prompts/'+encodeURIComponent($('promoteName').value.trim())));
  $('prompts').innerHTML=data.length?data.map(prompt=>`<p><strong>Version ${Number(prompt.version)}</strong> ${prompt.active?'<span class="trace-ok">· Active</span>':''}<button class="secondary" style="float:right" onclick="promote(${Number(prompt.version)})">Promote</button></p>`).join(''):'<p class="muted">No versions yet. Save a prompt above.</p>'
 }catch(error){$('prompts').textContent=error.message}
}
async function promote(version){
 try{await responseData(await api(`/api/prompts/${encodeURIComponent($('promoteName').value.trim())}/${version}/promote`,{method:'POST'}));setMessage('promptStatus',`Promoted version ${version}.`,'ok');await loadPrompts()}
 catch(error){setMessage('promptStatus',error.message,'error')}
}
async function saveEvalDataset(){
 try{
  const name=$('evalDatasetName').value.trim(),cases=JSON.parse($('evalCases').value);
  if(!Array.isArray(cases)||!cases.length)throw new Error('Provide at least one evaluation case as a JSON array.');
  const data=await responseData(await api('/api/eval/datasets/'+encodeURIComponent(name),{method:'PUT',body:JSON.stringify({cases})}));
  setMessage('evalStatus',`Saved dataset "${data.name}" with ${data.cases} case(s).`,'ok')
 }catch(error){setMessage('evalStatus',error.message,'error')}
}
async function runEval(){
 try{
  const models=$('evalModels').value.split(',').map(value=>value.trim()).filter(Boolean);
  const versions=$('evalVersions').value.split(',').map(value=>Number(value.trim()));
  if(models.length<2)throw new Error('Choose at least two configured providers.');
  const unknown=models.filter(model=>!configuredProviders.includes(model));if(unknown.length)throw new Error(`Provider(s) not configured: ${unknown.join(', ')}.`);
  if(versions.length<2||versions.some(version=>!Number.isInteger(version)||version<1))throw new Error('Enter at least two valid prompt version numbers.');
  const data=await responseData(await api('/api/evals',{method:'POST',body:JSON.stringify({name:$('evalPromptName').value.trim(),dataset:$('evalDatasetName').value.trim(),models,versions})}));
  setMessage('evalStatus',`Evaluation #${data.id} queued; comparing ${versions.length} versions across ${models.length} providers.`);$('evalResult').textContent='';
  pollEval(data.id,60)
 }catch(error){setMessage('evalStatus',error.message,'error')}
}
async function pollEval(id,remaining){
 try{
  const run=await responseData(await api(`/api/evals/${id}`));
  if(run.status==='completed'){renderEvalResults(run.result);setMessage('evalStatus',`Evaluation #${id} completed.`,'ok');return}
  if(run.status==='failed'){setMessage('evalStatus',run.error||'Evaluation failed.','error');return}
  if(remaining<=0){setMessage('evalStatus',`Evaluation #${id} is still ${run.status}; check again shortly.`);return}
  setMessage('evalStatus',`Evaluation #${id}: ${run.status}…`);setTimeout(()=>pollEval(id,remaining-1),1500)
 }catch(error){setMessage('evalStatus',error.message,'error')}
}
function renderEvalResults(results){
 const groups={};
 for(const result of results){const key=`${result.version}|${result.provider}`;const group=groups[key]||(groups[key]={version:result.version,provider:result.provider,cases:0,correct:0,latency:0,cost:0});group.cases++;group.correct+=result.correct?1:0;group.latency+=Number(result.latency_ms);group.cost+=Number(result.cost_inr)}
 const rows=Object.values(groups).map(group=>`<tr><td>v${Number(group.version)}</td><td>${escapeHtml(group.provider)}</td><td>${(100*group.correct/group.cases).toFixed(0)}%</td><td>${(group.latency/group.cases).toFixed(0)} ms</td><td>₹${group.cost.toFixed(5)}</td><td>${group.cases}</td></tr>`).join('');
 $('evalResult').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Version</th><th>Provider</th><th>Accuracy</th><th>Avg latency</th><th>Cost</th><th>Cases</th></tr></thead><tbody>${rows||'<tr><td colspan="6">No evaluation results.</td></tr>'}</tbody></table></div>`
}
function toggleNavigation(){
 const links=$('sectionLinks'),open=!links.classList.contains('open');
 links.classList.toggle('open',open);$('navToggle').setAttribute('aria-expanded',String(open))
}
function closeNavigation(){
 $('sectionLinks').classList.remove('open');$('navToggle').setAttribute('aria-expanded','false')
}
async function loadTraces(){
 try{renderTraces(await responseData(await api('/api/traces')))}
 catch(error){$('traceRows').innerHTML=`<tr><td colspan="8" class="trace-error">${escapeHtml(error.message)}</td></tr>`}
}
async function askAgent(){
 if(!agentApiKey){setMessage('agentStatus','Create a demo team key before running the agent.','error');return}
 try{
  $('runAgentButton').disabled=true;setMessage('agentStatus','Calling the Tomato gateway…');
  const response=await fetch('/api/refund-agent',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+agentApiKey,'Content-Type':'application/json'},body:JSON.stringify({message:$('agentMessage').value})});
  const data=await responseData(response);$('agentResult').textContent=data.answer||JSON.stringify(data,null,2);setMessage('agentStatus','Request completed through the gateway.','ok');await refresh()
 }catch(error){$('agentResult').textContent=error.message;setMessage('agentStatus',error.message,'error')}
 finally{$('runAgentButton').disabled=!agentApiKey}
}
document.querySelectorAll('#sectionLinks a').forEach(link=>link.addEventListener('click',closeNavigation));
refresh();loadPrompts();setInterval(refresh,15000);
</script></body></html>"""
