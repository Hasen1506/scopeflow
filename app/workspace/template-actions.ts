import type {Dispatch,SetStateAction} from 'react';
import type {Scope} from '@/lib/scope';
import type {useConfirm} from '../a11y';
import {api,post} from '../ui';
import type {Tpl} from './types';

type Ctx={draft:Scope;fromTemplate:Tpl|null;tplName:string;confirm:ReturnType<typeof useConfirm>[0];setBusy:(b:boolean)=>void;setError:(e:string)=>void;setNotice:(n:string)=>void;
 setLibrary:Dispatch<SetStateAction<Tpl[]>>;setFromTemplate:(t:Tpl|null)=>void;setTplOpen:(o:boolean)=>void;setTplName:(n:string)=>void};

/** Saving and deleting the owner's own templates, for the current render (moved verbatim from useWorkspace, L8). */
export function templateActions({draft,fromTemplate,tplName,confirm,setBusy,setError,setNotice,setLibrary,setFromTemplate,setTplOpen,setTplName}:Ctx){
 async function saveTemplate(update:boolean){const content={...draft,fee:Number.isFinite(draft.fee)?draft.fee:0,revisions:Number.isFinite(draft.revisions)?draft.revisions:0};setBusy(true);setError('');try{const r=update&&fromTemplate&&!fromTemplate.builtin?await api(`/api/templates/${fromTemplate.id}`,{...post({content,...(tplName.trim()?{name:tplName.trim()}:{})}),method:'PUT'}):await api('/api/templates',post({name:tplName.trim(),content}));setLibrary(l=>[...l.filter(x=>x.id!==r.template.id),r.template]);setFromTemplate(r.template);setTplOpen(false);setTplName('');setNotice(update?`Template “${r.template.name}” updated.`:`Saved as template “${r.template.name}”.`);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 // UX-C41: deleting a template is confirmed in an in-app dialog (themed, focus-trapped), not window.confirm.
 async function deleteTemplate(t:Tpl){if(t.builtin||!(await confirm({title:`Delete your template “${t.name}”?`,body:'Scopes made from it are not affected.',consequence:'The template is removed from your library for good.',confirmLabel:'Delete template',cancelLabel:'Keep it',danger:true})))return;setBusy(true);setError('');try{await api(`/api/templates/${t.id}`,{method:'DELETE',headers:{'Content-Type':'application/json'}});setLibrary(l=>l.filter(x=>x.id!==t.id));if(fromTemplate?.id===t.id)setFromTemplate(null);setNotice(`Template “${t.name}” deleted.`);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return {saveTemplate,deleteTemplate};
}
