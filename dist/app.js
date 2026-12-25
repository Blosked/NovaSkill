import {months,funnels,scenarios,format,calculate} from './model.mjs';
const $=id=>document.getElementById(id);
let selectedMonth=2, selectedFunnel='hot', scenario='normal';
const setPressed=(root,attr,value)=>root.querySelectorAll('button[data-'+attr+']').forEach(button=>{
  const active=button.dataset[attr]===String(value);
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',String(active));
});
const buttonGroup=(id,attr,handler)=>$(id).addEventListener('click',event=>{
  const button=event.target.closest('button[data-'+attr+']');
  if(button) handler(button.dataset[attr]);
});
const chart=(type,id)=>{
  const max=type==='warm'?200:20;
  $(id).replaceChildren(...months.map((month,i)=>{
    const row=document.createElement('div');
    row.className='bar-row'+(selectedMonth===i?' selected':'');
    row.innerHTML='<span>'+month.name+'</span><div class="bar-track" aria-hidden="true"><div class="bar-fill '+type+'" style="width:'+month[type]/max*100+'%"></div></div><strong>'+month[type]+'</strong>';
    return row;
  }));
};
function renderMonth(){
  const m=months[selectedMonth];
  setPressed($('month-control'),'month',selectedMonth);
  $('warm-value').textContent=m.warm;
  $('hot-value').textContent=m.hot;
  $('ratio-value').innerHTML=format(m.warm/m.hot)+'<span class="unit"> : 1</span>';
  ['warm','hot'].forEach(type=>{
    const growth=(m[type]/months[0][type]-1)*100;
    $(type+'-growth').textContent=selectedMonth===0?'База': '+'+format(growth)+'%';
    $(type+'-growth-label').textContent=selectedMonth===0?'для сравнения':'к июню';
  });
  $('ratio-label').textContent=m.name+' · отношение потоков';
  $('chart-period').textContent='Выбран '+m.selected;
  chart('warm','warm-chart');
  chart('hot','hot-chart');
}
buttonGroup('month-control','month',value=>{selectedMonth=Number(value);renderMonth()});
const stageNames=['Исходные контакты','Начали диалог','Оформили заказ или внесли деньги','Полностью оплатили за 14 дней'];
function renderFunnel(){
  setPressed($('funnel-control'),'funnel',selectedFunnel);
  const funnel=funnels[selectedFunnel];
  $('funnel-source').textContent=funnel.title;
  $('funnel-bars').replaceChildren(...funnel.counts.map((count,i)=>{
    const stage=document.createElement('div');stage.className='funnel-stage';
    stage.innerHTML='<div class="funnel-row"><span>'+stageNames[i]+'</span><strong>'+count+'%</strong></div><div class="funnel-track" aria-hidden="true"><div class="funnel-fill '+selectedFunnel+'" style="width:'+count+'%"></div></div>';
    return stage;
  }));
}
buttonGroup('funnel-control','funnel',value=>{selectedFunnel=value;renderFunnel()});
const slider=$('manager-slider');
function renderCalc(){
  const managers=Number(slider.value), result=calculate(managers,scenario);
  $('manager-count').value=String(managers);
  $('decrement').disabled=managers===Number(slider.min);
  $('increment').disabled=managers===Number(slider.max);
  const stateNames={deficit:'Дефицит',balance:'Баланс',reserve:'Резерв'};
  const stateColors={deficit:'#bd4e39',balance:'#c88b28',reserve:'#0a8a73'};
  $('capacity-status').className='status '+result.status;
  $('capacity-status').textContent=stateNames[result.status];
  $('hours-person').innerHTML=format(result.perPerson,2)+' <small>ч</small>';
  $('capacity-hours').innerHTML=format(result.capacity)+' <small>ч</small>';
  $('required-hours').innerHTML=format(result.required,1)+' <small>ч</small>';
  $('required-managers').innerHTML=result.minimum+' <small>чел.</small>';
  $('utilization-text').textContent=format(result.utilization,1)+'%';
  $('utilization-fill').style.width=Math.min(result.utilization,100)+'%';
  $('utilization-fill').style.background=stateColors[result.status];
  if(result.status==='deficit') $('capacity-explain').textContent='Не хватает '+format(-result.delta,1)+' ч мощности в день. Добавьте минимум '+(result.minimum-managers)+' чел. в смену.';
  else if(result.status==='balance') $('capacity-explain').textContent='Запас мощности '+format(result.delta,1)+' ч в день. Смена справляется почти без резерва (загрузка 90–100%).';
  else $('capacity-explain').textContent='Запас мощности '+format(result.delta,1)+' ч в день. Загрузка ниже 90% — есть резерв.';
  $('scenario-note').textContent=scenarios[scenario].note;
  setPressed($('day-control'),'day',scenario);
}
slider.addEventListener('input',renderCalc);
$('decrement').addEventListener('click',()=>{slider.stepDown();renderCalc()});
$('increment').addEventListener('click',()=>{slider.stepUp();renderCalc()});
buttonGroup('day-control','day',value=>{scenario=value;renderCalc()});
$('recommendation-btn').addEventListener('click',()=>{
  const section=$('recommendation');section.focus({preventScroll:true});section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
});
renderMonth();renderFunnel();renderCalc();
