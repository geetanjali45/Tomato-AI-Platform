const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let adminToken='';
const publicAppAccessConfigured=document.body.dataset.publicAppAccess==='true';
async function api(url,opts={}){
 const headers={'Content-Type':'application/json',...(opts.headers||{})};
 if(adminToken&&!headers.Authorization&&!headers.authorization)headers.Authorization='Bearer '+adminToken;
 return fetch(url,{...opts,credentials:'same-origin',headers})
}
let configuredProviders=[];
let teamsData=[];
let publicAppAccess=publicAppAccessConfigured;
let selectedTeamId=null;
let agentApiKey='';
let revealKey='';
let pendingRevocation=null;
let pendingSystemAction=null;
let traceRecords=new Map();
const dirtyForms=new Set();
const dirtySnapshots=new Map();
let commandItems=[];
let visibleCommands=[];
let activeCommandIndex=0;
let selectedTimeRange={start:new Date(Date.now()-24*60*60*1000),end:new Date(),label:'Last 24 hours'};
function timeRangeUrl(path){
 const params=new URLSearchParams({start_time:selectedTimeRange.start.toISOString(),end_time:selectedTimeRange.end.toISOString()});
 return `${path}?${params.toString()}`
}
function setTimeRange(start,end,label){
 if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||start>=end){
  setMessage('status','Choose a valid range with a start time before its end time.','error');return
 }
 selectedTimeRange={start,end,label};
 $('rangeBadge').textContent=label;
 $('requestMetricLabel').textContent=`Requests · ${label.toLowerCase()}`;
 $('spendMetricLabel').textContent=`Spend · ${label.toLowerCase()}`;
 $('abRangeLabel').textContent=label.toLowerCase();
 $('mcpSpendButton').textContent='Top-spending team · selected range';
 $('mcpSummaryButton').textContent='Platform summary · selected range';
 refresh()
}
function toLocalDateTimeInput(date){
 const offset=date.getTimezoneOffset()*60000;
 return new Date(date.getTime()-offset).toISOString().slice(0,16)
}
function initializeTimeRangeControls(){
 const start=new Date(Date.now()-24*60*60*1000),end=new Date();
 $('rangeStart').value=toLocalDateTimeInput(start);
 $('rangeEnd').value=toLocalDateTimeInput(end);
 selectedTimeRange={start,end,label:'Last 24 hours'};
 $('rangeBadge').textContent=selectedTimeRange.label;
 $('requestMetricLabel').textContent='Requests · last 24 hours';
 $('spendMetricLabel').textContent='Spend · last 24 hours';
 $('abRangeLabel').textContent='last 24 hours';
}
function applyPresetTimeRange(value){
 if(value==='custom'){
  $('customRangeFields').classList.remove('hidden');
  return
 }
 $('customRangeFields').classList.add('hidden');
 const durations={'1h':60*60*1000,'24h':24*60*60*1000,'7d':7*24*60*60*1000,'30d':30*24*60*60*1000};
 const duration=durations[value];
 if(!duration)return;
 const end=new Date(),start=new Date(end.getTime()-duration);
 $('rangeStart').value=toLocalDateTimeInput(start);
 $('rangeEnd').value=toLocalDateTimeInput(end);
 const labels={'1h':'Last hour','24h':'Last 24 hours','7d':'Last 7 days','30d':'Last 30 days'};
 setTimeRange(start,end,labels[value])
}
function applyCustomTimeRange(){
 const start=new Date($('rangeStart').value),end=new Date($('rangeEnd').value);
 if(!($('rangeStart').value&&$('rangeEnd').value)){
  setMessage('status','Select both a start and end time.','error');return
 }
 setTimeRange(start,end,`${start.toLocaleString()} – ${end.toLocaleString()}`)
}
async function responseData(response){
 const text=await response.text();let data={};
 if(text){try{data=JSON.parse(text)}catch(error){throw new Error(`Server returned invalid JSON (HTTP ${response.status}).`)}}
 if(!response.ok)throw new Error(data.detail||(data.error&&data.error.message)||`Request failed (${response.status}).`);
 return data
}
function setMessage(id,message,kind=''){
 const element=$(id);element.textContent=message;element.classList.toggle('status-error',kind==='error');element.classList.toggle('status-ok',kind==='ok')
}
function formValue(name){
 if(name==='team')return Array.from($('teamSettingsFields').querySelectorAll('input,select,textarea')).map(field=>[field.id,field.value]);
 if(name==='prompt')return {name:$('promptSelector').value,template:$('template').value};
 if(name==='dataset')return {name:$('evalDatasetName').value,cases:readEvalCases()};
 throw new Error(`Unknown editable form: ${name}`);
}
function setFormSnapshot(name){
 dirtySnapshots.set(name,JSON.stringify(formValue(name)));dirtyForms.delete(name);renderUnsavedBar()
}
function updateFormDirtyState(name){
 const snapshot=dirtySnapshots.get(name);
 if(snapshot===undefined)return;
 if(JSON.stringify(formValue(name))===snapshot)dirtyForms.delete(name);else dirtyForms.add(name);
 renderUnsavedBar()
}
function markDirtyFromTarget(target){
 if(target.closest('#teamSettingsFields'))updateFormDirtyState('team');
 else if(target.closest('#promptEditor'))updateFormDirtyState('prompt');
 else if(target.id==='evalDatasetName'||target.closest('#evalCaseRows'))updateFormDirtyState('dataset')
}
function renderUnsavedBar(){
 const names={team:'team settings',prompt:'prompt version',dataset:'evaluation dataset'};
 const dirtyNames=Array.from(dirtyForms).map(name=>names[name]);
 const teamBarVisible=$('teamManager').open&&dirtyNames.length>0;
 $('unsavedBar').classList.toggle('hidden',dirtyNames.length===0||teamBarVisible);
 $('unsavedSummary').textContent=dirtyNames.join(' · ');
 $('teamUnsavedBar').classList.toggle('hidden',!teamBarVisible);
 $('teamUnsavedSummary').textContent=dirtyNames.join(' · ');
}
function restoreFormSnapshot(name){
 const snapshot=dirtySnapshots.get(name);if(snapshot===undefined)return;
 const value=JSON.parse(snapshot);
 if(name==='team')value.forEach(([id,current])=>{if($(id))$(id).value=current});
 else if(name==='prompt'){$('promptSelector').value=value.name;$('template').value=value.template;loadPrompts()}
 else if(name==='dataset'){$('evalDatasetName').value=value.name;$('evalCaseRows').replaceChildren();value.cases.forEach(item=>addEvalCase(item.prompt,item.expected))}
}
function discardDirtyChanges(){
 Array.from(dirtyForms).forEach(restoreFormSnapshot);dirtyForms.clear();renderUnsavedBar()
}
async function saveDirtyChanges(){
 const saves={team:saveTeamSettings,prompt:createPrompt,dataset:saveEvalDataset};
 for(const name of ['team','prompt','dataset']){
  if(dirtyForms.has(name)&&!(await saves[name]()))return
 }
}
function clearMetricLoading(){
 document.querySelectorAll('#overview .card.is-loading').forEach(card=>card.classList.remove('is-loading'))
}
function setAgentKey(key,teamId){
 agentApiKey=key;$('runAgentButton').disabled=!key;
 const state=$('agentKeyState');state.classList.toggle('ready',Boolean(key));
 state.querySelector('span').textContent=key?(publicAppAccess?'Connected to a temporary evaluation team; key remains in this browser session.':`Connected to team #${teamId}; key remains in this browser session.`):'No team key linked yet.';
 $('agentAccessHelp').textContent=key?'Team key connected. Run is enabled; requests use the configured team policy and limits.':'Run is disabled until a demo team key is connected. Demo provisioning requires TOMATO_EVAL_HOOKS_ENABLED=true.'
}
function setPublicAppAccess(enabled){
 publicAppAccess=Boolean(enabled);
 document.body.classList.remove('access-pending');
 document.body.classList.toggle('public-demo',publicAppAccess);
 document.body.classList.toggle('admin-authenticated',Boolean(adminToken));
 $('adminAccess').textContent=adminToken?'Admin sign out':'Admin sign in';
 $('adminAccess').classList.toggle('hidden',publicAppAccess);
 $('publicAccessModeNote').classList.toggle('hidden',!publicAppAccess);
 $('publicAccessModeNote').textContent=publicAppAccess?'Public application access is enabled by TOMATO_PUBLIC_APP_ACCESS=true. Team, key, prompt and evaluation operations are available; global emergency controls remain admin-only.':'';
 const hasMcpAccess=publicAppAccess||Boolean(adminToken);
 $('mcpAccessBadge').textContent=publicAppAccess?'PUBLIC APP ACCESS':adminToken?'ADMIN AUTHENTICATED':'ADMIN SIGN-IN REQUIRED';
 $('mcpAccessNote').textContent=publicAppAccess
  ?'Both read-only MCP tools are available anonymously under TOMATO_PUBLIC_APP_ACCESS.'
  :adminToken?'MCP tools use the signed-in admin session.':'Sign in with the admin token to run MCP tools while public app access is disabled.';
 $('mcpSpendButton').disabled=!hasMcpAccess;
 $('mcpSummaryButton').disabled=!hasMcpAccess;
 $('teams-section').querySelector('th:last-child').textContent='Manage';
 $('promptRegistryNote').textContent=publicAppAccess?'Create and promote prompt versions, and run evaluations across configured providers. Global emergency controls remain admin-only.':'Version prompts, promote them instantly, and compare versions across configured providers.';
 $('promptVersionsTitle').textContent='Versions, diff & promotion';
 $('providerHealthNote').textContent=publicAppAccess?'Provider health probes are hidden from anonymous visitors. Provider credentials remain private.':'Health checks make a bounded authenticated GET to each provider’s models endpoint. They confirm API reachability and credentials, not model-generation quality. Provider API keys belong in the deployment secret manager, not this dashboard.';
 if(publicAppAccess&&!agentApiKey)$('agentResult').textContent='Connect a demo team key to enable the reference agent. The key stays in this browser session and is sent only to the Tomato gateway.';
}
function renderProviders(data){
 configuredProviders=Array.isArray(data.providers)?data.providers:[];
 if($('evalModels').value.trim()==='groq,openai')$('evalModels').value=configuredProviders.join(',');
 $('providers').innerHTML=configuredProviders.length?configuredProviders.map(name=>`<span class="provider-chip"><i></i>${escapeHtml(name)}<span class="subline" data-provider-health="${escapeHtml(name)}">${publicAppAccess?'Health status admin-only':'Health check pending'}</span></span>`).join(''):'<span class="muted">No provider secrets are configured.</span>';
 ['createAbProvider','editAbProvider'].forEach(id=>{
  const select=$(id),selected=select.value;
  select.innerHTML='<option value="">Disabled</option>'+configuredProviders.map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  select.value=selected
 })
}
function renderModels(data){
 const select=$('agentModel'),selected=select.value||'auto';
 const models=Array.isArray(data.models)?data.models:[];
 select.innerHTML='<option value="auto">Auto · team routing policy</option>'+models.map(model=>`<option value="${escapeHtml(model.id)}">${escapeHtml(model.id)} · ${escapeHtml(model.provider)}${model.default?' · default':''}</option>`).join('');
 select.value=models.some(model=>model.id===selected)?selected:'auto'
}
function renderSystemStatus(data){
 setPublicAppAccess(data.public_app_access);
 $('gatewayState').textContent=data.enabled?'GATEWAY ENABLED':data.environment_allows?'GATEWAY PAUSED':'FORCED OFF BY ENV';
 $('gatewayState').classList.toggle('status-error',!data.enabled);
 $('activeKeyCount').textContent=`${Number(data.active_api_keys).toLocaleString()} active API keys`;
 $('activeKeyCount').textContent+=data.key_issuance_enabled?' · key issuance enabled':' · key issuance paused';
 $('disableAllKeys').disabled=Number(data.active_api_keys)===0&&!data.key_issuance_enabled;
 $('enableKeyIssuance').classList.toggle('hidden',Boolean(data.key_issuance_enabled));
 const toggle=$('gatewayToggle');
 toggle.textContent=data.enabled?'Pause gateway':'Resume gateway';
 toggle.disabled=!data.environment_allows&&!data.enabled;
 toggle.dataset.enabled=String(Boolean(data.enabled));
 $('gatewayControlHelp').textContent=data.enabled
  ?'Pausing blocks new completions. In-flight requests may finish.'
  :'New completions are blocked. Existing keys remain stored unless separately disabled.';
}
function requestSystemAction(action){
 const settings={
  pause:{phrase:'PAUSE GATEWAY',title:'Pause all gateway traffic',description:'New chat-completion requests will receive HTTP 503. Existing in-flight requests may finish.'},
  resume:{phrase:'RESUME GATEWAY',title:'Resume gateway traffic',description:'New requests will be accepted again, subject to team keys, budgets, and policies.'},
  disable_keys:{phrase:'DISABLE ALL API KEYS',title:'Disable every API key',description:'Every currently active key will stop authenticating immediately. This cannot be undone in bulk; create replacement keys for teams that should regain access.'},
  enable_issuance:{phrase:'ENABLE KEY ISSUANCE',title:'Allow new API keys',description:'New keys can be created again, including through the evaluation hook if it is enabled. Previously disabled keys stay disabled.'},
 };
 pendingSystemAction=action;
 const item=settings[action];
 $('systemActionTitle').textContent=item.title;
 $('systemActionDescription').textContent=item.description;
 $('systemActionPhrase').textContent=item.phrase;
 $('systemActionInput').value='';
 $('confirmSystemAction').textContent=action==='resume'?'Resume gateway':action==='pause'?'Pause gateway':action==='disable_keys'?'Disable all keys':'Resume key issuance';
 $('confirmSystemAction').disabled=true;
 $('systemActionDialog').showModal();
 $('systemActionInput').focus()
}
async function confirmSystemAction(){
 if(!pendingSystemAction)return;
 const action=pendingSystemAction;
 const endpoints={
  pause:['/api/system/gateway',{enabled:false,confirmation:'PAUSE GATEWAY'}],
  resume:['/api/system/gateway',{enabled:true,confirmation:'RESUME GATEWAY'}],
  disable_keys:['/api/system/keys/disable-all',{confirmation:'DISABLE ALL API KEYS'}],
  enable_issuance:['/api/system/keys/issuance',{enabled:true,confirmation:'ENABLE KEY ISSUANCE'}],
 };
 try{
  const [url,body]=endpoints[action];
  const result=await responseData(await api(url,{method:'POST',body:JSON.stringify(body)}));
  $('systemActionDialog').close();pendingSystemAction=null;
  if(action==='disable_keys'){
   setAgentKey('',0);
   setMessage('systemControlStatus',`${Number(result.disabled_count)} API keys disabled and new key issuance paused.`,'ok')
  }else if(action==='enable_issuance'){
   setMessage('systemControlStatus','New key issuance enabled. Previously disabled keys remain inactive.','ok')
  }else{
   setMessage('systemControlStatus',action==='pause'?'Gateway paused.':'Gateway resumed.','ok')
  }
  await refresh()
 }catch(error){setMessage('systemControlStatus',error.message,'error')}
}
async function checkProviderHealth(){
 const button=$('checkProviderHealth');button.disabled=true;button.textContent='Checking…';
 configuredProviders.forEach(name=>{
  const status=document.querySelector(`[data-provider-health="${CSS.escape(name)}"]`);
  if(status){status.textContent='Checking provider API…';status.className='subline provider-health checking'}
 });
 try{
  const result=await responseData(await api('/api/providers/health'));
  result.providers.forEach(provider=>{
   const status=document.querySelector(`[data-provider-health="${CSS.escape(provider.provider)}"]`);
   if(!status)return;
   status.textContent=`${provider.status} · ${provider.latency_ms} ms · circuit ${provider.circuit} — ${provider.detail}`;
   status.className=`subline provider-health ${provider.status}`;
  })
 }catch(error){
  configuredProviders.forEach(name=>{
   const status=document.querySelector(`[data-provider-health="${CSS.escape(name)}"]`);
   if(status){status.textContent=`Health check failed: ${error.message}`;status.className='subline provider-health unhealthy'}
  })
 }finally{button.disabled=false;button.textContent='Check health'}
}
function renderTeams(teams){
 teamsData=teams;
 if(!teams.length){$('teams').innerHTML='<tr><td colspan="4" class="muted">No teams yet. Create one to provision a key.</td></tr>';return}
 $('teams').innerHTML=teams.map(team=>{
  const id=Number(team.id),tokenLimit=Number(team.budget_tokens)>0?Number(team.budget_tokens).toLocaleString():'Unlimited';
  const spendPercent=Math.max(0,Math.min(100,Math.round(Number(team.used_inr)/Number(team.budget_inr)*100)));
  const tokenPercent=Number(team.budget_tokens)>0?Math.max(0,Math.min(100,Math.round(Number(team.used_tokens)/Number(team.budget_tokens)*100))):0;
  const spendState=spendPercent>=95?'danger':spendPercent>=80?'warning':'';
  const tokenState=tokenPercent>=95?'danger':tokenPercent>=80?'warning':'';
  const action=`<button class="secondary" onclick="openTeamManager(${id})">Manage</button>`;
  const ab=team.ab_provider&&Number(team.ab_percent)>0?`<span class="subline">A/B ${escapeHtml(team.ab_provider)} · ${Number(team.ab_percent)}%</span>`:'';
  return `<tr><td><span class="team-name">${escapeHtml(team.name)}</span><span class="subline">Team #${id} · ${Number(team.rpm)} req/min</span></td><td>${escapeHtml(team.routing)}${ab}</td><td><div class="usage-stack"><span>₹${Number(team.used_inr).toFixed(2)} / ₹${Number(team.budget_inr).toFixed(2)}</span><div class="budget-track ${spendState}" role="progressbar" aria-label="INR budget usage" aria-valuenow="${spendPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${spendPercent}%"></i></div><span class="subline">${Number(team.used_tokens).toLocaleString()} / ${tokenLimit} tokens</span>${Number(team.budget_tokens)>0?`<div class="budget-track ${tokenState}" role="progressbar" aria-label="Token budget usage" aria-valuenow="${tokenPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${tokenPercent}%"></i></div>`:''}</div></td><td>${action}</td></tr>`
 }).join('')
}
function renderAbMetrics(data){
 const arms=data.arms||{},names=Object.keys(arms);
 $('abMetrics').innerHTML=names.length?`<div class="table-wrap"><table><thead><tr><th>Arm</th><th>Requests</th><th>Error rate</th><th>Spend</th><th>p50 / p95</th></tr></thead><tbody>${names.map(name=>{const arm=arms[name];return `<tr><td>${escapeHtml(name)}</td><td>${Number(arm.requests)}</td><td>${(Number(arm.error_rate)*100).toFixed(1)}%</td><td>₹${Number(arm.spend_inr).toFixed(5)}</td><td>${arm.p50_ms??'—'} / ${arm.p95_ms??'—'} ms</td></tr>`}).join('')}</tbody></table></div>`:`No A/B-routed requests in ${escapeHtml(selectedTimeRange.label.toLowerCase())}.`
}
function renderShadowReport(data){
 const latest=(data.comparisons||[]).slice(0,5);
 const state=data.enabled?`Enabled · ${escapeHtml(data.candidate_provider)} · ${(Number(data.sample_rate)*100).toFixed(1)}% sample`:'Disabled by default; configure TOMATO_SHADOW_PROVIDER and TOMATO_SHADOW_SAMPLE_RATE to enable.';
 const summary=`<p>${state}</p><p>${Number(data.comparisons)} comparisons · mean similarity ${data.mean_similarity===null?'—':Number(data.mean_similarity).toFixed(4)} · shadow spend ₹${Number(data.shadow_spend_inr).toFixed(5)} (${escapeHtml(selectedTimeRange.label.toLowerCase())})</p>`;
 const rows=latest.length?`<div class="table-wrap"><table><thead><tr><th>Time</th><th>Primary → candidate</th><th>Similarity</th><th>Latency</th><th>Cost</th><th>Status</th></tr></thead><tbody>${latest.map(item=>`<tr><td>${escapeHtml(new Date(item.created_at).toLocaleString())}</td><td>${escapeHtml(item.primary_provider)} → ${escapeHtml(item.shadow_provider)}</td><td>${item.similarity===null?'—':Number(item.similarity).toFixed(4)}</td><td>${Number(item.latency_ms).toFixed(0)} ms</td><td>₹${Number(item.cost_inr).toFixed(5)}</td><td>${escapeHtml(item.error||'Compared')}</td></tr>`).join('')}</tbody></table></div>`:'<p>No shadow comparisons recorded.</p>';
 $('shadowReport').innerHTML=summary+rows
}
function renderLineInsight(containerId,series,key,color,unit){
 const container=$(containerId);
 if(!series.length){container.innerHTML='<p class="empty-state">No data in this time range.</p>';return}
 const width=640,height=190,left=38,right=12,top=14,bottom=28;
 const values=series.map(point=>Number(point[key])||0),max=Math.max(...values,1);
 const points=values.map((value,index)=>{
  const x=left+(width-left-right)*(series.length===1?0.5:index/(series.length-1));
  const y=top+(height-top-bottom)*(1-value/max);
  return {x,y,value}
 });
 const path=points.map((point,index)=>`${index?'L':'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
 const dots=points.map((point,index)=>`<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="2.5"><title>${escapeHtml(new Date(series[index].label).toLocaleString())}: ${unit==='₹'?'₹':''}${point.value.toLocaleString()}${unit==='ms'?' ms':''}</title></circle>`).join('');
 const first=new Date(series[0].label).toLocaleString(),last=new Date(series[series.length-1].label).toLocaleString();
 container.innerHTML=`<div class="insight-value">${unit==='₹'?'₹':''}${values.reduce((sum,value)=>sum+value,0).toLocaleString(undefined,{maximumFractionDigits:unit==='₹'?4:0})}<span>total in selected range</span></div><svg class="insight-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(key==='requests'?'Request activity':'Spend over time')}"><line x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}" class="chart-axis"></line><line x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}" class="chart-axis"></line><path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path><g fill="${color}">${dots}</g><text x="${left}" y="${height-7}" class="chart-label">${escapeHtml(first)}</text><text x="${width-right}" y="${height-7}" text-anchor="end" class="chart-label">${escapeHtml(last)}</text><text x="${left+5}" y="${top+12}" class="chart-label">${unit==='₹'?'₹':''}${max.toLocaleString()}</text></svg>`
}
function renderInsightCharts(metrics){
 const series=Array.isArray(metrics.series)?metrics.series:[];
 const requests=series.map(point=>Number(point.requests)||0),errors=series.map(point=>Number(point.errors)||0);
 const chart=$('requestInsight');
 if(!series.length){chart.innerHTML='<p class="empty-state">No data in this time range.</p>'}
 else{
  const width=640,height=190,left=38,right=12,top=14,bottom=28,max=Math.max(...requests,...errors,1);
  const makePath=values=>values.map((value,index)=>{
   const x=left+(width-left-right)*(series.length===1?0.5:index/(series.length-1));
   const y=top+(height-top-bottom)*(1-value/max);
   return `${index?'L':'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  }).join(' ');
  const first=new Date(series[0].label).toLocaleString(),last=new Date(series[series.length-1].label).toLocaleString();
  chart.innerHTML=`<div class="insight-value">${requests.reduce((sum,value)=>sum+value,0).toLocaleString()} requests<span>${errors.reduce((sum,value)=>sum+value,0).toLocaleString()} errors in range</span></div><div class="chart-legend"><span><i class="request-legend"></i>Requests</span><span><i class="error-legend"></i>Errors</span></div><svg class="insight-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Requests and errors over time"><line x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}" class="chart-axis"></line><line x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}" class="chart-axis"></line><path d="${makePath(requests)}" fill="none" stroke="var(--cyan)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path><path d="${makePath(errors)}" fill="none" stroke="var(--orange)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><text x="${left}" y="${height-7}" class="chart-label">${escapeHtml(first)}</text><text x="${width-right}" y="${height-7}" text-anchor="end" class="chart-label">${escapeHtml(last)}</text><text x="${left+5}" y="${top+12}" class="chart-label">${max.toLocaleString()}</text></svg>`
 }
 renderLineInsight('spendInsight',series,'spend_inr','var(--violet)','₹');
 const teams=Array.isArray(metrics.spend_by_team_chart)?metrics.spend_by_team_chart.filter(team=>Number(team.spend_inr)>0):[];
 const max=Math.max(...teams.map(team=>Number(team.spend_inr)||0),0);
 $('teamSpendInsight').innerHTML=teams.length&&max>0?teams.map(team=>{
  const value=Number(team.spend_inr)||0,width=Math.max(1,value/max*100);
  return `<div class="team-spend-row"><span class="team-spend-name">${escapeHtml(team.team_name)}</span><div class="team-spend-track" role="progressbar" aria-label="${escapeHtml(team.team_name)} spend" aria-valuenow="${value.toFixed(4)}" aria-valuemin="0" aria-valuemax="${max.toFixed(4)}"><i style="width:${width}%"></i></div><strong>₹${value.toFixed(4)}</strong></div>`
 }).join(''):'<p class="empty-state">No team spend recorded in this time range.</p>'
}
function renderMcpResult(name,data){
 const range=data.window||{};
 const rangeLabel=range.start_time&&range.end_time
  ?`${new Date(range.start_time).toLocaleString()} – ${new Date(range.end_time).toLocaleString()}`
  :selectedTimeRange.label;
 if(name==='tomato_top_spending_team'){
  const team=data.team;
  $('mcpResult').innerHTML=`<div class="mcp-result-heading"><span class="section-kicker">TOP SPEND IN SELECTED RANGE</span><span class="table-note">${escapeHtml(rangeLabel)}</span></div><div class="mcp-highlight"><div><strong>${team?escapeHtml(team.name):'No team spend recorded'}</strong>${team?`<span>Team #${Number(team.id)}</span>`:'<span>Try a wider time range if you expected usage.</span>'}</div><strong class="mcp-spend-value">₹${Number(data.spend_inr).toFixed(5)}</strong></div>`;
  return
 }
 const cards=[
  ['Requests',Number(data.requests).toLocaleString()],
  ['Errors',`${Number(data.errors).toLocaleString()} · ${(Number(data.error_rate)*100).toFixed(1)}%`],
  ['Provider spend',`₹${Number(data.spend_inr).toFixed(5)}`],
  ['Cache hits',Number(data.cache_hits).toLocaleString()],
 ];
 $('mcpResult').innerHTML=`<div class="mcp-result-heading"><span class="section-kicker">PLATFORM SUMMARY</span><span class="table-note">${escapeHtml(rangeLabel)}</span></div><div class="mcp-summary-grid">${cards.map(([label,value])=>`<div class="mcp-summary-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>`
}
async function callMcpTool(name){
 const buttons=[$('mcpSpendButton'),$('mcpSummaryButton')];
 buttons.forEach(button=>button.disabled=true);
 $('mcpResult').textContent='Calling read-only MCP tool…';
 try{
  const request={jsonrpc:'2.0',id:Date.now(),method:'tools/call',params:{name,arguments:{start_time:selectedTimeRange.start.toISOString(),end_time:selectedTimeRange.end.toISOString()}}};
  const data=await responseData(await api('/mcp',{method:'POST',body:JSON.stringify(request)}));
  if(data.error)throw new Error(data.error.message||'MCP request failed.');
  const text=data.result?.content?.find(item=>item.type==='text')?.text||JSON.stringify(data.result);
  renderMcpResult(name,JSON.parse(text))
 }catch(error){$('mcpResult').textContent=`MCP request failed: ${error.message}`}
 finally{
  const enabled=publicAppAccess||Boolean(adminToken);
  buttons.forEach(button=>button.disabled=!enabled)
 }
}
function renderTraces(traces){
 if(!traces.length){traceRecords.clear();$('traceRows').innerHTML='<tr><td colspan="9" class="muted">No traces yet. Run the refund agent or call the gateway to populate this view.</td></tr>';return}
 traceRecords=new Map(traces.map(trace=>[String(trace.id),trace]));
 $('traceRows').innerHTML=traces.map(trace=>{
  const errorLabels={blocked_topic:'Blocked by policy',rate_limit_exceeded:'Rate limited',budget_exceeded:'Budget exceeded',token_budget_exceeded:'Token budget exceeded',provider_unavailable:'Provider unavailable'};
  const result=trace.error?`<span class="trace-error">${escapeHtml(errorLabels[trace.error]||trace.error.replace(/_/g,' '))}</span>`:`<span class="trace-ok">${trace.cache_hit?'Cached':trace.fallback?'Fallback OK':'OK'}</span>`;
  return `<tr><td>${escapeHtml(new Date(trace.created_at).toLocaleString())}</td><td>#${Number(trace.team_id)}</td><td>${escapeHtml(trace.route||'—')}</td><td>${escapeHtml(trace.provider||'—')}</td><td>${Number(trace.input_tokens).toLocaleString()} in / ${Number(trace.output_tokens).toLocaleString()} out</td><td>₹${Number(trace.cost_inr).toFixed(5)}</td><td>${Number(trace.latency_ms).toFixed(0)} ms</td><td>${result}</td><td><button class="trace-open" type="button" data-trace-id="${escapeHtml(trace.id)}">Details</button></td></tr>`
 }).join('')
 document.querySelectorAll('.trace-open').forEach(button=>button.addEventListener('click',()=>openTraceDetails(traceRecords.get(button.dataset.traceId))))
}
function openTraceDetails(trace){
 if(!trace)return;
 const fields=[
  ['Trace ID',trace.id],['Time',new Date(trace.created_at).toLocaleString()],['Team',`#${Number(trace.team_id)}`],
  ['Route',trace.route||'—'],['Provider path',trace.provider||'—'],
  ['Input tokens',Number(trace.input_tokens).toLocaleString()],['Output tokens',Number(trace.output_tokens).toLocaleString()],
  ['Cost',`₹${Number(trace.cost_inr).toFixed(5)}`],['Total latency',`${Number(trace.latency_ms).toFixed(0)} ms`],
  ['Cache',trace.cache_hit?'Hit':'Miss'],['Fallback',trace.fallback?'Yes':'No'],['A/B arm',trace.ab_arm||'—'],
  ['Result',trace.error||'Success'],
 ];
 $('traceDrawerContent').innerHTML=`<dl class="trace-details">${fields.map(([label,value])=>`<div class="trace-detail"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl><div class="trace-attempts"><h3>Provider attempts</h3><p>${escapeHtml(String(trace.provider||'No provider recorded').split(',').join(' → '))}</p>${trace.error?`<p class="trace-error">${escapeHtml(trace.error)}</p>`:''}</div>`;
 $('traceDrawer').showModal()
}
async function refresh(){
 try{
  const [providerResponse,modelResponse,metricResponse,teamResponse,systemResponse,abResponse,shadowResponse]=await Promise.all([fetch('/api/eval/providers'),fetch('/api/models'),api(timeRangeUrl('/api/metrics')),api('/api/teams'),api('/api/system/status'),api(timeRangeUrl('/api/ab/metrics')),api(timeRangeUrl('/api/shadow/metrics'))]);
  const providerData=await responseData(providerResponse),modelData=await responseData(modelResponse),metrics=await responseData(metricResponse),teams=await responseData(teamResponse),system=await responseData(systemResponse),ab=await responseData(abResponse),shadow=await responseData(shadowResponse);
  setPublicAppAccess(system.public_app_access);
  await loadPrompts();
  clearMetricLoading();renderProviders(providerData);renderModels(modelData);renderTeams(teams);
  renderAbMetrics(ab);renderShadowReport(shadow);
  renderSystemStatus(system);
  $('requests').textContent=Number(metrics.requests).toLocaleString();
  $('p50').textContent=(metrics.p50_ms===null?'—':metrics.p50_ms)+' ms';
  $('p95').textContent=(metrics.p95_ms===null?'—':metrics.p95_ms)+' ms';
  $('spend').textContent='₹'+Number(metrics.spend_inr).toFixed(2);
  $('errorRate').textContent=(Number(metrics.error_rate)*100).toFixed(2)+'%';
  $('cacheRate').textContent=(Number(metrics.cache_hit_rate)*100).toFixed(1)+'%';
  $('traceDrops').textContent=Number(metrics.trace_queue_drops).toLocaleString();
  renderInsightCharts(metrics);
  setMessage('status','');await loadTraces()
 }catch(error){
  clearMetricLoading();setMessage('status',error.message,'error');
  if($('teams').textContent.includes('Loading teams'))$('teams').innerHTML='<tr><td colspan="4" class="muted">Team data could not be loaded. Use Refresh after the service recovers.</td></tr>';
  if($('traceRows').textContent.includes('Loading traces'))loadTraces()
 }
}
function parseTopics(value){return value.split(',').map(topic=>topic.trim()).filter(Boolean)}
function openTeamProvision(){
 if(dirtyForms.has('team')){setMessage('teamStatus','Save or discard team edits before provisioning another team.','error');return}
 if(!$('teamProvisionDialog').open)$('teamProvisionDialog').showModal();$('teamName').focus()
}
function closeTeamProvision(){$('teamProvisionDialog').close()}
function showKeyReveal(key,description){
 revealKey=key;$('revealKeyValue').value=key;$('revealKeyValue').type='password';
 $('keyRevealDescription').textContent=description;$('keySavedCheckbox').checked=false;
 $('keyDoneButton').disabled=true;$('toggleRevealButton').textContent='Show';$('copyRevealButton').textContent='Copy';
 $('keyRevealDialog').showModal()
}
function finishKeyReveal(){
 if(!$('keySavedCheckbox').checked)return;
 $('keyRevealDialog').close();$('revealKeyValue').value='';revealKey=''
}
async function copyRevealKey(){
 if(!revealKey)return;
 try{await navigator.clipboard.writeText(revealKey);$('copyRevealButton').textContent='Copied'}
 catch(error){$('revealKeyValue').type='text';$('toggleRevealButton').textContent='Hide';$('copyRevealButton').textContent='Copy unavailable'}
}
async function createTeam(nameOverride=''){
 try{
  setMessage('newKey','Creating team and key…');
  const abProvider=$('createAbProvider').value||null;
  const body={name:nameOverride||$('teamName').value.trim(),rpm:Number($('rpm').value),budget_inr:Number($('budget').value),budget_tokens:Number($('tokenBudget').value),routing:$('routing').value,blocked_topics:parseTopics($('blockedTopics').value),cache_threshold:Number($('cacheThreshold').value),cache_ttl:Number($('cacheTtl').value),ab_provider:abProvider,ab_percent:abProvider?Number($('createAbPercent').value):0};
  const data=await responseData(await api('/api/teams',{method:'POST',body:JSON.stringify(body)}));
  setMessage('newKey',`Team #${data.team_id} created; save the key from the one-time reveal dialog.`,'ok');
  closeTeamProvision();setAgentKey(data.api_key,data.team_id);await refresh();await openTeamManager(data.team_id);
  showKeyReveal(data.api_key,`Team #${data.team_id} API key. Copy it now; it cannot be retrieved again.`);
  setMessage('teamStatus','Team created. Key linked to the refund agent.','ok');return data
 }catch(error){openTeamProvision();setMessage('newKey',error.message,'error');return null}
}
async function createAgentTeam(){
 if(!publicAppAccess){await createTeam(`refund-demo-${Date.now()}`);return}
 try{
  setMessage('agentStatus','Creating a temporary evaluation team…');
  const data=await responseData(await api('/api/eval/team',{method:'POST',body:JSON.stringify({rpm:2,budget_inr:0.05})}));
  setAgentKey(data.api_key,'evaluation');
  $('agentResult').textContent='Evaluation team connected. Ask a question to run the refund-resolution agent through the gateway.';
  setMessage('agentStatus','Temporary team connected. Its key is held only in this page session.','ok');
  await refresh()
 }catch(error){setMessage('agentStatus',error.message,'error')}
}
function closeTeamManager(){
 if(dirtyForms.has('team')){setMessage('teamStatus','Save or discard team edits before closing this drawer.','error');return}
 $('teamManager').close();selectedTeamId=null
}
async function openTeamManager(id){
 id=Number(id);
 if(dirtyForms.has('team')){
  setMessage('teamStatus','Save or discard current team edits before switching teams.','error');return
 }
 const team=teamsData.find(item=>Number(item.id)===Number(id));if(!team){setMessage('status','Team data is stale; refresh and try again.','error');return}
 selectedTeamId=Number(id);$('teamManagerTitle').textContent=`${team.name} · #${team.id}`;
 $('editTeamName').value=team.name;$('editRpm').value=team.rpm;$('editBudget').value=team.budget_inr;$('editTokenBudget').value=team.budget_tokens;
 $('editRouting').value=team.routing;$('editCacheThreshold').value=team.cache_threshold;$('editCacheTtl').value=team.cache_ttl;
 $('editAbProvider').value=team.ab_provider||'';$('editAbPercent').value=Number(team.ab_percent||0);
 let topics=[];try{topics=JSON.parse(team.blocked_topics||'[]')}catch(error){setMessage('teamStatus','Stored blocked-topic policy is invalid.','error')}
 $('editBlockedTopics').value=Array.isArray(topics)?topics.join(', '):'';
 setFormSnapshot('team');
 if(!$('teamManager').open)$('teamManager').showModal();
 await loadTeamKeys(selectedTeamId)
}
async function saveTeamSettings(){
 if(!selectedTeamId)return false;
 try{
  const abProvider=$('editAbProvider').value||null;
  const body={name:$('editTeamName').value.trim(),rpm:Number($('editRpm').value),budget_inr:Number($('editBudget').value),budget_tokens:Number($('editTokenBudget').value),routing:$('editRouting').value,cache_threshold:Number($('editCacheThreshold').value),cache_ttl:Number($('editCacheTtl').value),blocked_topics:parseTopics($('editBlockedTopics').value),ab_provider:abProvider,ab_percent:abProvider?Number($('editAbPercent').value):0};
  await responseData(await api(`/api/teams/${selectedTeamId}`,{method:'PATCH',body:JSON.stringify(body)}));
  setFormSnapshot('team');setMessage('teamStatus','Team limits and policy saved.','ok');await refresh();await openTeamManager(selectedTeamId);return true
 }catch(error){setMessage('teamStatus',error.message,'error');return false}
}
async function loadTeamKeys(id){
 try{
  const keys=await responseData(await api(`/api/teams/${id}/keys`));
  $('keyList').innerHTML=keys.length?keys.map(key=>`<div class="key-item"><span><strong>${escapeHtml(key.label)}</strong><span class="subline">Key #${Number(key.id)} · ${key.active?'ACTIVE':'DISABLED'} · ${Number(key.rpm)} req/min · created ${escapeHtml(new Date(key.created_at).toLocaleDateString())}</span></span><button class="secondary revoke-key" type="button" data-key-id="${Number(key.id)}" data-key-label="${escapeHtml(key.label)}">Revoke</button></div>`).join(''):'<p class="muted">No keys for this team.</p>';
  document.querySelectorAll('.revoke-key').forEach(button=>button.addEventListener('click',()=>requestRevoke(Number(button.dataset.keyId),button.dataset.keyLabel||'')))
 }catch(error){$('keyList').textContent=error.message}
}
async function createTeamKey(){
 if(!selectedTeamId)return;
 try{
  const data=await responseData(await api(`/api/teams/${selectedTeamId}/keys`,{method:'POST',body:JSON.stringify({label:$('keyLabel').value.trim()||'team-key'})}));
  showKeyReveal(data.api_key,`Key "${$('keyLabel').value.trim()||'team-key'}" for team #${selectedTeamId}. Copy it now; it cannot be retrieved again.`);
  if(!agentApiKey)setAgentKey(data.api_key,selectedTeamId);
  await loadTeamKeys(selectedTeamId)
 }catch(error){setMessage('teamStatus',error.message,'error')}
}
function requestRevoke(keyId,label){
 pendingRevocation={id:keyId,label};$('revokeKeyName').textContent=label;
 $('revokeConfirmInput').value='';$('confirmRevokeButton').disabled=true;$('revokeDialog').showModal();$('revokeConfirmInput').focus()
}
function updateRevokeConfirmation(){
 $('confirmRevokeButton').disabled=!pendingRevocation||$('revokeConfirmInput').value!==pendingRevocation.label
}
async function revokeTeamKey(){
 if(!selectedTeamId||!pendingRevocation||$('revokeConfirmInput').value!==pendingRevocation.label)return;
 try{
  await responseData(await api(`/api/teams/${selectedTeamId}/keys/${pendingRevocation.id}`,{method:'DELETE'}));
  $('revokeDialog').close();pendingRevocation=null;await loadTeamKeys(selectedTeamId);setMessage('teamStatus','API key revoked.','ok')
 }
 catch(error){setMessage('teamStatus',error.message,'error')}
}
async function createPrompt(){
 try{
  const name=$('promptSelector').value.trim();if(!name)throw new Error('Choose or enter a prompt name.');
  const data=await responseData(await api('/api/prompts/'+encodeURIComponent(name),{method:'POST',body:JSON.stringify({template:$('template').value})}));
  setFormSnapshot('prompt');setMessage('promptStatus',`Saved version ${data.version}.`,'ok');await loadPrompts();return true
 }catch(error){setMessage('promptStatus',error.message,'error');return false}
}
async function loadPrompts(){
 try{
  const name=$('promptSelector').value.trim();
  const registry=await responseData(await api('/api/prompts'));
  const names=Array.isArray(registry.prompts)?registry.prompts:[];
  const options=$('promptNameOptions');options.replaceChildren();
  names.forEach(value=>{const option=document.createElement('option');option.value=value;options.append(option)});
  if(!name){$('prompts').innerHTML='<p class="empty-state">Choose or enter a prompt name.</p>';return}
  const data=await responseData(await api('/api/prompts/'+encodeURIComponent(name)));
  if(!data.length){$('lastPromoted').textContent='No active prompt promotion recorded.';$('prompts').innerHTML='<p class="empty-state">No versions yet. Save a prompt version to create the first one.</p>';return}
  const active=data.find(prompt=>Number(prompt.active)===1);
  const promotedAt=active?.last_promoted_at||active?.created_at;
  const promotedLabel=active?.last_promoted_at?'Last promoted':'Promotion timestamp unavailable · active version created';
  $('lastPromoted').textContent=active?`${promotedLabel}: ${promotedAt?new Date(promotedAt).toLocaleString():'timestamp unavailable'}${active.last_promoted_at?'':' · exact tracking starts on next promotion'}`:'No active version is promoted.';
  const rows=data.map(prompt=>{
   const version=Number(prompt.version),isActive=Number(prompt.active)===1;
   const action=isActive?'<button class="secondary" type="button" disabled>Active</button>':'<button class="secondary" type="button" onclick="promote('+version+')">Promote</button>';
   const state=isActive?'<span class="trace-ok">Active</span>':'<span class="muted">Inactive</span>';
   return `<div class="prompt-version-row"><span><strong>Version ${version}</strong> · ${state}</span>${action}</div>`
  }).join('');
  const v1=data.find(prompt=>Number(prompt.version)===1)||data[0];
  const v2=data.find(prompt=>Number(prompt.version)===2)||data.find(prompt=>Number(prompt.version)>Number(v1.version));
  const diff=v2&&v1.template!==undefined&&v2.template!==undefined
   ?`<div class="prompt-diff"><h4>Prompt comparison · v${Number(v1.version)} vs v${Number(v2.version)}</h4><div class="prompt-diff-grid"><article class="prompt-diff-panel"><h5>Version ${Number(v1.version)}${Number(v1.active)===1?' · Active':''}</h5><pre>${escapeHtml(v1.template)}</pre></article><article class="prompt-diff-panel"><h5>Version ${Number(v2.version)}${Number(v2.active)===1?' · Active':''}</h5><pre>${escapeHtml(v2.template)}</pre></article></div></div>`
   :'<p class="table-note">Prompt text comparison is available after at least two versions exist.</p>';
  $('prompts').innerHTML=`<div class="prompt-version-list">${rows}</div>${diff}`
 }catch(error){$('prompts').textContent=error.message}
}
async function promote(version){
 try{await responseData(await api(`/api/prompts/${encodeURIComponent($('promptSelector').value.trim())}/${version}/promote`,{method:'POST'}));setMessage('promptStatus',`Promoted version ${version}.`,'ok');await loadPrompts()}
 catch(error){setMessage('promptStatus',error.message,'error')}
}
async function saveEvalDataset(){
 try{
  const name=$('evalDatasetName').value.trim(),cases=collectEvalCases();
  const data=await responseData(await api('/api/eval/datasets/'+encodeURIComponent(name),{method:'PUT',body:JSON.stringify({cases})}));
  setFormSnapshot('dataset');setMessage('evalStatus',`Saved dataset "${data.name}" with ${data.cases} case(s).`,'ok');return true
 }catch(error){setMessage('evalStatus',error.message,'error');return false}
}
function addEvalCase(prompt='',expected=''){
 const row=document.createElement('tr');
 const promptCell=document.createElement('td'),expectedCell=document.createElement('td'),actionCell=document.createElement('td');
 const promptInput=document.createElement('textarea');promptInput.rows=2;promptInput.value=prompt;promptInput.setAttribute('aria-label','Evaluation prompt');
 const expectedInput=document.createElement('input');expectedInput.value=expected;expectedInput.setAttribute('aria-label','Expected answer');
 const removeButton=document.createElement('button');removeButton.type='button';removeButton.className='remove-case';removeButton.textContent='Remove';
 removeButton.addEventListener('click',()=>{row.remove();updateFormDirtyState('dataset')});
 promptCell.append(promptInput);expectedCell.append(expectedInput);actionCell.append(removeButton);
 row.append(promptCell,expectedCell,actionCell);$('evalCaseRows').append(row);updateFormDirtyState('dataset')
}
function readEvalCases(){
 return Array.from($('evalCaseRows').querySelectorAll('tr')).map(row=>({
  prompt:row.querySelector('textarea').value,
  expected:row.querySelector('input').value,
 }))
}
function collectEvalCases(){
 const rows=readEvalCases();
 if(!rows.length)throw new Error('Add at least one evaluation case.');
 return rows.map((item,index)=>{
  const prompt=item.prompt.trim(),expected=item.expected.trim();
  if(!prompt||!expected)throw new Error(`Complete both fields for evaluation case ${index+1}.`);
  return {prompt,expected}
 })
}
async function runEval(){
 try{
  const models=$('evalModels').value.split(',').map(value=>value.trim()).filter(Boolean);
  const versions=$('evalVersions').value.split(',').map(value=>Number(value.trim()));
  if(models.length<2)throw new Error('Choose at least two configured providers.');
  const unknown=models.filter(model=>!configuredProviders.includes(model));if(unknown.length)throw new Error(`Provider(s) not configured: ${unknown.join(', ')}.`);
  if(versions.length<2||versions.some(version=>!Number.isInteger(version)||version<1))throw new Error('Enter at least two valid prompt version numbers.');
  const data=await responseData(await api('/api/evals',{method:'POST',body:JSON.stringify({name:$('promptSelector').value.trim(),dataset:$('evalDatasetName').value.trim(),models,versions})}));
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
function jumpToSection(id){
 const section=$(id);if(!section)return;
 location.hash=id;section.scrollIntoView({behavior:'smooth',block:'start'});closeNavigation()
}
function getCommandCatalog(){
 const commands=[
  {label:'Overview',detail:'Dashboard metrics',action:()=>jumpToSection('overview')},
  {label:'Teams, budgets, and keys',detail:'Open team directory',action:()=>jumpToSection('teams-section')},
  {label:'Prompts and versions',detail:'Prompt registry',action:()=>jumpToSection('prompts-section')},
  {label:'Evaluation datasets',detail:$('evalDatasetName').value||'Create or edit dataset',action:()=>jumpToSection('prompts-section')},
  {label:'Trace explorer',detail:'Request metadata',action:()=>jumpToSection('traces-section')},
  {label:'Refund sandbox',detail:'Run the reference agent',action:()=>jumpToSection('agent-section')},
  {label:'Providers and routing',detail:'Configured provider names',action:()=>jumpToSection('providers-section')},
  {label:'MCP platform tools',detail:'Yesterday spend and 24-hour summary',action:()=>jumpToSection('mcp-section')},
 ];
 teamsData.forEach(team=>commands.push({
   label:`Manage keys and quotas · ${team.name}`,
   detail:`Team #${Number(team.id)} · ${team.routing}`,
   action:()=>openTeamManager(team.id),
 }));
 configuredProviders.forEach(provider=>commands.push({
  label:`Provider · ${provider}`,detail:'Configured route',action:()=>jumpToSection('providers-section'),
 }));
 Array.from(traceRecords.values()).slice(0,40).forEach(trace=>commands.push({
  label:`Trace · ${trace.id}`,
  detail:`${trace.provider||'unknown provider'} · ${trace.route||'auto'}`,
  action:()=>openTraceDetails(trace),
 }));
 return commands
}
function selectCommand(index){
 if(!visibleCommands.length)return;
 activeCommandIndex=(index+visibleCommands.length)%visibleCommands.length;
 $('commandResults').querySelectorAll('.command-option').forEach((item,itemIndex)=>{
  const active=itemIndex===activeCommandIndex;item.setAttribute('aria-selected',String(active));
  if(active){$('commandSearch').setAttribute('aria-activedescendant',item.id);item.scrollIntoView({block:'nearest'})}
 })
}
function executeCommand(index){
 const command=visibleCommands[index];if(!command)return;
 $('commandPalette').close();setTimeout(command.action,0)
}
function renderCommandResults(){
 const query=$('commandSearch').value.trim().toLowerCase();
 commandItems=getCommandCatalog();
 visibleCommands=commandItems.filter(item=>(item.label+' '+item.detail).toLowerCase().includes(query));
 activeCommandIndex=0;
 const results=$('commandResults');results.replaceChildren();$('commandSearch').removeAttribute('aria-activedescendant');
 if(!visibleCommands.length){const empty=document.createElement('p');empty.className='command-empty';empty.textContent='No matching teams, prompts, traces, or providers.';results.append(empty);return}
 visibleCommands.forEach((command,index)=>{
  const button=document.createElement('button');button.type='button';button.className='command-option';button.id=`command-option-${index}`;
  button.setAttribute('role','option');button.setAttribute('aria-selected',String(index===0));
  const label=document.createElement('span');label.className='command-option-label';label.textContent=command.label;
  const detail=document.createElement('span');detail.className='command-option-detail';detail.textContent=command.detail;
  button.append(label,detail);button.addEventListener('mouseenter',()=>selectCommand(index));button.addEventListener('click',()=>executeCommand(index));results.append(button)
 });
 $('commandSearch').setAttribute('aria-activedescendant','command-option-0')
}
function openCommandPalette(){
 $('commandSearch').value='';renderCommandResults();
 if(!$('commandPalette').open)$('commandPalette').showModal();
 $('commandSearch').focus()
}
function toggleDensity(){
 const density=document.body.dataset.density==='compact'?'comfortable':'compact';
 document.body.dataset.density=density;$('densityToggle').textContent=density==='compact'?'Comfortable rows':'Compact rows'
}
function toggleNavigation(){
 const open=!$('sidebar').classList.contains('open');
 $('sidebar').classList.toggle('open',open);$('sidebarBackdrop').classList.toggle('open',open);
 $('navToggle').setAttribute('aria-expanded',String(open));$('navToggle').setAttribute('aria-label',open?'Close navigation':'Open navigation')
}
function closeNavigation(){
 $('sidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');
 $('navToggle').setAttribute('aria-expanded','false');$('navToggle').setAttribute('aria-label','Open navigation')
}
async function loadTraces(){
 try{renderTraces(await responseData(await api(timeRangeUrl('/api/traces'))))}
 catch(error){$('traceRows').innerHTML=`<tr><td colspan="9" class="trace-error">${escapeHtml(error.message)}</td></tr>`}
}
async function askAgent(){
 if(!agentApiKey){setMessage('agentStatus','Create a demo team key before running the agent.','error');return}
 try{
  $('runAgentButton').disabled=true;setMessage('agentStatus','Calling the Tomato gateway…');
  const response=await fetch('/api/refund-agent',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+agentApiKey,'Content-Type':'application/json'},body:JSON.stringify({message:$('agentMessage').value,model:$('agentModel').value})});
  const data=await responseData(response);$('agentResult').textContent=data.answer||JSON.stringify(data,null,2);renderAgentBadges(data);setMessage('agentStatus','Request completed through the gateway.','ok');await refresh()
 }catch(error){$('agentResult').textContent=error.message;setMessage('agentStatus',error.message,'error')}
 finally{$('runAgentButton').disabled=!agentApiKey}
}
function renderAgentBadges(data){
 const badges=$('agentBadges');badges.replaceChildren();
 const tools=Array.isArray(data.tool_calls)?data.tool_calls:[];
 if(tools.length){
  tools.forEach(name=>{const badge=document.createElement('span');badge.className='agent-badge';badge.textContent=`Tool · ${name}`;badges.append(badge)})
 }else{
  const badge=document.createElement('span');badge.className='agent-badge';badge.textContent='No tools called';badges.append(badge)
 }
 const traces=Array.isArray(data.trace_ids)?data.trace_ids:[];
 traces.forEach(id=>{
  const button=document.createElement('button');button.type='button';button.className='agent-badge trace-badge';button.textContent=`Trace · ${String(id).slice(0,8)}`;button.title=`Open trace ${id}`;
  button.addEventListener('click',()=>openAgentTrace(String(id)));badges.append(button)
 })
}
async function openAgentTrace(traceId){
 jumpToSection('traces-section');
 await loadTraces();
 const trace=traceRecords.get(traceId);
 if(trace)openTraceDetails(trace);
 else setMessage('agentStatus','Trace is still being written. Refresh the trace explorer in a moment.','');
}
async function signInAdmin(event){
 event.preventDefault();
 const token=$('adminTokenInput').value.trim();
 if(!token){setMessage('adminLoginStatus','Enter the deployment admin token.','error');return}
 const button=$('adminLoginForm').querySelector('button[type="submit"]');
 button.disabled=true;
 try{
  await responseData(await fetch('/api/system/status',{
   credentials:'same-origin',
   headers:{Authorization:'Bearer '+token},
  }));
  adminToken=token;$('adminTokenInput').value='';$('adminLoginDialog').close();
  await refresh();
 }catch(error){setMessage('adminLoginStatus',error.message,'error')}
 finally{button.disabled=false}
}
async function signOutAdmin(){
 if(dirtyForms.size){setMessage('status','Save or discard pending changes before signing out.','error');return}
 adminToken='';
 if(publicAppAccessConfigured){await refresh();return}
 document.body.classList.add('access-pending');
 document.body.classList.remove('admin-authenticated');
 $('adminTokenInput').value='';
 $('adminLoginDialog').showModal();$('adminTokenInput').focus()
}
document.querySelectorAll('.primary-nav a').forEach(link=>link.addEventListener('click',closeNavigation));
$('environmentBadge').textContent=({production:'PROD',staging:'STAGING',development:'DEV'})[document.body.dataset.environment];
$('environmentBadge').title=document.body.dataset.environment==='production'
 ?'Production environment: changes affect live traffic.'
 :`${document.body.dataset.environment} environment.`;
