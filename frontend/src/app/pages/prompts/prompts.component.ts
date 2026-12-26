import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { UnsavedChangesService } from '../../core/services/unsaved-changes.service';

interface PromptVersion { version: number; template: string; active: number; created_at?: string; last_promoted_at?: string; }
interface ModelRecord { id: string; provider: string; default?: boolean; }
interface EvalCase { id: number; prompt: string; expected: string; }
interface EvalResult { version: number; provider: string; correct: boolean; latency_ms: number; cost_inr: number; }
interface EvalGroup { version: number; provider: string; cases: number; correct: number; latency: number; cost: number; }
interface PreflightProvider { provider: string; model?: string; status: string; detail?: string; }

@Component({
  selector: 'app-prompts',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatProgressBarModule],
  template: `
<section id="prompts-section" class="spa-view prompt-studio" aria-label="Prompt Studio">
  <div class="prompt-studio-header page-toolbar"><div class="prompt-studio-meta"><span class="m3-status-dot"></span><span>Changes are saved as immutable versions</span></div></div>
  @if(loading()){<p class="table-note">Loading prompt registry…</p>}
  @if(loadError()){<p class="inline-status status-error" role="alert">{{loadError()}}</p>}
  <nav class="prompt-stepper" role="tablist" aria-label="Prompt workflow">
    @for(step of steps;track step.id;let i=$index){
      <button class="prompt-step" type="button" role="tab" [id]="'promptStepTab'+step.id" [attr.data-prompt-step]="step.id"
        [class.is-current]="activeStep()===step.id" [class.is-complete]="stepCompleted(step.id)"
        [disabled]="!stepAvailable(step.id)" [attr.aria-selected]="activeStep()===step.id"
        [attr.aria-controls]="'promptStep'+step.id" (click)="setStep(step.id)" (keydown)="onStepKeydown($event,step.id)">
        <span class="step-index">{{step.id}}</span><span class="step-copy"><strong>{{step.title}}</strong><small>{{step.subtitle}}</small></span>
      </button>
      @if(i<steps.length-1){<span class="step-connector" aria-hidden="true"></span>}
    }
  </nav>

  @if(activeStep()===1){
    <section id="promptStep1" class="prompt-step-panel" role="tabpanel" aria-labelledby="promptStepTab1">
      <div class="prompt-step-intro"><div><span class="step-eyebrow">STEP 1 OF 4</span><h3>Choose or create a prompt</h3><p>Start with a prompt already in your registry, or create a new one. Then save its first version.</p></div><span class="step-help">You can return here at any time to create another version.</span></div>
      <div class="prompt-select-card"><label for="promptSelector">Prompt in this workspace
        <select id="promptSelector" [value]="selectedPrompt()" (change)="selectPrompt($any($event.target).value)">
          @for(name of promptNames();track name){<option [value]="name">{{name}}</option>}
          @if(!promptNames().length){<option value="">No prompts yet</option>}
        </select></label><button id="newPromptButton" mat-button class="secondary" type="button" (click)="showNewPrompt.set(!showNewPrompt())">＋ New prompt</button></div>
      @if(showNewPrompt()){
        <form id="newPromptForm" class="prompt-new-form" (submit)="createPrompt($event)"><label for="newPromptName">Prompt name
          <input id="newPromptName" maxlength="100" autocomplete="off" placeholder="e.g. refund-resolution" [value]="newPromptName()" (input)="newPromptName.set($any($event.target).value)" required>
          <small>Use a short, descriptive name. You can’t rename a prompt after creating versions.</small></label>
          <div class="button-row"><button mat-flat-button color="primary" type="submit">Create prompt</button><button id="cancelNewPrompt" mat-button class="secondary" type="button" (click)="showNewPrompt.set(false)">Cancel</button></div>
        </form>
      }
      <div id="promptEditor" class="prompt-stage-card workflow-anchor">
        <div class="stage-card-heading"><div><span class="section-kicker">PROMPT EDITOR</span><h4 id="promptEditorTitle">{{versions().length?'Create a new version':'Create the first version'}}</h4><p>Write the instruction your model should follow. Use placeholders for values supplied at request time.</p></div><span class="m3-chip">Versioned</span></div>
        <label for="template">Prompt template<textarea id="template" rows="12" spellcheck="false" [value]="template()" (input)="setTemplate($any($event.target).value)"></textarea></label>
        <div class="prompt-editor-hints"><span><strong>Tip</strong> Use <code>&#123;input&#125;</code> for the user or task input.</span><span>Saving creates a new immutable version.</span></div>
        @if(promptDirty()){<div id="unsavedBar" class="unsaved-bar" role="region" aria-live="polite"><span><strong>Unsaved changes</strong><span id="unsavedSummary">Prompt template has edits that are not saved as a version.</span></span><div class="button-row"><button id="discardChanges" mat-button class="secondary" type="button" (click)="discardPromptChanges()">Discard</button><button id="saveChanges" mat-button type="button" (click)="savePromptVersion()" [disabled]="savingPrompt()">Save version</button></div></div>}
        <div class="prompt-stage-actions"><p id="promptStatus" class="inline-status" role="status" aria-live="polite">{{promptStatus()}}</p><button mat-flat-button color="primary" id="savePromptVersionButton" type="button" (click)="savePromptVersion()" [disabled]="savingPrompt()||!selectedPrompt().trim()||!template().trim()">{{savingPrompt()?'Saving…':'Save version and continue →'}}</button></div>
      </div>
    </section>
  }

  @if(activeStep()===2){
    <section id="promptStep2" class="prompt-step-panel" role="tabpanel" aria-labelledby="promptStepTab2">
      <div class="prompt-step-intro"><div><span class="step-eyebrow">STEP 2 OF 4</span><h3>Manage prompt versions</h3><p>Every save creates a new version. Promote one version to make it the live prompt used by gateway requests.</p></div><span id="lastPromoted" class="step-help">{{lastPromoted()}}</span></div>
      <div class="prompt-stage-card"><div class="stage-card-heading"><div><span class="section-kicker">VERSION HISTORY</span><h4 id="promptVersionsTitle">Saved versions</h4><p>Review each version and see which one is currently active.</p></div><button mat-button class="secondary" type="button" (click)="setStep(1)">＋ Add version</button></div>
        <div id="prompts" class="prompt-version-list">
          @for(v of sortedVersions();track v.version){<div class="prompt-version-row"><span><strong>Version {{v.version}}</strong> · @if(v.active===1){<span class="trace-ok">Active</span>}@else{<span class="muted">Inactive</span>}</span>
            @if(v.active===1){<button mat-button class="secondary" type="button" disabled>Active</button>}@else{<button mat-button class="secondary" type="button" (click)="promoteVersion(v.version)" [disabled]="promoting()">Promote</button>}
          </div>}@empty{<p class="empty-state">No versions yet. Write a template and save it to create the first version.</p>}
        </div>
      </div>
      <div class="prompt-stage-footer"><button mat-button class="secondary" type="button" (click)="setStep(1)">← Back to prompt</button><div><span id="promptStep2Hint" class="step-footer-hint">{{versions().length>=2?'Two or more versions are saved. You can continue to compare.':'Save one more version to unlock comparison.'}}</span><button mat-flat-button color="primary" type="button" data-step-next="3" (click)="setStep(3)" [disabled]="!stepAvailable(3)">Continue to compare →</button></div></div>
    </section>
  }

  @if(activeStep()===3){
    <section id="promptStep3" class="prompt-step-panel" role="tabpanel" aria-labelledby="promptStepTab3">
      <div class="prompt-step-intro"><div><span class="step-eyebrow">STEP 3 OF 4</span><h3>Compare prompt versions</h3><p>Inspect two saved templates side by side before spending anything on model evaluation.</p></div><span class="m3-chip m3-chip-neutral">No model calls · No provider cost</span></div>
      <div id="promptComparisonPanel" class="prompt-stage-card workflow-anchor"><div class="stage-card-heading"><div><span class="section-kicker">SIDE-BY-SIDE REVIEW</span><h4>Prompt comparison</h4><p>Choose two different versions to review their instructions and changes.</p></div></div>
        <div id="promptComparison"><div class="prompt-compare-controls">
          <label>Baseline<select [value]="comparisonA()" (change)="comparisonA.set(+$any($event.target).value)">@for(v of sortedVersions();track v.version){<option [value]="v.version">Version {{v.version}}{{v.active===1?' · Active':''}}</option>}</select></label>
          <label>Compare with<select [value]="comparisonB()" (change)="comparisonB.set(+$any($event.target).value)">@for(v of sortedVersions();track v.version){<option [value]="v.version">Version {{v.version}}{{v.active===1?' · Active':''}}</option>}</select></label>
        </div>
        @if(comparisonReady()){<div class="prompt-diff"><h4>Version {{comparisonA()}} vs version {{comparisonB()}}</h4><div class="prompt-diff-grid">
          <article class="prompt-diff-panel"><h5>Version {{comparisonA()}}{{versionById(comparisonA())?.active===1?' · Active':''}}</h5><pre>{{versionById(comparisonA())?.template}}</pre></article>
          <article class="prompt-diff-panel"><h5>Version {{comparisonB()}}{{versionById(comparisonB())?.active===1?' · Active':''}}</h5><pre>{{versionById(comparisonB())?.template}}</pre></article>
        </div></div>}@else{<p class="table-note">Choose two different saved versions to compare prompt text.</p>}
        </div>
      </div>
      <div class="prompt-stage-footer"><button mat-button class="secondary" type="button" (click)="setStep(2)">← Back to versions</button><div><span id="promptStep3Hint" class="step-footer-hint">{{comparisonReady()?'Two distinct saved versions are selected and displayed.':'Save at least two versions, then choose two different versions to compare.'}}</span><button mat-flat-button color="primary" type="button" data-step-next="4" (click)="setStep(4)" [disabled]="!comparisonReady()">Continue to evaluation →</button></div></div>
    </section>
  }

  @if(activeStep()===4){
    <section id="promptStep4" class="prompt-step-panel" role="tabpanel" aria-labelledby="promptStepTab4">
      <div class="prompt-step-intro"><div><span class="step-eyebrow">STEP 4 OF 4</span><h3>Evaluate with providers</h3><p>Run the selected prompt versions against the same test cases and compare quality, speed and estimated cost.</p></div><span class="m3-chip m3-chip-neutral">Dataset is saved automatically</span></div>
      <div id="evalEditor" class="prompt-stage-card eval-editor-card workflow-anchor">
        <div class="eval-setup-grid">
          <div class="eval-field-block"><label for="evalVersionA">Baseline version<select id="evalVersionA" [value]="evalVersionA()" (change)="evalVersionA.set(+$any($event.target).value);evalCompleted.set(false)">@for(v of sortedVersions();track v.version){<option [value]="v.version">Version {{v.version}}{{v.active===1?' · Active':''}}</option>}</select></label><small>Usually the currently active version.</small></div>
          <div class="eval-field-block"><label for="evalVersionB">Candidate version<select id="evalVersionB" [value]="evalVersionB()" (change)="evalVersionB.set(+$any($event.target).value);evalCompleted.set(false)">@for(v of sortedVersions();track v.version){<option [value]="v.version">Version {{v.version}}{{v.active===1?' · Active':''}}</option>}</select></label><small>The version you want to test against the baseline.</small></div>
          <div id="evalModels" class="eval-field-block eval-provider-block"><div class="eval-field-label">Providers <span id="evalProviderCount">{{selectedProviders().length?selectedProviders().length+' selected':'Choose at least two'}}</span></div>
            @if(providersLoading()){<p class="table-note">Loading configured providers…</p>}
            @if(providersError()){<p class="inline-status status-error" role="alert">{{providersError()}}</p>}
            <div id="evalProviderChoices" class="eval-provider-choices">
              @for(provider of providers();track provider){<label class="eval-provider-option" [class.is-selected]="selectedProviders().includes(provider)"><input type="checkbox" [checked]="selectedProviders().includes(provider)" (change)="toggleProvider(provider,$any($event.target).checked)"><span class="eval-provider-copy"><strong>{{provider}}</strong><small>{{providerDefaultModel(provider)}}</small></span></label>}
              @empty{@if(!providersLoading()){<p class="empty-state">No providers are configured. Add provider credentials in Providers &amp; routing before running an evaluation.</p>}}
            </div><small class="field-hint">Only configured providers are shown. The evaluation uses each provider’s configured default model; credentials are checked before a run starts.</small>
          </div>
          <details class="dataset-options"><summary>Advanced dataset options <span>Optional</span></summary><label for="evalDatasetName">Dataset name<input id="evalDatasetName" [value]="datasetName()" (input)="setDatasetName($any($event.target).value)" placeholder="Generated automatically"><small class="field-hint">Leave blank to create a new automatically named dataset. Enter an existing name to reuse it.</small></label><div class="button-row"><button mat-button class="secondary" type="button" (click)="saveDataset()" [disabled]="savingDataset()||evaluationRunning()">Save test cases</button></div></details>
        </div>
        <div class="eval-cases-section"><div class="eval-section-heading"><div><h4>Test cases</h4><p>Each test input is inserted into <code>&#123;input&#125;</code>. The expected answer is used for a simple text-match score.</p></div><button mat-button class="secondary" type="button" (click)="addCase()">＋ Add test case</button></div>
          <div class="eval-case-list" id="evalCaseRows" aria-live="polite">
            @for(item of evalCases();track item.id){<div class="eval-case-row"><label>Test input<textarea rows="3" [value]="item.prompt" (input)="updateCase(item.id,'prompt',$any($event.target).value)" placeholder="e.g. Where is order ORD-123?" aria-label="Test input inserted into the &#123;input&#125; placeholder"></textarea></label><label>Expected answer<input [value]="item.expected" (input)="updateCase(item.id,'expected',$any($event.target).value)" placeholder="What should the model include?" aria-label="Expected answer"></label><button mat-button class="secondary remove-case" type="button" (click)="removeCase(item.id)" [attr.aria-label]="'Remove test case '+item.id">Remove</button></div>}
            @empty{<p class="empty-state">No test cases yet. Add at least one representative case to run an evaluation.</p>}
          </div><p class="field-hint">Add at least one complete test case. A small representative set is a good place to start.</p>
          @if(datasetDirty()){<div class="unsaved-bar" role="region" aria-live="polite"><span><strong>Unsaved dataset changes</strong><span>Test cases or dataset name have edits that are not saved.</span></span><div class="button-row"><button mat-button class="secondary" type="button" (click)="discardDatasetChanges()">Discard</button><button mat-button type="button" (click)="saveDataset()" [disabled]="savingDataset()">Save test cases</button></div></div>}
        </div>
        <div id="evalPromptPreviews" class="eval-prompt-previews" aria-live="polite"><div class="eval-preview-grid"><section class="eval-prompt-preview"><h4>Baseline · Version {{evalVersionA()}}</h4><pre>{{versionById(evalVersionA())?.template||'Select a saved prompt version.'}}</pre></section><section class="eval-prompt-preview"><h4>Compare with · Version {{evalVersionB()}}</h4><pre>{{versionById(evalVersionB())?.template||'Select a saved prompt version.'}}</pre></section></div></div>
        <div class="evaluation-run-bar"><div><strong>Ready to evaluate?</strong><span>We’ll validate providers, save your cases and start the run.</span></div><div class="button-row"><button mat-flat-button color="primary" id="runEvalButton" type="button" (click)="runEvaluation()" [disabled]="evaluationRunning()||!canEvaluate()">{{evaluationRunning()?'Comparing…':'Run evaluation'}}</button>@if(evaluationRunning()){<button mat-button class="secondary" id="cancelEvalButton" type="button" (click)="cancelEvaluation()" [disabled]="cancelling()">{{cancelling()?'Cancelling…':'Cancel run'}}</button>}</div></div>
        @if(evaluationRunning()){<mat-progress-bar mode="indeterminate"></mat-progress-bar>}
        <p id="evalStatus" class="inline-status" role="status" aria-live="polite">{{evalStatus()}}</p>
        @if(evalError()){<p class="inline-status status-error" role="alert">{{evalError()}}</p>}
        <div id="evalResult" class="eval-result">
          @if(evalGroups().length){<div class="eval-results-heading"><div><span class="section-kicker">{{evalPartial()?'PROGRESS':'RESULTS'}}</span><h4>{{evalPartial()?'Partial results':'Evaluation summary'}}</h4><p>{{evalResultCount()}} provider/version case result(s) {{evalPartial()?'completed so far':'completed'}}</p></div></div>
            <div class="eval-results-summary"><div><small>Overall match rate</small><strong>{{evalMatchRate()}}</strong></div><div><small>Completed results</small><strong>{{evalResultCount()}}</strong></div><div><small>Provider/version pairs</small><strong>{{evalGroups().length}}</strong></div></div>
            <div class="table-wrap"><table><thead><tr><th>Prompt version</th><th>Provider</th><th>Match rate</th><th>Avg latency</th><th>Estimated cost</th><th>Cases</th></tr></thead><tbody>@for(group of evalGroups();track group.version+':'+group.provider){<tr><td><strong>Version {{group.version}}</strong></td><td>{{group.provider}}</td><td>{{(100*group.correct/group.cases).toFixed(0)}}%</td><td>{{formatLatency(group.latency/group.cases)}}</td><td>{{formatInr(group.cost)}}</td><td>{{group.cases}}</td></tr>}</tbody></table></div>
          }@else{<p class="empty-state">No evaluation yet. Choose versions and providers, add test cases, then run.</p>}
        </div>
      </div>
      <div class="prompt-stage-footer"><button mat-button class="secondary" type="button" (click)="setStep(3)">← Back to comparison</button><div><span id="promptStep4Hint" class="step-footer-hint">{{readinessHint()}}</span><button mat-button class="secondary" type="button" (click)="startAnotherPrompt()">Start another prompt</button></div></div>
    </section>
  }
</section>`,
})
export class PromptsComponent {
  private readonly api=inject(ApiService);
  private readonly auth=inject(AuthService);
  private readonly toast=inject(ToastService);
  private readonly unsavedChanges=inject(UnsavedChangesService);
  readonly steps=[{id:1,title:'Choose prompt',subtitle:'Select or create'},{id:2,title:'Manage versions',subtitle:'Save and promote'},{id:3,title:'Compare prompts',subtitle:'Review changes'},{id:4,title:'Evaluate',subtitle:'Test providers'}];
  readonly loading=signal(false); readonly loadError=signal(''); readonly promptStatus=signal('Choose a prompt or create one to get started.');
  readonly evalStatus=signal('Results will appear here as each provider/case completes.'); readonly evalError=signal('');
  readonly promptNames=signal<string[]>([]); readonly selectedPrompt=signal(''); readonly newPromptName=signal(''); readonly showNewPrompt=signal(false);
  readonly template=signal('Resolve customer refund questions. Order context: {input}'); readonly versions=signal<PromptVersion[]>([]);
  readonly activeStep=signal(1); readonly promptDirty=signal(false); readonly savedPromptTemplate=signal('');
  readonly comparisonA=signal(0); readonly comparisonB=signal(0); readonly evalVersionA=signal(0); readonly evalVersionB=signal(0);
  readonly providers=signal<string[]>([]); readonly selectedProviders=signal<string[]>([]); readonly models=signal<ModelRecord[]>([]);
  readonly providersLoading=signal(false); readonly providersError=signal(''); readonly providerChoicesLoaded=signal(false);
  readonly datasetName=signal(''); readonly evalCases=signal<EvalCase[]>([]); readonly savedDatasetName=signal(''); readonly savedDatasetCases=signal<EvalCase[]>([]);
  readonly datasetDirty=signal(false); readonly savingPrompt=signal(false); readonly savingDataset=signal(false); readonly promoting=signal(false);
  readonly evaluationRunning=signal(false); readonly cancelling=signal(false); readonly activeEvalId=signal<string|number|null>(null);
  readonly evalResults=signal<EvalResult[]>([]); readonly evalPartial=signal(false); readonly evalCompleted=signal(false);
  private nextCaseId=1;

