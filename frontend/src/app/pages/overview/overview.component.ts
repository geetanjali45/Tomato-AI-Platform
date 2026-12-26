import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { finalize } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { DashboardApiService, DashboardMetrics, MetricSeriesPoint, ProviderHealth, TeamSpendPoint } from '../../core/dashboard-api.service';
import { TimeRangeService, TimePreset } from '../../core/services/time-range.service';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { TeamCredentialStore } from '../../core/services/team-credential-store.service';

type RangePreset = TimePreset;
const EMPTY_METRICS:DashboardMetrics={requests:0,p50_ms:null,p95_ms:null,spend_inr:0,error_rate:0,cache_hit_rate:0,trace_queue_drops:0,series:[],spend_by_team_chart:[]};
type SystemAction = 'pause'|'resume'|'disable_keys'|'enable_issuance'|'pause_issuance';
@Component({selector:'tomato-overview',standalone:true,imports:[DecimalPipe,PercentPipe,MatButtonModule,MatProgressSpinnerModule],templateUrl:'./overview.component.html',styleUrl:'./overview.component.scss',changeDetection:ChangeDetectionStrategy.OnPush})
export class OverviewComponent{
private readonly dashboard=inject(DashboardApiService);private readonly timeRange=inject(TimeRangeService);private readonly api=inject(ApiService);readonly auth=inject(AuthService);private readonly toast=inject(ToastService);private readonly teamCredentials=inject(TeamCredentialStore);
readonly loading=signal(false);readonly error=signal('');readonly metrics=signal<DashboardMetrics|null>(null);readonly displayMetrics=computed<DashboardMetrics>(()=>this.metrics()??EMPTY_METRICS);readonly providers=signal<ProviderHealth[]>([]);readonly providerError=signal('');readonly providerLoading=signal(false);readonly healthCheckedAt=signal<number|null>(null);
readonly selectedRange=computed<RangePreset>(()=>(this.timeRange.range().preset||'24h') as RangePreset);readonly rangeLabel=computed(()=>this.timeRange.range().label);
readonly customOpen=signal(false);readonly customStart=signal(this.toLocalInput(new Date(Date.now()-86400000)));readonly customEnd=signal(this.toLocalInput(new Date()));
readonly system=signal<Record<string,unknown>|null>(null);readonly systemError=signal('');readonly systemLoading=signal(false);readonly pendingAction=signal<SystemAction|null>(null);readonly confirmation=signal('');readonly systemControlStatus=signal('');private systemActionDialog?:HTMLDialogElement;
@ViewChild('systemActionDialog') set systemActionDialogRef(ref:ElementRef<HTMLDialogElement>|undefined){this.systemActionDialog=ref?.nativeElement;if(ref&&this.pendingAction()&&!ref.nativeElement.open)ref.nativeElement.showModal()}
readonly actionConfig:Record<SystemAction,{phrase:string;title:string;description:string;endpoint:string;body:Record<string,unknown>;button:string}>={
pause:{phrase:'PAUSE GATEWAY',title:'Pause all gateway traffic',description:'New chat-completion requests will receive HTTP 503. Existing in-flight requests may finish.',endpoint:'/api/system/gateway',body:{enabled:false,confirmation:'PAUSE GATEWAY'},button:'Pause gateway'},
resume:{phrase:'RESUME GATEWAY',title:'Resume gateway traffic',description:'New requests will be accepted again, subject to team keys, budgets and policies.',endpoint:'/api/system/gateway',body:{enabled:true,confirmation:'RESUME GATEWAY'},button:'Resume gateway'},
disable_keys:{phrase:'DISABLE ALL API KEYS',title:'Disable every API key',description:'Every currently active key will stop authenticating immediately. This cannot be undone in bulk.',endpoint:'/api/system/keys/disable-all',body:{confirmation:'DISABLE ALL API KEYS'},button:'Disable all keys'},
enable_issuance:{phrase:'ENABLE KEY ISSUANCE',title:'Allow new API keys',description:'New keys can be created again. Previously disabled keys stay disabled.',endpoint:'/api/system/keys/issuance',body:{enabled:true,confirmation:'ENABLE KEY ISSUANCE'},button:'Resume key issuance'},pause_issuance:{phrase:'PAUSE KEY ISSUANCE',title:'Pause new API key issuance',description:'New API keys and team provisioning will be blocked. Existing active keys continue to work.',endpoint:'/api/system/keys/issuance',body:{enabled:false,confirmation:'PAUSE KEY ISSUANCE'},button:'Pause key issuance'}};
constructor(){this.restoreProviderHealth();effect(()=>{this.timeRange.range();if(this.auth.canRead())this.refresh()});effect(()=>{if(this.auth.isAdminAuthenticated())void this.loadSystemStatus();else this.system.set(null)})}
setRange(range:RangePreset){this.timeRange.setPreset(range)}
refresh(){const r=this.timeRange.range();this.loading.set(true);this.error.set('');this.dashboard.metrics(r.start,r.end).pipe(finalize(()=>this.loading.set(false))).subscribe({next:v=>this.metrics.set(v),error:e=>this.error.set(e?.error?.detail||e?.message||'Metrics could not be loaded.')})}
restoreProviderHealth(){try{const saved=JSON.parse(localStorage.getItem('tomato-provider-health')||'null');if(!saved||!Array.isArray(saved.providers)||Date.now()-Number(saved.checked_at)>86400000)return;this.providers.set(saved.providers);this.healthCheckedAt.set(Number(saved.checked_at))}catch{this.providers.set([]);this.healthCheckedAt.set(null)}}
checkProviders(){this.providerError.set('');this.providerLoading.set(true);this.dashboard.providerHealth().pipe(finalize(()=>this.providerLoading.set(false))).subscribe({next:r=>{const providers=Array.isArray(r.providers)?r.providers:[];this.providers.set(providers);const checkedAt=Date.now();this.healthCheckedAt.set(checkedAt);try{localStorage.setItem('tomato-provider-health',JSON.stringify({providers,checked_at:checkedAt}))}catch{}},error:e=>this.providerError.set(e?.error?.detail||e?.message||'Provider health check failed.')})}
toLocalInput(d:Date){const offset=d.getTimezoneOffset()*60000;return new Date(d.getTime()-offset).toISOString().slice(0,16)}
applyCustomRange(){const start=new Date(this.customStart()),end=new Date(this.customEnd());if(!this.customStart()||!this.customEnd()||Number.isNaN(start.getTime())||Number.isNaN(end.getTime())||start>=end){this.error.set('Choose a valid range with a start time before its end time.');return}this.timeRange.setRange(start,end,start.toLocaleString()+' – '+end.toLocaleString(),'');this.customOpen.set(false)}
requestChartMax(points:MetricSeriesPoint[]){return Math.max(1,...points.flatMap(p=>[Number(p.requests)||0,Number(p.errors)||0]))}
requestTotal(points:MetricSeriesPoint[]){return points.reduce((sum,p)=>sum+(Number(p.requests)||0),0)}
errorTotal(points:MetricSeriesPoint[]){return points.reduce((sum,p)=>sum+(Number(p.errors)||0),0)}
spendTotal(points:MetricSeriesPoint[]){return points.reduce((sum,p)=>sum+(Number(p.spend_inr)||0),0)}
spendChartMax(points:MetricSeriesPoint[]){return Math.max(1,...points.map(p=>Number(p.spend_inr)||0))}
hasSpendData(points:MetricSeriesPoint[]){return points.some(p=>(Number(p.spend_inr)||0)!==0)}
formatChartSpend(value:number){return Number(value||0).toLocaleString(undefined,{maximumFractionDigits:4})}
chartTimestamp(value:string|undefined){if(!value)return'';const date=new Date(value);return Number.isNaN(date.getTime())?'':date.toLocaleString()}
chartPoints(points:MetricSeriesPoint[],key:'requests'|'errors'|'spend_inr',max:number){return points.map((point,index)=>{const value=Number(point[key])||0;const x=38+(590*(points.length===1?0.5:index/(points.length-1)));const y=14+148*(1-value/max);return{x,y,value,label:point.label}})}
linePath(points:MetricSeriesPoint[],key:'requests'|'errors'|'spend_inr',max:number){return this.chartPoints(points,key,max).map((point,index)=>`${index?'L':'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')}
positiveTeamSpend(points:TeamSpendPoint[]){return points.filter(team=>Number(team.spend_inr)>0)}
maxTeamSpend(points:{spend_inr:number}[]){return Math.max(0,...points.map(p=>Number(p.spend_inr)||0))}
barWidth(value:number,max:number){return max>0?Math.max(value>0?1:0,Math.min(100,value/max*100)):0}
formatLatency(v:number|null|undefined){if(v===null||!Number.isFinite(Number(v)))return'—';return Number(v)<1000?Math.round(Number(v))+' ms':(Number(v)/1000).toFixed(2)+' s'}
formatInr(v:number){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v))}
async loadSystemStatus(){this.systemLoading.set(true);this.systemError.set('');try{this.system.set(await this.dashboard.systemStatus())}catch(e){this.systemError.set(e instanceof Error?e.message:'System status could not be loaded.')}finally{this.systemLoading.set(false)}}
requestAction(action:SystemAction){this.systemControlStatus.set('');this.pendingAction.set(action);this.confirmation.set('')}
cancelAction(){if(this.systemActionDialog?.open)this.systemActionDialog.close();this.pendingAction.set(null);this.confirmation.set('')}
async confirmAction(){const action=this.pendingAction();if(!action)return;const config=this.actionConfig[action];if(this.confirmation()!==config.phrase)return;this.systemLoading.set(true);this.systemError.set('');try{const result=await this.api.post<Record<string,unknown>>(config.endpoint,config.body);if(action==='disable_keys'){this.teamCredentials.clearAll();this.systemControlStatus.set(Number(result['disabled_count']||0)+' API keys disabled and new key issuance paused.')}else if(action==='enable_issuance'){this.systemControlStatus.set('New key issuance enabled. Previously disabled keys remain inactive.')}else{this.systemControlStatus.set(action==='pause'?'Gateway paused.':'Gateway resumed.')}this.toast.success(config.title+' completed.');this.cancelAction();await this.loadSystemStatus()}catch(e){this.systemError.set(e instanceof Error?e.message:'System action failed.')}finally{this.systemLoading.set(false)}}
}
