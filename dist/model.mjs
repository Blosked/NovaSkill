export const months = [
  {name:'Июнь', selected:'июнь', warm:92, hot:9},
  {name:'Июль', selected:'июль', warm:127, hot:14},
  {name:'Август', selected:'август', warm:176, hot:18}
];
export const funnels = {
  warm: {title:'Из 100 тёплых контактов', counts:[100,64,18,7]},
  hot: {title:'Из 100 горячих заявок', counts:[100,82,61,43]}
};
export const scenarios = {
  normal: {hours:48, note:'Исходное допущение: 48 полезных часов в день, по 7 полезных часов на менеджера за смену.'},
  launch: {hours:48*420/176, note:'Иллюстративный сценарий: 48 × 420 ÷ 176. Предполагаем, что нагрузка линейно растёт с числом тёплых контактов; фактическая может отличаться.'},
  peak: {hours:48*690/176, note:'Иллюстративный сценарий: 48 × 690 ÷ 176. Рост нагрузки пропорционален тёплым контактам; пик горячих заявок (86) может потребовать дополнительной мощности.'}
};
export const HOURS_PER_SHIFT = 7;
export const format = (n,digits=1)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:digits}).format(n);
export function calculate(managers, scenario='normal'){
  if(!Number.isInteger(managers) || managers<1 || managers>30 || !scenarios[scenario]) throw new RangeError('Некорректный сценарий');
  const required=scenarios[scenario].hours, capacity=managers*HOURS_PER_SHIFT, utilization=required/capacity*100;
  const delta=capacity-required;
  const status=delta<0?'deficit':utilization>=90?'balance':'reserve';
  return {required,capacity,utilization,delta,status,perPerson:required/managers,minimum:Math.ceil(required/HOURS_PER_SHIFT)};
}
export const staffPlan = (hours=48, shiftsPerWeek=5, unavailable=0.2) => {
  const minimum=Math.ceil(hours/HOURS_PER_SHIFT);
  const weekly=minimum*7;
  const base=Math.ceil(weekly/shiftsPerWeek);
  return {minimum,weekly,base,reserve:Math.ceil(base/(1-unavailable))};
};
