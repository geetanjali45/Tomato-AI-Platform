import { Injectable } from '@angular/core';
interface StoredTeamKey{key:string;keyId?:number}
@Injectable({providedIn:'root'})
export class TeamCredentialStore{
 private readonly keys=new Map<number,StoredTeamKey>();
 set(teamId:number,key:string,keyId?:number):void{if(Number.isFinite(teamId)&&key.trim())this.keys.set(teamId,{key:key.trim(),keyId})}
 get(teamId:number):string|undefined{return this.keys.get(teamId)?.key}
 getKeyId(teamId:number):number|undefined{return this.keys.get(teamId)?.keyId}
 remove(teamId:number,keyId?:number):void{const stored=this.keys.get(teamId);if(!stored)return;if(keyId===undefined||stored.keyId===undefined||stored.keyId===keyId)this.keys.delete(teamId)}
 clearAll():void{this.keys.clear()}
 has(teamId:number):boolean{return this.keys.has(teamId)}
 entries():Array<{teamId:number}>{return [...this.keys.keys()].map(teamId=>({teamId}))}
}