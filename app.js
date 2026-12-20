/* MiCaja — OAuth en memoria, datos de prueba separados, escritura explícita en CAJA. */
"use strict";
const C=MiCajaCore,$=id=>document.getElementById(id);
const CLIENT_ID="897697544949-c52vi5946otampu35hcjjouu55vvtol0.apps.googleusercontent.com";
const SCOPE="https://www.googleapis.com/auth/spreadsheets";
const DEMO_CONFIG={Ingreso:["Sueldo","Otros ingresos","Saldo inicial"],Gasto:["Supermercado","Servicios","Otros Gastos","Tarjetas"],medium:["Tarjeta","Transferencia"]};
const money=new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem("mc_"+k))??f}catch{return f}};
const put=(k,v)=>{localStorage.setItem("mc_"+k,JSON.stringify(v));};
let mode="demo",target=get("target",""),token=null,expiry=0,client=null,busy=false,writeReady=false,config=DEMO_CONFIG,items=get("demo",[]),invalid=0,title="",editing=null,type="Gasto",view="load",loaded=false,session=0;
let masked=get("masked",false),synced=0,expiryTimer,fresh=false,cacheProblem=false,queueProblem=false;
const CACHE_KEY="mc_snapshot_v4",PENDING_PREFIX="mc_pending_v4_";
const online=()=>navigator.onLine!==false;
const tokenOK=()=>!!token&&Date.now()<expiry;
const live=()=>online()&&tokenOK();
const pendingKey=q=>PENDING_PREFIX+q.sheet+"_"+q.entry.id;
function validPending(q){
 const e=q?.entry;
 return !!(q&&typeof q.sheet==="string"&&/^[A-Za-z0-9_-]{20,}$/.test(q.sheet)&&e&&C.ID.test(e.id)&&C.iso(e.date)&&["Ingreso","Gasto"].includes(e.type)&&Number.isFinite(e.amount)&&e.amount>0&&e.amount<=1e12&&["cat","detail","medium"].every(k=>typeof e[k]==="string")&&e.cat.length&&e.detail.length<=250);
}
function queueRead(){
 const map=new Map();queueProblem=false;
 const add=(key,q)=>{const existing=map.get(key);if(existing&&!C.same(existing.entry,q.entry))throw Error("Conflicto entre pendientes locales");map.set(key,existing?{...q,attempted:existing.attempted||q.attempted}:q)};
 try{
  const legacy=JSON.parse(localStorage.getItem("mc_queue")||"[]");
  if(!Array.isArray(legacy))throw Error("Cola antigua inválida");
  for(const q of legacy){if(!validPending(q))throw Error("Movimiento pendiente inválido");add(pendingKey(q),{...q,attempted:true});}
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);if(!key?.startsWith(PENDING_PREFIX))continue;
   const q=JSON.parse(localStorage.getItem(key));if(!validPending(q)||pendingKey(q)!==key||typeof q.attempted!=="boolean")throw Error("Movimiento pendiente inválido");
   add(key,q);
  }
 }catch{queueProblem=true}
 return [...map.values()];
}
function migrateQueue(){
 const q=queueRead();if(queueProblem)throw Error("La cola local no se puede leer completa. No borres los datos del navegador.");
 for(const e of q){const key=pendingKey(e),current=localStorage.getItem(key);if(!current||JSON.parse(current).attempted!==e.attempted)localStorage.setItem(key,JSON.stringify(e));}
 localStorage.removeItem("mc_queue");
}
function putPending(q){if(!validPending(q))throw Error("Movimiento local inválido.");localStorage.setItem(pendingKey(q),JSON.stringify(q));}
function dropPending(q){localStorage.removeItem(pendingKey(q));}
function cachedSnapshot(){
 try{
  const s=JSON.parse(localStorage.getItem(CACHE_KEY)||"null");
  if(!s||s.version!==1||s.sheet!==target||!Array.isArray(s.items)||s.items.length>30000||!Number.isFinite(s.synced)||s.synced<=0||typeof s.title!=="string"||typeof s.ready!=="boolean"||!Number.isInteger(s.invalid)||!["Ingreso","Gasto","medium"].every(k=>Array.isArray(s.cfg?.[k])&&s.cfg[k].length&&s.cfg[k].every(v=>typeof v==="string"))||!s.items.every(e=>C.iso(e.date)&&["Ingreso","Gasto"].includes(e.type)&&Number.isFinite(e.amount)&&e.amount>0&&["cat","detail","medium","id"].every(k=>typeof e[k]==="string")&&Number.isInteger(e.row)&&e.row>=2))return null;
  return s;
 }catch{cacheProblem=true;return null;}
}
function restoreCache(){
 const s=cachedSnapshot();if(!s)return false;
 synced=s.synced;items=s.items;invalid=s.invalid;title=s.title;writeReady=s.ready;loaded=true;config=s.cfg;fresh=false;updateOptions();return true;
}
function saveCache(){
 try{
  localStorage.setItem(CACHE_KEY,JSON.stringify({version:1,sheet:target,synced,title,ready:writeReady,cfg:config,items,invalid}));
  cacheProblem=false;
 }catch{cacheProblem=true}
}
function forgetSnapshot(){try{localStorage.removeItem(CACHE_KEY)}catch{throw Error("No se pudo borrar la copia local.");}}
function wipeMemory(){synced=0;fresh=false;title="";loaded=false;writeReady=false;items=[];invalid=0;config={Gasto:[],Ingreso:[],medium:[]};}
function expireSession(){token=null;fresh=false;render();}

