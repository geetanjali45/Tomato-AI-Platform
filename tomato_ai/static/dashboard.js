const $=id=>document.getElementById(id);
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
async function api(url,opts={}){return fetch(url,{...opts,credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})}})}
let configuredProviders=[];
let teamsData=[];
let selectedTeamId=null;
let agentApiKey='';
let revealKey='';
let pendingRevocation=null;
let traceRecords=new Map();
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
  const spendPercent=Math.max(0,Math.min(100,Math.round(Number(team.used_inr)/Number(team.budget_inr)*100)));
  const tokenPercent=Number(team.budget_tokens)>0?Math.max(0,Math.min(100,Math.round(Number(team.used_tokens)/Number(team.budget_tokens)*100))):0;
  const spendState=spendPercent>=95?'danger':spendPercent>=80?'warning':'';
  const tokenState=tokenPercent>=95?'danger':tokenPercent>=80?'warning':'';
  return `<tr><td><span class="team-name">${escapeHtml(team.name)}</span><span class="subline">Team #${id} · ${Number(team.rpm)} req/min</span></td><td>${escapeHtml(team.routing)}</td><td><div class="usage-stack"><span>₹${Number(team.used_inr).toFixed(2)} / ₹${Number(team.budget_inr).toFixed(2)}</span><div class="budget-track ${spendState}" role="progressbar" aria-label="INR budget usage" aria-valuenow="${spendPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${spendPercent}%"></i></div><span class="subline">${Number(team.used_tokens).toLocaleString()} / ${tokenLimit} tokens</span>${Number(team.budget_tokens)>0?`<div class="budget-track ${tokenState}" role="progressbar" aria-label="Token budget usage" aria-valuenow="${tokenPercent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${tokenPercent}%"></i></div>`:''}</div></td><td><button class="secondary" onclick="openTeamManager(${id})">Manage</button></td></tr>`
 }).join('')
}
function renderTraces(traces){
 if(!traces.length){traceRecords.clear();$('traceRows').innerHTML='<tr><td colspan="9" class="muted">No traces yet. Run the refund agent or call the gateway to populate this view.</td></tr>';return}
 traceRecords=new Map(traces.map(trace=>[String(trace.id),trace]));
 $('traceRows').innerHTML=traces.map(trace=>{
  const result=trace.error?`<span class="trace-error">${escapeHtml(trace.error)}</span>`:`<span class="trace-ok">${trace.cache_hit?'Cache hit':trace.fallback?'Fallback':'Success'}</span>`;
  const flags=[trace.cache_hit?'cache':'',trace.fallback?'fallback':''].filter(Boolean).join(' · ');
  return `<tr><td>${escapeHtml(new Date(trace.created_at).toLocaleString())}</td><td>#${Number(trace.team_id)}</td><td>${escapeHtml(trace.route||'—')}</td><td>${escapeHtml(trace.provider||'—')}</td><td>${Number(trace.input_tokens).toLocaleString()} in / ${Number(trace.output_tokens).toLocaleString()} out</td><td>₹${Number(trace.cost_inr).toFixed(5)}</td><td>${Number(trace.latency_ms).toFixed(0)} ms</td><td>${result}${flags?`<span class="subline">${escapeHtml(flags)}</span>`:''}</td><td><button class="trace-open" type="button" data-trace-id="${escapeHtml(trace.id)}">Details</button></td></tr>`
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
  ['Cache',trace.cache_hit?'Hit':'Miss'],['Fallback',trace.fallback?'Yes':'No'],
  ['Result',trace.error||'Success'],
 ];
 $('traceDrawerContent').innerHTML=`<dl class="trace-details">${fields.map(([label,value])=>`<div class="trace-detail"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl><div class="trace-attempts"><h3>Provider attempts</h3><p>${escapeHtml(String(trace.provider||'No provider recorded').split(',').join(' → '))}</p>${trace.error?`<p class="trace-error">${escapeHtml(trace.error)}</p>`:''}</div>`;
 $('traceDrawer').showModal()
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
function openTeamProvision(){if(!$('teamProvisionDialog').open)$('teamProvisionDialog').showModal();$('teamName').focus()}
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
  const body={name:nameOverride||$('teamName').value.trim(),rpm:Number($('rpm').value),budget_inr:Number($('budget').value),budget_tokens:Number($('tokenBudget').value),routing:$('routing').value,blocked_topics:parseTopics($('blockedTopics').value),cache_threshold:Number($('cacheThreshold').value),cache_ttl:Number($('cacheTtl').value)};
  const data=await responseData(await api('/api/teams',{method:'POST',body:JSON.stringify(body)}));
  setMessage('newKey',`Team #${data.team_id} created; save the key from the one-time reveal dialog.`,'ok');
  closeTeamProvision();setAgentKey(data.api_key,data.team_id);await refresh();await openTeamManager(data.team_id,false);
  showKeyReveal(data.api_key,`Team #${data.team_id} API key. Copy it now; it cannot be retrieved again.`);
  setMessage('teamStatus','Team created. Key linked to the refund agent.','ok');return data
 }catch(error){openTeamProvision();setMessage('newKey',error.message,'error');return null}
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
 $('teamManager').classList.remove('hidden');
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
  $('keyList').innerHTML=keys.length?keys.map(key=>`<div class="key-item"><span><strong>${escapeHtml(key.label)}</strong><span class="subline">Key #${Number(key.id)} · ${Number(key.rpm)} req/min · created ${escapeHtml(new Date(key.created_at).toLocaleDateString())}</span></span><button class="secondary revoke-key" type="button" data-key-id="${Number(key.id)}" data-key-label="${escapeHtml(key.label)}">Revoke</button></div>`).join(''):'<p class="muted">No active keys.</p>';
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
  const name=$('evalDatasetName').value.trim(),cases=collectEvalCases();
  const data=await responseData(await api('/api/eval/datasets/'+encodeURIComponent(name),{method:'PUT',body:JSON.stringify({cases})}));
  setMessage('evalStatus',`Saved dataset "${data.name}" with ${data.cases} case(s).`,'ok')
 }catch(error){setMessage('evalStatus',error.message,'error')}
}
function addEvalCase(prompt='',expected=''){
 const row=document.createElement('tr');
 const promptCell=document.createElement('td'),expectedCell=document.createElement('td'),actionCell=document.createElement('td');
 const promptInput=document.createElement('textarea');promptInput.rows=2;promptInput.value=prompt;promptInput.setAttribute('aria-label','Evaluation prompt');
 const expectedInput=document.createElement('input');expectedInput.value=expected;expectedInput.setAttribute('aria-label','Expected answer');
 const removeButton=document.createElement('button');removeButton.type='button';removeButton.className='remove-case';removeButton.textContent='Remove';
 removeButton.addEventListener('click',()=>row.remove());
 promptCell.append(promptInput);expectedCell.append(expectedInput);actionCell.append(removeButton);
 row.append(promptCell,expectedCell,actionCell);$('evalCaseRows').append(row)
}
function collectEvalCases(){
 const rows=Array.from($('evalCaseRows').querySelectorAll('tr'));
 if(!rows.length)throw new Error('Add at least one evaluation case.');
 return rows.map((row,index)=>{
  const prompt=row.querySelector('textarea').value.trim(),expected=row.querySelector('input').value.trim();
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
 const open=!$('sidebar').classList.contains('open');
 $('sidebar').classList.toggle('open',open);$('sidebarBackdrop').classList.toggle('open',open);
 $('navToggle').setAttribute('aria-expanded',String(open));$('navToggle').setAttribute('aria-label',open?'Close navigation':'Open navigation')
}
function closeNavigation(){
 $('sidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');
 $('navToggle').setAttribute('aria-expanded','false');$('navToggle').setAttribute('aria-label','Open navigation')
}
async function loadTraces(){
 try{renderTraces(await responseData(await api('/api/traces')))}
 catch(error){$('traceRows').innerHTML=`<tr><td colspan="9" class="trace-error">${escapeHtml(error.message)}</td></tr>`}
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
document.querySelectorAll('.primary-nav a').forEach(link=>link.addEventListener('click',closeNavigation));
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
if('IntersectionObserver' in window){
 const sectionObserver=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
   if(entry.isIntersecting)document.querySelectorAll('.primary-nav a').forEach(link=>link.classList.toggle('active',link.hash===`#${entry.target.id}`))
  })
 },{rootMargin:'-15% 0px -70% 0px'});
 ['overview','teams-section','prompts-section','traces-section','agent-section','providers-section'].forEach(id=>sectionObserver.observe($(id)))
}
refresh();loadPrompts();setInterval(refresh,15000);