  readonly sortedVersions=computed(()=>[...this.versions()].sort((a,b)=>Number(a.version)-Number(b.version)));
  readonly comparisonReady=computed(()=>this.versions().length>=2&&this.comparisonA()>0&&this.comparisonB()>0&&this.comparisonA()!==this.comparisonB()&&this.versions().some(v=>Number(v.version)===this.comparisonA())&&this.versions().some(v=>Number(v.version)===this.comparisonB()));
  readonly lastPromoted=computed(()=>{const active=this.versions().find(v=>Number(v.active)===1);if(!active)return'No active version is promoted.';const timestamp=active.last_promoted_at||active.created_at;return(active.last_promoted_at?'Last promoted':'Promotion timestamp unavailable · active version created')+': '+(timestamp&&!Number.isNaN(new Date(timestamp).getTime())?new Date(timestamp).toLocaleString():'timestamp unavailable')});
  readonly evalGroups=computed<EvalGroup[]>(()=>{const groups=new Map<string,EvalGroup>();for(const r of this.evalResults()){const key=r.version+'|'+r.provider;const g=groups.get(key)||{version:Number(r.version),provider:r.provider,cases:0,correct:0,latency:0,cost:0};g.cases++;g.correct+=r.correct?1:0;g.latency+=Number(r.latency_ms)||0;g.cost+=Number(r.cost_inr)||0;groups.set(key,g)}return[...groups.values()]});
  readonly evalResultCount=computed(()=>this.evalGroups().reduce((s,g)=>s+g.cases,0));
  readonly evalMatchRate=computed(()=>{const groups=this.evalGroups(),total=groups.reduce((s,g)=>s+g.cases,0),correct=groups.reduce((s,g)=>s+g.correct,0);return total?(100*correct/total).toFixed(0)+'%':'—'});
  readonly casesComplete=computed(()=>this.evalCases().length>0&&this.evalCases().every(c=>c.prompt.trim()&&c.expected.trim()));
  readonly canEvaluate=computed(()=>this.comparisonReady()&&this.evalVersionA()>0&&this.evalVersionB()>0&&this.evalVersionA()!==this.evalVersionB()&&this.versions().some(v=>Number(v.version)===this.evalVersionA())&&this.versions().some(v=>Number(v.version)===this.evalVersionB())&&this.selectedProviders().length>=2&&this.selectedProviders().every(p=>this.providers().includes(p))&&this.casesComplete());
  readonly readinessHint=computed(()=>{if(this.versions().length<2)return'Save at least two prompt versions.';if(!this.comparisonReady())return'Choose two different versions in the comparison stage.';if(this.selectedProviders().length<2)return'Choose at least two configured providers.';if(!this.evalCases().length)return'Add at least one complete test case.';if(!this.casesComplete())return'Complete both fields in every test case.';return'Required evaluation inputs are complete.'});
  readonly hasUnsavedChanges=computed(()=>this.promptDirty()||this.datasetDirty());

