import {day,plus,rateContact} from './core.js';
export function sampleRows(){
  const today=day();
  const rows=[
    ['lan','星港 · 蓝帆','X',['航模小组','同伴'],68],
    ['tao','纸岛 · 桃墨','Y',['纸艺社'],110],
    ['yun','浮桥 · 云栖','Z',['航模小组','纸艺社'],210],
    ['bei','月台 · 北辰','',['老师'],8],
    ['lu','雾丘 · 鹿铃','',['纸艺社'],4]
  ].map(([id,name,rating,tags,days])=>{
    const date=plus(today,-days);
    const value=rateContact({name,tags,createdDay:date,lastContact:date,lastSummary:'一起讨论展览方案',tier:'regular',background:'在星港手作展相识'},rating,date);
    if(id==='lan'){value.birthday={calendar:'solar',month:Number(today.slice(5,7)),day:Number(today.slice(8))};value.birthdayReminder=true;}
    return {kind:'contact',id,value};
  });
  rows.push({kind:'interaction',id:'meeting',value:{contactId:'lan',date:plus(today,-68),type:'contact',summary:'一起讨论展览方案'}});
  for(const [id,contactId,direction,amountCents] of [['lunch','lan','received',6500],['gift','tao','given',null]]){
    rows.push({id,kind:'favor',value:{contactId,direction,amountCents,category:'meal',date:plus(today,-9),note:'展览结束后的晚餐'}});
  }
  return rows.map(r=>({...r,deleted:false,version:crypto.randomUUID()}));
}
