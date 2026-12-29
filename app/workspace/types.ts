import {formatMoney,type Scope} from '@/lib/scope';
import type {Insights} from '@/lib/insights';

/** A scope still unanswered after this many days gets a gentle "worth a nudge" on its card. */
export const STALE_DAYS=5;
export const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export type OvProject={project_id:string;/** You are the one paying (MON-14). */sender_pays?:boolean;/** They said a payment you recorded has not arrived. */ payment_missing?:boolean;/** Something was recorded as handed over and not refused. */ delivered?:boolean;version:number;in_force:number|null;currency:string;quoted_fee:number;quoted_total:number;agreed_fee:number|null;agreed_total:number|null;pending_changes:number;pending_value:number;approved_changes:number;deposit_due:number|null;/** Payments the client reported and you have not confirmed yet. */claims:{count:number;amount:number;currency:string;/** Claims in another currency than the agreement's. */more?:{count:number;amount:number;currency:string}[]}|null;open_requests?:number;delivery_objected:boolean;/** They owe you money and their page shows no way to pay it. */no_pay_details?:boolean;/** Questions still being settled, by whose turn it is. */points_you?:number;points_them?:number;/** Invoices past their date and still open. */late?:{amount:number;days:number};/** The agreed date, changes included. */due?:string|null;paid:number;balance:number|null;last_sent:string|null;reminders:number;viewed:{first:string;last:string;count:number}|null};
export type Overview={projects:OvProject[];insights:Insights;online_deposits:boolean};
export const moneyMap=(m:Record<string,number>)=>Object.entries(m).filter(([,v])=>v).map(([c,v])=>formatMoney(v,c)).join(' + ')||'—';

export type Tpl={id:string;name:string;content:Scope;builtin:boolean;/** Starters: what to look at first, said to the creator only. */ check?:string};
/** One countersigner's own link (WS-02 `cosign_links`, browser sessions only). */
export type CosignLink={cosigner_id:string;role:string;to:string|null;cosign_path:string};