  constructor(){effect(()=>{if(this.auth.canRead())void this.loadPrompts()});effect(()=>this.unsavedChanges.setDirty('prompts',this.hasUnsavedChanges()))}
  @HostListener('window:beforeunload',['$event']) beforeUnload(event:BeforeUnloadEvent):void{if(this.hasUnsavedChanges()){event.preventDefault();event.returnValue=''}}
  canDeactivate():boolean{const allowed=!this.hasUnsavedChanges()||window.confirm('You have unsaved prompt or dataset changes. Leave this page and discard them?');if(allowed)this.unsavedChanges.setDirty('prompts',false);return allowed}
  stepAvailable(step:number):boolean{return step===1||step===2&&this.versions().length>=1||step===3&&this.versions().length>=2||step===4&&this.comparisonReady()}
  stepCompleted(step:number):boolean{return step===1?this.versions().length>=1:step===2?this.versions().length>=2:step===3?this.comparisonReady():step===4&&this.evalCompleted()}
  onStepKeydown(event:KeyboardEvent,current:number){const available=this.steps.filter(step=>this.stepAvailable(step.id));const index=available.findIndex(step=>step.id===current);let targetIndex=-1;if(event.key==='ArrowRight')targetIndex=Math.min(available.length-1,index+1);else if(event.key==='ArrowLeft')targetIndex=Math.max(0,index-1);else if(event.key==='Home')targetIndex=0;else if(event.key==='End')targetIndex=available.length-1;if(targetIndex>=0){event.preventDefault();const target=available[targetIndex];this.setStep(target.id);queueMicrotask(()=>{if(typeof document!=='undefined')document.getElementById('promptStepTab'+target.id)?.focus()})}}
setStep(step:number):void{if(!this.stepAvailable(step)){const msg=step===2?'Save the first prompt version before continuing.':step===3?'Save at least two versions before comparing.':'Choose two different saved versions in the comparison stage before evaluating.';this.promptStatus.set(msg);this.evalStatus.set(msg);return}this.activeStep.set(step);if(step===4)void this.ensureProviderChoices()}