$('environmentBadge').setAttribute('aria-label',`${document.body.dataset.environment} environment`);
document.body.dataset.density='comfortable';$('densityToggle').textContent='Compact rows';
setFormSnapshot('prompt');
$('commandPaletteOpen').addEventListener('click',openCommandPalette);
$('promptSelector').addEventListener('change',loadPrompts);
$('rangePreset').addEventListener('change',event=>applyPresetTimeRange(event.target.value));
$('applyTimeRange').addEventListener('click',applyCustomTimeRange);
$('adminAccess').addEventListener('click',()=>{
 if(adminToken){signOutAdmin();return}
 $('adminLoginStatus').textContent='';$('adminTokenInput').value='';$('adminLoginDialog').showModal();$('adminTokenInput').focus()
});
$('adminLoginForm').addEventListener('submit',signInAdmin);
$('mcpSpendButton').addEventListener('click',()=>callMcpTool('tomato_top_spending_team'));
$('mcpSummaryButton').addEventListener('click',()=>callMcpTool('tomato_platform_summary'));
$('adminLoginCancel').addEventListener('click',()=>$('adminLoginDialog').close());
$('adminLoginDialog').addEventListener('cancel',event=>{
 if(!publicAppAccessConfigured)event.preventDefault()
});
$('checkProviderHealth').addEventListener('click',checkProviderHealth);
$('gatewayToggle').addEventListener('click',()=>requestSystemAction($('gatewayToggle').dataset.enabled==='true'?'pause':'resume'));
$('disableAllKeys').addEventListener('click',()=>requestSystemAction('disable_keys'));
$('enableKeyIssuance').addEventListener('click',()=>requestSystemAction('enable_issuance'));
$('systemActionInput').addEventListener('input',()=>{
 const phrases={pause:'PAUSE GATEWAY',resume:'RESUME GATEWAY',disable_keys:'DISABLE ALL API KEYS',enable_issuance:'ENABLE KEY ISSUANCE'};
 $('confirmSystemAction').disabled=!pendingSystemAction||$('systemActionInput').value!==phrases[pendingSystemAction]
});
$('confirmSystemAction').addEventListener('click',confirmSystemAction);
$('cancelSystemAction').addEventListener('click',()=>{$('systemActionDialog').close();pendingSystemAction=null});
$('commandPaletteClose').addEventListener('click',()=>$('commandPalette').close());
$('commandPalette').addEventListener('close',()=>$('commandPaletteOpen').focus());
$('commandSearch').addEventListener('input',renderCommandResults);
$('commandSearch').addEventListener('keydown',event=>{
 if(event.key==='ArrowDown'){event.preventDefault();selectCommand(activeCommandIndex+1)}
 else if(event.key==='ArrowUp'){event.preventDefault();selectCommand(activeCommandIndex-1)}
 else if(event.key==='Enter'){event.preventDefault();executeCommand(activeCommandIndex)}
});
$('densityToggle').addEventListener('click',toggleDensity);
$('discardChanges').addEventListener('click',discardDirtyChanges);
$('saveChanges').addEventListener('click',saveDirtyChanges);
$('teamDiscardChanges').addEventListener('click',discardDirtyChanges);
$('teamSaveChanges').addEventListener('click',saveDirtyChanges);
document.addEventListener('input',event=>markDirtyFromTarget(event.target));
document.addEventListener('change',event=>markDirtyFromTarget(event.target));
window.addEventListener('beforeunload',event=>{
 if(!dirtyForms.size)return;
 event.preventDefault();event.returnValue=''
});
$('teamManager').addEventListener('cancel',event=>{
 if(dirtyForms.has('team')){event.preventDefault();setMessage('teamStatus','Save or discard team edits before closing this drawer.','error')}
});
$('teamManager').addEventListener('close',()=>{selectedTeamId=null});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('commandPalette').open){event.preventDefault();$('commandPalette').close();return}
 if(event.key==='Escape'&&$('sidebar').classList.contains('open')){event.preventDefault();closeNavigation();return}
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
  event.preventDefault();if($('commandPalette').open)$('commandPalette').close();else openCommandPalette()
 }
});
$('keySavedCheckbox').addEventListener('change',()=>{$('keyDoneButton').disabled=!$('keySavedCheckbox').checked});
$('keyDoneButton').addEventListener('click',finishKeyReveal);
$('toggleRevealButton').addEventListener('click',()=>{
 const input=$('revealKeyValue'),visible=input.type==='password';input.type=visible?'text':'password';
 $('toggleRevealButton').textContent=visible?'Hide':'Show'
});
$('copyRevealButton').addEventListener('click',copyRevealKey);
$('keyRevealDialog').addEventListener('cancel',event=>event.preventDefault());
$('revokeConfirmInput').addEventListener('input',updateRevokeConfirmation);
$('confirmRevokeButton').addEventListener('click',revokeTeamKey);
$('cancelRevokeButton').addEventListener('click',()=>{pendingRevocation=null;$('revokeDialog').close()});
$('revokeDialog').addEventListener('close',()=>{pendingRevocation=null;$('revokeConfirmInput').value=''});
$('closeTraceDrawer').addEventListener('click',()=>$('traceDrawer').close());
$('navToggle').addEventListener('keydown',event=>{if(event.key==='Escape')closeNavigation()});
addEvalCase('Where is order T1001?','delivered');
setFormSnapshot('dataset');
initializeTimeRangeControls();
loadPrompts();
if('IntersectionObserver' in window){
 const sectionObserver=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
   if(entry.isIntersecting)document.querySelectorAll('.primary-nav a').forEach(link=>link.classList.toggle('active',link.hash===`#${entry.target.id}`))
  })
 },{rootMargin:'-15% 0px -70% 0px'});
 ['overview','teams-section','prompts-section','traces-section','agent-section','providers-section','mcp-section'].forEach(id=>sectionObserver.observe($(id)))
}
if(publicAppAccessConfigured){
 setPublicAppAccess(true);refresh();loadPrompts()
}else{
 $('adminLoginCancel').classList.add('hidden');
 $('adminLoginDialog').showModal();$('adminTokenInput').focus()
}
setInterval(()=>{if(publicAppAccessConfigured||adminToken)refresh()},15000);
