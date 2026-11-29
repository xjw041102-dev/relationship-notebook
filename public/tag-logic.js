export const STARTER_TAGS=[];
export function cleanTag(value){const tag=String(value??'').trim();if(!tag||tag.length>60||/[,，\n\r]/.test(tag))throw Error('标签请填写 1–60 个字，一次建立一个。');return tag;}
export function uniqueTags(tags){return [...new Set(tags.map(cleanTag))];}
export function tagLibrary(settings,contacts){return uniqueTags([...(settings.tagLibrary??STARTER_TAGS),...contacts.flatMap(c=>c.value.tags||[])]);}
export function tagGroup(tag){return ['大学','高中','同事'].includes(tag)?'圈子':['老师','辅导员','研究生'].includes(tag)?'身份':['技术','艺术'].includes(tag)?'领域':'自定义';}
export function planTags(rows,ids,add=[],remove=[]){const wanted=new Set(ids),removed=new Set(remove),adds=uniqueTags(add);return rows.filter(r=>r.kind==='contact'&&!r.deleted&&wanted.has(r.id)).flatMap(r=>{const tags=uniqueTags([...(r.value.tags||[]).filter(t=>!removed.has(t)),...adds]);if(tags.length>30)throw Error(`${r.value.name}的标签超过 30 个，请先移除一些。`);return JSON.stringify(tags)===JSON.stringify(r.value.tags||[])?[]:[{kind:'contact',id:r.id,value:{...r.value,tags}}];});}

export function planLibraryEdit(rows,settings,library,removed=[]){
 const removedSet=new Set(uniqueTags(removed));
 const contacts=rows.filter(r=>r.kind==='contact'&&!r.deleted);
 const tags=uniqueTags([...tagLibrary(settings,contacts),...library]).filter(t=>!removedSet.has(t));
 const changes=planTags(rows,contacts.map(c=>c.id),[],[...removedSet]);
 if(JSON.stringify(tags)!==JSON.stringify(settings.tagLibrary??STARTER_TAGS))changes.push({kind:'settings',id:'main',value:{...settings,tagLibrary:tags}});
 return changes;
}