  async loadPrompts():Promise<void>{if(!this.auth.canRead()||this.loading())return;this.loading.set(true);this.loadError.set('');try{const d=await this.api.get<{prompts?:string[]}>('/api/prompts');const names=Array.isArray(d.prompts)?d.prompts:[],current=this.selectedPrompt(),next=[...names];if(current&&!next.includes(current))next.push(current);this.promptNames.set(next);const name=current&&next.includes(current)?current:next[0]||'';this.selectedPrompt.set(name);if(name)await this.loadPromptVersions(name);else this.resetPromptState()}catch(e){this.loadError.set(e instanceof Error?e.message:String(e))}finally{this.loading.set(false)}}
  async selectPrompt(name:string):Promise<void>{if(!name||name===this.selectedPrompt())return;if(this.promptDirty()&&!window.confirm('Discard unsaved prompt edits and switch prompts?'))return;this.selectedPrompt.set(name);this.promptDirty.set(false);this.evalCompleted.set(false);await this.loadPromptVersions(name)}
  async createPrompt(event:Event):Promise<void>{event.preventDefault();const name=this.newPromptName().trim();if(!name||name.length>100){this.promptStatus.set('Prompt names must contain 1–100 characters.');return}if(this.promptDirty()&&!window.confirm('Discard unsaved prompt edits before starting another prompt?'))return;if(this.promptNames().includes(name)){this.showNewPrompt.set(false);this.newPromptName.set('');await this.selectPrompt(name);this.promptStatus.set('That prompt already exists; it is now selected.');return}this.promptNames.update(a=>[...a,name]);this.selectedPrompt.set(name);this.versions.set([]);this.template.set('');this.savedPromptTemplate.set('');this.promptDirty.set(false);this.comparisonA.set(0);this.comparisonB.set(0);this.evalVersionA.set(0);this.evalVersionB.set(0);this.evalCompleted.set(false);this.showNewPrompt.set(false);this.newPromptName.set('');this.promptStatus.set('New prompt "'+name+'" selected. Write a template and save its first version.');this.setStep(1)}
  setTemplate(value:string):void{this.template.set(value);this.promptDirty.set(value!==this.savedPromptTemplate());this.evalCompleted.set(false)}
  discardPromptChanges():void{this.template.set(this.savedPromptTemplate());this.promptDirty.set(false);this.promptStatus.set('Unsaved prompt edits discarded.')}
  async savePromptVersion():Promise<void>{const name=this.selectedPrompt().trim(),template=this.template();if(!name){this.promptStatus.set('Choose or create a prompt before saving a version.');return}if(!template.trim()){this.promptStatus.set('Enter a prompt template before saving.');return}this.savingPrompt.set(true);this.promptStatus.set('Saving immutable prompt version…');try{const d=await this.api.post<{version:number}>('/api/prompts/'+encodeURIComponent(name),{template});this.promptDirty.set(false);this.evalCompleted.set(false);await this.loadPrompts();await this.loadPromptVersions(name);this.promptStatus.set('Saved version '+d.version+'.');this.setStep(2);this.toast.success('Prompt version '+d.version+' saved.')}catch(e){this.promptStatus.set(e instanceof Error?e.message:String(e))}finally{this.savingPrompt.set(false)}}
  async promoteVersion(version:number):Promise<void>{if(!this.selectedPrompt()||this.versions().some(v=>v.version===version&&v.active===1))return;this.promoting.set(true);try{await this.api.post('/api/prompts/'+encodeURIComponent(this.selectedPrompt())+'/'+version+'/promote',{});this.promptStatus.set('Promoted version '+version+'.');await this.loadPromptVersions(this.selectedPrompt());this.toast.success('Prompt version '+version+' promoted.')}catch(e){this.promptStatus.set(e instanceof Error?e.message:String(e))}finally{this.promoting.set(false)}}
  async ensureProviderChoices():Promise<void>{if(this.providerChoicesLoaded()||this.providersLoading())return;this.providersLoading.set(true);this.providersError.set('');try{const d=await this.api.get<{providers?:string[]}>('/api/eval/providers'),providers=Array.isArray(d.providers)?d.providers:[];this.providers.set(providers);try{const m=await this.api.get<{models?:ModelRecord[]}>('/api/models');this.models.set(Array.isArray(m.models)?m.models:[])}catch{this.models.set([])}const selected=this.selectedProviders().filter(p=>providers.includes(p));this.selectedProviders.set(selected.length?selected:providers.slice(0,2));this.providerChoicesLoaded.set(true)}catch(e){this.providersError.set(e instanceof Error?e.message:String(e))}finally{this.providersLoading.set(false)}}
  toggleProvider(provider:string,checked:boolean):void{this.selectedProviders.update(v=>checked?[...new Set([...v,provider])]:v.filter(x=>x!==provider));this.evalCompleted.set(false)}
  providerDefaultModel(provider:string):string{const id=this.models().find(m=>m.provider===provider&&m.default)?.id;return id?'Default model · '+id:'Configured default model'}
  versionById(version:number):PromptVersion|undefined{return this.versions().find(v=>Number(v.version)===Number(version))}
  addCase():void{this.evalCases.update(a=>[...a,{id:this.nextCaseId++,prompt:'',expected:''}]);this.datasetDirty.set(true);this.evalCompleted.set(false)}
  updateCase(id:number,field:'prompt'|'expected',value:string):void{this.evalCases.update(a=>a.map(c=>c.id===id?{...c,[field]:value}:c));this.datasetDirty.set(true);this.evalCompleted.set(false)}
  removeCase(id:number):void{this.evalCases.update(a=>a.filter(c=>c.id!==id));this.datasetDirty.set(true);this.evalCompleted.set(false)}
  setDatasetName(value:string):void{this.datasetName.set(value);this.datasetDirty.set(value!==this.savedDatasetName());this.evalCompleted.set(false)}
  discardDatasetChanges():void{this.datasetName.set(this.savedDatasetName());this.evalCases.set(this.savedDatasetCases().map(c=>({...c})));this.datasetDirty.set(false);this.evalStatus.set('Unsaved dataset edits discarded.')}
  async saveDataset():Promise<boolean>{this.savingDataset.set(true);try{const cases=this.collectCases(),name=this.datasetName().trim()||this.generateDatasetName();this.datasetName.set(name);const d=await this.api.put<{name:string;cases:number}>('/api/eval/datasets/'+encodeURIComponent(name),{cases});this.saveDatasetSnapshot();this.evalStatus.set('Saved dataset "'+d.name+'" with '+d.cases+' case(s).');this.toast.success('Evaluation dataset saved.');return true}catch(e){this.evalStatus.set(e instanceof Error?e.message:String(e));return false}finally{this.savingDataset.set(false)}}
  async runEvaluation():Promise<void>{if(!this.canEvaluate()||this.evaluationRunning()){this.evalStatus.set(this.readinessHint());return}this.evalCompleted.set(false);this.evaluationRunning.set(true);this.evalPartial.set(false);this.evalResults.set([]);this.evalError.set('');this.evalStatus.set('Checking provider credentials and API readiness before starting…');try{const models=[...new Set(this.selectedProviders().map(x=>x.trim().toLowerCase()).filter(Boolean))],versions=[Number(this.evalVersionA()),Number(this.evalVersionB())];this.collectCases();const pre=await this.api.requestWithTimeout<{providers?:PreflightProvider[]}>('GET','/api/eval/preflight?providers='+encodeURIComponent(models.join(',')),undefined,12000);const blocked=(pre.providers||[]).filter(p=>p.status!=='healthy');if(blocked.length)throw new Error(blocked.map(p=>p.provider+' ('+(p.model||'configured model')+'): '+(p.detail||p.status)).join(' · '));const dataset=this.datasetName().trim()||this.generateDatasetName();this.datasetName.set(dataset);let exists=false;if(!this.datasetDirty()){try{await this.api.requestWithTimeout('GET','/api/eval/datasets/'+encodeURIComponent(dataset),undefined,5000);exists=true;this.saveDatasetSnapshot()}catch(e){const message=e instanceof Error?e.message:String(e);if(!/not found|404/i.test(message))throw e}}if(!exists||this.datasetDirty()){if(!(await this.saveDataset()))throw new Error('Could not save the evaluation dataset. Fix the dataset error and retry.')}const started=await this.api.requestWithTimeout<{id:string|number}>('POST','/api/evals',{name:this.selectedPrompt().trim(),models,versions,dataset},15000);this.activeEvalId.set(started.id);this.evalStatus.set('Evaluation #'+started.id+' started. Results will appear here automatically.');await this.pollEvaluation(started.id,120)}catch(e){const message=e instanceof Error?e.message:String(e);this.evalStatus.set(message);this.evalError.set(message);this.evalPartial.set(this.evalResults().length>0);this.toast.error('Evaluation stopped: '+message)}finally{this.activeEvalId.set(null);this.evaluationRunning.set(false);this.cancelling.set(false)}}
  async cancelEvaluation():Promise<void>{const id=this.activeEvalId();if(id===null||this.cancelling())return;this.cancelling.set(true);this.evalStatus.set('Cancellation requested. Waiting for the evaluation to stop.');try{await this.api.requestWithTimeout('DELETE','/api/evals/'+id,undefined,10000)}catch(e){this.cancelling.set(false);this.evalStatus.set('Could not cancel the evaluation: '+(e instanceof Error?e.message:String(e))+'. The run will still stop when its timeout is reached.')}}
  startAnotherPrompt():void{if(this.hasUnsavedChanges()&&!this.canDeactivate())return;this.selectedPrompt.set('');this.versions.set([]);this.template.set('');this.savedPromptTemplate.set('');this.promptDirty.set(false);this.comparisonA.set(0);this.comparisonB.set(0);this.evalVersionA.set(0);this.evalVersionB.set(0);this.evalCases.set([]);this.datasetName.set('');this.datasetDirty.set(false);this.evalResults.set([]);this.evalCompleted.set(false);this.promptStatus.set('Choose a prompt or create one to get started.');this.setStep(1)}
  formatLatency(v:number):string{return v>=1000?(v/1000).toFixed(2)+' s':Math.round(v)+' ms'}
  formatInr(v:number):string{if(!Number.isFinite(v))return'—';if(Math.abs(v)<.0000005&&v!==0)return'<₹0.000001';if(Math.abs(v)<.01&&v!==0)return'₹'+v.toFixed(6);return'₹'+v.toFixed(2)}

