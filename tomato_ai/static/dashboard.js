const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let adminToken='';
const publicAppAccessConfigured=document.body.dataset.publicAppAccess==='true';
let lastToastMessage='',lastToastAt=0;
async function api(url,opts={}){
 const headers={'Content-Type':'application/json',...(opts.headers||{})};
 if(adminToken&&!headers.Authorization&&!headers.authorization)headers.Authorization='Bearer '+adminToken;
 return fetch(url,{...opts,credentials:'same-origin',headers})
}
function teamApi(url,teamId,opts={}){
 const headers={...(opts.headers||{})};
 if(!adminToken&&!headers.Authorization&&!headers.authorization){
  const record=[...agentKeyRecords.values()].find(item=>Number(item.teamId)===Number(teamId)&&item.key);
  if(record)headers.Authorization='Bearer '+record.key;
 }
 return api(url,{...opts,headers})
}
function hasTeamManagementAccess(teamId){
 return Boolean(adminToken||[...agentKeyRecords.values()].some(item=>Number(item.teamId)===Number(teamId)&&item.key))
}
function updateTeamManagementControls(){
 if(!selectedTeamId)return;
 const allowed=hasTeamManagementAccess(selectedTeamId);
 document.querySelectorAll('[data-team-mutation]').forEach(button=>button.disabled=!allowed);
 $('teamManagementAccessNote').textContent=allowed?'This team is connected. You can update its settings and manage its keys.':'Connect this team’s API key to manage its settings and keys. Read-only team information remains available.';
}