function price(n){return masked?"****":money.format(n)}
const pend=()=>queueRead().filter(x=>x.sheet===target),allQueue=queueRead;
function message(s="",error=false){$("notice").hidden=!s;$("notice").textContent=s;$("notice").className=error?"error":"";}
function formMessage(s="",err=false){$("formMsg").hidden=!s;$("formMsg").textContent=s;$("formMsg").className="form-msg"+(err?" error":"");}
function setBusy(b){busy=b;render();}
function setOptions(el,values,placeholder,selected){el.replaceChildren(new Option(placeholder,""));for(const v of values)el.add(new Option(v,v));if(values.includes(selected))el.value=selected;}
function updateOptions(cat="",medium=""){setOptions($("category"),config[type]||[],"Seleccionar",cat);setOptions($("medium"),config.medium||[],"Sin especificar",medium);}
function chooseType(v){type=v;$("expenseType").classList.toggle("active",v==="Gasto");$("incomeType").classList.toggle("active",v==="Ingreso");$("expenseType").setAttribute("aria-pressed",String(v==="Gasto"));$("incomeType").setAttribute("aria-pressed",String(v==="Ingreso"));updateOptions("",$("medium").value);render();}
function resetForm(keepType=true){editing=null;$("entry").reset();$("date").value=today();if(!keepType)type="Gasto";chooseType(type);formMessage();}
function show(v){view=v;for(const x of ["load","history","settings"])$(x+"View").hidden=x!==v;document.querySelectorAll(".nav").forEach(el=>{const on=el.dataset.open===v;el.classList.toggle("active",on);if(on)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});window.scrollTo(0,0);render();}
function listData(){const output=items.slice();if(mode==="cloud")for(const q of pend()){if(!output.some(e=>e.id===q.entry.id&&C.same(e,q.entry)))output.push({...q.entry,pending:true,attempted:q.attempted});}return output.sort((a,b)=>b.date-a.date||Number(!!b.pending)-Number(!!a.pending)||(b.row||0)-(a.row||0));}
function node(tag,cls,s){const d=document.createElement(tag);if(cls)d.className=cls;if(s!==undefined)d.textContent=s;return d;}
function list(el,rows){
 el.replaceChildren();if(!rows.length){el.append(node("div","empty","Todavía no hay movimientos para mostrar."));return;}
 const pendingIds=new Set(mode==="cloud"?pend().map(q=>q.entry.id):[]);
 for(const e of rows){
 const inc=e.type==="Ingreso",d=node("article","record "+(inc?"income":"expense"));d.append(node("span","bubble",inc?"+":"−"));const inf=node("div","item-info");inf.append(node("b","",e.cat||"Sin categoría"));const dt=C.iso(e.date).split("-").reverse().join("/");
 inf.append(node("small","",[dt,e.detail,e.medium,e.pending?(e.attempted?"Pendiente de confirmar en Google":"Pendiente de sincronizar"):""].filter(Boolean).join(" · ")));d.append(inf,node("div","value",(inc?"+":"−")+price(e.amount)));
 const local=e.pending&&!e.attempted,remote=!e.pending&&C.ID.test(e.id),mayEdit=mode==="demo"||local||remote;
 if(mayEdit){
 const controls=node("div","actions"),edit=node("button","","Editar"),del=node("button","",local?"Quitar":"Borrar");edit.type=del.type="button";
 edit.disabled=del.disabled=busy||(mode==="cloud"&&(queueProblem||(local?!writeReady:!writeReady||!fresh||!live()||pendingIds.has(e.id))));
 edit.onclick=()=>beginEdit(e);del.onclick=()=>removeEntry(e);controls.append(edit,del);d.append(controls);}
 el.append(d);
 }
}
function render(){
 document.body.classList.toggle("hidden-money",masked);
 $("mask").textContent=masked?"Mostrar $":"Ocultar $";
 $("mask").setAttribute("aria-pressed",String(masked));
 $("lastSync").textContent=mode==="cloud"&&synced?"Última lectura · "+new Date(synced).toLocaleString("es-AR",{hour12:false}):"";
 $("lastSync").hidden=!$("lastSync").textContent;
 $("waiting").replaceChildren();
 if(mode==="cloud")for(const q of pend()){
 const x=q.entry,p=node("p","subtle",[C.iso(x.date),x.type,x.cat,x.detail,price(x.amount),x.medium,q.attempted?"A confirmar":"Sin enviar"].filter(Boolean).join(" · "));
 if(!q.attempted){
 const edit=node("button","link","Editar"),del=node("button","link","Quitar");edit.type=del.type="button";edit.disabled=busy||queueProblem||!writeReady;del.disabled=busy||queueProblem;edit.onclick=()=>beginEdit({...x,pending:true,attempted:false});del.onclick=()=>removeEntry({...x,pending:true,attempted:false});p.append(edit,del);
 }else{
 const settle=node("button","link","Verificar / quitar");settle.type="button";settle.disabled=busy||queueProblem||!live();settle.onclick=()=>settlePending(q);p.append(settle);
 }
 $("waiting").append(p);
 }
 const cloud=mode==="cloud",p=cloud?pend():[];
 $("connect").textContent=cloud?"↻":"Modo prueba";
 $("connect").title=cloud?"Sincronizar con Google":"Configurar Google Sheets";$("connect").setAttribute("aria-label",$("connect").title);$("connect").disabled=busy;
 const current=cloud&&fresh&&live();
 $("banner").textContent=!cloud?"Modo prueba · Los movimientos no se envían a Finanzas.":!loaded?"Google Sheets · Tocá ↻ para realizar la primera sincronización.":!writeReady?title+" · Solo lectura":title+" · "+(current?"CAJA conectada":"Última copia guardada · Tocá ↻ para actualizar")+(p.length?" · "+p.length+" pendiente(s)":"")+(queueProblem?" · Revisá los pendientes en Ajustes":"");
 $("banner").className="banner "+(!cloud?"demo":!current||!writeReady||p.length?"warn":"");
 $("clearCache").disabled=busy;
 $("cacheStatus").textContent=queueProblem?"Hay datos pendientes que no se pueden leer. No borres los datos locales.":cacheProblem?"No se pudo guardar o leer la copia local. Los pendientes se conservan por separado.":cachedSnapshot()?"La última lectura de CAJA está guardada en este navegador.":"Sin copia local de la planilla seleccionada.";
 $("save").textContent=busy?"Procesando…":editing?"Guardar cambios":type==="Gasto"?"Guardar gasto":"Guardar ingreso";
 $("formTitle").textContent=editing?"Editar movimiento":"Nuevo movimiento";
 $("cancelEdit").hidden=!editing;
 $("save").disabled=busy||(cloud&&(queueProblem||(!writeReady&&!editing?.pending)||(editing&&!editing.pending&&(!live()||!fresh))));$("authorize").disabled=busy;$("demo").disabled=busy;$("retry").disabled=busy||!cloud;$("refresh").disabled=busy;
 for(const id of ["expenseType","incomeType","amount","date","category","medium","detail","cancelEdit"])$(id).disabled=busy;
 $("pendingInfo").textContent=p.length+" pendiente(s) de esta planilla. "+allQueue().length+" pendiente(s) en total en este navegador.";
 summary(listData());
}
let folded=get("folded",false);
const systemDark=window.matchMedia("(prefers-color-scheme: dark)");
function theme(){
 const dark=$("theme").value==="dark"||($("theme").value==="auto"&&systemDark.matches);
 $("quickTheme").textContent=dark?"☀️":"🌙";
 $("quickTheme").title=dark?"Cambiar a modo claro":"Cambiar a modo oscuro";
 $("quickTheme").setAttribute("aria-label",$("quickTheme").title);
 document.documentElement.dataset.theme=dark?"dark":"light";
 document.querySelector('meta[name="theme-color"]').content=dark?"#101917":"#f3f7f4";
}
const months=["Todo el año","Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
function selectPeriod(y,m){
 $("year").value=String(y);$("month").value=String(m);
 $("byCat").value="";$("search").value="";$("filterType").value="";render();
}
function step(n){
 let m=+$("month").value,y=+$("year").value;
 if(!m)y+=n;else {m+=n;if(m===13){m=1;y++}else if(!m){m=12;y--}}
 if(y>=2000&&y<=2100)selectPeriod(y,m);
}
function summary(sorted){
 const m=+$("month").value,y=$("year").value;
 const key=y+(m?"-"+String(m).padStart(2,"0"):"");
 const period=sorted.filter(x=>C.iso(x.date).startsWith(key)),confirmed=period.filter(x=>!x.pending);
 const t=C.totals(confirmed),last=confirmed.length?C.iso(confirmed[0].date).slice(0,7):"";
 const b=m?t:C.totals(confirmed.filter(x=>C.iso(x.date).startsWith(last)));
 const ready=mode==="demo"||loaded;
 $("overview").hidden=view==="settings";
 $("prev").disabled=+y===2000&&m<=1;$("next").disabled=+y===2100&&(!m||m===12);
 $("fold").textContent=folded?"Expandir":"Contraer";$("fold").setAttribute("aria-expanded",String(!folded));$("figures").hidden=folded;
 $("details").hidden=view==="history";$("now").hidden=key===today().slice(0,7);
 $("inLabel").textContent=m?"Ingresos del mes":"Ingresos del año";
 $("outLabel").textContent=m?"Gastos del mes":"Gastos del año";
 $("incomeTotal").textContent=ready?price(t.income):"—";$("expenseTotal").textContent=ready?price(t.expense):"—";
 $("balanceLabel").textContent=m||!last?"Disponible total":"Disponible al cierre de "+months[+last.slice(5)].toLowerCase();
 $("available").textContent=ready&&last?price((Math.round(b.initial*100)+Math.round(b.income*100)-Math.round(b.expense*100))/100):"—";
 $("initial").textContent=ready&&m&&b.initial?"Saldo inicial incluido en el disponible · "+price(b.initial):"";
 $("warnings").textContent=!ready?"Tocá ↻ para obtener los datos de Google.":[mode==="cloud"&&(!fresh||!live())?"Totales de la última lectura.":"",!last?"Sin movimientos confirmados.":"",period.length>confirmed.length?"Los pendientes quedan fuera de los totales.":"",invalid?"Hay filas inválidas en CAJA.":""].filter(Boolean).join(" ");
 list($("recent"),period.slice(0,5));
 const term=C.norm($("search").value),ft=$("filterType").value,cat=$("byCat").value;
 const group=period.filter(e=>!ft||e.type===ft);
 const cats=[...new Set(group.map(e=>e.cat.trim()||"Sin categoría"))].sort((a,b)=>a.localeCompare(b,"es"));
 setOptions($("byCat"),cats,"Todas",cat);
 const filtered=group.filter(e=>(!$("byCat").value||(e.cat.trim()||"Sin categoría")===$("byCat").value)&&(!term||C.norm([e.cat,e.detail,e.medium].join(" ")).includes(term)));
 $("historyInfo").textContent=filtered.length+" de "+period.length+" movimientos · El resumen incluye todo el período.";
 if(view==="history")list($("history"),filtered);else $("history").replaceChildren();
}
function requireToken(){if(!tokenOK()){token=null;fresh=false;throw Error("Sesión vencida. Tocá ↻ para conectar con Google.");}}
async function api(path,method="GET",body){
 requireToken();const requestToken=token,requestTarget=target;
 const controller=typeof AbortController==="function"?new AbortController():null;
 const timer=controller?setTimeout(()=>controller.abort(),25000):null;
 let r;
 try{r=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(requestTarget)+path,{method,headers:{Authorization:"Bearer "+requestToken,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),...(controller?{signal:controller.signal}:{})});}
 catch(e){if(e.name==="AbortError")throw Error("Google tardó en responder. Tocá ↻ para revisar los pendientes.");throw e;}
 finally{if(timer!==null)clearTimeout(timer);}
 if(r.status===401){token=null;fresh=false;throw Error("Sesión vencida. Tocá ↻ para conectar con Google.");}
 if(r.status===403){token=null;fresh=false;throw Error("Google no permite el acceso. Tocá ↻ y verificá la cuenta y los permisos de la planilla.");}
 if(r.status===400&&method==="POST")throw Error("No se confirmó la escritura. Actualizá y revisá los pendientes. Otra sesión pudo modificar CAJA.");
 if(!r.ok)throw Error("Google Sheets respondió con error "+r.status+". Verificá antes de volver a intentar.");
 return r.json();
}
const qrange=r=>encodeURIComponent(r);
async function ranges(rs,opt="UNFORMATTED_VALUE"){const result=await api("/values:batchGet?"+rs.map(x=>"ranges="+qrange(x)).join("&")+"&valueRenderOption="+opt+"&dateTimeRenderOption=SERIAL_NUMBER");return (result.valueRanges||[]).map(r=>r.values||[]);}
async function snapshot(){
 const meta=await api("?fields=properties(title),namedRanges(namedRangeId,name,range),sheets(tables(tableId,range),properties(sheetId,title,gridProperties(rowCount,columnCount)))".replace(/ /g,""));
 const ca=meta.sheets?.find(s=>s.properties.title==="CAJA")?.properties,co=meta.sheets?.find(s=>s.properties.title==="CONFIG")?.properties;
 if(!ca||!co||ca.gridProperties.columnCount<8||co.gridProperties.columnCount<13)throw Error("No se encontraron CAJA y CONFIG con la estructura esperada.");
 const max=ca.gridProperties.rowCount;if(max>30000)throw Error("CAJA supera el límite de seguridad de esta versión.");
 const n=Math.min(co.gridProperties.rowCount,1000),r="CAJA!A1:H"+max;
 const [rows,bc,m]=await ranges([r,"CONFIG!B1:C"+n,"CONFIG!M1:M"+n]);
 const table=meta.sheets.find(x=>x.properties.title==="CAJA").tables?.find(t=>!t.range.startRowIndex&&!t.range.startColumnIndex&&t.range.endColumnIndex===8);
 const rev=meta.namedRanges?.find(n=>n.name==="MiCaja_Revision_v2");
 if(rev&&(rev.range.sheetId!==ca.sheetId||rev.range.startColumnIndex!==7||rev.range.endColumnIndex!==8||rev.range.endRowIndex!==1))throw Error("Revisá el rango de control de MiCaja.");
 const cfg=C.config(bc,m);
 const {out,invalid:bad}=C.records(rows);
 const ids=new Set();let dup=false;
 for(const row of rows.slice(1)){if(!C.present(row[7]))continue;const id=String(row[7]);if(ids.has(id))dup=true;ids.add(id);}
 const last=rows.reduce((n,r,i)=>i>0&&[0,2,3,4,5,6,7].some(j=>C.present(r[j]))?i+1:n,1);
 const ready=C.schema(rows)&&!!table&&table.range.endRowIndex>=last&&!dup&&!bad;
 return {table,rev,rows,ready,cfg,items:out,invalid:bad,range:r,max,gid:ca.sheetId,title:meta.properties.title};
}
function apply(s){synced=Date.now();items=s.items;invalid=s.invalid;title=s.title;writeReady=s.ready;loaded=true;fresh=true;const cat=$("category").value,medium=$("medium").value;config=s.cfg;updateOptions(cat,medium);saveCache();$("connectionStatus").textContent="Planilla: "+title+(s.ready?" · escritura habilitada.":" · lectura disponible. Revisá la estructura de CAJA, los identificadores y las filas inválidas antes de escribir.");render();}
async function refresh(){const s=await snapshot();apply(s);return s;}
function assertReady(s){if(!s.ready)throw Error("CAJA no superó la validación de estructura, IDs o movimientos. No se realizó ninguna escritura.");}
function rawRecord(s,row){return s.items.find(e=>e.row===row);}
function revision(s){
 const range={sheetId:s.gid,startRowIndex:0,endRowIndex:1,startColumnIndex:7,endColumnIndex:8};
 return [...(s.rev?[{deleteNamedRange:{namedRangeId:s.rev.namedRangeId}}]:[]),{addNamedRange:{namedRange:{name:"MiCaja_Revision_v2",range}}}];
}
function expand(s){
 const n=s.max,end=n+100,g=s.gid;
 if(n!==s.table.range.endRowIndex||end>30000)throw Error("Revisá el límite de la tabla CAJA antes de ampliarla.");
 const area=(a,b,c,d)=>({sheetId:g,startRowIndex:a,endRowIndex:b,startColumnIndex:c,endColumnIndex:d});
 const copy=(c,d,pasteType)=>({copyPaste:{source:area(n-1,n,c,d),destination:area(n,end,c,d),pasteType}});
 return [{appendDimension:{sheetId:g,dimension:"ROWS",length:100}},
 {updateTable:{table:{tableId:s.table.tableId,range:area(0,end,0,8)},fields:"range"}},
 copy(0,8,"PASTE_FORMAT"),copy(1,2,"PASTE_FORMULA")];
}
async function write(s,row,e,extra=[]){
 if(!s.ready||row<2||row>s.table.range.endRowIndex+(extra.length?100:0))throw Error("Fila fuera de la tabla de MiCaja.");
 await api(":batchUpdate","POST",{requests:[...revision(s),...extra,...C.buildRequests(s.gid,row,e)]});
}
async function addOne(q){
 const s=await snapshot();assertReady(s);const had=C.find(s.rows,q.entry.id);
 if(had){if(!rawRecord(s,had)||!C.same(rawRecord(s,had),q.entry))throw Error("El ID ya existe con datos diferentes. No se duplicará ni sobrescribirá.");return s;}
 C.validate(q.entry,s.cfg);
 const [raw]=await ranges([s.range],"FORMULA");
 if(!C.schema(raw))throw Error("Cambió la estructura de CAJA.");if(!C.find(raw,q.entry.id)){
 const full=[0,2,3,4,5,6,7].some(i=>C.present(raw[s.max-1]?.[i]));
 if(full&&!C.correctFormula(raw[s.max-1]?.[1],s.max))throw Error("Revisá la fórmula de la última fila.");
 const row=full?s.max+1:C.nextRow(raw,s.max);
 if(!q.attempted){const latest=pend().find(p=>p.entry.id===q.entry.id);if(!latest||!C.same(latest.entry,q.entry)||latest.attempted)throw Error("El pendiente cambió en otra pestaña. Actualizá y volvé a intentar.");q={...q,attempted:true};putPending(q);} // Persistir ANTES de una solicitud que podría quedar sin respuesta.
 await write(s,row,q.entry,full?expand(s):[]);
 }
 const check=await snapshot(),found=C.find(check.rows,q.entry.id);
 if(!found||!rawRecord(check,found)||!C.same(rawRecord(check,found),q.entry))throw Error("No se pudo verificar el envío. El movimiento sigue pendiente.");
 return check;
}
async function sendQueue(){
 migrateQueue();
 for(const q of pend()){
  const verified=await addOne(q);
  apply(verified); // Mantener visibles los datos confirmados aunque falle una lectura posterior.
  dropPending(q);
 }
 render();
}
async function settlePending(q){
 if(busy)return;if(!live()){message("Tocá ↻ para conectar con Google.",true);return;}
 if(!confirm("Si Google ya recibió este movimiento, se mantendrá en CAJA. Si nunca llegó, se quitará de los pendientes de este dispositivo. ¿Continuar?"))return;
 setBusy(true);
 try{await lock(async()=>{
 migrateQueue();const latest=pend().find(p=>p.entry.id===q.entry.id);if(!latest||!latest.attempted||!C.same(latest.entry,q.entry))throw Error("El pendiente cambió. Revisalo nuevamente.");
 const s=await snapshot();assertReady(s);const row=C.find(s.rows,q.entry.id);
 if(row){
 if(!rawRecord(s,row)||!C.same(rawRecord(s,row),q.entry))throw Error("El ID existe en CAJA con otros datos. Revisalo antes de eliminar el pendiente.");
 apply(s);dropPending(latest);message("El movimiento ya estaba confirmado en Google. Se conservó.");
 }else{
 // Rotar la revisión invalida cualquier escritura antigua que todavía no se haya aplicado.
 await api(":batchUpdate","POST",{requests:revision(s)});
 const check=await snapshot(),found=C.find(check.rows,q.entry.id);
 if(found){if(!rawRecord(check,found)||!C.same(rawRecord(check,found),q.entry))throw Error("El movimiento apareció con datos diferentes. Se conservó el pendiente.");apply(check);dropPending(latest);message("Google había recibido el movimiento. Se conservó.");}
 else{apply(check);dropPending(latest);message("Google no tenía el movimiento. Pendiente quitado del dispositivo.");}
 }
 });}catch(e){fresh=false;message(e.message,true);}finally{setBusy(false);}
}
async function lock(fn){if(navigator.locks)return navigator.locks.request("micaja-v4",()=>navigator.locks.request("micaja-"+target,fn));return fn();}
async function sync(showMessage=true,returnToLoad=false){
 if(busy)return;if(mode!=="cloud"){items=get("demo",[]);render();return;}
 if(!live()){fresh=false;message(online()?"Tocá ↻ para conectar con Google.":"Sin Internet. Los movimientos pendientes siguen en tu dispositivo.",true);render();return;}
 setBusy(true);let err=null;
 try{await lock(async()=>{await refresh();if(pend().length&&writeReady){try{await sendQueue();}catch(e){err=e;}await refresh();}});if(err)throw err;message(pend().length?"Datos actualizados. Quedan pendientes de sincronizar.":showMessage?"Datos actualizados.":"");if(!pend().length&&/^(Guardado en este dispositivo|Quedó pendiente|Pendiente actualizado)/.test($("formMsg").textContent))formMessage();if(returnToLoad&&writeReady)show("load");}
 catch(e){fresh=false;message(e.message,true);$("connectionStatus").textContent=e.message;}
 finally{setBusy(false);}
}
function syncAction(){
 if(busy)return;
 if(mode!=="cloud"||!target){show("settings");return;}
 if(!online()){fresh=false;message("Sin Internet. Podés cargar movimientos pendientes.",true);render();return;}
 if(tokenOK()){sync();return;}
 authorizeTarget(target,false);
}
function connect(){
 if(busy)return;
 let id;try{id=C.sheetId($("target").value);if(id!==target&&pend().length)throw Error("Sincronizá los pendientes antes de cambiar de planilla.");if(queueProblem)throw Error("Revisá la cola local antes de cambiar de planilla.");}catch(e){message(e.message,true);return;}
 if(mode==="cloud"&&id===target&&live()){sync(false,true);return;}
 authorizeTarget(id,true);
}
function authorizeTarget(id,returnToLoad){
 if(busy)return;
 if(!online()){message("Sin Internet. Volvé a intentar cuando tengas conexión.",true);return;}
 if(!window.google?.accounts?.oauth2){message("Google todavía no cargó. Revisá Internet y volvé a intentar.",true);return;}
 const changed=mode!=="cloud"||target!==id;
 try{
 if(changed){put("target",id);put("mode","cloud");}
 }catch(e){message("No se pudieron guardar los ajustes locales.",true);return;}
 if(changed){target=id;mode="cloud";wipeMemory();restoreCache();resetForm();$("target").value=target;}
 clearTimeout(expiryTimer);token=null;fresh=false;message("Completá la autorización en Google.");const stamp=++session;
 setBusy(true);
 try{
 client=google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,callback:r=>{
  if(stamp!==session)return;setBusy(false);
  if(r.error||!r.access_token){message("Google no autorizó la conexión. Tocá ↻ para volver a intentar.",true);return;}
  token=r.access_token;expiry=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;
  clearTimeout(expiryTimer);expiryTimer=setTimeout(expireSession,Math.max(0,expiry-Date.now()));
  sync(false,returnToLoad);
 },error_callback:()=>{if(stamp!==session)return;setBusy(false);message("Se cerró la autorización. Tus datos locales siguen disponibles.",true);}});
 client.requestAccessToken({prompt:""});
 }catch(e){setBusy(false);message(e.message,true);}
}
function demo(){if(busy)return;if(pend().length&&!confirm("Hay movimientos pendientes. Seguirán guardados en este navegador. ¿Volver al modo prueba?"))return;++session;clearTimeout(expiryTimer);synced=0;fresh=false;token=null;mode="demo";put("mode","demo");writeReady=false;items=get("demo",[]);invalid=0;config=DEMO_CONFIG;loaded=false;title="";resetForm(false);message("Modo prueba local. No se modificó ninguna planilla.");show("load");}
async function save(e){
 e.preventDefault();if(busy)return;
 let data,old=editing;
 try{data=C.validate({date:C.serial($("date").value),type,cat:$("category").value,detail:$("detail").value.trim(),amount:C.amount($("amount").value),medium:$("medium").value,id:old?.id||"mc_"+crypto.randomUUID()},config);}
 catch(err){formMessage(err.message,true);return;}
 if(mode==="demo"){
  try{const now=get("demo",[]);if(old){const at=now.findIndex(x=>x.id===old.id);if(at<0||!C.same(now[at],old))throw Error("El movimiento cambió. Volvé a abrirlo.");now[at]=data;}else now.push(data);put("demo",now);items=now;resetForm();formMessage("Guardado en modo prueba.");render();}catch(err){formMessage(err.message,true);}return;
 }
 if(!writeReady&&!old?.pending){formMessage("Primero sincronizá la planilla habilitada.",true);return;}
 if(queueProblem){formMessage("No se puede leer toda la cola local. No borres los datos del navegador.",true);return;}
 setBusy(true);message();try{
  if(old?.pending){
   await lock(async()=>{migrateQueue();const q=pend().find(x=>x.entry.id===old.id);if(!q||q.attempted||!C.same(q.entry,old))throw Error("El pendiente se modificó o pudo haberse enviado. Sincronizá antes de editar.");putPending({...q,entry:data});});
   resetForm();render();formMessage("Pendiente actualizado en este dispositivo.");
   if(live()){await lock(sendQueue);formMessage("Movimiento guardado y verificado en Google Sheets.");}
  }else if(old){
   if(!fresh||!live())throw Error("Sincronizá con Google antes de editar un movimiento confirmado.");
   await lock(async()=>{const s=await snapshot();assertReady(s);C.validate(data,s.cfg);const row=C.find(s.rows,old.id);if(!row||!rawRecord(s,row)||!C.same(rawRecord(s,row),old))throw Error("El movimiento cambió o ya no existe. Actualizá antes de editar.");await write(s,row,data);const after=await refresh(),found=C.find(after.rows,data.id);if(!found||!C.same(rawRecord(after,found)||{},data))throw Error("No se pudo confirmar el cambio; actualizá antes de editar de nuevo.");});
   resetForm();formMessage("Cambio verificado en Google Sheets.");
  }else{
   await lock(async()=>{migrateQueue();putPending({sheet:target,entry:data,attempted:false});});resetForm();render();
   if(live()){await lock(sendQueue);formMessage("Movimiento guardado y verificado en Google Sheets.");}
   else formMessage("Guardado en este dispositivo. Tocá ↻ para sincronizar.");
  }
 }catch(err){if(mode==="cloud")fresh=false;formMessage(pend().some(x=>x.entry.id===data.id)?"Quedó pendiente. No lo cargues de nuevo. Tocá ↻ para sincronizar. "+err.message:err.message,true);}
 finally{setBusy(false);}
}
function beginEdit(e){if(busy||e.attempted||mode==="cloud"&&!e.pending&&(!fresh||!live()))return;editing=e;type=e.type;chooseType(type);$("date").value=C.iso(e.date);$("amount").value=groupAmount(e.amount.toFixed(2).replace(".",","));$("detail").value=e.detail;updateOptions(e.cat,e.medium);formMessage();show("load");}
async function removeEntry(e){
 if(busy||e.attempted||mode==="cloud"&&!e.pending&&(!fresh||!live())||!confirm((e.pending?"¿Quitar el pendiente de este dispositivo? ":"¿Borrar ")+e.cat+" por "+price(e.amount)+"?"))return;
 setBusy(true);try{
  if(e.pending){
   await lock(async()=>{migrateQueue();const q=pend().find(x=>x.entry.id===e.id);if(!q||q.attempted||!C.same(q.entry,e))throw Error("No se puede confirmar que este movimiento nunca se envió. Sincronizá primero.");dropPending(q);});
  }else if(mode==="demo"){const now=get("demo",[]),found=now.find(x=>x.id===e.id);if(!found||!C.same(found,e))throw Error("El movimiento cambió. Actualizá antes de borrar.");items=now.filter(x=>x.id!==e.id);put("demo",items);}
  else await lock(async()=>{const s=await snapshot();assertReady(s);const row=C.find(s.rows,e.id);if(!row||!C.same(rawRecord(s,row)||{},e))throw Error("El movimiento cambió o ya no existe. No se borró.");await write(s,row,null);const after=await refresh();if(C.find(after.rows,e.id))throw Error("No se pudo confirmar el borrado. Actualizá antes de repetirlo.");});
  if(editing?.id===e.id)resetForm();message(e.pending?"Pendiente quitado del dispositivo.":mode==="demo"?"Movimiento de prueba borrado.":"Borrado verificado. La fórmula Mes quedó intacta.");
 }catch(err){if(mode==="cloud")fresh=false;message(err.message,true);}finally{setBusy(false);}
}
$("expenseType").onclick=()=>chooseType("Gasto");$("incomeType").onclick=()=>chooseType("Ingreso");$("entry").onsubmit=save;$("cancelEdit").onclick=()=>resetForm();$("connect").onclick=syncAction;
$("authorize").onclick=connect;$("demo").onclick=demo;$("refresh").onclick=syncAction;$("retry").onclick=syncAction;
$("clearCache").onclick=async()=>{
 if(busy||!confirm("¿Borrar la última copia de movimientos de este navegador? Los pendientes se conservan."))return;
 try{await lock(async()=>forgetSnapshot());cacheProblem=false;if(mode==="cloud"){++session;clearTimeout(expiryTimer);token=null;wipeMemory();resetForm();}message("Copia local borrada. Los pendientes se conservaron.");render();}
 catch(e){message(e.message,true);}
};
document.querySelectorAll("[data-open]").forEach(el=>el.onclick=()=>el.classList.contains("nav")?show(el.dataset.open):$("details").click());for(const id of ["search","filterType","byCat"])$(id).addEventListener("input",render);
$("target").value=target;months.forEach((name,i)=>$("month").add(new Option(name,String(i))));
for(let y=2100;y>=2000;y--)$("year").add(new Option(String(y),String(y)));
$("year").value=today().slice(0,4);$("month").value=String(+today().slice(5,7));
$("theme").value=get("theme","auto");theme();systemDark.addEventListener("change",theme);
$("theme").onchange=()=>{put("theme",$("theme").value);theme()};
$("prev").onclick=()=>step(-1);$("next").onclick=()=>step(1);
$("now").onclick=()=>selectPeriod(today().slice(0,4),+today().slice(5,7));
$("month").onchange=$("year").onchange=()=>selectPeriod($("year").value,$("month").value);
$("fold").onclick=()=>{folded=!folded;put("folded",folded);render()};
$("details").onclick=()=>{selectPeriod($("year").value,$("month").value);show("history")};
if(target&&get("mode","cloud")==="cloud"){mode="cloud";wipeMemory();restoreCache();}
resetForm(false);render();
window.addEventListener("storage",e=>{if(e.key==="mc_demo"&&mode==="demo"&&!busy){items=get("demo",[]);render();}if((e.key==="mc_queue"||e.key?.startsWith(PENDING_PREFIX))&&!busy)render();if(e.key===CACHE_KEY&&mode==="cloud"&&!busy){const s=cachedSnapshot();if(s){const cat=$("category").value,medium=$("medium").value;restoreCache();updateOptions(cat,medium);fresh=false;render();}else if(!e.newValue){wipeMemory();updateOptions();render();}}});
$("mask").onclick=()=>{masked=!masked;put("masked",masked);render()};
function groupAmount(raw){
 const [integer,decimal]=raw.split(",");
 return (integer||"0").replace(/\B(?=(\d{3})+(?!\d))/g,".")+(decimal===undefined?"":","+decimal);
}
const amt=$("amount");
let previousAmount="";
amt.onbeforeinput=e=>{
 previousAmount=amt.value;
 const i=amt.selectionStart,j=amt.selectionEnd;
 if(i!==j)return;
 if(e.inputType==="deleteContentBackward"&&amt.value[i-1]===".")amt.setSelectionRange(Math.max(0,i-2),i);
 if(e.inputType==="deleteContentForward"&&amt.value[i]===".")amt.setSelectionRange(i,i+2);
};
amt.oninput=e=>{
 let s=amt.value,pos=amt.selectionStart;
 if(!s)return;
 if(e.inputType==="insertText"&&e.data==="."&&s[pos-1]===".")s=s.slice(0,pos-1)+","+s.slice(pos);
 if(e.inputType==="insertFromPaste"){
 s=s.trim().replace(/^\$\s*/,"");pos=s.length;
 if(s.includes(".")&&!/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(s)){amt.value=previousAmount;formMessage("Pegá el importe con coma decimal, por ejemplo 1.234,56.",true);return;}
 }
 const raw=s.replace(/\./g,"");
 if(!/^\d{0,13}(,\d{0,2})?$/.test(raw)){amt.value=previousAmount;formMessage("Usá hasta dos decimales después de la coma.",true);return}
 formMessage();
 let count=s.slice(0,pos).replace(/\./g,"").length+(raw.startsWith(",")?1:0);
 amt.value=raw?groupAmount(raw):"";
 let at=0;while(count&&at<amt.value.length){if(amt.value[at++]!==".")count--}
 amt.setSelectionRange(at,at);
};
amt.onblur=()=>{try{amt.value=groupAmount(C.amount(amt.value.replace(/,$/,"")).toFixed(2).replace(".",","))}catch{}};
$("quickTheme").onclick=()=>{$("theme").value=document.documentElement.dataset.theme==="dark"?"light":"dark";$("theme").onchange()};
window.addEventListener("offline",()=>{fresh=false;render()});
window.addEventListener("online",()=>{if(mode==="cloud"&&!busy){if(tokenOK())sync();else {render();if(pend().length)message("Internet disponible. Tocá ↻ para sincronizar los pendientes.");}}});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&mode==="cloud"&&!busy){if(!tokenOK())expireSession();else if(online()&&pend().length)sync();else render();}});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).catch(()=>{}));
