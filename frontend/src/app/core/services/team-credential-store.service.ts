import { Injectable, signal } from '@angular/core';

export interface TeamCredentialRecord { id:string; teamId:number; keyId?:number; label:string }
interface StoredTeamKey extends TeamCredentialRecord { key:string }

@Injectable({providedIn:'root'})
export class TeamCredentialStore {
  private readonly records = new Map<string, StoredTeamKey>();
  private sequence = 0;
  readonly activeCredentialId = signal<string|null>(null);
  readonly preferredTeamId = signal<number|null>(null);

  set(teamId:number,key:string,keyId?:number,label?:string):string {
    if(!Number.isFinite(teamId)||!key.trim())return '';
    const normalized=key.trim();
    const existing=[...this.records.values()].find(item=>item.teamId===teamId&&item.key===normalized);
    if(existing){if(keyId!==undefined)existing.keyId=keyId;if(label?.trim())existing.label=label.trim();return existing.id}
    const id=String(++this.sequence);
    this.records.set(id,{id,teamId,key:normalized,keyId,label:label?.trim()||'Team #'+teamId+' key'});
    return id;
  }
  setActiveCredential(id:string|null):void {
    const record=id?this.records.get(id):undefined;
    this.activeCredentialId.set(record?.id||null);
    this.preferredTeamId.set(record?.teamId??null);
  }
  setPreferredTeam(teamId:number|null):void {
    if(teamId===null){this.setActiveCredential(null);return}
    const active=this.activeCredentialId()?this.records.get(this.activeCredentialId()!):undefined;
    const record=active?.teamId===teamId?active:[...this.records.values()].reverse().find(item=>item.teamId===teamId);
    this.setActiveCredential(record?.id||null);
  }
  get(teamId:number):string|undefined {
    const active=this.activeCredentialId()?this.records.get(this.activeCredentialId()!):undefined;
    if(active?.teamId===teamId)return active.key;
    return [...this.records.values()].reverse().find(item=>item.teamId===teamId)?.key;
  }
  getCredential(id:string):string|undefined{return this.records.get(id)?.key}
  getRecordForTeam(teamId:number):TeamCredentialRecord|undefined {
    const active=this.activeCredentialId()?this.records.get(this.activeCredentialId()!):undefined;
    const record=active?.teamId===teamId?active:[...this.records.values()].reverse().find(item=>item.teamId===teamId);
    return record?{id:record.id,teamId:record.teamId,keyId:record.keyId,label:record.label}:undefined;
  }
  getKeyId(teamId:number):number|undefined {
    const active=this.activeCredentialId()?this.records.get(this.activeCredentialId()!):undefined;
    if(active?.teamId===teamId)return active.keyId;
    return [...this.records.values()].reverse().find(item=>item.teamId===teamId)?.keyId;
  }
  getRecord(id:string):TeamCredentialRecord|undefined {
    const record=this.records.get(id);
    if(!record)return undefined;
    return {id:record.id,teamId:record.teamId,keyId:record.keyId,label:record.label};
  }
  remove(teamId:number,keyId?:number):void {
    const removed:string[]=[];
    for(const record of this.records.values())if(record.teamId===teamId&&(keyId===undefined||record.keyId===keyId)){this.records.delete(record.id);removed.push(record.id)}
    if(removed.includes(this.activeCredentialId()||''))this.setPreferredTeam(teamId);
  }
  removeRecord(id:string):void {
    const record=this.records.get(id);if(!record)return;
    this.records.delete(id);
    if(this.activeCredentialId()===id)this.setPreferredTeam(record.teamId);
  }
  clearAll():void{this.records.clear();this.setActiveCredential(null)}
  has(teamId:number):boolean{return [...this.records.values()].some(item=>item.teamId===teamId)}
  entries():TeamCredentialRecord[]{return [...this.records.values()].map(({id,teamId,keyId,label})=>({id,teamId,keyId,label}))}
}