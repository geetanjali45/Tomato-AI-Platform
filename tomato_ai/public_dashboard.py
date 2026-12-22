PUBLIC_DASHBOARD_HTML = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tomato AI Platform</title><style>
:root{font:16px/1.5 system-ui;color:#19251c;background:#f4f7f1}*{box-sizing:border-box}
body{margin:0}.top{background:#173d2b;color:white;padding:24px max(calc((100vw - 980px)/2),24px)}
main{max-width:980px;margin:32px auto;padding:0 20px}h1{font-size:28px;margin:0}
.card{background:white;border:1px solid #e1e9df;border-radius:12px;padding:20px;margin:16px 0}
.muted{color:#66736a}.status{font-weight:700;color:#1f6039}.links{display:flex;gap:14px;flex-wrap:wrap}
a{color:#1f6039}code,pre{background:#eef2ec;border-radius:6px;padding:3px 6px}
pre{padding:14px;overflow:auto}button{font:inherit;padding:9px 14px;border:0;border-radius:7px;background:#24643d;color:white;cursor:pointer}
</style></head><body>
<header class="top"><h1>Tomato AI Platform</h1><div>OpenAI-compatible gateway and internal AI control plane</div></header>
<main>
<section class="card"><h2>Live platform status</h2><p id="health" class="status">Checking service...</p>
<p>Providers: <span id="providers">Checking...</span></p>
<button onclick="refreshStatus()">Refresh status</button></section>
<section class="card"><h2>Gateway</h2>
<p>Send OpenAI-compatible chat completions to <code>POST /v1/chat/completions</code> with your team API key as a Bearer token. Use <code>model: "auto"</code> to route by team policy.</p>
<pre>Authorization: Bearer &lt;team-api-key&gt;
Content-Type: application/json

{"model":"auto","messages":[{"role":"user","content":"Hello"}]}</pre>
<div class="links"><a href="/docs">Explore API</a><a href="/openapi.json">OpenAPI schema</a><a href="/admin">Admin dashboard</a></div>
</section>
<p class="muted">Admin controls are separately authenticated. This public page never receives the admin secret.</p>
</main>
<script>
async function refreshStatus(){const health=document.getElementById('health'),providers=document.getElementById('providers');health.textContent='Checking service...';providers.textContent='Checking...';try{const [h,p]=await Promise.all([fetch('/healthz'),fetch('/api/eval/providers')]);if(!h.ok||!p.ok)throw Error('Status request failed.');const data=await h.json(),providerData=await p.json();health.textContent=data.status==='ok'?'Online':'Unavailable';providers.textContent=providerData.providers.length?providerData.providers.join(', '):'No providers configured';}catch(error){health.textContent='Status unavailable';providers.textContent='Could not load providers';}}
refreshStatus();
</script></body></html>"""