let configuredProviders=[];
let evaluationModelCatalog=[];
let evalProviderChoicesLoaded=false;
let evalProviderChoicesLoading=null;
let providerHealthChecked=false;
let teamsData=[];
let publicAppAccess=publicAppAccessConfigured;
let selectedTeamId=null;
let agentApiKey='';
let agentKeyRecords=new Map();
let activeAgentKeyId='';
let defaultAgentKeyId='';
let agentKeySequence=0;
let revealKey='';
let revealedAgentKeyId='';
let pendingRevocation=null;
let pendingSystemAction=null;
let traceRecords=new Map();
const dirtyForms=new Set();
const dirtySnapshots=new Map();
let commandItems=[];
let visibleCommands=[];
let activeCommandIndex=0;
let selectedTimeRange={start:new Date(Date.now()-7*24*60*60*1000),end:new Date(),label:'Last 7 days'};
let lastMcpTool=null;
let tracePage=1,tracePageSize=25,traceSort={field:'created_at',direction:'desc'},activeTraceId=null,teamPage=1,teamSort={field:'name',direction:'asc'};
let allTraces=[];
let agentConversation=[];
const defaultAgentTeamName='refund-assistant-default';
let promptVersions=[];
let promptComparisonChosen=false;
let loadedPromptName='';
const routeTitles={'/':'Overview','/traces':'Trace explorer','/prompts':'Prompts & evaluations','/sandbox':'Refund assistant','/teams':'Teams & budgets','/providers':'Providers & routing','/mcp':'MCP platform tools','/audit':'Audit log'};
const routeDescriptions={'/':'Gateway health, spend, and traffic at a glance.','/traces':'Explore provider, route, usage, cost, latency, fallback, cache, and error metadata. Request content is not stored.','/prompts':'Build prompts, manage immutable versions, compare changes, and evaluate them with configured providers.','/sandbox':'Test the refund-resolution workflow with team-scoped order lookup and a live execution trail.','/teams':'Manage team access, routing policies, rate limits, budgets, and aggregate usage.','/providers':'Review configured model routes, provider health, and shadow comparison activity.','/mcp':'Ask questions about live spend, cache, provider, request, and error data using platform tools.','/audit':'Review team, key, prompt, evaluation, MCP, and platform activity. Secrets and request content are never shown.'};
const routeViews={'/':'overview-view','/traces':'traces-section','/prompts':'prompts-section','/sandbox':'agent-section','/teams':'teams-section','/providers':'providers-section','/mcp':'mcp-section','/audit':'audit-section'};
function timeRangeUrl(path){
 const url=new URL(path,location.origin);
 url.searchParams.set('start_time',selectedTimeRange.start.toISOString());
 url.searchParams.set('end_time',selectedTimeRange.end.toISOString());
 return `${url.pathname}${url.search}`
}
function setTimeRange(start,end,label,refreshMcp=true){
 if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||start>=end){
  setMessage('status','Choose a valid range with a start time before its end time.','error');return
 }
 selectedTimeRange={start,end,label};
 $('rangeBadge').textContent=label;
 $('requestMetricLabel').textContent=`Requests · ${label.toLowerCase()}`;
 $('spendMetricLabel').textContent=`Spend · ${label.toLowerCase()}`;
 $('abRangeLabel').textContent=label.toLowerCase();
 $('mcpRangeLabel').textContent=label;
 document.querySelectorAll('[data-range-preset]').forEach(button=>{
  button.setAttribute('aria-pressed',String(button.dataset.rangePreset===rangePresetForDuration(start,end)))
 });
 refresh(true);
 if(['/','/providers'].includes(location.pathname))checkProviderHealth();
 if(refreshMcp&&location.pathname==='/mcp'&&lastMcpTool)callMcpTool(lastMcpTool)
}
function rangePresetForDuration(start,end){
 const hours=(end-start)/3600000;
 if(Math.abs(hours-1)<0.02)return '1h';
 if(Math.abs(hours-24)<0.2)return '24h';
 if(Math.abs(hours-168)<1)return '7d';
 if(Math.abs(hours-720)<3)return '30d';
 return ''
}
function toLocalDateTimeInput(date){
 const offset=date.getTimezoneOffset()*60000;
 return new Date(date.getTime()-offset).toISOString().slice(0,16)
}
function initializeTimeRangeControls(){
 const start=new Date(Date.now()-7*24*60*60*1000),end=new Date();
 $('rangeStart').value=toLocalDateTimeInput(start);
 $('rangeEnd').value=toLocalDateTimeInput(end);
 selectedTimeRange={start,end,label:'Last 7 days'};
 $('rangeBadge').textContent=selectedTimeRange.label;
 $('requestMetricLabel').textContent='Requests · last 7 days';
 $('spendMetricLabel').textContent='Spend · last 7 days';
 $('abRangeLabel').textContent='last 7 days';
 $('mcpRangeLabel').textContent='Last 7 days';
}
function applyPresetTimeRange(value){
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
 $('customRangeFields').classList.add('hidden');
 $('customRangeToggle').setAttribute('aria-expanded','false')
}
async function ensureEvalProviderChoices(){
 if(evalProviderChoicesLoaded)return;
 if(evalProviderChoicesLoading)return evalProviderChoicesLoading;
 evalProviderChoicesLoading=(async()=>{
  const providerData=await responseData(await fetch('/api/eval/providers'));
  configuredProviders=Array.isArray(providerData.providers)?providerData.providers:[];
  if(!$('evalModels').value.trim())$('evalModels').value=configuredProviders.slice(0,2).join(',');
  renderEvalProviderOptions();evalProviderChoicesLoaded=true;
  try{const modelData=await responseData(await fetch('/api/models'));evaluationModelCatalog=Array.isArray(modelData.models)?modelData.models:[];renderEvalProviderOptions()}catch(error){}
 })();
 try{await evalProviderChoicesLoading}
 catch(error){const container=$('evalProviderChoices');if(container)container.innerHTML='<p class="empty-state">Could not load configured providers. Refresh this page and try again.</p>';throw error}
 finally{evalProviderChoicesLoading=null}
}
function renderEvalProviderOptions(){
 const container=$('evalProviderChoices');if(!container)return;
 const initialized=container.dataset.initialized==='true';
 const selected=new Set(($('evalModels').value||'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean));
 container.replaceChildren();
 if(!configuredProviders.length){container.innerHTML='<p class="empty-state">No providers are configured. Add provider credentials in Providers &amp; routing before running an evaluation.</p>';$('evalModels').value='';container.dataset.initialized='true';refreshPromptWorkflow();return}
 configuredProviders.forEach((provider,index)=>{
  const label=document.createElement('label');label.className='eval-provider-option';
  const input=document.createElement('input');input.type='checkbox';input.value=provider;input.checked=initialized?selected.has(provider):(selected.size?selected.has(provider):index<2);
  const copy=document.createElement('span');copy.className='eval-provider-copy';
  const name=document.createElement('strong');name.textContent=provider;
  const meta=document.createElement('small');const defaultModel=evaluationModelCatalog.find(item=>item.provider===provider&&item.default)?.id;meta.textContent=defaultModel?'Default model · '+defaultModel:'Configured default model';
  copy.append(name,meta);label.append(input,copy);label.classList.toggle('is-selected',input.checked);container.append(label);
  input.addEventListener('change',()=>{
   evalCompleted=false;label.classList.toggle('is-selected',input.checked);
   const chosen=Array.from(container.querySelectorAll('input:checked')).map(item=>item.value);
   $('evalModels').value=chosen.join(',');
   const count=$('evalProviderCount');if(count)count.textContent=chosen.length+' selected';
   refreshPromptWorkflow()
  });
 });
 container.dataset.initialized='true';
 const chosen=Array.from(container.querySelectorAll('input:checked')).map(item=>item.value);
 $('evalModels').value=chosen.join(',');
 const count=$('evalProviderCount');if(count)count.textContent=chosen.length+' selected';
 refreshPromptWorkflow()
}
function formatInr(value){
 const amount=Number(value);
 if(!Number.isFinite(amount))return '—';
 if(amount===0)return '₹0.00';
 if(Math.abs(amount)<0.0000005)return '<₹0.000001';
 if(Math.abs(amount)<0.01)return '₹'+amount.toFixed(6);
 if(Math.abs(amount)<1)return '₹'+amount.toFixed(4);
 return '₹'+amount.toFixed(2)
}
function formatTraceCost(provider,value){
 const formatted=formatInr(value),amount=Number(value);
 if(!Number.isFinite(amount)||amount===0||provider==='openrouter')return formatted;
 return '≈'+formatted
}
function formatLatency(value){
 if(value===null||value===undefined||value==='')return '—';
 const latency=Number(value);
 if(!Number.isFinite(latency))return '—';
 return latency>=1000?`${(latency/1000).toFixed(2)} s`:`${Math.round(latency)} ms`
}
function setTheme(theme){
 const next=theme==='light'?'light':'dark';
 document.documentElement.dataset.theme=next;
 $('themeToggle').textContent=next==='dark'?'☼':'◐';
 $('themeToggle').setAttribute('aria-label',`Switch to ${next==='dark'?'light':'dark'} theme`);
 try{localStorage.setItem('tomato-theme',next)}
 catch(error){setMessage('status','Theme applied for this session; browser storage is unavailable.','error')}
}
async function responseData(response){
 const text=await response.text();let data={};
 if(text){try{data=JSON.parse(text)}catch(error){throw new Error(`Server returned invalid JSON (HTTP ${response.status}).`)}}
 if(!response.ok)throw new Error(data.detail||(data.error&&data.error.message)||`Request failed (${response.status}).`);
 return data
}
function setMessage(id,message,kind=''){
 const element=$(id);element.textContent=message;element.classList.toggle('status-error',kind==='error');element.classList.toggle('status-ok',kind==='ok');
 if(kind)showToast(message,kind)
}
function showToast(message,kind='info'){
 const region=$('toastRegion');
 if(!region||!message)return;
 const now=Date.now();
 if(message===lastToastMessage&&now-lastToastAt<2500)return;
 lastToastMessage=message;lastToastAt=now;
 const toast=document.createElement('div');toast.className=`toast toast-${kind==='error'?'error':kind==='ok'?'success':'info'}`;toast.setAttribute('role',kind==='error'?'alert':'status');
 const text=document.createElement('span');text.textContent=message;
 const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='toast-dismiss';dismiss.setAttribute('aria-label','Dismiss notification');dismiss.textContent='×';
 dismiss.addEventListener('click',()=>toast.remove());
 toast.append(text,dismiss);region.append(toast);
 window.setTimeout(()=>toast.remove(),6000)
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
function updateAgentKeyControls(selectedId=''){
 const select=$('agentKeySelect');
 if(!select)return;
 const currentSelection=selectedId||select.value||activeAgentKeyId;
 const placeholder=document.createElement('option');
 placeholder.value='';
 placeholder.textContent=agentKeyRecords.size?'Select a key created in this page session':'No keys available in this page session';
 select.replaceChildren(placeholder);
 for(const record of agentKeyRecords.values()){
  const option=document.createElement('option');
  option.value=record.id;
  option.textContent=record.label;
  select.append(option)
 }
 select.value=agentKeyRecords.has(currentSelection)?currentSelection:'';
 $('connectAgentKeyButton').disabled=!select.value||select.value===activeAgentKeyId;
 const defaultButton=$('defaultAgentKeyButton');
 const hasDefault=agentKeyRecords.has(defaultAgentKeyId);
 defaultButton.textContent=hasDefault?(activeAgentKeyId===defaultAgentKeyId?'Default team connected':'Switch to default team'):'Connect default team';
 defaultButton.disabled=hasDefault&&activeAgentKeyId===defaultAgentKeyId
}
function registerAgentKey(key,teamId,label,keyId=null,isDefault=false){
 const id=String(++agentKeySequence);
 const record={id,key,teamId:Number(teamId),keyId:keyId?Number(keyId):null,label};
 agentKeyRecords.set(id,record);
 if(isDefault)defaultAgentKeyId=id;
 updateAgentKeyControls(id);updateTeamManagementControls();
 return record
}
function setAgentSendEnabled(enabled){
 const button=$('runAgentButton'),wrap=$('agentSendHelpWrap'),hint=$('agentSendKeyHint');
 button.disabled=!enabled;
 button.title=enabled?'Send your message to the connected refund assistant.':'Connect a team key or generate a new key before sending.';
 if(wrap)wrap.classList.toggle('is-enabled',Boolean(enabled));
 if(hint)hint.textContent=enabled?'Team key connected. You can send your message.':'Connect a team key or generate a new key, then proceed.';
}
function connectAgentKey(recordId){
 const record=agentKeyRecords.get(String(recordId));
 if(!record)return false;
 agentApiKey=record.key;activeAgentKeyId=record.id;
 refreshOrderDataStatus();
 setAgentSendEnabled(true);$('agentMessage').title='Ask about an order. Your message will be sent using the connected team key.';
 const state=$('agentKeyState');state.classList.add('ready');
 state.querySelector('span').textContent=`Connected to ${record.label} · team #${record.teamId}. Key stays in this page session.`;
 $('agentAccessHelp').textContent='Assistant requests use this team’s routing policy, budget, and rate limits.';
 updateAgentKeyControls(record.id);
 return true
}
function clearAgentKeys(){
 agentApiKey='';agentKeyRecords.clear();activeAgentKeyId='';defaultAgentKeyId='';
 setAgentSendEnabled(false);
 refreshOrderDataStatus();$('agentMessage').title='Connect a team key above to enable the refund assistant.';
 const state=$('agentKeyState');state.classList.remove('ready');
 state.querySelector('span').textContent='No team key linked yet.';
 $('agentAccessHelp').textContent='Connect a team key above to enable Send. Hover over Send for details.';
 updateAgentKeyControls()
}
function setPublicAppAccess(enabled){
 publicAppAccess=Boolean(enabled);
 document.body.classList.remove('access-pending');
 document.body.classList.toggle('public-demo',publicAppAccess);
 document.body.classList.toggle('admin-authenticated',Boolean(adminToken));
 $('adminAccess').textContent=adminToken?'Admin sign out':'Admin sign in';
 $('adminAccess').classList.toggle('hidden',publicAppAccess);
  document.querySelectorAll('[data-public-or-admin]').forEach(item=>item.classList.toggle('hidden',!(publicAppAccess||adminToken)));
 document.querySelectorAll('[data-admin-only]').forEach(item=>item.classList.toggle('hidden',!adminToken));
 const hasMcpAccess=publicAppAccess||Boolean(adminToken);
 $('mcpSendButton').disabled=!hasMcpAccess;
 document.querySelectorAll('[data-mcp-tool]').forEach(button=>button.disabled=!hasMcpAccess);
 $('mcpAccessHelp').classList.toggle('hidden',hasMcpAccess);
 $('mcpAccessHelp').textContent=hasMcpAccess?'':'Sign in with the admin token to use the MCP assistant. Public application access enables it without a sign-in prompt.';
 const teamActionHeader=$('teams-section')?.querySelector('th:last-child');if(teamActionHeader)teamActionHeader.textContent='Manage';
 const promptRegistryNote=$('promptRegistryNote');if(promptRegistryNote)promptRegistryNote.textContent=publicAppAccess?'Create and promote prompt versions, and run evaluations across configured providers. Global emergency controls remain admin-only.':'Version prompts, promote them instantly, and compare versions across configured providers.';
 const promptVersionsTitle=$('promptVersionsTitle');if(promptVersionsTitle)promptVersionsTitle.textContent='Versions & promotion';
 $('providerHealthNote').textContent='Read-only health checks make a bounded authenticated request to each configured provider’s models endpoint and confirm API reachability and credentials. The model selector lists IDs configured by the deployment; a health check does not guarantee generation access for each model. Provider API keys remain private in the deployment secret manager.';
}
function renderProviders(data){
 configuredProviders=Array.isArray(data.providers)?data.providers:[];
 if(!$('evalModels').value.trim()||$('evalModels').value.trim()==='groq,openai')$('evalModels').value=configuredProviders.slice(0,2).join(',');
 evalProviderChoicesLoaded=true;renderEvalProviderOptions();
 $('providers').innerHTML=configuredProviders.length?configuredProviders.map(name=>`<article class="provider-intel-card"><div class="provider-intel-heading"><strong>${escapeHtml(name)}</strong><span class="provider-state" data-provider-state="${escapeHtml(name)}">Not checked</span></div><p class="subline" data-provider-health="${escapeHtml(name)}">Run a health check to inspect availability.</p><div class="provider-intel-stats" data-provider-stats="${escapeHtml(name)}"><span>${escapeHtml(selectedTimeRange.label)} requests <strong>—</strong></span><span>Fallbacks <strong>—</strong></span><span>Errors <strong>—</strong></span><span>Avg latency <strong>—</strong></span></div></article>`).join(''):'<p class="empty-state">No provider secrets are configured.</p>';
 ['createAbProvider','editAbProvider'].forEach(id=>{
  const select=$(id),selected=select.value;
  select.innerHTML='<option value="">Disabled</option>'+configuredProviders.map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  select.value=selected
 });
 syncAbTrafficControl('createAbProvider','createAbPercent','createAbPercentHelp');
 syncAbTrafficControl('editAbProvider','editAbPercent','editAbPercentHelp');
 restoreProviderHealth()
}
function syncAbTrafficControl(providerId,percentId,hintId){
 const enabled=Boolean($(providerId).value);
 $(percentId).disabled=!enabled;
 $(hintId).textContent=enabled?'Percentage of requests routed to this candidate.':'Choose an A/B candidate to set traffic allocation.'
}
function renderModels(data){
 evaluationModelCatalog=Array.isArray(data.models)?data.models:[];renderEvalProviderOptions();
 const select=$('agentModel'),selected=select.value||'auto';
 const models=Array.isArray(data.models)?data.models:[];
 select.innerHTML='<option value="auto">Auto · team routing policy</option>'+models.map(model=>`<option value="${escapeHtml(model.id)}">${escapeHtml(model.id)} · ${escapeHtml(model.provider)}${model.default?' · default':''}</option>`).join('');
 select.value=models.some(model=>model.id===selected)?selected:'auto';
 const catalogStatus=$('modelCatalogStatus');
 if(catalogStatus){
  const checked=data.catalog_checked_at?new Date(data.catalog_checked_at).toLocaleString():'not checked yet';
  const lastGood=data.catalog_last_success_at?new Date(data.catalog_last_success_at).toLocaleString():null;
  const state=data.catalog_status||'never';
  const detail=state==='failed'?(lastGood?`Live refresh failed. Showing last successful catalogue from ${lastGood}.`:'Live model discovery is unavailable; showing configured model IDs.'):
   state==='partial'?`Some providers could not be checked. Last check: ${checked}. Previously discovered models are retained.`:
   `Up to 40 account-visible model IDs. Last checked: ${checked}.`;
  catalogStatus.textContent=detail;
  catalogStatus.dataset.state=state;
 }
 configuredProviders.forEach(name=>{
  const state=document.querySelector(`[data-provider-state="${CSS.escape(name)}"]`),card=state?.closest('.provider-intel-card');
  if(!card)return;
  let list=card.querySelector('.provider-model-list');
  if(!list){list=document.createElement('div');list.className='provider-model-list';card.append(list)}
  const available=models.filter(item=>item.provider===name),visible=available.slice(0,4);
  list.innerHTML=visible.length?'<span>Available models</span><div>'+visible.map(item=>'<code title="'+escapeHtml(item.id)+'">'+escapeHtml(item.id)+'</code>').join('')+(available.length>visible.length?'<small>+'+(available.length-visible.length)+' more in model selector</small>':'')+'</div>':'<span>No model IDs returned by the provider catalogue.</span>';
 })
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
   clearAgentKeys();
   setMessage('systemControlStatus',`${Number(result.disabled_count)} API keys disabled and new key issuance paused.`,'ok')
  }else if(action==='enable_issuance'){
   setMessage('systemControlStatus','New key issuance enabled. Previously disabled keys remain inactive.','ok')
  }else{
   setMessage('systemControlStatus',action==='pause'?'Gateway paused.':'Gateway resumed.','ok')
  }
  await refresh()
 }catch(error){setMessage('systemControlStatus',error.message,'error')}
}
function restoreProviderHealth(){
 try{
  const saved=JSON.parse(localStorage.getItem('tomato-provider-health')||'null');
  if(!saved||!Array.isArray(saved.providers)||Date.now()-Number(saved.checked_at)>86400000||Date.parse(saved.window_start)!==selectedTimeRange.start.getTime()||Date.parse(saved.window_end)!==selectedTimeRange.end.getTime())return;
  saved.providers.forEach(provider=>{
   const status=document.querySelector(`[data-provider-health="${CSS.escape(provider.provider)}"]`);
   const state=document.querySelector(`[data-provider-state="${CSS.escape(provider.provider)}"]`);
   const stats=document.querySelector(`[data-provider-stats="${CSS.escape(provider.provider)}"]`);
   if(status){status.textContent=`${provider.detail} · ${provider.latency_ms} ms probe · circuit ${provider.circuit} · last checked ${new Date(saved.checked_at).toLocaleString()}`;status.className=`subline provider-health ${provider.status}`}
   if(state){state.textContent=provider.status;state.className=`provider-state ${provider.status}`}
   if(stats){const a=provider.activity||{};stats.innerHTML=`<span>${escapeHtml(selectedTimeRange.label)} requests <strong>${Number(a.requests||0).toLocaleString()}</strong></span><span>Fallbacks <strong>${Number(a.fallbacks||0).toLocaleString()}</strong></span><span>Errors <strong>${(Number(a.error_rate||0)*100).toFixed(1)}%</strong></span><span>Avg latency <strong>${a.avg_latency_ms==null?'—':formatLatency(a.avg_latency_ms)}</strong></span>`}
  });
  $('overviewProviderHealth').innerHTML=saved.providers.map(p=>{const a=p.activity||{};return `<div class="provider-overview-row"><span><strong>${escapeHtml(p.provider)}</strong><small>${escapeHtml(selectedTimeRange.label)} · ${Number(a.requests||0).toLocaleString()} requests · ${Number(a.fallbacks||0).toLocaleString()} fallbacks · ${a.avg_latency_ms==null?'—':formatLatency(a.avg_latency_ms)} avg</small></span><span class="provider-state ${p.status}">${escapeHtml(p.status)}</span></div>`}).join('')
 }catch(error){}
}
async function checkProviderHealth(){
 if(!configuredProviders.length)await loadProviderCatalog();
 if(!configuredProviders.length){showToast('No configured providers are available to check.','error');return}
 const button=$('checkProviderHealth');button.disabled=true;button.textContent='Checking…';providerHealthChecked=true;
 configuredProviders.forEach(name=>{
  const status=document.querySelector(`[data-provider-health="${CSS.escape(name)}"]`);
  if(status){status.textContent='Checking provider API…';status.className='subline provider-health checking'}
 });
 try{
  const result=await responseData(await api(timeRangeUrl('/api/providers/health')));
  try{localStorage.setItem('tomato-provider-health',JSON.stringify({...result,checked_at:Date.now()}))}catch(error){}
  result.providers.forEach(provider=>{
   const status=document.querySelector(`[data-provider-health="${CSS.escape(provider.provider)}"]`);
   const state=document.querySelector(`[data-provider-state="${CSS.escape(provider.provider)}"]`);
   const stats=document.querySelector(`[data-provider-stats="${CSS.escape(provider.provider)}"]`);
   if(status){status.textContent=`${provider.detail} · ${provider.latency_ms} ms probe · circuit ${provider.circuit}`;status.className=`subline provider-health ${provider.status}`}
   if(state){state.textContent=provider.status;state.className=`provider-state ${provider.status}`}
   if(stats){
    const activity=provider.activity||{};
    stats.innerHTML=`<span>${escapeHtml(selectedTimeRange.label)} requests <strong>${Number(activity.requests||0).toLocaleString()}</strong></span><span>Fallbacks <strong>${Number(activity.fallbacks||0).toLocaleString()}</strong></span><span>Errors <strong>${(Number(activity.error_rate||0)*100).toFixed(1)}%</strong></span><span>Avg latency <strong>${activity.avg_latency_ms==null?'—':formatLatency(activity.avg_latency_ms)}</strong></span>`
   }
  });
  $('overviewProviderHealth').innerHTML=result.providers.length?result.providers.map(provider=>{const activity=provider.activity||{};return `<div class="provider-overview-row"><span><strong>${escapeHtml(provider.provider)}</strong><small>${escapeHtml(selectedTimeRange.label)} · ${Number(activity.requests||0).toLocaleString()} requests · ${Number(activity.fallbacks||0).toLocaleString()} fallbacks · ${activity.avg_latency_ms==null?'—':formatLatency(activity.avg_latency_ms)} avg</small></span><span class="provider-state ${provider.status}">${escapeHtml(provider.status)}</span></div>`}).join(''):'<p class="empty-state">No configured providers.</p>';
  showToast('Provider health and selected-range activity refreshed.','ok')
 }catch(error){
  configuredProviders.forEach(name=>{
   const status=document.querySelector(`[data-provider-health="${CSS.escape(name)}"]`);
   if(status){status.textContent=`Health check failed: ${error.message}`;status.className='subline provider-health unhealthy'}
  });
  showToast(`Provider health check failed: ${error.message}`,'error')
 }finally{button.disabled=false;button.textContent='Check health'}
}
function renderTeams(teams){
 teamsData=teams;
 const query=$('teamSearch').value.trim().toLowerCase();
 const filtered=teams.filter(team=>`${team.name} ${team.routing}`.toLowerCase().includes(query));
 filtered.sort((left,right)=>{
  const a=left[teamSort.field],b=right[teamSort.field];
  const comparison=typeof a==='number'&&typeof b==='number'?a-b:String(a??'').localeCompare(String(b??''));
  return comparison*(teamSort.direction==='asc'?1:-1)
 });
 const pageSize=10,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
 teamPage=Math.min(teamPage,pageCount);
 const pageRows=filtered.slice((teamPage-1)*pageSize,teamPage*pageSize);
 if(!filtered.length){$('teams').innerHTML=`<tr><td colspan="4" class="muted">${teams.length?'No teams match this search.':'No teams yet. Create one to provision a key.'}</td></tr>`;$('teamPagination').replaceChildren();return}
 $('teams').innerHTML=pageRows.map(team=>{
  const id=Number(team.id),tokenLimit=Number(team.budget_tokens)>0?Number(team.budget_tokens).toLocaleString():'Unlimited';
  const spendPercent=Math.max(0,Math.min(100,Math.round(Number(team.used_inr)/Number(team.budget_inr)*100)));
  const tokenPercent=Number(team.budget_tokens)>0?Math.max(0,Math.min(100,Math.round(Number(team.used_tokens)/Number(team.budget_tokens)*100))):0;
  const spendState=spendPercent>=95?'danger':spendPercent>=80?'warning':'';
  const tokenState=tokenPercent>=95?'danger':tokenPercent>=80?'warning':'';
  const action=`<button class="secondary" onclick="openTeamManager(${id})">Manage</button>`;
  const ab=team.ab_provider&&Number(team.ab_percent)>0?`<span class="subline">A/B ${escapeHtml(team.ab_provider)} · ${Number(team.ab_percent)}%</span>`:'';
  return `<tr><td><span class="team-name">${escapeHtml(team.name)}</span><span class="subline">Team #${id} · ${Number(team.rpm)} req/min</span></td><td>${escapeHtml(team.routing)}${ab}</td><td><div class="usage-stack"><span>${formatInr(team.used_inr)} / ₹${Number(team.budget_inr).toFixed(2)}</span><div class="budget-track ${spendState}" role="progressbar" aria-label="INR budget usage" aria-valuenow="${spendPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${spendPercent}%"></i></div><span class="subline">${Number(team.used_tokens).toLocaleString()} / ${tokenLimit} tokens</span>${Number(team.budget_tokens)>0?`<div class="budget-track ${tokenState}" role="progressbar" aria-label="Token budget usage" aria-valuenow="${tokenPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${tokenPercent}%"></i></div>`:''}</div></td><td>${action}</td></tr>`
 }).join('')
 renderPagination('teamPagination',filtered.length,teamPage,pageSize,value=>{teamPage=value;renderTeams(teamsData)},false)
}
function renderPagination(containerId,total,page,pageSize,onPageChange,unknownTotal=false){
 const container=$(containerId);
 const pageCount=Math.max(1,Math.ceil(total/pageSize));
 const start=total?(page-1)*pageSize+1:0,end=Math.min(page*pageSize,total);
 container.innerHTML=`<span>${start}–${end} of ${unknownTotal&&total>=500?'500+':total}</span><div><button class="secondary" type="button" data-page-step="-1" ${page<=1?'disabled':''}>Previous</button><span>Page ${page} of ${unknownTotal&&total>=500?'…':pageCount}</span><button class="secondary" type="button" data-page-step="1" ${page>=pageCount&&!(unknownTotal&&total>=500)?'disabled':''}>Next</button></div>`;
 container.querySelectorAll('[data-page-step]').forEach(button=>button.addEventListener('click',()=>{
  const next=page+Number(button.dataset.pageStep);
  if(next>0&&(!unknownTotal||total<500?next<=pageCount:next<=pageCount))onPageChange(next)
 }))
}
function renderAbMetrics(data){
 const arms=data.arms||{},names=Object.keys(arms);
 $('abMetrics').innerHTML=names.length?`<div class="table-wrap"><table><thead><tr><th>Arm</th><th>Requests</th><th>Error rate</th><th>Spend</th><th>p50 / p95</th></tr></thead><tbody>${names.map(name=>{const arm=arms[name];return `<tr><td>${escapeHtml(name)}</td><td>${Number(arm.requests)}</td><td>${(Number(arm.error_rate)*100).toFixed(1)}%</td><td>${formatInr(arm.spend_inr)}</td><td>${arm.p50_ms??'—'} / ${arm.p95_ms??'—'} ms</td></tr>`}).join('')}</tbody></table></div>`:`No A/B-routed requests in ${escapeHtml(selectedTimeRange.label.toLowerCase())}.`
}
function renderShadowReport(data){
 const comparisonRows=Array.isArray(data?.recent_comparisons)?data.recent_comparisons:(Array.isArray(data?.comparisons)?data.comparisons:[]);
 const latest=comparisonRows.slice(0,5);
 const state=data.enabled?`Enabled · ${escapeHtml(data.candidate_model||data.candidate_provider)} · ${(Number(data.sample_rate)*100).toFixed(1)}% sample`:'Disabled; configure TOMATO_SHADOW_PROVIDER and TOMATO_SHADOW_SAMPLE_RATE to enable.';
 const summary=`<p>${state}</p><p>${Number(data.comparisons)} comparisons · mean similarity ${data.mean_similarity===null?'—':Number(data.mean_similarity).toFixed(4)} · shadow spend ${formatInr(data.shadow_spend_inr)} (${escapeHtml(selectedTimeRange.label.toLowerCase())})</p>`;
 const tableRows=latest.length?`<div class="table-wrap"><table><thead><tr><th>Time</th><th>Primary → candidate model</th><th>Similarity</th><th>Latency</th><th>Cost</th><th>Status</th></tr></thead><tbody>${latest.map(item=>`<tr><td>${escapeHtml(new Date(item.created_at).toLocaleString())}</td><td>${escapeHtml(item.primary_provider)} → ${escapeHtml(item.shadow_model||item.shadow_provider)}</td><td>${item.similarity===null?'—':Number(item.similarity).toFixed(4)}</td><td>${Number(item.latency_ms).toFixed(0)} ms</td><td>${formatTraceCost(item.shadow_provider,item.cost_inr)}</td><td>${escapeHtml(item.error||'Compared')}</td></tr>`).join('')}</tbody></table></div>`:data.enabled?'<div class="empty-state">Waiting for eligible traffic. Shadow comparisons run only for sampled, non-streaming requests without tools or structured output, and the candidate must differ from the primary provider. Results appear after a real comparison completes; no synthetic rows are added.</div>':'<div class="empty-state">Shadow comparison is off. Configure a candidate provider and sample rate to collect real comparisons.</div>';
 $('shadowReport').innerHTML=summary+tableRows
}
async function refreshShadowReport(showFeedback=true){
 const panel=$('shadowReport');
 if(!panel)return;
 panel.innerHTML='<div class="shadow-loading" role="status"><span class="material-progress" aria-hidden="true"></span><span>Loading shadow comparisons…</span></div>';
 try{
  const response=await api(timeRangeUrl('/api/shadow/metrics'));
  const data=await responseData(response);
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Shadow report returned an unexpected response.');
  renderShadowReport(data);
  if(showFeedback)showToast('Shadow report refreshed.','ok');
 }catch(error){
  panel.innerHTML='<div class="empty-state shadow-error" role="alert"><strong>Shadow report unavailable</strong><p>'+escapeHtml(error.message||'Unable to load comparison data.')+'</p><button class="secondary" type="button" onclick="refreshShadowReport()">Try again</button></div>';
  if(showFeedback)showToast('Could not refresh shadow comparisons.','error');
 }
}
function renderLineInsight(containerId,series,key,color,unit){
 const container=$(containerId);
 if(!series.length){container.innerHTML='<p class="empty-state">No data in this time range.</p>';return}
 const width=640,height=190,left=38,right=12,top=14,bottom=28;
 const values=series.map(point=>Number(point[key])||0),max=Math.max(...values,1);
 if(values.every(value=>value===0)){container.innerHTML='<p class="empty-state">No recorded data in this time range.</p>';return}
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
  return `<div class="team-spend-row"><span class="team-spend-name">${escapeHtml(team.team_name)}</span><div class="team-spend-track" role="progressbar" aria-label="${escapeHtml(team.team_name)} spend" aria-valuenow="${value.toFixed(4)}" aria-valuemin="0" aria-valuemax="${max.toFixed(4)}"><i style="width:${width}%"></i></div><strong>${formatInr(value)}</strong></div>`
 }).join(''):'<p class="empty-state">No team spend recorded in this time range.</p>'
}
function appendMcpMessage(role,text,pending=false){
 const message=document.createElement('article');message.className=`mcp-message ${role}${pending?' pending':''}`;
 const speaker=document.createElement('span');speaker.textContent=role==='user'?'You':'Platform assistant';
 const body=document.createElement('p');body.textContent=text;
 message.append(speaker,body);$('mcpConversation').append(message);
 $('mcpConversation').scrollTop=$('mcpConversation').scrollHeight;
 return message
}
function mcpNumber(value,digits=0){
 const number=Number(value)||0;
 return number.toLocaleString(undefined,{maximumFractionDigits:digits,minimumFractionDigits:digits})
}
function mcpRangeLabel(data){
 const range=data.window||{};
 if(!range.start_time||!range.end_time)return selectedTimeRange.label;
 const start=new Date(range.start_time),end=new Date(range.end_time);
 if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime()))return selectedTimeRange.label;
 return `${start.toLocaleString()} – ${end.toLocaleString()}`
}
function renderMcpTable(headers,rows){
 if(!rows.length)return '<p class="empty-state">No matching records in this time range.</p>';
 return `<div class="mcp-result-table"><table><thead><tr>${headers.map(header=>`<th scope="col">${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(value=>`<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
function renderMcpResult(name,data){
 const rangeLabel=mcpRangeLabel(data);
 $('mcpRangeLabel').textContent=rangeLabel;
 let answer='';
 if(name==='tomato_top_spending_team'){
  const team=data.team;
  const spend=`₹${mcpNumber(data.spend_inr,8)}`;
  answer=team?`${team.name} had the highest recorded provider spend in this period: ${spend}.`:`No team spend was recorded in this period.`;
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(answer)}</p><div class="mcp-highlight"><div><strong>${team?escapeHtml(team.name):'No team spend recorded'}</strong>${team?`<span>Team #${Number(team.id)}</span>`:'<span>There are no matching spend records in this range.</span>'}</div><strong class="mcp-spend-value">${escapeHtml(spend)}</strong></div>`
 }else if(name==='tomato_cache_activity'){
  const hits=Number(data.cache_hits)||0,misses=Number(data.cache_misses)||0,rate=(Number(data.hit_rate)||0)*100;
  answer=`The semantic cache handled ${mcpNumber(data.requests)} traced requests: ${mcpNumber(hits)} cache ${hits===1?'hit':'hits'} and ${mcpNumber(misses)} ${misses===1?'miss':'misses'}, for a ${mcpNumber(rate,1)}% hit rate.`;
  const cards=[['Requests',mcpNumber(data.requests)],['Cache hits',mcpNumber(hits)],['Cache misses',mcpNumber(misses)],['Hit rate',`${mcpNumber(rate,1)}%`]];
  const boundedRate=Math.max(0,Math.min(100,rate));
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(answer)}</p><div class="mcp-summary-grid">${cards.map(([label,value])=>`<div class="mcp-summary-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div><div class="mcp-rate-meter" role="progressbar" aria-label="Semantic cache hit rate" aria-valuenow="${boundedRate.toFixed(1)}" aria-valuemin="0" aria-valuemax="100"><span>Cache hit rate</span><i style="width:${boundedRate}%"></i></div>`
 }else if(name==='tomato_provider_usage'){
  const providers=Array.isArray(data.providers)?data.providers:[];
  const rejected=providers.filter(item=>item.stage==='Before provider selection').reduce((sum,item)=>sum+Number(item.requests||0),0);
  const routed=providers.filter(item=>item.stage==='provider_request');
  answer=(routed.length?`${mcpNumber(routed.length)} provider/model route groups recorded activity.`:'No provider calls were recorded.')+(rejected?` ${mcpNumber(rejected)} requests were rejected before provider selection.`:'');
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(answer)}</p>${renderMcpTable(['Provider','Stage','Model / requested route','Requests','Errors','Tokens','Spend','Avg. latency'],providers.map(item=>[item.provider,item.stage==='Before provider selection'?'Rejected before provider selection':'Provider request',item.model||item.requested_route||'—',mcpNumber(item.requests),mcpNumber(item.errors),mcpNumber(item.tokens),`₹${mcpNumber(item.spend_inr,8)}`,`${mcpNumber(item.avg_latency_ms,1)} ms`]))}`
 }else if(name==='tomato_error_summary'){
  const providers=Array.isArray(data.providers)?data.providers:[];
  const errors=Number(data.errors)||0,requests=Number(data.requests)||0,rate=(Number(data.error_rate)||0)*100;
  answer=errors?`${mcpNumber(errors)} of ${mcpNumber(requests)} requests failed (${mcpNumber(rate,1)}%). The table shows the provider error counts.`:`No request errors were recorded across ${mcpNumber(requests)} requests in this period.`;
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(answer)}</p><div class="mcp-summary-grid"><div class="mcp-summary-card"><span>Requests</span><strong>${mcpNumber(requests)}</strong></div><div class="mcp-summary-card"><span>Errors</span><strong>${mcpNumber(errors)}</strong></div><div class="mcp-summary-card"><span>Error rate</span><strong>${mcpNumber(rate,1)}%</strong></div></div>${renderMcpTable(['Provider','Errors'],providers.map(item=>[item.provider,mcpNumber(item.errors)]))}`
 }else{
  const requests=Number(data.requests)||0,errors=Number(data.errors)||0,rate=(Number(data.error_rate)||0)*100;
  const cacheHits=Number(data.cache_hits)||0;
  answer=`The platform recorded ${mcpNumber(requests)} requests, ${mcpNumber(errors)} ${errors===1?'error':'errors'} (${mcpNumber(rate,1)}%), ${mcpNumber(cacheHits)} cache ${cacheHits===1?'hit':'hits'}, and ₹${mcpNumber(data.spend_inr,8)} in provider spend.`;
  const cards=[['Requests',mcpNumber(requests)],['Errors',`${mcpNumber(errors)} · ${mcpNumber(rate,1)}%`],['Provider spend',`₹${mcpNumber(data.spend_inr,8)}`],['Cache hits',mcpNumber(cacheHits)]];
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(answer)}</p><div class="mcp-summary-grid">${cards.map(([label,value])=>`<div class="mcp-summary-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}</div>`
 }
 $('mcpToolStatus').textContent=`${name.replace(/^tomato_/,'').replace(/_/g,' ')} · ${rangeLabel}`;
 return answer
}
const mcpToolQuestions={
 tomato_top_spending_team:'Which team spent the most?',
 tomato_platform_summary:'Summarize platform activity',
 tomato_cache_activity:'Show cache activity',
 tomato_provider_usage:'Show provider usage',
 tomato_error_summary:'Summarize request errors',
};
async function callMcpTool(name){
 lastMcpTool=name;
 const buttons=[...document.querySelectorAll('[data-mcp-tool]'),$('mcpSendButton')];
 buttons.forEach(button=>button.disabled=true);
 const pending=appendMcpMessage('assistant','Querying live platform data…',true);
 $('mcpToolStatus').textContent='Calling platform tool…';
 try{
  const request={jsonrpc:'2.0',id:Date.now(),method:'tools/call',params:{name,arguments:{start_time:selectedTimeRange.start.toISOString(),end_time:selectedTimeRange.end.toISOString()}}};
  $('mcpRawRequest').textContent=JSON.stringify(request,null,2);
  const data=await responseData(await api('/mcp',{method:'POST',body:JSON.stringify(request)}));
  $('mcpRawResponse').textContent=JSON.stringify(data,null,2);
  if(data.error)throw new Error(data.error.message||'MCP request failed.');
  if(data.result?.isError)throw new Error(data.result.content?.map(item=>item.text).join(' ')||'The platform tool returned an error.');
  const text=data.result?.content?.find(item=>item.type==='text')?.text;
  if(!text)throw new Error('The MCP tool returned no result.');
  const answer=renderMcpResult(name,JSON.parse(text));
  pending.remove();appendMcpMessage('assistant',answer);
 }catch(error){
  pending.remove();$('mcpToolStatus').textContent='Query failed';
  $('mcpResult').innerHTML=`<p class="mcp-error">I couldn’t retrieve that data: ${escapeHtml(error.message)}</p>`;
  $('mcpRawResponse').textContent=JSON.stringify({error:error.message},null,2);
  appendMcpMessage('assistant',`I couldn’t retrieve that data: ${error.message}`);
  showToast(`MCP query failed: ${error.message}`,'error')
 }finally{
  const enabled=publicAppAccess||Boolean(adminToken);
  buttons.forEach(button=>button.disabled=!enabled)
 }
}
function parseMcpQuestion(question){
 const normalized=question.toLowerCase();
 const now=new Date();
 let start=new Date(selectedTimeRange.start),end=new Date(selectedTimeRange.end),label=selectedTimeRange.label;
 const relativeMatch=normalized.match(/\b(?:last|past)\s+(?:(\d+(?:\.\d+)?)\s*)?(seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h|days?|d|weeks?|w)\b/);
 if(normalized.includes('yesterday')){
  end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  start=new Date(end.getTime()-24*60*60*1000);label='Yesterday (UTC)'
 }else if(normalized.includes('today')){
  start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  end=now;label='Today (UTC)'
 }else if(relativeMatch){
  const amount=Number(relativeMatch[1]||1);
  const unit=relativeMatch[2];
  const unitMs=/^(?:s|sec|second)/.test(unit)?1000:/^(?:m|min|minute)/.test(unit)?60*1000:/^(?:h|hr|hour)/.test(unit)?60*60*1000:/^(?:d|day)/.test(unit)?24*60*60*1000:7*24*60*60*1000;
  const maxRangeMs=3650*24*60*60*1000;
  const durationMs=Math.min(amount*unitMs,maxRangeMs);
  if(Number.isFinite(amount)&&amount>0&&Number.isFinite(durationMs)){
   const boundedAmount=durationMs/unitMs;
   const unitLabel=unitMs===1000?'second':unitMs===60*1000?'minute':unitMs===60*60*1000?'hour':unitMs===24*60*60*1000?'day':'week';
   end=now;start=new Date(now.getTime()-durationMs);label=`Last ${Number(boundedAmount.toFixed(2))} ${unitLabel}${boundedAmount===1?'':'s'}`
  }
 }else if(normalized.includes('this month')){
  start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));end=now;label='This month (UTC)'
 }
 let tool=null;
 if(/\b(cache|cached|semantic cache|hit rate)\b/.test(normalized))tool='tomato_cache_activity';
 else if(/\b(error|errors|failure|failures|failed|429|outage)\b/.test(normalized))tool='tomato_error_summary';
 else if(/\b(provider|providers|model|models|token|tokens|latency)\b/.test(normalized))tool='tomato_provider_usage';
 else if(/\b(spend|spent|spending|cost|costs|bill|billing)\b/.test(normalized)&&/\b(top|most|highest|team|who|which)\b/.test(normalized))tool='tomato_top_spending_team';
 else if(/\b(spend|spent|spending|cost|costs|bill|billing)\b/.test(normalized))tool='tomato_platform_summary';
 else if(/\b(platform|traffic|request|requests|summary|overall|activity|usage)\b/.test(normalized))tool='tomato_platform_summary';
 if(start.getTime()!==selectedTimeRange.start.getTime()||end.getTime()!==selectedTimeRange.end.getTime()){
  setTimeRange(start,end,label,false)
 }
 return tool
}
async function submitMcpQuestion(event){
 if(event)event.preventDefault();
 const question=$('mcpQuery').value.trim();
 if(!question){$('mcpQuery').focus();return}
 $('mcpQuery').value='';
 appendMcpMessage('user',question);
 const tool=parseMcpQuestion(question);
 if(!tool){
  const hint='I can answer questions about team spend, semantic-cache activity, provider usage, request errors, and overall platform activity. Try “cache hit rate last 7 days” or choose a tool below.';
  $('mcpToolStatus').textContent='No matching platform tool';
  $('mcpResult').innerHTML=`<p class="mcp-answer-copy">${escapeHtml(hint)}</p>`;
  appendMcpMessage('assistant',hint);return
 }
 await callMcpTool(tool)
}
function parseRouteAttempts(summary){
 return String(summary||'').split(/\s*;\s*/).map(part=>{
  const match=part.match(/^([^:;]+):\s*(.+)$/);
  if(!match)return null;
  const reason=match[2];
  let summary=reason;
  let description='The provider did not complete this request.';
  if(/circuit open/i.test(reason)){summary='Circuit breaker open';description='The provider was skipped while its circuit breaker is open after repeated failures.'}
  else if(/HTTP 429/i.test(reason)){summary='Rate limited · HTTP 429';description='The provider rejected the request because its rate limit was reached.'}
  else if(/HTTP 5\d\d/i.test(reason)){summary=`Provider error · ${reason}`;description='The provider returned a server error; the gateway continued through its configured route.'}
  else if(/HTTP \d+/i.test(reason)){summary=`Provider rejected · ${reason}`;description='The provider rejected the request and no successful response was received.'}
  else if(/timeout/i.test(reason)){summary='Provider timed out';description='The provider did not respond before the gateway timeout.'}
  else if(/networkerror|remoteprotocolerror/i.test(reason)){summary='Connection failed';description='The gateway could not complete its connection to this provider.'}
  else if(/chaos injection/i.test(reason)){summary='Request-scoped failure injection';description='The provider was intentionally failed by the request chaos-test header.'}
  else if(/unavailable/i.test(reason)){summary='Provider unavailable';description='The provider could not accept this request.'}
  return{provider:match[1].trim(),reason,summary,description}
 }).filter(Boolean)
}
function traceOutcome(trace){
 if(!trace.error){
  const skipped=trace.fallback?parseRouteAttempts(trace.route_log):[];
  return{
   label:trace.cache_hit?'Cached':trace.fallback?'Fallback OK':'Success',
   description:trace.cache_hit?'A team-scoped cached response was returned.':trace.fallback?(skipped.length?`Earlier providers were skipped; ${trace.provider||'a fallback provider'} completed the request.`:'The selected provider failed; a fallback provider completed the request.'):'The request completed successfully.',
   attempts:skipped
  };
 }
 const error=String(trace.error);
 const parts=error.split(/\s*;\s*/);
 const attempts=parts.map(part=>{
  const match=part.match(/^([^:;]+):\s*(.+)$/);
  if(!match)return null;
  const reason=match[2];
  let summary=reason;
  let description='The provider did not complete this request.';
  if(/circuit open/i.test(reason)){summary='Circuit breaker open';description='The provider was skipped while its circuit breaker is open after repeated failures.'}
  else if(/HTTP 429/i.test(reason)){summary='Rate limited · HTTP 429';description='The provider rejected the request because its rate limit was reached.'}
  else if(/HTTP 5\d\d/i.test(reason)){summary=`Provider error · ${reason}`;description='The provider returned a server error; the gateway continued through its configured route.'}
  else if(/HTTP \d+/i.test(reason)){summary=`Provider rejected · ${reason}`;description='The provider rejected the request and no successful response was received.'}
  else if(/timeout/i.test(reason)){summary='Provider timed out';description='The provider did not respond before the gateway timeout.'}
  else if(/networkerror|remoteprotocolerror/i.test(reason)){summary='Connection failed';description='The gateway could not complete its connection to this provider.'}
  else if(/chaos injection/i.test(reason)){summary='Request-scoped failure injection';description='The provider was intentionally failed by the request chaos-test header.'}
  else if(/unavailable/i.test(reason)){summary='Provider unavailable';description='The provider could not accept this request.'}
  return{provider:match[1].trim(),reason,summary,description}
 });
 if(attempts.length&&attempts.every(Boolean))return{
  label:'Providers failed',
  description:'Every provider attempted for this request failed or was unavailable. The attempt breakdown below shows why each route was skipped or rejected.',
  attempts
 };
 const known={
  blocked_topic:['Policy blocked','The team’s blocked-topic policy rejected this request before provider routing.'],
  rate_limit_exceeded:['Request rate limited','The API key exceeded its per-minute request limit. No provider request was made.'],
  budget_exceeded:['Budget exceeded','The team’s token or INR budget could not reserve capacity for this request. No provider request was made.'],
  token_budget_exceeded:['Token budget exceeded','The team’s token budget was exhausted before provider routing.'],
  provider_unavailable:['No provider available','No configured provider was available to handle this request.'],
  schema_validation_failed:['Schema validation failed','The model response did not satisfy the requested JSON Schema after the single repair attempt.'],
  stream_interrupted:['Stream interrupted','The provider stream ended before the gateway could complete the response.'],
  invalid_provider_response:['Invalid provider response','The provider response could not be parsed as a valid chat completion.']
 };
 const [label,description]=known[error]||[error.replace(/_/g,' ').replace(/^\w/,value=>value.toUpperCase()),`The request failed with diagnostic code “${error}”.`];
 return{label,description,attempts:[]}
}
function renderTraces(traces){
 allTraces=traces;
 const query=$('traceSearch').value.trim().toLowerCase();
 const filtered=traces.filter(trace=>`${trace.id} ${trace.team_id} ${trace.route||''} ${trace.provider||''} ${trace.error||''}`.toLowerCase().includes(query));
 filtered.sort((left,right)=>{
  const a=left[traceSort.field],b=right[traceSort.field];
  const comparison=typeof a==='number'&&typeof b==='number'?a-b:String(a??'').localeCompare(String(b??''));
  return comparison*(traceSort.direction==='asc'?1:-1)
 });
 const pageCount=Math.max(1,Math.ceil(filtered.length/tracePageSize));
 tracePage=Math.min(tracePage,pageCount);
 const pageRows=filtered.slice((tracePage-1)*tracePageSize,tracePage*tracePageSize);
 if(!filtered.length){traceRecords.clear();$('traceRows').innerHTML=`<tr><td colspan="8" class="muted">${traces.length?'No traces match these filters.':'No traces in this time range.'}</td></tr>`;$('tracePagination').replaceChildren();return}
 traceRecords=new Map(pageRows.map(trace=>[String(trace.id),trace]));
 $('traceRows').innerHTML=pageRows.map(trace=>{
  const outcome=traceOutcome(trace);
  const result=`<span class="trace-result-badge ${trace.error?'failed':'succeeded'}" title="${escapeHtml(outcome.description)}">${escapeHtml(outcome.label)}</span>`;
  const timestamp=new Date(trace.created_at);
  const time=timestamp.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  const selected=String(trace.id)===String(activeTraceId);
  const traceLabel=String(trace.id).slice(0,8);
  return `<tr class="trace-row${selected?' is-active':''}" data-trace-id="${escapeHtml(trace.id)}" tabindex="0" aria-label="Open trace ${escapeHtml(traceLabel)} for team ${Number(trace.team_id)}" aria-current="${selected?'true':'false'}"><td><span class="trace-team-number" title="Unique trace ID">${escapeHtml(traceLabel)}</span><span class="trace-time" title="Team #${Number(trace.team_id)} · ${escapeHtml(timestamp.toLocaleString())}">Team #${Number(trace.team_id)} · ${escapeHtml(time)}</span></td><td>${escapeHtml(trace.route||'—')}</td><td title="${trace.provider?'Selected provider':trace.error?'Request stopped before a provider was selected':'Provider not recorded'}">${escapeHtml(trace.provider||(trace.error?'Not selected':'Not recorded'))}</td><td title="${Number(trace.input_tokens).toLocaleString()} input / ${Number(trace.output_tokens).toLocaleString()} output">${Number(trace.input_tokens).toLocaleString()} / ${Number(trace.output_tokens).toLocaleString()}</td><td>${formatTraceCost(trace.provider,trace.cost_inr)}</td><td>${formatLatency(trace.latency_ms)}</td><td>${result}</td><td class="trace-chevron-cell"><span class="trace-chevron" aria-hidden="true">›</span></td></tr>`
 }).join('')
 document.querySelectorAll('.trace-row').forEach(row=>{
  const open=()=>openTraceDetails(traceRecords.get(row.dataset.traceId));
  row.addEventListener('click',open);
  row.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();open()}})
 })
 renderPagination('tracePagination',filtered.length,tracePage,tracePageSize,value=>{tracePage=value;renderTraces(allTraces)},traces.length>=500)
}
function openTraceDetails(trace){
 if(!trace)return;
 activeTraceId=String(trace.id);
 document.querySelectorAll('.trace-row').forEach(row=>{const selected=row.dataset.traceId===activeTraceId;row.classList.toggle('is-active',selected);row.setAttribute('aria-current',selected?'true':'false')});
 const outcome=traceOutcome(trace);
 const fields=[
  ['Trace ID',trace.id],['Time',new Date(trace.created_at).toLocaleString()],['Team',`#${Number(trace.team_id)}`],
  ['Route',trace.route||'—'],['Provider path',trace.provider||(trace.error?'Not selected before provider routing':'Not recorded')],
  ['Input tokens',Number(trace.input_tokens).toLocaleString()],['Output tokens',Number(trace.output_tokens).toLocaleString()],
  ['Cost',`${formatTraceCost(trace.provider,trace.cost_inr)}`],['Total latency',formatLatency(trace.latency_ms)],
  ['Cache',trace.cache_hit?'Hit':'Miss'],['Fallback',trace.fallback?'Yes':'No'],['A/B arm',trace.ab_arm||'—'],
  ['Result',outcome.label],
 ];
 const attempts=outcome.attempts.length
  ?`<ol class="trace-attempt-list">${outcome.attempts.map(attempt=>`<li><strong>${escapeHtml(attempt.provider)}</strong><span>${escapeHtml(attempt.summary)}</span><p>${escapeHtml(attempt.description)}</p></li>`).join('')}</ol>`
  :`<p>${escapeHtml(trace.error?(trace.provider?'Provider path: '+String(trace.provider).split(',').join(' → '):'No provider call was made for this trace.'):'Provider: '+(trace.provider||'not recorded'))}</p>`;
 const raw=trace.error?`<details class="trace-raw-error"><summary>Raw diagnostic</summary><pre>${escapeHtml(trace.error)}</pre></details>`:'';
 $('traceDrawerContent').innerHTML=`<dl class="trace-details">${fields.map(([label,value])=>`<div class="trace-detail"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl><div class="trace-attempts"><h3>${trace.error?'Failure details':'Request outcome'}</h3><p>${escapeHtml(outcome.description)}</p>${attempts}${raw}</div>`;
 $('traceDrawer').showModal()
}
async function loadOverviewMetrics(){
 try{
  const metrics=await responseData(await api(timeRangeUrl('/api/metrics')));
  $('requests').textContent=Number(metrics.requests).toLocaleString();
  $('p50').textContent=formatLatency(metrics.p50_ms);
  $('p95').textContent=formatLatency(metrics.p95_ms);
  $('spend').textContent=formatInr(metrics.spend_inr);
  $('errorRate').textContent=(Number(metrics.error_rate)*100).toFixed(2)+'%';
  $('cacheRate').textContent=(Number(metrics.cache_hit_rate)*100).toFixed(1)+'%';
  $('traceDrops').textContent=Number(metrics.trace_queue_drops).toLocaleString();
  renderInsightCharts(metrics);
  clearMetricLoading();
  setMessage('status','');
 }catch(error){
  clearMetricLoading();
  setMessage('status',error.message,'error');
 }
}
async function loadTeamsDashboard(){
 const results=await Promise.allSettled([
  api('/api/teams').then(responseData),
  api(timeRangeUrl('/api/ab/metrics')).then(responseData)
 ]);
 if(results[0].status==='fulfilled')renderTeams(results[0].value);
 else if($('teams'))$('teams').innerHTML='<tr><td colspan="4" class="muted">Team data could not be loaded. Use Refresh to try again.</td></tr>';
 if(results[1].status==='fulfilled')renderAbMetrics(results[1].value);
 else if($('abMetrics'))$('abMetrics').textContent='A/B routing metrics could not be loaded.';
 const failure=results.find(result=>result.status==='rejected');
 if(failure&&$('status')&&!$('status').textContent.trim())setMessage('status','Team workspace data is partially unavailable: '+failure.reason.message,'error');
}
async function loadProviderCatalog(){
 try{
  const [providerResponse,modelResponse]=await Promise.all([
   fetch('/api/eval/providers'),
   fetch('/api/models')
  ]);
  const [providerData,modelData]=await Promise.all([
   responseData(providerResponse),
   responseData(modelResponse)
  ]);
  renderProviders(providerData);
  renderModels(modelData);
 }catch(error){
  if($('providers'))$('providers').innerHTML='<p class="empty-state">Provider configuration could not be loaded. Use Refresh to try again.</p>';
  if($('status'))setMessage('status','Provider catalogue could not be loaded: '+error.message,'error');
 }
}
async function refresh(timeRangeChanged=false){
 const route=routeViews[location.pathname]?location.pathname:'/';
 if(route==='/'){
  const tasks=[loadOverviewMetrics()];
  if(adminToken)tasks.push((async()=>{
   try{renderSystemStatus(await responseData(await api('/api/system/status')))}
   catch(error){if($('status')&&!$('status').textContent.trim())setMessage('status','System controls could not be refreshed: '+error.message,'error')}
  })());
  await Promise.allSettled(tasks);
 }else if(route==='/teams'){
  await loadTeamsDashboard();
 }else if(route==='/providers'){
  const tasks=[refreshShadowReport(false)];
  if(!timeRangeChanged)tasks.push(loadProviderCatalog());
  await Promise.allSettled(tasks);
 }else if(route==='/traces'){
  await loadTraces();
 }else if(route==='/audit'){
  await loadAudit(0);
 }
}
function parseTopics(value){return value.split(',').map(topic=>topic.trim()).filter(Boolean)}
function openTeamProvision(){
 if(dirtyForms.has('team')){setMessage('teamStatus','Save or discard team edits before provisioning another team.','error');return}
 if(!$('teamProvisionDialog').open)$('teamProvisionDialog').showModal();$('teamName').focus()
}
function closeTeamProvision(){$('teamProvisionDialog').close()}
function showKeyReveal(key,description,agentKeyId=''){
 revealKey=key;$('revealKeyValue').value=key;$('revealKeyValue').type='password';
 $('keyRevealDescription').textContent=description;$('keySavedCheckbox').checked=false;
 revealedAgentKeyId=agentKeyId;
 $('keyRevealConnectionStatus').textContent='';
 $('connectRevealKeyButton').hidden=!agentKeyRecords.has(agentKeyId);
 $('keyDoneButton').disabled=true;$('toggleRevealButton').textContent='Show';$('copyRevealButton').textContent='Copy';
 $('keyRevealDialog').showModal()
}
function finishKeyReveal(){
 if(!$('keySavedCheckbox').checked)return;
 $('keyRevealDialog').close();$('revealKeyValue').value='';revealKey='';revealedAgentKeyId=''
}
async function copyRevealKey(){
 if(!revealKey)return;
 try{await navigator.clipboard.writeText(revealKey);$('copyRevealButton').textContent='Copied'}
 catch(error){$('revealKeyValue').type='text';$('toggleRevealButton').textContent='Hide';$('copyRevealButton').textContent='Copy unavailable'}
}
async function createTeam(nameOverride=''){
 const button=$('createTeamButton');
 if(button.disabled)return null;
 button.disabled=true;
 button.textContent='Creating…';
 try{
  setMessage('newKey','Creating team and key…');
  const abProvider=$('createAbProvider').value||null;
  const body={name:nameOverride||$('teamName').value.trim(),rpm:Number($('rpm').value),budget_inr:Number($('budget').value),budget_tokens:Number($('tokenBudget').value),routing:$('routing').value,blocked_topics:parseTopics($('blockedTopics').value),cache_threshold:Number($('cacheThreshold').value),cache_ttl:Number($('cacheTtl').value),ab_provider:abProvider,ab_percent:abProvider?Number($('createAbPercent').value):0};
  const data=await responseData(await api('/api/teams',{method:'POST',body:JSON.stringify(body)}));
  const keyRecord=registerAgentKey(data.api_key,data.team_id,`${body.name} · initial key`,data.key_id);
  setMessage('newKey',`Team #${data.team_id} created; save the key from the one-time reveal dialog.`,'ok');
  closeTeamProvision();connectAgentKey(keyRecord.id);await refresh();await openTeamManager(data.team_id);
  showKeyReveal(data.api_key,`Team #${data.team_id} API key. Copy it now; it cannot be retrieved again.`,keyRecord.id);
  setMessage('teamStatus','Team created. Key linked to the refund agent.','ok');return data
 }catch(error){openTeamProvision();setMessage('newKey',error.message,'error');return null}
 finally{button.disabled=false;button.textContent='Create team'}
}
async function connectDefaultAgentTeam(){
 const existing=[...agentKeyRecords.values()].find(record=>record.key);
 if(existing){defaultAgentKeyId=existing.id;connectAgentKey(existing.id);setMessage('agentStatus','Connected team is ready for the refund assistant.','ok');return}
 const button=$('defaultAgentKeyButton');button.disabled=true;button.textContent='Creating team…';
 try{
  const suffix=crypto.randomUUID().slice(0,8);
  const data=await responseData(await api('/api/teams',{method:'POST',body:JSON.stringify({
   name:defaultAgentTeamName+'-'+suffix,rpm:30,budget_inr:10,budget_tokens:100000,
   routing:'cheapest',blocked_topics:[],cache_threshold:0.96,cache_ttl:300,
   ab_provider:null,ab_percent:0,
  })}));
  const keyRecord=registerAgentKey(data.api_key,data.team_id,`Refund assistant · team #${data.team_id}`,data.key_id,true);
  connectAgentKey(keyRecord.id);
  setMessage('agentStatus','Your team was created and connected. The key stays in this page session.','ok');
  await refresh();
 }catch(error){setMessage('agentStatus',error.message,'error')}
 finally{button.disabled=false;button.textContent='Create & connect team'}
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
 $('editAbProvider').value=team.ab_provider||'';$('editAbPercent').value=Number(team.ab_percent||0);syncAbTrafficControl('editAbProvider','editAbPercent','editAbPercentHelp');
 let topics=[];try{topics=JSON.parse(team.blocked_topics||'[]')}catch(error){setMessage('teamStatus','Stored blocked-topic policy is invalid.','error')}
 $('editBlockedTopics').value=Array.isArray(topics)?topics.join(', '):'';
 setFormSnapshot('team');
 if(!$('teamManager').open)$('teamManager').showModal();
 updateTeamManagementControls();await loadTeamKeys(selectedTeamId)
}
async function saveTeamSettings(){
 if(!selectedTeamId)return false;
 try{
  const abProvider=$('editAbProvider').value||null;
  const body={name:$('editTeamName').value.trim(),rpm:Number($('editRpm').value),budget_inr:Number($('editBudget').value),budget_tokens:Number($('editTokenBudget').value),routing:$('editRouting').value,cache_threshold:Number($('editCacheThreshold').value),cache_ttl:Number($('editCacheTtl').value),blocked_topics:parseTopics($('editBlockedTopics').value),ab_provider:abProvider,ab_percent:abProvider?Number($('editAbPercent').value):0};
  await responseData(await teamApi(`/api/teams/${selectedTeamId}`,selectedTeamId,{method:'PATCH',body:JSON.stringify(body)}));
  setFormSnapshot('team');setMessage('teamStatus','Team limits and policy saved.','ok');await refresh();await openTeamManager(selectedTeamId);return true
 }catch(error){setMessage('teamStatus',error.message,'error');return false}
}
async function loadTeamKeys(id){
 try{
  const keys=await responseData(await api(`/api/teams/${id}/keys`));
  $('keyList').innerHTML=keys.length?keys.map(key=>`<div class="key-item"><span><strong>${escapeHtml(key.label)}</strong><span class="subline">Key #${Number(key.id)} · ${key.active?'ACTIVE':'DISABLED'} · ${Number(key.rpm)} req/min · created ${escapeHtml(new Date(key.created_at).toLocaleDateString())}</span></span><button class="secondary revoke-key" data-team-mutation type="button" data-key-id="${Number(key.id)}" data-key-label="${escapeHtml(key.label)}">Revoke</button></div>`).join(''):'<p class="muted">No keys for this team.</p>';
  document.querySelectorAll('.revoke-key').forEach(button=>button.addEventListener('click',()=>requestRevoke(Number(button.dataset.keyId),button.dataset.keyLabel||'')))
 }catch(error){$('keyList').textContent=error.message}
}
async function createTeamKey(){
 if(!selectedTeamId)return;
 try{
  const label=$('keyLabel').value.trim()||'team-key';
  const data=await responseData(await teamApi(`/api/teams/${selectedTeamId}/keys`,selectedTeamId,{method:'POST',body:JSON.stringify({label})}));
  const team=teamsData.find(item=>Number(item.id)===Number(selectedTeamId));
  const keyRecord=registerAgentKey(data.api_key,selectedTeamId,`${team?.name||`Team #${selectedTeamId}`} · ${label}`,data.id);
  showKeyReveal(data.api_key,`Key "${label}" for team #${selectedTeamId}. Copy it now; it cannot be retrieved again.`,keyRecord.id);
  setMessage('teamStatus','Key created. Connect it to the refund assistant from the reveal dialog or sandbox toolbar.','ok');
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
  await responseData(await teamApi(`/api/teams/${selectedTeamId}/keys/${pendingRevocation.id}`,selectedTeamId,{method:'DELETE'}));
  for(const [id,record] of agentKeyRecords){
   if(record.teamId===Number(selectedTeamId)&&record.keyId===Number(pendingRevocation.id)){
    agentKeyRecords.delete(id);
    if(activeAgentKeyId===id){
     agentApiKey='';activeAgentKeyId='';setAgentSendEnabled(false);
     const state=$('agentKeyState');state.classList.remove('ready');state.querySelector('span').textContent='Connected key was revoked.';
     $('agentAccessHelp').textContent='Connect another team key to continue using the refund assistant.'
    }
    if(defaultAgentKeyId===id)defaultAgentKeyId=''
   }
  }
  updateAgentKeyControls();
  $('revokeDialog').close();pendingRevocation=null;await loadTeamKeys(selectedTeamId);setMessage('teamStatus','API key revoked.','ok')
 }
 catch(error){setMessage('teamStatus',error.message,'error')}
}
async function createPrompt(){
 try{
  const name=$('promptSelector').value.trim();if(!name)throw new Error('Choose or create a prompt before saving a version.');
  const data=await responseData(await api('/api/prompts/'+encodeURIComponent(name),{method:'POST',body:JSON.stringify({template:$('template').value})}));
  evalCompleted=false;setFormSnapshot('prompt');setMessage('promptStatus',`Saved version ${data.version}.`,'ok');await loadPrompts();setPromptStep(2,true);return true
 }catch(error){setMessage('promptStatus',error.message,'error');return false}
}
function renderPromptComparison(data){
 promptVersions=data;
 const container=$('promptComparison');
 if(data.length<2){
  container.innerHTML=`<p class="table-note">${data.length?'Add another saved version to compare prompt text.':'Save at least two versions to compare prompt text.'}</p>`;
  return
 }
 const previousLeft=$('compareVersionA')?.value||'';
 const previousRight=$('compareVersionB')?.value||'';
 container.innerHTML='<div class="prompt-compare-controls"><label>Baseline<select id="compareVersionA" aria-label="Baseline prompt version"></select></label><label>Compare with<select id="compareVersionB" aria-label="Comparison prompt version"></select></label></div><div id="promptDiffContent"></div>';
 const leftSelect=$('compareVersionA'),rightSelect=$('compareVersionB');
 const sorted=[...data].sort((a,b)=>Number(a.version)-Number(b.version));
 for(const prompt of sorted){
  const version=String(Number(prompt.version));
  const suffix=Number(prompt.active)===1?' · Active':'';
  for(const select of [leftSelect,rightSelect]){
   const option=document.createElement('option');
   option.value=version;option.textContent=`Version ${version}${suffix}`;select.append(option)
  }
 }
 const active=data.find(prompt=>Number(prompt.active)===1);
 const leftDefault=String(Number((active||sorted[0]).version));
 const rightDefault=String(Number([...sorted].reverse().find(prompt=>Number(prompt.version)!==Number(leftDefault)).version));
 const available=new Set(sorted.map(prompt=>String(Number(prompt.version))));
 leftSelect.value=promptComparisonChosen&&available.has(previousLeft)?previousLeft:leftDefault;
 rightSelect.value=promptComparisonChosen&&available.has(previousRight)&&previousRight!==leftSelect.value?previousRight:rightDefault;
 const renderDiff=()=>{
  const left=data.find(prompt=>Number(prompt.version)===Number(leftSelect.value));
  const right=data.find(prompt=>Number(prompt.version)===Number(rightSelect.value));
  if(!left||!right||Number(left.version)===Number(right.version)){
   $('promptDiffContent').innerHTML='<p class="table-note">Choose two different versions to compare their prompt text.</p>';
   return
  }
  $('promptDiffContent').innerHTML=`<div class="prompt-diff"><h4>Version ${Number(left.version)} vs version ${Number(right.version)}</h4><div class="prompt-diff-grid"><article class="prompt-diff-panel"><h5>Version ${Number(left.version)}${Number(left.active)===1?' · Active':''}</h5><pre>${escapeHtml(left.template)}</pre></article><article class="prompt-diff-panel"><h5>Version ${Number(right.version)}${Number(right.active)===1?' · Active':''}</h5><pre>${escapeHtml(right.template)}</pre></article></div></div>`
 };
 leftSelect.addEventListener('change',()=>{promptComparisonChosen=true;evalCompleted=false;renderDiff();refreshPromptWorkflow()});
 rightSelect.addEventListener('change',()=>{promptComparisonChosen=true;evalCompleted=false;renderDiff();refreshPromptWorkflow()});
 renderDiff();refreshPromptWorkflow()
}
function renderEvalVersionSelectors(data,preserve=false){
 const baseline=$('evalVersionA'),comparison=$('evalVersionB');
 const previousBaseline=preserve?baseline.value:'',previousComparison=preserve?comparison.value:'';
 const sorted=[...data].sort((a,b)=>Number(a.version)-Number(b.version));
 const available=new Set(sorted.map(prompt=>String(Number(prompt.version))));
 for(const select of [baseline,comparison]){
  select.replaceChildren();
  const placeholder=document.createElement('option');
  placeholder.value='';placeholder.textContent=sorted.length?'Select a version':'No versions available';select.append(placeholder);
  for(const prompt of sorted){
   const version=String(Number(prompt.version));
   const option=document.createElement('option');
   option.value=version;option.textContent=`Version ${version}${Number(prompt.active)===1?' · Active':''}`;select.append(option)
  }
 }
 const active=data.find(prompt=>Number(prompt.active)===1);
 const baselineDefault=active?String(Number(active.version)):sorted.length?String(Number(sorted[0].version)):'';
 const distinctLatest=[...sorted].reverse().find(prompt=>Number(prompt.version)!==Number(baselineDefault));
 const comparisonDefault=distinctLatest?String(Number(distinctLatest.version)):'';
 baseline.value=preserve&&available.has(previousBaseline)?previousBaseline:baselineDefault;
 comparison.value=preserve&&available.has(previousComparison)&&previousComparison!==baseline.value?previousComparison:comparisonDefault;
 renderEvalPromptPreviews();refreshPromptWorkflow()
}
function renderEvalPromptPreviews(){
 const container=$('evalPromptPreviews');if(!container)return;
 const selected=[['Baseline',$('evalVersionA').value],['Compare with',$('evalVersionB').value]];
 container.innerHTML='<div class="eval-preview-grid">'+selected.map(([label,version])=>{const prompt=promptVersions.find(item=>String(Number(item.version))===String(version));return '<section class="eval-prompt-preview"><h4>'+escapeHtml(label)+(version?' · Version '+escapeHtml(version):'')+'</h4><pre>'+(prompt?escapeHtml(prompt.template||''):'Select a saved prompt version to preview its template.')+'</pre></section>'}).join('')+'</div>'
}
async function loadPrompts(){
 try{
  const selector=$('promptSelector'),previousName=selector.value.trim();
  const registry=await responseData(await api('/api/prompts'));
  const names=Array.isArray(registry.prompts)?registry.prompts:[];
  selector.replaceChildren();
  if(!names.length&&!previousName){
   const option=document.createElement('option');option.value='';option.textContent='No prompts yet';selector.append(option)
  }else{
   const values=[...names];
   if(previousName&&!values.includes(previousName))values.push(previousName);
   values.forEach(value=>{const option=document.createElement('option');option.value=value;option.textContent=value;selector.append(option)});
   selector.value=values.includes(previousName)?previousName:values[0]
  }
  const name=selector.value.trim();
  if(!name){promptVersions=[];loadedPromptName='';promptComparisonChosen=false;$('template').value='';setFormSnapshot('prompt');renderEvalVersionSelectors([],false);$('prompts').innerHTML='<p class="empty-state">Create a prompt to begin the registry.</p>';$('lastPromoted').textContent='No active prompt promotion recorded.';$('promptComparison').innerHTML='<p class="table-note">Save at least two versions to compare prompt text.</p>';setPromptStep(1);return}
  const preserveVersionChoices=name===loadedPromptName;
  if(!preserveVersionChoices){loadedPromptName=name;promptComparisonChosen=false;evalCompleted=false}
  const data=await responseData(await api('/api/prompts/'+encodeURIComponent(name)));
  if(!data.length){promptVersions=[];if(!dirtyForms.has('prompt')){$('template').value='';setFormSnapshot('prompt')}renderEvalVersionSelectors([],false);$('lastPromoted').textContent='No active prompt promotion recorded.';$('prompts').innerHTML='<p class="empty-state">No versions yet. Write a template and save it to create the first version.</p>';$('promptComparison').innerHTML='<p class="table-note">Save at least two versions to compare prompt text.</p>';setPromptStep(1);return}
  promptVersions=data;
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
  $('prompts').innerHTML=`<div class="prompt-version-list">${rows}</div>`;
  renderPromptComparison(data);renderEvalVersionSelectors(data,preserveVersionChoices);
  if(!preserveVersionChoices&&!dirtyForms.has('prompt')){$('template').value=data.reduce((latest,item)=>Number(item.version)>Number(latest.version)?item:latest,data[0]).template||'';setFormSnapshot('prompt')}
  const allowedStep=promptVersions.length===0?1:(promptVersions.length===1&&activePromptStep>2?2:activePromptStep);
  setPromptStep(allowedStep)
 }catch(error){promptVersions=[];renderEvalVersionSelectors([],false);$('prompts').textContent=error.message;$('promptComparison').textContent=error.message;setPromptStep(1)}
}
function startNewPrompt(event){
 event.preventDefault();
 if(dirtyForms.has('prompt')){setMessage('promptStatus','Save or discard the current prompt edits before starting another prompt.','error');return}
 const name=$('newPromptName').value.trim();
 if(!name||name.length>100){setMessage('promptStatus','Prompt names must contain 1–100 characters.','error');return}
 const existing=Array.from($('promptSelector').options).some(option=>option.value===name);
 if(existing){$('promptSelector').value=name;$('newPromptForm').classList.add('hidden');setMessage('promptStatus','That prompt already exists; it is now selected.','ok');setPromptStep(1,true);loadPrompts();return}
 const option=document.createElement('option');option.value=name;option.textContent=name;$('promptSelector').append(option);$('promptSelector').value=name;
 loadedPromptName=name;promptVersions=[];promptComparisonChosen=false;renderEvalVersionSelectors([],false);
 $('template').value='';$('prompts').innerHTML='<p class="empty-state">Write a template and save it to create the first version.</p>';
 $('lastPromoted').textContent='No active prompt promotion recorded.';$('promptComparison').innerHTML='<p class="table-note">Save at least two versions to compare prompt text.</p>';
 $('newPromptForm').classList.add('hidden');setFormSnapshot('prompt');
 setMessage('promptStatus',`New prompt “${name}” selected. Write a template and save its first version.`,'ok');setPromptStep(1,true)
}
async function promote(version){
 try{await responseData(await api(`/api/prompts/${encodeURIComponent($('promptSelector').value.trim())}/${version}/promote`,{method:'POST'}));setMessage('promptStatus',`Promoted version ${version}.`,'ok');await loadPrompts()}
 catch(error){setMessage('promptStatus',error.message,'error')}
}
function generateEvalDatasetName(){
 const now=new Date(),stamp=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('');
 const suffix=Math.floor(100000+Math.random()*900000);
 return `eval-${stamp}-${suffix}`;
}
async function saveEvalDataset(){
 try{
  const name=$('evalDatasetName').value.trim()||generateEvalDatasetName();
  $('evalDatasetName').value=name;
  const cases=collectEvalCases();
  const data=await responseData(await api('/api/eval/datasets/'+encodeURIComponent(name),{method:'PUT',body:JSON.stringify({cases})}));
  setFormSnapshot('dataset');setMessage('evalStatus',`Saved dataset "${data.name}" with ${data.cases} case(s).`,'ok');return true
 }catch(error){setMessage('evalStatus',error.message,'error');return false}
}
function addEvalCase(prompt='',expected=''){
 const row=document.createElement('div');row.className='eval-case-row';
 const promptLabel=document.createElement('label');promptLabel.textContent='Test input';
 const promptInput=document.createElement('textarea');promptInput.rows=3;promptInput.value=prompt;promptInput.placeholder='e.g. Where is order ORD-123?';promptInput.setAttribute('aria-label','Test input inserted into the {input} placeholder');promptInput.required=true;
 const expectedLabel=document.createElement('label');expectedLabel.textContent='Expected answer';
 const expectedInput=document.createElement('input');expectedInput.value=expected;expectedInput.placeholder='What should the model include?';expectedInput.setAttribute('aria-label','Expected answer');expectedInput.required=true;
 const removeButton=document.createElement('button');removeButton.type='button';removeButton.className='secondary remove-case';removeButton.textContent='Remove';removeButton.setAttribute('aria-label','Remove this test case');
 removeButton.addEventListener('click',()=>{evalCompleted=false;row.remove();updateFormDirtyState('dataset');refreshPromptWorkflow()});
 [promptInput,expectedInput].forEach(field=>field.addEventListener('input',()=>{evalCompleted=false;updateFormDirtyState('dataset');refreshPromptWorkflow()}));
 promptLabel.append(promptInput);expectedLabel.append(expectedInput);
 row.append(promptLabel,expectedLabel,removeButton);$('evalCaseRows').append(row);evalCompleted=false;refreshPromptWorkflow()
}
function readEvalCases(){
 return Array.from($('evalCaseRows').querySelectorAll('.eval-case-row')).map(row=>({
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
let activeEvalId=null;
async function runEval(){
 refreshPromptWorkflow();
 const readiness=promptEvaluationReadiness();
 if(!readiness.ready){setMessage('evalStatus',readiness.reason,'error');return}
 evalCompleted=false;refreshPromptWorkflow();
 const button=$('runEvalButton');
 if(button?.disabled)return;
 const original=button?.innerHTML;
 if(button){button.disabled=true;button.innerHTML='<span class="button-spinner" aria-hidden="true"></span> Starting comparison…';button.setAttribute('aria-busy','true')}
 try{
  const models=[...new Set($('evalModels').value.split(',').map(value=>value.trim().toLowerCase()).filter(Boolean))];
  const versions=[$('evalVersionA').value,$('evalVersionB').value].map(value=>Number(value));
  if(models.length<2)throw new Error('Enter at least two configured providers, separated by commas.');
  const unknown=models.filter(model=>!configuredProviders.includes(model));if(unknown.length)throw new Error(`Provider(s) not configured: ${unknown.join(', ')}. Choose from: ${configuredProviders.join(', ')}.`);
  if(versions.some(version=>!Number.isInteger(version)||version<1)||versions[0]===versions[1])throw new Error('Choose two different saved prompt versions.');
  if(!promptVersions.some(item=>Number(item.version)===versions[0])||!promptVersions.some(item=>Number(item.version)===versions[1]))throw new Error('The selected prompt versions are no longer available. Refresh the prompt registry and try again.');
  collectEvalCases();
  setMessage('evalStatus','Checking provider credentials and API readiness before starting…');
  const preflight=await responseData(await api('/api/eval/preflight?providers='+encodeURIComponent(models.join(',')),{signal:AbortSignal.timeout(12000)}));
  const blocked=(preflight.providers||[]).filter(item=>item.status!=='healthy');
  if(blocked.length)throw new Error(blocked.map(item=>`${item.provider} (${item.model||'configured model'}): ${item.detail||item.status}`).join(' · '));
  const requestedDataset=$('evalDatasetName').value.trim()||generateEvalDatasetName();
  $('evalDatasetName').value=requestedDataset;
  const dataset=requestedDataset;let existingDataset=false;
  if(!dirtyForms.has('dataset')){
   try{
    await responseData(await api('/api/eval/datasets/'+encodeURIComponent(requestedDataset),{signal:AbortSignal.timeout(5000)}));
    existingDataset=true;
   }catch(error){if(!/not found/i.test(error.message))throw error}
  }
  if(!existingDataset){
   if(!(await saveEvalDataset()))throw new Error('Could not save the evaluation dataset. Fix the dataset error and retry.');
  }
  const payload={name:$('promptSelector').value.trim(),models,versions,dataset};
  const data=await responseData(await api('/api/evals',{method:'POST',signal:AbortSignal.timeout(15000),body:JSON.stringify(payload)}));
  activeEvalId=data.id;
  $('cancelEvalButton').classList.remove('hidden');$('cancelEvalButton').disabled=false;$('cancelEvalButton').textContent='Cancel evaluation';
  $('evalResult').innerHTML='<div class="eval-running"><span class="button-spinner" aria-hidden="true"></span><strong>Evaluation is running</strong><p>Comparing prompt versions across providers. You can cancel this run at any time.</p></div>';
  if(button)button.innerHTML='<span class="button-spinner" aria-hidden="true"></span> Comparing…';
  setMessage('evalStatus',`Evaluation #${data.id} started. Results will appear here automatically.`);
  await pollEval(data.id,120);
 }catch(error){
  const message=error.name==='TimeoutError'?'Starting the evaluation timed out. Check the connection and retry.':error.message;
  const errorMarkup='<p class="empty-state status-error">'+escapeHtml(message)+'</p>';
  if($('evalResult').querySelector('table'))$('evalResult').insertAdjacentHTML('beforeend',errorMarkup);
  else $('evalResult').innerHTML=errorMarkup;
  setMessage('evalStatus','Evaluation stopped. See the error details below.','error');
 }finally{
  activeEvalId=null;$('cancelEvalButton').classList.add('hidden');$('cancelEvalButton').disabled=false;
  if(button){button.disabled=false;button.innerHTML=original;button.removeAttribute('aria-busy')}
 }
}
async function cancelEval(){
 if(!activeEvalId)return;
 const button=$('cancelEvalButton');button.disabled=true;button.textContent='Cancelling…';
 try{
  await responseData(await api(`/api/evals/${activeEvalId}`,{method:'DELETE',signal:AbortSignal.timeout(10000)}));
  setMessage('evalStatus','Cancellation requested. Waiting for the evaluation to stop.');
 }catch(error){button.disabled=false;button.textContent='Cancel evaluation';setMessage('evalStatus',`Could not cancel the evaluation: ${error.message}. It will still stop when the timeout is reached.`,'error')}
}
async function pollEval(id,remaining){
 let consecutiveFailures=0;
 for(let attempt=0;attempt<remaining;attempt++){
  let run;
  try{
   run=await responseData(await api(`/api/evals/${id}`,{signal:AbortSignal.timeout(8000)}));
   consecutiveFailures=0;
  }catch(error){
   consecutiveFailures++;
   if(consecutiveFailures>=5)throw new Error(`Lost contact with evaluation #${id} after 5 attempts. The run may have stopped; retry the comparison. (Last error: ${error.message})`);
   setMessage('evalStatus',`Reconnecting to the evaluation worker… (${consecutiveFailures}/5)`);
   await new Promise(resolve=>setTimeout(resolve,1500));
   continue;
  }
  if(run.status==='completed'){renderEvalResults(run.result);evalCompleted=true;refreshPromptWorkflow();setMessage('evalStatus',`Evaluation #${id} completed. Results are ready below.`,'ok');return}
  if(run.status==='failed'){
   if(Array.isArray(run.result)&&run.result.length)renderEvalResults(run.result,true);
   throw new Error(run.error||'Evaluation failed without a reported error. Check the application logs.');
  }
  if(run.status==='cancelled')throw new Error(`Evaluation #${id} was cancelled. You can change the settings and run it again.`);
  if(Array.isArray(run.result)&&run.result.length){renderEvalResults(run.result,true);setMessage('evalStatus',`Evaluation #${id} is ${run.status}. ${run.result.length} result(s) completed so far.`)}
  else setMessage('evalStatus',`Evaluation #${id} is ${run.status}. Waiting for the first result…`);
  await new Promise(resolve=>setTimeout(resolve,1500));
 }
 throw new Error(`Evaluation #${id} exceeded the 3-minute wait limit. The run may still be processing on the server; retry or check the run again shortly.`);
}

function renderEvalResults(results,partial=false){
 const groups={};
 for(const result of results){const key=`${result.version}|${result.provider}`;const group=groups[key]||(groups[key]={version:result.version,provider:result.provider,cases:0,correct:0,latency:0,cost:0});group.cases++;group.correct+=result.correct?1:0;group.latency+=Number(result.latency_ms);group.cost+=Number(result.cost_inr)}
 const values=Object.values(groups),total=values.reduce((sum,item)=>sum+item.cases,0),correct=values.reduce((sum,item)=>sum+item.correct,0);
 const rows=values.map(group=>`<tr><td><strong>Version ${Number(group.version)}</strong></td><td>${escapeHtml(group.provider)}</td><td>${(100*group.correct/group.cases).toFixed(0)}%</td><td>${(group.latency/group.cases).toFixed(0)} ms</td><td>${formatInr(group.cost)}</td><td>${group.cases}</td></tr>`).join('');
 $('evalResult').innerHTML=`<div class="eval-results-heading"><div><span class="section-kicker">${partial?'PROGRESS':'RESULTS'}</span><h4>${partial?'Partial results':'Evaluation summary'}</h4><p>${total} provider/version case result(s) ${partial?'completed so far':'completed'}</p></div></div><div class="eval-results-summary"><div><small>Overall match rate</small><strong>${total?(100*correct/total).toFixed(0)+'%':'—'}</strong></div><div><small>Completed results</small><strong>${total}</strong></div><div><small>Provider/version pairs</small><strong>${values.length}</strong></div></div><div class="table-wrap"><table><thead><tr><th>Prompt version</th><th>Provider</th><th>Match rate</th><th>Avg latency</th><th>Estimated cost</th><th>Cases</th></tr></thead><tbody>${rows||'<tr><td colspan="6">No evaluation results.</td></tr>'}</tbody></table></div>`
}
function renderRoute(path,replace=false){
 const route=Object.prototype.hasOwnProperty.call(routeViews,path)?path:'/';
 if(location.pathname!==route){
  if(replace)history.replaceState({route},'',route);
  else history.pushState({route},'',route)
 }
 document.querySelectorAll('[data-spa-view]').forEach(view=>{
  const active=view.dataset.spaView===route;
  view.classList.toggle('is-inactive',!active);
  view.setAttribute('aria-hidden',String(!active))
 });
 document.querySelectorAll('.primary-nav [data-route]').forEach(link=>{
  const active=link.dataset.route===route;
  link.classList.toggle('active',active);
  if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')
 });
 document.title=`${routeTitles[route]} · Tomato`;
 $('routeTitle').textContent=routeTitles[route];
 $('routeDescription').textContent=routeDescriptions[route];
 $('globalTimeRange').hidden=!['/','/traces','/teams','/providers','/mcp','/audit'].includes(route);
 $('appMain').scrollTop=0;closeNavigation();
 if(route==='/traces')loadTraces();
 if(route==='/prompts')loadPrompts();
 if(route==='/teams')loadTeamsDashboard();
 if(route==='/providers'){
  loadProviderCatalog().then(()=>{if(configuredProviders.length&&!providerHealthChecked)checkProviderHealth()});
  refreshShadowReport(false);
 }
 if(route==='/audit')loadAudit(0);
 if(route==='/mcp'&&lastMcpTool)callMcpTool(lastMcpTool)
}
function navigateTo(path){
 renderRoute(path);
 if(path==='/')refresh();
}
function jumpToSection(id){
 const routeById={
  'overview':'/','overview-view':'/','teams-section':'/teams',
  'prompts-section':'/prompts','traces-section':'/traces',
  'agent-section':'/sandbox','providers-section':'/providers','mcp-section':'/mcp','audit-section':'/audit',
 };
 navigateTo(routeById[id]||'/')
}
function getCommandCatalog(){
 const commands=[
  {label:'Overview',detail:'Gateway metrics and spend insights',action:()=>navigateTo('/')},
  {label:'Teams, budgets, and keys',detail:'Control-plane workspace',action:()=>navigateTo('/teams')},
  {label:'Prompts and evaluations',detail:'Version registry and eval runs',action:()=>navigateTo('/prompts')},
  {label:'Evaluation datasets',detail:$('evalDatasetName').value||'Create or edit dataset',action:()=>navigateTo('/prompts')},
  {label:'Trace explorer',detail:'Search and inspect requests',action:()=>navigateTo('/traces')},
  {label:'Refund sandbox',detail:'Conversational reference agent',action:()=>navigateTo('/sandbox')},
  {label:'Providers and routing',detail:'Configured routes and shadow report',action:()=>navigateTo('/providers')},
  {label:'MCP platform tools',detail:'Ask platform questions',action:()=>navigateTo('/mcp')},
  ...((publicAppAccess||adminToken)?[{label:'Administrative audit log',detail:'Review administrative changes',action:()=>navigateTo('/audit')},{label:'Export sanitized diagnostics',detail:'Download a safe operational report',action:exportDiagnostics}]:[]),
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
  action:()=>{navigateTo('/traces');openTraceDetails(trace)},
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
function setSidebarCollapsed(collapsed){
 document.body.classList.toggle('sidebar-collapsed',collapsed);
 try{localStorage.setItem('tomato-sidebar-collapsed-v2',collapsed?'true':'false')}catch(error){}
 document.querySelectorAll('.primary-nav a,.nav-guide-button').forEach(item=>{
  const label=item.dataset.navLabel||item.textContent.trim();item.dataset.navLabel=label;
  item.title=collapsed?label:'';item.setAttribute('aria-label',label)
 });
 $('navToggle').setAttribute('aria-label',collapsed?'Expand sidebar':'Collapse sidebar');
 $('navToggle').setAttribute('aria-expanded',String(!collapsed))
}
function toggleNavigation(){
 if(window.matchMedia('(max-width: 900px)').matches){
  const open=!$('sidebar').classList.contains('open');
  $('sidebar').classList.toggle('open',open);$('sidebarBackdrop').classList.toggle('open',open);
  $('navToggle').setAttribute('aria-expanded',String(open));$('navToggle').setAttribute('aria-label',open?'Close navigation':'Open navigation');
  $('mobileNavToggle').setAttribute('aria-expanded',String(open));$('mobileNavToggle').setAttribute('aria-label',open?'Close navigation':'Open navigation');
  return
 }
 setSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'))
}
function closeNavigation(){
 $('sidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');
 $('navToggle').setAttribute('aria-expanded','false');$('navToggle').setAttribute('aria-label','Open navigation');
 $('mobileNavToggle').setAttribute('aria-expanded','false');$('mobileNavToggle').setAttribute('aria-label','Open navigation')
}

let auditOffset=0;
const AUDIT_PAGE_SIZE=25;
async function loadAudit(offset=0){
 auditOffset=Math.max(0,offset);
 const body=$('auditRows');
 body.innerHTML='<tr><td colspan="5" class="muted">Loading activity…</td></tr>';
 try{
  const query=$('auditSearch').value.trim();
  const action=$('auditActionFilter').value;
  const params=new URLSearchParams({limit:String(AUDIT_PAGE_SIZE),offset:String(auditOffset),start_time:selectedTimeRange.start.toISOString(),end_time:selectedTimeRange.end.toISOString()});
  if(query)params.set('q',query);
  if(action)params.set('action',action);
  const data=await responseData(await api(`/api/audit?${params.toString()}`));
  $('auditSummary').textContent=`${Number(data.total).toLocaleString()} matching events`;
  body.innerHTML=data.events.length?data.events.map((event,index)=>{
   return `<tr>
    <td><time datetime="${escapeHtml(event.created_at)}">${escapeHtml(new Date(event.created_at).toLocaleString())}</time></td>
    <td><span class="audit-actor">${escapeHtml(event.actor==='public'?'Public user':'Admin')}</span></td>
    <td><strong>${escapeHtml(event.summary||event.action)}</strong><small class="audit-action-code">${escapeHtml(event.action)}</small></td>
    <td>${escapeHtml((event.resource_type||'').replaceAll('_',' '))} <span class="muted">#${escapeHtml(event.resource_id||'—')}</span></td>
    <td><button class="secondary audit-detail-button" type="button" data-audit-detail="${index}">Details</button></td>
   </tr>`;
  }).join(''):'<tr><td colspan="5" class="muted">No events match these filters.</td></tr>';
  const labels={team_id:'Team',rpm:'Rate limit',routing:'Routing',changed_fields:'Changed settings',version:'Version',dataset:'Dataset',prompt:'Prompt',providers:'Providers',versions:'Compared versions',outcome:'Outcome',enabled:'Enabled',disabled_count:'Keys disabled',start_time:'Window start',end_time:'Window end'};
  body.querySelectorAll('[data-audit-detail]').forEach(button=>button.addEventListener('click',()=>{
   const event=data.events[Number(button.dataset.auditDetail)];
   if(!event)return;
   const fields=Object.entries(event.metadata||{}).map(([key,value])=>{
    const display=Array.isArray(value)?value.join(', '):typeof value==='boolean'?(value?'Yes':'No'):value===null?'—':typeof value==='object'?JSON.stringify(value):String(value);
    return `<div class="audit-modal-field"><strong>${escapeHtml(labels[key]||key.replaceAll('_',' '))}</strong><span>${escapeHtml(display)}</span></div>`;
   }).join('');
   $('auditDetailContent').innerHTML=`
    <dl class="audit-detail-list">
     <div class="audit-modal-field"><strong>Time</strong><span>${escapeHtml(new Date(event.created_at).toLocaleString())}</span></div>
     <div class="audit-modal-field"><strong>Actor</strong><span>${escapeHtml(event.actor==='public'?'Public user':'Admin')}</span></div>
     <div class="audit-modal-field"><strong>Action</strong><span>${escapeHtml(event.action)}</span></div>
     <div class="audit-modal-field"><strong>Event</strong><span>${escapeHtml(event.summary||event.action)}</span></div>
     <div class="audit-modal-field"><strong>Resource</strong><span>${escapeHtml((event.resource_type||'').replaceAll('_',' '))} · ${escapeHtml(event.resource_id||'—')}</span></div>
     ${fields||'<div class="muted">No additional metadata for this event.</div>'}
    </dl>`;
   $('auditDetailDialog').showModal();
  }));
  const previous=auditOffset>0,next=auditOffset+AUDIT_PAGE_SIZE<Number(data.total);
  const start=Number(data.total)?auditOffset+1:0,end=Math.min(auditOffset+data.events.length,Number(data.total));
  $('auditPagination').innerHTML=`<button class="secondary" type="button" data-audit-page="prev" ${previous?'':'disabled'}>Previous</button><span class="table-note">Showing ${start}–${end} of ${Number(data.total)}</span><button class="secondary" type="button" data-audit-page="next" ${next?'':'disabled'}>Next</button>`;
  $('auditPagination').querySelectorAll('[data-audit-page]').forEach(button=>button.addEventListener('click',()=>loadAudit(auditOffset+(button.dataset.auditPage==='next'?AUDIT_PAGE_SIZE:-AUDIT_PAGE_SIZE))))
 }catch(error){
  $('auditSummary').textContent='Unable to load the audit log. Check your connection and try again.';
  body.innerHTML=`<tr><td colspan="5" class="trace-error">${escapeHtml(error.message)}</td></tr>`;
  $('auditPagination').replaceChildren()
 }
}
async function exportDiagnostics(){
 const button=$('diagnosticsExport');if(button){button.disabled=true;button.textContent='Preparing…'}
 try{
  const data=await responseData(await api(timeRangeUrl('/api/diagnostics/export')));
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`tomato-ai-diagnostics-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
  document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
  showToast('Sanitized diagnostics report exported.','ok')
 }catch(error){showToast(`Diagnostics export failed: ${error.message}`,'error')}
 finally{if(button){button.disabled=false;button.textContent='Export diagnostics'}}
}

async function loadTraces(){
 try{renderTraces(await responseData(await api(timeRangeUrl('/api/traces?limit=500'))))}
 catch(error){$('traceRows').innerHTML=`<tr><td colspan="9" class="trace-error">${escapeHtml(error.message)}</td></tr>`}
}
async function refreshOrderDataStatus(){
 const status=$('orderDataStatus'),button=$('importOrdersButton');
 if(!status)return;
 const record=agentKeyRecords.get(activeAgentKeyId);
 if(!record||!record.key){
  status.textContent='Connect a team key to view or import that team’s private order records.';
  if(button)button.disabled=true;
  return;
 }
 if(button)button.disabled=false;
 status.textContent='Checking this team’s order records…';
 try{
  const data=await responseData(await teamApi(`/api/teams/${record.teamId}/orders/status`,record.teamId));
  status.textContent=data.has_orders
   ? `${Number(data.order_count).toLocaleString()} team order records available · updated ${data.last_updated?new Date(data.last_updated).toLocaleString():'—'}`
   : 'Order database is ready, but this team has no records yet. Import your real order export below. No sample orders are preloaded.';
  status.dataset.state=data.has_orders?'ready':'empty';
 }catch(error){
  status.textContent='Could not load order records. Reconnect the team key or retry.';
  status.dataset.state='error';
 }
}
async function importTeamOrders(){
 const record=agentKeyRecords.get(activeAgentKeyId);
 if(!record||!record.key){setMessage('orderDataStatus','Connect a team key before importing orders.','error');return}
 const button=$('importOrdersButton');
 try{
  const parsed=JSON.parse($('orderImportJson').value);
  const orders=Array.isArray(parsed)?parsed:parsed.orders;
  if(!Array.isArray(orders)||!orders.length)throw new Error('Paste a JSON array of order records, or an object with an orders array.');
  button.disabled=true;button.textContent='Importing…';
  const result=await responseData(await teamApi(`/api/teams/${record.teamId}/orders/import`,record.teamId,{method:'POST',body:JSON.stringify({orders})}));
  $('orderImportJson').value='';
  await refreshOrderDataStatus();
  setMessage('orderDataStatus',`${Number(result.imported)} order records imported into team #${record.teamId}.`,'ok');
 }catch(error){setMessage('orderDataStatus',error.message,'error')}
 finally{button.disabled=!agentApiKey;button.textContent='Import order records'}
}
async function askAgent(){
 if(!agentApiKey){setMessage('agentStatus','Connect a team key from the toolbar before running the agent.','error');return}
 const message=$('agentMessage').value.trim();
 if(!message)return;
 agentConversation.push({role:'user',content:message});
 renderAgentConversation();
 $('agentMessage').value='';
 let progressTimer=null;
 try{
  $('runAgentButton').disabled=true;setMessage('agentStatus','Resolving through the Tomato gateway…');
  const pending=document.createElement('div');pending.className='chat-message assistant-message pending-message';pending.innerHTML='<span class="chat-avatar">T</span><div class="chat-bubble"><span class="typing-indicator"><i></i><i></i><i></i></span><span class="pending-copy">Checking order details… this can take a few seconds.</span></div>';
  progressTimer=setTimeout(()=>{const copy=pending.querySelector('.pending-copy');if(copy)copy.textContent='Still working… waiting for the connected tools and model.'},2800);
  $('agentConversation').append(pending);$('agentConversation').scrollTop=$('agentConversation').scrollHeight;
  const history=agentConversation.slice(0,-1).slice(-20);
  const response=await fetch('/api/refund-agent/stream',{method:'POST',credentials:'same-origin',headers:{Authorization:'Bearer '+agentApiKey,'Content-Type':'application/json'},body:JSON.stringify({message,history,model:$('agentModel').value})});
  if(!response.ok)throw await responseData(response);
  if(!response.body)throw new Error('This browser does not support streamed responses.');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='',assistantStarted=false,assistantText='',metadata={tool_calls:[],trace_ids:[]},streamFinished=false;
  const handleEvent=payload=>{
   const event=JSON.parse(payload);
   if(event.type==='meta'){metadata={...metadata,...event};return}
   if(event.type==='tool'){
    const row=document.createElement('div');row.className='inspector-row';
    const label=document.createElement('span');label.textContent='Tool executed';
    const value=document.createElement('strong');value.textContent=`${event.name} · ${event.result?.status||event.result?.error||'completed'}`;
    row.append(label,value);$('agentInspector').append(row);
    const pendingMessage=$('agentConversation').querySelector('.pending-message .chat-bubble');
    if(pendingMessage){pendingMessage.querySelector('.pending-copy')?.replaceChildren(document.createTextNode(`Checked ${event.result?.item||'order record'}. Preparing your answer…`));}
    return
   }
   if(event.type==='delta'){
    if(!assistantStarted){
     assistantStarted=true;pending.remove();
     agentConversation.push({role:'assistant',content:''})
    }
    assistantText+=event.content||'';
    agentConversation[agentConversation.length-1].content=assistantText;
    renderAgentConversation();return
   }
   if(event.type==='error')throw new Error(event.message||'The assistant request failed.');
   if(event.type==='done'){metadata={...metadata,...event};streamFinished=true}
  };
  while(true){
   const {value,done}=await reader.read();
   if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   let boundary;
   while((boundary=buffer.indexOf('\n\n'))>=0){
    const block=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
    const payload=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n');
    if(payload)handleEvent(payload)
   }
  }
  if(buffer.trim()){
   const payload=buffer.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n');
   if(payload)handleEvent(payload)
  }
  clearTimeout(progressTimer);pending.remove();
  if(!assistantStarted)agentConversation.push({role:'assistant',content:'The assistant returned no text.'});
  if(!streamFinished)throw new Error('The assistant stream ended before completion.');
  renderAgentConversation();renderAgentBadges(metadata);
  setMessage('agentStatus','Response streamed through the gateway.','ok');
  await refresh();renderAgentInspector(metadata)
 }catch(error){
  clearTimeout(progressTimer);const pending=$('agentConversation').querySelector('.pending-message');if(pending)pending.remove();
  if(agentConversation[agentConversation.length-1]?.role==='user'){
   agentConversation.push({role:'assistant',content:`I couldn’t complete that request: ${error.message}`})
  }else if(agentConversation[agentConversation.length-1]?.role==='assistant'&&!agentConversation[agentConversation.length-1].content){
   agentConversation.pop();agentConversation.push({role:'assistant',content:`I couldn’t complete that request: ${error.message}`})
  }
  renderAgentConversation();setMessage('agentStatus',error.message,'error')
 }
 finally{setAgentSendEnabled(Boolean(agentApiKey))}
}
function renderAgentConversation(){
 const thread=$('agentConversation');
 thread.innerHTML='';
 if(!agentConversation.length){
  thread.innerHTML='<div class="chat-welcome"><span class="chat-avatar">T</span><div><strong>How can I help with your order?</strong><p>Ask about an order’s status or the next step for a refund.</p></div></div>';return
 }
 agentConversation.forEach(item=>{
  const row=document.createElement('div');row.className=`chat-message ${item.role==='user'?'user-message':'assistant-message'}`;
  if(item.role==='assistant'){const avatar=document.createElement('span');avatar.className='chat-avatar';avatar.textContent='T';row.append(avatar)}
  const bubble=document.createElement('div');bubble.className='chat-bubble';bubble.textContent=item.content;row.append(bubble);
  if(item.role==='user'){const avatar=document.createElement('span');avatar.className='chat-avatar user-avatar';avatar.textContent='You';row.append(avatar)}
  thread.append(row)
 });
 thread.scrollTop=thread.scrollHeight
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
 const empty=$('agentInspector').querySelector('.inspector-empty');
 if(empty)empty.remove()
}
function renderAgentInspector(data){
 const traces=(data.trace_ids||[]).map(id=>traceRecords.get(String(id))).filter(Boolean);
 const items=[];
 traces.forEach(trace=>{
  items.push(['Route',trace.route||'Auto'],['Provider',trace.provider||'—'],['Actual model',trace.route||data.model||'—'],['Tokens',`${Number(trace.input_tokens).toLocaleString()} in · ${Number(trace.output_tokens).toLocaleString()} out`],['Cost',`${formatTraceCost(trace.provider,trace.cost_inr)}`],['Latency',formatLatency(trace.latency_ms)]);
 });
 if(!items.length)items.push(['Routing','Completed through configured team policy'],['Provider',data.provider||'Provider metadata unavailable'],['Actual model',data.model||'Model metadata unavailable'],['Tools',(data.tool_calls||[]).join(', ')||'No order lookup required'],['Trace','Trace saved asynchronously; use the trace link above']);
 $('agentInspector').innerHTML=items.map(([label,value])=>`<div class="inspector-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')
}
async function openAgentTrace(traceId){
 navigateTo('/traces');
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
  setPublicAppAccess(publicAppAccessConfigured);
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
document.querySelectorAll('.primary-nav [data-route]').forEach(link=>link.addEventListener('click',event=>{
 event.preventDefault();navigateTo(link.dataset.route)
}));
document.body.dataset.density='comfortable';$('densityToggle').textContent='Compact rows';
let savedTheme='';
try{savedTheme=localStorage.getItem('tomato-theme')||''}catch(error){savedTheme=''}
setTheme(savedTheme|| (matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'));
$('themeToggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
setFormSnapshot('prompt');
$('commandPaletteOpen').addEventListener('click',openCommandPalette);
$('promptSelector').addEventListener('change',()=>{
 if(dirtyForms.has('prompt')){$('promptSelector').value=loadedPromptName;setMessage('promptStatus','Save this version or discard your edits before switching prompts.','error');return}
 loadPrompts();
});
$('createAbProvider').addEventListener('change',()=>syncAbTrafficControl('createAbProvider','createAbPercent','createAbPercentHelp'));
$('editAbProvider').addEventListener('change',()=>syncAbTrafficControl('editAbProvider','editAbPercent','editAbPercentHelp'));
$('rangePresetGroup').querySelectorAll('[data-range-preset]').forEach(button=>button.addEventListener('click',()=>applyPresetTimeRange(button.dataset.rangePreset)));
$('customRangeToggle').addEventListener('click',()=>{
 const expanded=$('customRangeToggle').getAttribute('aria-expanded')==='true';
 $('customRangeToggle').setAttribute('aria-expanded',String(!expanded));
 $('customRangeFields').classList.toggle('hidden',expanded)
});
$('applyTimeRange').addEventListener('click',applyCustomTimeRange);
$('adminAccess').addEventListener('click',()=>{
 if(adminToken){signOutAdmin();return}
 $('adminLoginStatus').textContent='';$('adminTokenInput').value='';$('adminLoginDialog').showModal();$('adminTokenInput').focus()
});
$('adminLoginForm').addEventListener('submit',signInAdmin);
$('mcpQueryForm').addEventListener('submit',submitMcpQuestion);
$('mcpQuery').addEventListener('keydown',event=>{
 if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('mcpQueryForm').requestSubmit()}
});
document.querySelectorAll('[data-mcp-tool]').forEach(button=>button.addEventListener('click',()=>{
 const name=button.dataset.mcpTool,question=mcpToolQuestions[name];
 if(!question)return;
 appendMcpMessage('user',question);
 callMcpTool(name,question)
}));
$('usageGuideOpen').addEventListener('click',()=>$('usageGuideDialog').showModal());
$('usageGuideClose').addEventListener('click',()=>$('usageGuideDialog').close());
document.querySelectorAll('[data-guide-route]').forEach(button=>button.addEventListener('click',()=>{
 const route=button.dataset.guideRoute;$('usageGuideDialog').close();navigateTo(route)
}));
$('agentComposer').addEventListener('submit',event=>{event.preventDefault();askAgent()});
$('importOrdersButton').addEventListener('click',importTeamOrders);
document.querySelectorAll('[data-agent-prompt]').forEach(button=>button.addEventListener('click',()=>{
 $('agentMessage').value=button.dataset.agentPrompt;$('agentMessage').focus()
}));
$('agentMessage').addEventListener('keydown',event=>{
 if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();$('agentComposer').requestSubmit()}
});
document.querySelectorAll('[data-team-sort]').forEach(button=>button.addEventListener('click',()=>{
 const field=button.dataset.teamSort;teamSort={field,direction:teamSort.field===field&&teamSort.direction==='asc'?'desc':'asc'};teamPage=1;renderTeams(teamsData)
}));
$('teamSearch').addEventListener('input',()=>{teamPage=1;renderTeams(teamsData)});
document.querySelectorAll('[data-trace-sort]').forEach(button=>button.addEventListener('click',()=>{
 const field=button.dataset.traceSort;traceSort={field,direction:traceSort.field===field&&traceSort.direction==='asc'?'desc':'asc'};tracePage=1;renderTraces(allTraces)
}));
$('traceSearch').addEventListener('input',()=>{tracePage=1;renderTraces(allTraces)});
$('tracePageSize').addEventListener('change',()=>{tracePageSize=Number($('tracePageSize').value);tracePage=1;renderTraces(allTraces)});
$('adminLoginCancel').addEventListener('click',()=>$('adminLoginDialog').close());
$('adminLoginDialog').addEventListener('cancel',event=>{
 if(!publicAppAccessConfigured)event.preventDefault()
});
$('checkProviderHealth').addEventListener('click',checkProviderHealth);
$('evalVersionA').addEventListener('change',()=>{evalCompleted=false;renderEvalPromptPreviews();refreshPromptWorkflow()});$('evalVersionB').addEventListener('change',()=>{evalCompleted=false;renderEvalPromptPreviews();refreshPromptWorkflow()});
let activePromptStep=1;
let evalCompleted=false;
function promptComparisonReadiness(){
 const left=$('compareVersionA')?.value||'',right=$('compareVersionB')?.value||'';
 return promptVersions.length>=2&&Boolean(left&&right&&left!==right&&promptVersions.some(item=>String(Number(item.version))===left)&&promptVersions.some(item=>String(Number(item.version))===right));
}
function promptEvaluationReadiness(){
 const versions=[$('evalVersionA')?.value||'',$('evalVersionB')?.value||''];
 const models=[...new Set(($('evalModels')?.value||'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean))];
 const cases=readEvalCases();
 if(promptVersions.length<2)return {ready:false,reason:'Save at least two prompt versions before evaluating.'};
 if(!promptComparisonReadiness())return {ready:false,reason:'Choose two distinct saved versions in the comparison stage first.'};
 if(!versions[0]||!versions[1]||versions[0]===versions[1])return {ready:false,reason:'Choose two different saved prompt versions.'};
 if(models.length<2)return {ready:false,reason:'Choose at least two configured providers.'};
 if(cases.length<1)return {ready:false,reason:'Add at least one complete test case.'};
 const incomplete=cases.findIndex(item=>!item.prompt.trim()||!item.expected.trim());
 if(incomplete>=0)return {ready:false,reason:`Complete both fields in test case ${incomplete+1}.`};
 return {ready:true,reason:''};
}
function promptStepAvailable(step){
 if(step===1)return true;
 if(step===2)return promptVersions.length>=1;
 if(step===3)return promptVersions.length>=2;
 if(step===4)return promptComparisonReadiness();
 return false;
}
function refreshPromptWorkflow(){
 // Prompt/evaluation readiness is route-specific; never let it run during Overview startup.
 if(location.pathname!=='/prompts'||!$('promptStepTab1'))return;
 const comparisonReady=promptComparisonReadiness();
 const evaluation=promptEvaluationReadiness();
 const completion=[false,promptVersions.length>=1,promptVersions.length>=2,comparisonReady,evalCompleted];
 document.querySelectorAll('[data-prompt-step]').forEach(tab=>{
  const step=Number(tab.dataset.promptStep);
  tab.classList.toggle('is-complete',completion[step]);
  tab.disabled=!promptStepAvailable(step);
  tab.title=tab.disabled?({2:'Save the first prompt version to unlock this stage.',3:'Save at least two prompt versions to unlock comparison.',4:'Choose two distinct versions in the comparison stage to unlock evaluation.'}[step]||'Complete the previous stage first.'):'';
 });
 document.querySelectorAll('[data-step-next]').forEach(button=>{button.disabled=!promptStepAvailable(Number(button.dataset.stepNext))});
 const step2=$('promptStep2Hint'),step3=$('promptStep3Hint'),step4=$('promptStep4Hint');
 if(step2)step2.textContent=promptVersions.length>=2?'Two or more versions are saved. You can continue to compare.':promptVersions.length===1?'Save one more version to unlock comparison.':'Save the first version to unlock version management.';
 if(step3)step3.textContent=comparisonReady?'Two distinct saved versions are selected and displayed.':'Save at least two versions, then choose two different versions to compare.';
 if(step4)step4.textContent=evaluation.ready?'Required evaluation inputs are complete.':'To run: choose two versions, select at least two providers, and complete every test case.';
 const evalVersions=[$('evalVersionA')?.value||'',$('evalVersionB')?.value||''];
 const controls=[['compareVersionA',!comparisonReady],['compareVersionB',!comparisonReady],['evalVersionA',!evalVersions[0]||!evalVersions[1]||evalVersions[0]===evalVersions[1]],['evalVersionB',!evalVersions[0]||!evalVersions[1]||evalVersions[0]===evalVersions[1]]];
 controls.forEach(([id,invalid])=>{const field=$(id);if(field){field.setAttribute('aria-invalid',String(invalid));field.classList.toggle('is-incomplete',invalid)}});
 const providerBlock=$('evalProviderChoices')?.closest('.eval-provider-block');
 if(providerBlock){providerBlock.classList.toggle('is-incomplete',($('evalModels')?.value||'').split(',').filter(value=>value.trim()).length<2)}
 document.querySelectorAll('#evalCaseRows .eval-case-row').forEach(row=>{
  const fields=[row.querySelector('textarea'),row.querySelector('input')];
  fields.forEach(field=>{const invalid=!field.value.trim();field.setAttribute('aria-invalid',String(invalid));field.classList.toggle('is-incomplete',invalid)});
  row.classList.toggle('has-incomplete',fields.some(field=>!field.value.trim()));
 });
}
function setPromptStep(step,focus=false){
 const next=Math.min(4,Math.max(1,Number(step)||1));
 refreshPromptWorkflow();
 if(!promptStepAvailable(next)){
  const reasons={2:'Save the first prompt version before continuing.',3:'Save at least two versions before comparing.',4:'Choose two different saved versions in the comparison stage before evaluating.'};
  setMessage('promptStatus',reasons[next]||'Complete the previous stage before continuing.','error');
  return false;
 }
 activePromptStep=next;
 if(next===4)ensureEvalProviderChoices().then(refreshPromptWorkflow).catch(error=>setMessage('evalStatus',error.message,'error'));
 document.querySelectorAll('[data-prompt-step]').forEach(tab=>{
  const current=Number(tab.dataset.promptStep)===next;
  tab.classList.toggle('is-current',current);
  tab.setAttribute('aria-selected',String(current));
  tab.tabIndex=current?0:-1;
 });
 document.querySelectorAll('.prompt-step-panel').forEach(panel=>{
  const current=panel.id==='promptStep'+next;
  panel.classList.toggle('hidden',!current);
  panel.setAttribute('aria-hidden',String(!current));
 });
 if(focus){const panel=$('promptStep'+next);panel?.focus({preventScroll:true});$('appMain').scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
 return true;
}
document.querySelectorAll('[data-prompt-step]').forEach(tab=>tab.addEventListener('click',()=>setPromptStep(Number(tab.dataset.promptStep),true)));
document.querySelectorAll('[data-step-next]').forEach(button=>button.addEventListener('click',()=>setPromptStep(Number(button.dataset.stepNext),true)));
document.querySelectorAll('[data-step-back]').forEach(button=>button.addEventListener('click',()=>setPromptStep(Number(button.dataset.stepBack),true)));
document.querySelector('.prompt-stepper')?.addEventListener('keydown',event=>{
 const tabs=[...document.querySelectorAll('[data-prompt-step]:not(:disabled)')],index=tabs.indexOf(document.activeElement);
 let target=null;
 if(event.key==='ArrowRight')target=tabs[Math.min(tabs.length-1,index+1)];
 if(event.key==='ArrowLeft')target=tabs[Math.max(0,index-1)];
 if(event.key==='Home')target=tabs[0];
 if(event.key==='End')target=tabs[tabs.length-1];
 if(target){event.preventDefault();target.focus();setPromptStep(Number(target.dataset.promptStep))}
});
// Prompt Studio's route-specific initial state is set after the dashboard's initial data refresh.

$('refreshOverviewProviderHealth').addEventListener('click',checkProviderHealth);
$('refreshAnalytics').addEventListener('click',async()=>{const button=$('refreshAnalytics');button.disabled=true;button.classList.add('is-refreshing');try{const route=routeViews[location.pathname]?location.pathname:'/';if(route==='/mcp'){if(lastMcpTool)await callMcpTool(lastMcpTool)}else await refresh();}finally{button.disabled=false;button.classList.remove('is-refreshing')}});
$('auditDetailClose').addEventListener('click',()=>$('auditDetailDialog').close());
$('auditSearch').addEventListener('input',()=>loadAudit(0));
$('auditActionFilter').addEventListener('change',()=>loadAudit(0));
$('diagnosticsExport').addEventListener('click',exportDiagnostics);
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
$('agentKeySelect').addEventListener('change',()=>updateAgentKeyControls($('agentKeySelect').value));
$('connectAgentKeyButton').addEventListener('click',()=>{
 if(connectAgentKey($('agentKeySelect').value))setMessage('agentStatus','Selected team key connected.','ok')
});
$('connectTeamManagementKey').addEventListener('click',async()=>{
 if(!selectedTeamId)return;
 const key=$('teamManagementKey').value.trim();
 if(!key){setMessage('teamStatus','Paste the API key for this team first.','error');return}
 const button=$('connectTeamManagementKey');button.disabled=true;button.textContent='Checking…';
 try{
  await responseData(await api(`/api/teams/${selectedTeamId}/access`,{headers:{Authorization:'Bearer '+key}}));
  registerAgentKey(key,selectedTeamId,`Team #${selectedTeamId} management key`);
  $('teamManagementKey').value='';
  updateTeamManagementControls();
  setMessage('teamStatus','Team key connected for this page session.','ok');
 }catch(error){setMessage('teamStatus','That key could not access this team. Check the key and try again.','error')}
 finally{button.disabled=false;button.textContent='Connect key'}
});
$('defaultAgentKeyButton').addEventListener('click',connectDefaultAgentTeam);
$('newPromptButton').addEventListener('click',()=>{
 if(dirtyForms.has('prompt')){setMessage('promptStatus','Save or discard the current prompt edits before starting another prompt.','error');return}
 $('newPromptForm').classList.remove('hidden');$('newPromptName').value='';$('newPromptName').focus()
});
$('newPromptForm').addEventListener('submit',startNewPrompt);
$('cancelNewPrompt').addEventListener('click',()=>$('newPromptForm').classList.add('hidden'));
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
$('connectRevealKeyButton').addEventListener('click',()=>{
 if(connectAgentKey(revealedAgentKeyId))$('keyRevealConnectionStatus').textContent='Connected to the refund assistant. This key is available only in the current page session.'
});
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
$('customRangeFields').addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('input'))applyCustomTimeRange()});
window.addEventListener('popstate',()=>{renderRoute(location.pathname,true);if(location.pathname==='/')refresh()});
$('evalDatasetName').value=$('evalDatasetName').value.trim()||generateEvalDatasetName();
setFormSnapshot('dataset');
initializeTimeRangeControls();
try{setSidebarCollapsed(localStorage.getItem('tomato-sidebar-collapsed-v2')==='true')}catch(error){}
setPublicAppAccess(publicAppAccessConfigured);
renderRoute(location.pathname,true);
if(publicAppAccessConfigured){
 refresh()
}else{
 $('adminLoginCancel').classList.add('hidden');
 $('adminLoginDialog').showModal();$('adminTokenInput').focus()
}
setPromptStep(1);
if(!$('evalDatasetName').value.trim())$('evalDatasetName').value=generateEvalDatasetName();
if(!$('evalCaseRows').children.length)addEvalCase();
setFormSnapshot('dataset');
setInterval(()=>{if(publicAppAccessConfigured||adminToken)refresh()},15000);
