import { Injectable, signal } from '@angular/core';
interface StoredTeamKey{key:string;keyId?:number}
@Injectable({providedIn:'root'})
export class TeamCredentialStore{
 private readonly keys=new Map<number,StoredTeamKey>();
 readonly preferredTeamId=signal<number|null>(null);
 set(teamId:number,key:string,keyId?:number):void{if(Number.isFinite(teamId)&&key.trim())this.keys.set(teamId,{key:key.trim(),keyId})}
 get(teamId:number):string|undefined{return this.keys.get(teamId)?.key}
 getKeyId(teamId:number):number|undefined{return this.keys.get(teamId)?.keyId}
 setPreferredTeam(teamId:number|null):void{this.preferredTeamId.set(teamId!==null&&this.keys.has(teamId)?teamId:null)}
 remove(teamId:number,keyId?:number):void{const stored=this.keys.get(teamId);if(!stored)return;if(keyId===undefined||stored.keyId===undefined||stored.keyId===keyId){this.keys.delete(teamId);if(this.preferredTeamId()===teamId)this.preferredTeamId.set(null)}}
 clearAll():void{this.keys.clear();this.preferredTeamId.set(null)}
 has(teamId:number):boolean{return this.keys.has(teamId)}
 entries():Array<{teamId:number}>{return [...this.keys.keys()].map(teamId=>({teamId}))}
}