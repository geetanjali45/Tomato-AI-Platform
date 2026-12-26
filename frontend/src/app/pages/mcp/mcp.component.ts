import{Component,inject,signal}from'@angular/core';import{ApiService}from'../../core/services/api.service';import{AuthService}from'../../core/services/auth.service';import{TimeRangeService}from'../../core/services/time-range.service';import{ToastService}from'../../core/services/toast.service';
interface Message{role:'user'|'assistant';text:string}
const TOOLS=['tomato_top_spending_team','tomato_cache_activity','tomato_provider_usage','tomato_error_summary','tomato_recent_failures','tomato_platform_summary'];
@Component({selector:'app-mcp',standalone:true,template:`
<section id="mcp-section" class="mcp-page"><div class="surface-card mcp-tools"><div class="section-heading"><div><h3>Platform conversation</h3><p>Connect an MCP client to <code>POST /mcp</code>, or ask questions here. Tool results use the selected analytics interval.</p></div></div>
<div class="mcp-workspace workspace"><section class="mcp-chat-pane chat panel"><div id="mcpConversation" class="mcp-chat-thread thread" aria-live="polite" aria-relevant="additions text">@for(m of messages();track $index){<article [class.user]="m.role==='user'"><strong>{{m.role==='user'?'You':'Platform assistant'}}</strong><p>{{m.text}}</p></article>}</div>
<div class="mcp-quick-actions quick"><span>Try a tool</span>@for(t of tools;track t){<button type="button" [attr.data-mcp-tool]="t" (click)="runQuickTool(t)" [disabled]="busy()||!auth.canRead()">{{label(t)}}</button>}</div>
<form id="mcpQueryForm" class="mcp-chat-composer" (submit)="submit($event)"><label class="sr-only" for="mcpQuery">Ask the platform assistant</label><textarea id="mcpQuery" rows="2" [value]="question()" (input)="question.set($any($event.target).value)" (keydown.enter)="onQuestionKeydown($event)" placeholder="Ask a question about platform activity…" required></textarea><button id="mcpSendButton" type="submit" [disabled]="busy()||!auth.canRead()">Send <span aria-hidden="true">↑</span></button></form>
@if(!auth.canRead()){<p id="mcpAccessHelp" class="table-note note" role="note">Sign in with the admin token or enable public application access to use the MCP assistant.</p>}</section>
<aside class="mcp-answer-pane result panel" aria-label="Latest platform tool result"><div class="mcp-answer-heading"><span class="section-kicker">LATEST TOOL RESULT</span><span id="mcpRangeLabel" class="answer-range">{{range.range().label}}</span></div><div id="mcpToolStatus" class="mcp-tool-status">{{status()}}</div><div id="mcpResult" class="mcp-result"><p>{{answer()}}</p>
@if(highlight();as item){<div class="mcp-highlight"><div><strong>{{item.title}}</strong><span>{{item.subtitle}}</span></div><strong class="mcp-spend-value">{{item.value}}</strong></div>}
@if(summaryCards().length){<div class="mcp-summary-grid">@for(card of summaryCards();track card.label){<div class="mcp-summary-card"><span>{{card.label}}</span><strong>{{card.value}}</strong></div>}</div>}
@if(cacheHitRate()!==null){<div class="mcp-rate-meter" role="progressbar" aria-label="Semantic cache hit rate" [attr.aria-valuenow]="cacheHitRate()" aria-valuemin="0" aria-valuemax="100"><span>Cache hit rate</span><i [style.width.%]="cacheHitRate()??0"></i></div>}
@if(tableRows().length){<div class="table-wrap"><table><thead><tr>@for(header of tableHeaders();track header){<th>{{header}}</th>}</tr></thead><tbody>@for(row of tableRows();track $index){<tr>@for(cell of row;track $index){<td>{{cell}}</td>}</tr>}</tbody></table></div>}
<details class="mcp-raw-panel"><summary>JSON-RPC inspector <span>POST /mcp</span></summary><pre id="mcpRawRequest">{{rawRequest()}}</pre><pre id="mcpRawResponse">{{rawResponse()}}</pre></details></div></aside></div></div>
</section>`,styles:[`.mcp-page{display:grid;gap:16px}.page-heading{display:flex;justify-content:space-between;gap:16px}.page-heading h1{margin:0;text-align:left}.page-heading p{color:var(--text-secondary);text-align:left}.workspace{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(280px,1fr);gap:14px}.panel{border:1px solid var(--border-subtle);border-radius:12px;background:var(--bg-surface);padding:16px;min-width:0}.panel h2{margin:0 0 12px;font-size:16px}.thread{min-height:260px;max-height:520px;overflow:auto;display:flex;flex-direction:column;gap:10px}.thread article{padding:12px;border-radius:10px;background:var(--bg-elevated)}.thread article.user{background:var(--accent-soft)}.thread strong{font-size:12px}.thread p{margin:5px 0 0;white-space:pre-wrap}.quick{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:12px 0}.quick span{font-size:11px;color:var(--text-secondary);margin-right:6px}.quick button{font-size:11px;padding:7px}.chat form{display:flex;gap:8px;align-items:end}.chat textarea{flex:1;resize:vertical;min-height:48px;padding:10px;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-elevated);color:var(--text-primary);font:inherit}.result header{display:flex;justify-content:space-between;gap:8px;font-size:12px}.result header span,.note{color:var(--text-secondary)}.result>p{white-space:pre-wrap;line-height:1.6}.table-wrap{overflow:auto;margin:12px 0}.table-wrap table{width:100%;border-collapse:collapse}.table-wrap th,.table-wrap td{text-align:left;padding:9px;border-bottom:1px solid var(--border-subtle);font-size:12px}.table-wrap th{color:var(--text-secondary);font-weight:600}.result details{margin-top:20px;border-top:1px solid var(--border-subtle);padding-top:12px}.result pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto;background:var(--bg-elevated);padding:10px;border-radius:8px;font-size:11px}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}@media(max-width:800px){.workspace{grid-template-columns:1fr}.page-heading{flex-direction:column}}` ]})
export class McpComponent{private api=inject(ApiService);readonly auth=inject(AuthService);readonly range=inject(TimeRangeService);private toast=inject(ToastService);readonly tools=TOOLS;readonly messages=signal<Message[]>([{role:'assistant',text:'Ask about team spend, cache activity, provider usage, request errors, or overall platform activity. Use phrases such as “last 1 hr” or “yesterday” to set the time window.'}]);readonly question=signal('');readonly busy=signal(false);readonly status=signal('Ready · waiting for a question');readonly answer=signal('Your answer and supporting live metrics will appear here.');readonly rawRequest=signal('Request details appear after a query.');readonly rawResponse=signal('Response details appear after a query.');readonly tableHeaders=signal<string[]>([]);readonly tableRows=signal<string[][]>([]);readonly summaryCards=signal<Array<{label:string;value:string}>>([]);readonly highlight=signal<{title:string;subtitle:string;value:string}|null>(null);readonly cacheHitRate=signal<number|null>(null);
label(t:string){return t.replace('tomato_','').replaceAll('_',' ').replace(/^./,x=>x.toUpperCase())}
onQuestionKeydown(event:Event){const keyEvent=event as KeyboardEvent;if(keyEvent.key==='Enter'&&!keyEvent.shiftKey){event.preventDefault();this.submit(event)}}
runQuickTool(name:string){const questions:Record<string,string>={tomato_top_spending_team:'Which team spent the most?',tomato_platform_summary:'Summarize platform activity',tomato_cache_activity:'Show cache activity',tomato_provider_usage:'Show provider usage',tomato_error_summary:'Summarize request errors',tomato_recent_failures:'Show recent failures'};const question=questions[name];if(!question||!this.auth.canRead())return;this.messages.update(m=>[...m,{role:'user',text:question}]);void this.callTool(name)}
submit(e:Event){e.preventDefault();const q=this.question().trim();if(!q)return;this.question.set('');this.messages.update(m=>[...m,{role:'user',text:q}]);const tool=this.chooseTool(q);if(!tool){const hint='I can answer questions about team spend, semantic-cache activity, provider usage, request errors, and overall platform activity. Try “cache hit rate last 7 days” or choose a tool below.';this.answer.set(hint);this.messages.update(m=>[...m,{role:'assistant',text:hint}]);this.status.set('No matching platform tool');return}void this.callTool(tool)}
chooseTool(q:string){
 const n=q.toLowerCase();
 const now=new Date();
 let start=new Date(this.range.range().start),end=new Date(this.range.range().end),label=this.range.range().label;
 const relativeMatch=n.match(/\b(?:last|past)\s+(?:(\d+(?:\.\d+)?)\s*)?(seconds?|secs?|s|minutes?|mins?|hours?|hrs?|h|days?|d|weeks?|w)\b/);
 if(n.includes('yesterday')){
  end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  start=new Date(end.getTime()-24*60*60*1000);label='Yesterday (UTC)';
 }else if(n.includes('today')){
  start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
  end=now;label='Today (UTC)';
 }else if(relativeMatch){
  const amount=Number(relativeMatch[1]||1);
  const unit=relativeMatch[2];
  const unitMs=/^(?:s|sec|second)/.test(unit)?1000:/^(?:m|min|minute)/.test(unit)?60*1000:/^(?:h|hr|hour)/.test(unit)?60*60*1000:/^(?:d|day)/.test(unit)?24*60*60*1000:7*24*60*60*1000;
  const maxRangeMs=3650*24*60*60*1000;
  const durationMs=Math.min(amount*unitMs,maxRangeMs);
  if(Number.isFinite(amount)&&amount>0&&Number.isFinite(durationMs)){
   const boundedAmount=durationMs/unitMs;
   const unitLabel=unitMs===1000?'second':unitMs===60*1000?'minute':unitMs===60*60*1000?'hour':unitMs===24*60*60*1000?'day':'week';
   end=now;start=new Date(now.getTime()-durationMs);
   label='Last '+Number(boundedAmount.toFixed(2))+' '+unitLabel+(boundedAmount===1?'':'s');
  }
 }else if(n.includes('this month')){
  start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1));
  end=now;label='This month (UTC)';
 }
 if(start.getTime()!==this.range.range().start.getTime()||end.getTime()!==this.range.range().end.getTime()){
  this.range.setRange(start,end,label,'');
 }
 if(/\b(cache|cached|semantic cache|hit rate)\b/.test(n))return'tomato_cache_activity';
 if(/\b(recent failures|recent failed requests|latest failures)\b/.test(n))return'tomato_recent_failures';
 if(/\b(error|errors|failure|failures|failed|429|outage)\b/.test(n))return'tomato_error_summary';
 if(/\b(provider|providers|model|models|token|tokens|latency)\b/.test(n))return'tomato_provider_usage';
 if(/\b(spend|spent|spending|cost|costs|bill|billing)\b/.test(n)&&/\b(top|most|highest|team|who|which)\b/.test(n))return'tomato_top_spending_team';
 if(/\b(spend|spent|spending|cost|costs|bill|billing)\b/.test(n))return'tomato_platform_summary';
 if(/\b(platform|traffic|request|requests|summary|overall|activity|usage)\b/.test(n))return'tomato_platform_summary';
 return null;
}
async callTool(name:string){if(!this.auth.canRead())return;this.busy.set(true);this.status.set('Calling platform tool…');this.messages.update(m=>[...m,{role:'assistant',text:'Querying live platform data…'}]);const r=this.range.range();const request={jsonrpc:'2.0',id:Date.now(),method:'tools/call',params:{name,arguments:{start_time:r.start.toISOString(),end_time:r.end.toISOString()}}};this.rawRequest.set(JSON.stringify(request,null,2));this.tableHeaders.set([]);this.tableRows.set([]);try{const data=await this.api.post<any>('/mcp',request);this.rawResponse.set(JSON.stringify(data,null,2));if(data.error)throw new Error(data.error.message||'MCP request failed.');if(data.result?.isError)throw new Error(data.result.content?.map((x:any)=>x.text).join(' ')||'Platform tool returned an error.');const text=data.result?.content?.find((x:any)=>x.type==='text')?.text;if(!text)throw new Error('The MCP tool returned no result.');const parsed=JSON.parse(text);this.buildTable(name,parsed);const summary=this.summarize(name,parsed);this.answer.set(summary);this.status.set(this.label(name)+' · '+this.mcpRangeLabel(parsed));this.messages.update(m=>[...m.slice(0,-1),{role:'assistant',text:summary}])}catch(e){const msg=e instanceof Error?e.message:'MCP query failed.';this.answer.set('I couldn’t retrieve that data: '+msg);this.status.set('Query failed');this.rawResponse.set(JSON.stringify({error:msg},null,2));this.messages.update(m=>[...m.slice(0,-1),{role:'assistant',text:'I couldn’t retrieve that data: '+msg}]);this.toast.error('MCP query failed: '+msg)}finally{this.busy.set(false)}}
mcpNumber(value:any,digits=0){const number=Number(value)||0;return number.toLocaleString(undefined,{maximumFractionDigits:digits,minimumFractionDigits:digits})}
mcpRangeLabel(data:any){const range=data.window||{};if(!range.start_time||!range.end_time)return this.range.range().label;const start=new Date(range.start_time),end=new Date(range.end_time);if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime()))return this.range.range().label;return start.toLocaleString()+' – '+end.toLocaleString()}
buildTable(name:string,d:any):void{
 this.summaryCards.set([]);this.highlight.set(null);this.cacheHitRate.set(null);
 let headers:string[]=[],rows:string[][]=[];
 const n=(v:any,digits=0)=>this.mcpNumber(v,digits);
 const money=(v:any)=>'₹'+n(v,8);
 if(name==='tomato_top_spending_team'){
  const team=d.team;
  this.highlight.set({title:team?String(team.name):'No team spend recorded',subtitle:team?'Team #'+Number(team.id):'There are no matching spend records in this range.',value:money(d.spend_inr)});
 }else if(name==='tomato_cache_activity'){
  const hits=Number(d.cache_hits)||0,misses=Number(d.cache_misses)||0,rate=(Number(d.hit_rate)||0)*100;
  this.summaryCards.set([{label:'Requests',value:n(d.requests)},{label:'Cache hits',value:n(hits)},{label:'Cache misses',value:n(misses)},{label:'Hit rate',value:n(rate,1)+'%'}]);
  this.cacheHitRate.set(Math.max(0,Math.min(100,rate)));
 }else if(name==='tomato_provider_usage'){
  const providers=Array.isArray(d.providers)?d.providers:[];
  headers=['Provider','Stage','Model / requested route','Requests','Errors','Tokens','Spend','Avg. latency'];
  rows=providers.map((x:any)=>[String(x.provider||'—'),x.stage==='Before provider selection'?'Rejected before provider selection':'Provider request',String(x.model||x.requested_route||'—'),n(x.requests),n(x.errors),n(x.tokens),money(x.spend_inr),n(x.avg_latency_ms,1)+' ms']);
 }else if(name==='tomato_error_summary'){
  const rate=(Number(d.error_rate)||0)*100;
  this.summaryCards.set([{label:'Requests',value:n(d.requests)},{label:'Errors',value:n(d.errors)},{label:'Error rate',value:n(rate,1)+'%'}]);
  headers=['Provider','Errors'];rows=(d.providers||[]).map((x:any)=>[String(x.provider||'—'),n(x.errors)]);
 }else if(name==='tomato_platform_summary'){
  this.summaryCards.set([{label:'Requests',value:n(d.requests)},{label:'Errors',value:n(d.errors)+' · '+n((Number(d.error_rate)||0)*100,1)+'%'},{label:'Provider spend',value:money(d.spend_inr)},{label:'Cache hits',value:n(d.cache_hits)}]);
 }else if(name==='tomato_recent_failures'){
  headers=['Category','Stage','Provider','Latency'];rows=(d.recent||[]).map((x:any)=>[String(x.category||'—'),String(x.stage||'—'),String(x.provider||'—'),Number.isFinite(Number(x.latency_ms))?Math.round(Number(x.latency_ms))+' ms':'—']);
 }
 this.tableHeaders.set(headers);this.tableRows.set(rows);
}
summarize(name:string,d:any){
 const n=(v:any,digits=0)=>this.mcpNumber(v,digits),inr=(v:any)=>'₹'+n(v,8);
 if(name==='tomato_top_spending_team'){const team=d.team;return team?team.name+' had the highest recorded provider spend in this period: '+inr(d.spend_inr)+'.':'No team spend was recorded in this period.'}
 if(name==='tomato_cache_activity'){const hits=Number(d.cache_hits)||0,misses=Number(d.cache_misses)||0,rate=(Number(d.hit_rate)||0)*100;return 'The semantic cache handled '+n(d.requests)+' traced requests: '+n(hits)+' cache '+(hits===1?'hit':'hits')+' and '+n(misses)+' '+(misses===1?'miss':'misses')+', for a '+n(rate,1)+'% hit rate.'}
 if(name==='tomato_provider_usage'){const providers=Array.isArray(d.providers)?d.providers:[],rejected=providers.filter((x:any)=>x.stage==='Before provider selection').reduce((sum:number,x:any)=>sum+Number(x.requests||0),0),routed=providers.filter((x:any)=>x.stage==='provider_request');return (routed.length?n(routed.length)+' provider/model route groups recorded activity.':'No provider calls were recorded.')+(rejected?' '+n(rejected)+' requests were rejected before provider selection.':'')}
 if(name==='tomato_error_summary'){const errors=Number(d.errors)||0,requests=Number(d.requests)||0,rate=(Number(d.error_rate)||0)*100;return errors?n(errors)+' of '+n(requests)+' requests failed ('+n(rate,1)+'%). The table shows the provider error counts.':'No request errors were recorded across '+n(requests)+' requests in this period.'}
 if(name==='tomato_recent_failures')return 'Recent failures: '+n(d.failures)+'. Categories: '+Object.entries(d.categories||{}).map(([k,v])=>k+': '+v).join(' · ')+'\n'+(d.recent||[]).map((x:any)=>x.category+' · '+x.stage+' · '+x.provider+' · '+x.latency_ms+' ms').join('\n');
 const requests=Number(d.requests)||0,errors=Number(d.errors)||0,rate=(Number(d.error_rate)||0)*100,cacheHits=Number(d.cache_hits)||0;
 return 'The platform recorded '+n(requests)+' requests, '+n(errors)+' '+(errors===1?'error':'errors')+' ('+n(rate,1)+'%), '+n(cacheHits)+' cache '+(cacheHits===1?'hit':'hits')+', and ₹'+n(d.spend_inr,8)+' in provider spend.';
}
}
