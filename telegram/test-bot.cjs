const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');

function createRuntime() {
  const values = [['email', 'received_at_utc', '']];
  const props = new Map([['TELEGRAM_BOT_TOKEN', '123:unit-test-only']]);
  const calls = [];
  let updates = [];
  let failMethod = null;
  let failWrite = false;
  let maxRows = 10;
  const triggers = [];
  const getLastRow = () => {
    for (let i = values.length - 1; i >= 0; i--) {
      if (values[i]?.some(v => v !== '' && v != null)) return i + 1;
    }
    return 0;
  };
  const cell = (r,c) => values[r-1]?.[c-1] ?? '';
  const put = (r,c,v) => { values[r-1] ||= []; values[r-1][c-1]=v; };
  const sheet = {
    getLastRow, getMaxRows:()=>maxRows, insertRowsAfter:(_,n)=>{maxRows+=n},
    setFrozenRows(){}, setColumnWidth(){},
    getRange(r,c,h=1,w=1){
      return {
        getValues(){return Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>cell(r+i,c+j)));},
        setValues(v){for(let i=0;i<h;i++)for(let j=0;j<w;j++)put(r+i,c+j,v[i][j]);return this;},
        setValue(v){put(r,c,v);return this;},
        setFontWeight(){return this;},setBackground(){return this;},
        setRichTextValue(v){if(failWrite)throw Error('simulated sheet unavailable');put(r,c,v.text);return this;},
        createTextFinder(q){return {matchEntireCell(){return this;},findNext(){
          for(let i=0;i<h;i++)if(String(cell(r+i,c))===q)return {getRow:()=>r+i};
          return null;
        }}}
      };
    }
  };
  const book={getId:()=> 'sheet-test',getSheetByName:n=>n==='Задача 2'?sheet:null};
  const context=vm.createContext({
    console:{info(){}},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)??null,
      setProperty:(k,v)=>props.set(k,v),
      setProperties:o=>Object.entries(o).forEach(([k,v])=>props.set(k,v))
    })},
    SpreadsheetApp:{getActiveSpreadsheet:()=>book,openById:id=>{assert.equal(id,'sheet-test');return book;},
      newRichTextValue:()=>({setText(text){this.text=text;return this;},build(){return {text:this.text}}}),flush(){}},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    ScriptApp:{getProjectTriggers:()=>triggers.slice(),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),newTrigger:name=>({
      timeBased(){return this;},everyMinutes(n){assert.equal(n,1);return this;},create(){triggers.push({getHandlerFunction:()=>name});}
    })},
    UrlFetchApp:{fetch(url,opt){
      const method=url.split('/').at(-1);const params=JSON.parse(opt.payload);calls.push({method,params});
      let body={ok:true,result:true};let status=200;
      if(failMethod===method){body={ok:false};status=500;}
      else if(method==='getMe') body.result={is_bot:true,id:123,username:'iloyou274bot'};
      else if(method==='getWebhookInfo') body.result={url:''};
      else if(method==='getUpdates')body.result=updates.filter(u=>params.offset==null||u.update_id>=params.offset);
      return {getContentText:()=>JSON.stringify(body),getResponseCode:()=>status};
    }}
  });
  vm.runInContext(source,context);
  return {context,values,props,calls,triggers,setUpdates:x=>updates=x,
    setFailMethod:x=>failMethod=x,setFailWrite:x=>failWrite=x};
}
const u=(id,text,type='private')=>({update_id:id,message:{text,chat:{id:99,type},date:1760000000,from:{is_bot:false}}});
const runtime=createRuntime();
const {context:c,values:v,props:p,calls,triggers}=runtime;
for(const valid of ['hello@example.com','name+tag@example.co.uk','=test@example.com','John.Doe@example.org'])assert.equal(c.isEmail_(valid),true,valid);
for(const invalid of ['a','bad@','a..b@example.com','a@-example.com','two@example.com other@example.com','a@domain']) assert.equal(c.isEmail_(invalid),false,invalid);
assert.equal(c.parseUpdate_(u(1,'/start')).kind,'start');
assert.equal(c.parseUpdate_(u(2,'  hello@example.com  ')).email,'hello@example.com');
assert.equal(c.parseUpdate_(u(3,'hello@example.com','group')).kind,'ignore');
c.setupBot();c.setupBot();assert.equal(triggers.length,1);assert.equal(v[0][2],'telegram_update_id');
runtime.setUpdates([u(100,'/start'),u(101,'bad'),u(102,'hello@example.com'),u(103,'hello@example.com','group')]);
c.pollTelegram();
assert.equal(v.length,2);
assert.equal(v[1][0],'hello@example.com');assert.equal(v[1][2],102);
assert.equal(p.get('TELEGRAM_OFFSET'),'104');
assert.equal(calls.filter(x=>x.method==='sendMessage').length,3);
// If a reply fails after the row is saved, the next poll must not create another row.
runtime.setUpdates([u(104,'=test@example.com')]);runtime.setFailMethod('sendMessage');
assert.throws(()=>c.pollTelegram(),/Ошибка Telegram sendMessage/);
assert.equal(v.length,3);assert.equal(p.get('TELEGRAM_OFFSET'),'104');
runtime.setFailMethod(null);c.pollTelegram();assert.equal(v.length,3);
assert.equal(v[2][0],'=test@example.com');assert.equal(p.get('TELEGRAM_OFFSET'),'105');
// If writing the email fails after its update ID is stored, retry fills the same row.
runtime.setUpdates([u(105,'retry@example.com')]);runtime.setFailWrite(true);
assert.throws(()=>c.pollTelegram(),/simulated sheet unavailable/);
assert.equal(p.get('TELEGRAM_OFFSET'),'105');
assert.equal(v[3][2],105);
const before=calls.filter(x=>x.method==='sendMessage').length;
runtime.setFailWrite(false);c.pollTelegram();assert.equal(v.length,4);assert.equal(v[3][0],'retry@example.com');
assert.equal(calls.filter(x=>x.method==='sendMessage').length,before+1);
assert.equal(p.get('TELEGRAM_OFFSET'),'106');
c.stopBot();assert.equal(triggers.length,0);
console.log('PASS: validation, start/help, ignored group, setup idempotency, append, reply failure, partial write recovery, offset, and stop.');