  private async loadPromptVersions(name:string):Promise<void>{try{const d=await this.api.get<PromptVersion[]|{versions?:PromptVersion[]}>('/api/prompts/'+encodeURIComponent(name)),list=Array.isArray(d)?d:(Array.isArray(d.versions)?d.versions:[]);this.versions.set(list);this.evalCompleted.set(false);if(!list.length){this.template.set('');this.savedPromptTemplate.set('');this.promptDirty.set(false);this.comparisonA.set(0);this.comparisonB.set(0);this.evalVersionA.set(0);this.evalVersionB.set(0);this.promptStatus.set('No versions yet. Write a template and save it to create the first version.');return}if(!this.promptDirty()){const latest=[...list].sort((a,b)=>b.version-a.version)[0];this.template.set(latest.template||'');this.savedPromptTemplate.set(latest.template||'')}const sorted=[...list].sort((a,b)=>a.version-b.version),active=list.find(v=>Number(v.active)===1),base=active?.version||sorted[0].version,candidate=[...sorted].reverse().find(v=>v.version!==base)?.version||0;if(!this.comparisonA()||!list.some(v=>v.version===this.comparisonA()))this.comparisonA.set(base);if(!this.comparisonB()||!list.some(v=>v.version===this.comparisonB())||this.comparisonB()===this.comparisonA())this.comparisonB.set(candidate);if(!this.evalVersionA()||!list.some(v=>v.version===this.evalVersionA()))this.evalVersionA.set(base);if(!this.evalVersionB()||!list.some(v=>v.version===this.evalVersionB())||this.evalVersionB()===this.evalVersionA())this.evalVersionB.set(candidate)}catch(e){this.versions.set([]);this.promptStatus.set(e instanceof Error?e.message:String(e))}}
  private resetPromptState():void{this.versions.set([]);this.template.set('');this.savedPromptTemplate.set('');this.promptDirty.set(false);this.comparisonA.set(0);this.comparisonB.set(0);this.evalVersionA.set(0);this.evalVersionB.set(0);this.promptStatus.set('Create a prompt to begin the registry.')}
  private collectCases():Array<{prompt:string;expected:string}>{const cases=this.evalCases();if(!cases.length)throw new Error('Add at least one evaluation case.');return cases.map((c,i)=>{const prompt=c.prompt.trim(),expected=c.expected.trim();if(!prompt||!expected)throw new Error('Complete both fields for evaluation case '+(i+1)+'.');return{prompt,expected}})}
  private async pollEvaluation(id:string|number,remaining:number):Promise<void>{let failures=0;for(let i=0;i<remaining;i++){let run:{status:string;result?:EvalResult[];error?:string};try{run=await this.api.requestWithTimeout('GET','/api/evals/'+id,undefined,8000);failures=0}catch(e){failures++;if(failures>=5)throw new Error('Lost contact with evaluation #'+id+' after 5 attempts. The run may have stopped; retry the comparison. (Last error: '+(e instanceof Error?e.message:String(e))+')');this.evalStatus.set('Reconnecting to the evaluation worker… ('+failures+'/5)');await new Promise(r=>setTimeout(r,1500));continue}if(run.status==='completed'){this.evalResults.set(Array.isArray(run.result)?run.result:[]);this.evalPartial.set(false);this.evalCompleted.set(true);this.evalStatus.set('Evaluation #'+id+' completed. Results are ready below.');this.toast.success('Evaluation completed.');return}if(run.status==='failed'){if(Array.isArray(run.result)&&run.result.length){this.evalResults.set(run.result);this.evalPartial.set(true)}throw new Error(run.error||'Evaluation failed without a reported error. Check the application logs.')}if(run.status==='cancelled')throw new Error('Evaluation #'+id+' was cancelled. You can change the settings and run it again.');if(Array.isArray(run.result)&&run.result.length){this.evalResults.set(run.result);this.evalPartial.set(true);this.evalStatus.set('Evaluation #'+id+' is '+run.status+'. '+run.result.length+' result(s) completed so far.')}else this.evalStatus.set('Evaluation #'+id+' is '+run.status+'. Waiting for the first result…');await new Promise(r=>setTimeout(r,1500))}throw new Error('Evaluation #'+id+' exceeded the 3-minute wait limit. The run may still be processing on the server; check it again shortly.')}
  private saveDatasetSnapshot():void{this.savedDatasetName.set(this.datasetName());this.savedDatasetCases.set(this.evalCases().map(c=>({...c})));this.datasetDirty.set(false)}
  private generateDatasetName():string{const d=new Date(),stamp=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('');return'eval-'+stamp+'-'+Math.floor(100000+Math.random()*900000)}
}
