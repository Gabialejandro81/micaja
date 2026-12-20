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
let masked=get("masked",false),synced=0,expiryTimer;
function price(n){return masked?"****":money.format(n)}
const pend=()=>get("queue",[]).filter(x=>x.sheet===target),allQueue=()=>get("queue",[]);
function message(s="",error=false){$("notice").hidden=!s;$("notice").textContent=s;$("notice").className=error?"error":"";}
function formMessage(s="",err=false){$("formMsg").hidden=!s;$("formMsg").textContent=s;$("formMsg").className="form-msg"+(err?" error":"");}
function setBusy(b){busy=b;render();}
function setOptions(el,values,placeholder,selected){el.replaceChildren(new Option(placeholder,""));for(const v of values)el.add(new Option(v,v));if(values.includes(selected))el.value=selected;}
function updateOptions(cat="",medium=""){setOptions($("category"),config[type]||[],"Seleccionar",cat);setOptions($("medium"),config.medium||[],"Sin especificar",medium);}
function chooseType(v){type=v;$("expenseType").classList.toggle("active",v==="Gasto");$("incomeType").classList.toggle("active",v==="Ingreso");$("expenseType").setAttribute("aria-pressed",String(v==="Gasto"));$("incomeType").setAttribute("aria-pressed",String(v==="Ingreso"));updateOptions("",$("medium").value);render();}
function resetForm(keepType=true){editing=null;$("entry").reset();$("date").value=today();if(!keepType)type="Gasto";chooseType(type);formMessage();}
function show(v){view=v;for(const x of ["load","history","settings"])$(x+"View").hidden=x!==v;document.querySelectorAll(".nav").forEach(el=>{const on=el.dataset.open===v;el.classList.toggle("active",on);if(on)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current");});window.scrollTo(0,0);render();}
function listData(){const output=items.slice();if(mode==="cloud")for(const q of pend()){if(!output.some(e=>e.id===q.entry.id))output.push({...q.entry,pending:true});}return output.sort((a,b)=>b.date-a.date||(b.row||0)-(a.row||0));}
function node(tag,cls,s){const d=document.createElement(tag);if(cls)d.className=cls;if(s!==undefined)d.textContent=s;return d;}
function list(el,rows){el.replaceChildren();if(!rows.length){el.append(node("div","empty","Todavía no hay movimientos para mostrar."));return;}for(const e of rows){const inc=e.type==="Ingreso",d=node("article","record "+(inc?"income":"expense"));d.append(node("span","bubble",inc?"+":"−"));const inf=node("div","item-info");inf.append(node("b","",e.cat||"Sin categoría"));const dt=C.iso(e.date).split("-").reverse().join("/");inf.append(node("small","",[dt,e.detail,e.medium,e.pending?"Pendiente de sincronizar":""].filter(Boolean).join(" · ")));d.append(inf,node("div","value",(inc?"+":"−")+price(e.amount)));if(!e.pending&&(mode==="demo"||C.ID.test(e.id))){const a=node("div","actions");const edit=node("button","","Editar"),del=node("button","","Borrar");edit.type=del.type="button";edit.disabled=del.disabled=busy||mode==="cloud"&&!writeReady;edit.onclick=()=>beginEdit(e);del.onclick=()=>removeEntry(e);a.append(edit,del);d.append(a);}el.append(d);}}
function render(){
 document.body.classList.toggle("hidden-money",masked);
 $("mask").textContent=masked?"Mostrar $":"Ocultar $";
 $("mask").setAttribute("aria-pressed",String(masked));
 $("lastSync").textContent=mode==="cloud"&&synced?"Última lectura · "+new Date(synced).toLocaleString("es-AR"):"";
 $("lastSync").hidden=!$("lastSync").textContent;
 $("waiting").replaceChildren();
 if(mode==="cloud")for(const {entry:x} of pend())$("waiting").append(node("p","subtle",[C.iso(x.date),x.type,x.cat,x.detail,price(x.amount),x.medium].filter(Boolean).join(" · ")));
 const cloud=mode==="cloud",p=cloud?pend():[];
 $("connect").textContent=cloud?(token?"Google conectado":"Conectar Google"):"Modo prueba";
 $("banner").textContent=!cloud?"Modo prueba · Los movimientos no se envían a Finanzas.":!token?"Sesión pendiente · Tocá Ajustes para autorizar Google.":!loaded?"Google Sheets · Conectá para leer CAJA.":!writeReady?"Solo lectura · Falta habilitar el identificador de MiCaja en la planilla.":title+" · "+(p.length?p.length+" pendiente(s)":"CAJA conectada");
 $("banner").className="banner "+(!cloud?"demo":!writeReady||p.length?"warn":"");
 $("save").textContent=busy?"Procesando…":editing?"Guardar cambios":type==="Gasto"?"Guardar gasto":"Guardar ingreso";
 $("formTitle").textContent=editing?"Editar movimiento":"Nuevo movimiento";
 $("cancelEdit").hidden=!editing;
 $("save").disabled=busy||(cloud&&!writeReady);$("authorize").disabled=busy;$("demo").disabled=busy;$("retry").disabled=busy||!cloud;$("refresh").disabled=busy;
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
 $("warnings").textContent=!ready?"Conectá Google para consultar los saldos.":[!last?"Sin movimientos confirmados.":"",period.length>confirmed.length?"Los pendientes quedan fuera de los totales.":"",invalid?"Hay filas inválidas en CAJA.":""].filter(Boolean).join(" ");
 list($("recent"),period.slice(0,5));
 const term=C.norm($("search").value),ft=$("filterType").value,cat=$("byCat").value;
 const group=period.filter(e=>!ft||e.type===ft);
 const cats=[...new Set(group.map(e=>e.cat.trim()||"Sin categoría"))].sort((a,b)=>a.localeCompare(b,"es"));
 setOptions($("byCat"),cats,"Todas",cat);
 const filtered=group.filter(e=>(!$("byCat").value||(e.cat.trim()||"Sin categoría")===$("byCat").value)&&(!term||C.norm([e.cat,e.detail,e.medium].join(" ")).includes(term)));
 $("historyInfo").textContent=filtered.length+" de "+period.length+" movimientos · El resumen incluye todo el período.";
 if(view==="history")list($("history"),filtered);else $("history").replaceChildren();
}
function requireToken(){if(!token||Date.now()>=expiry){token=null;throw Error("Sesión vencida. Volvé a conectar con Google; no se perderán los pendientes.");}}
async function api(path,method="GET",body){
 requireToken();const requestToken=token,requestTarget=target;
 const r=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(requestTarget)+path,{method,headers:{Authorization:"Bearer "+requestToken,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(r.status===401){token=null;throw Error("Sesión vencida. Volvé a conectar con Google.");}
 if(r.status===403)throw Error("Google no permite el acceso. Verificá la cuenta, los permisos de la planilla y la API de Sheets.");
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
 const ready=C.schema(rows)&&!!table,cfg=C.config(bc,m);
 const {out,invalid:bad}=C.records(rows);
 return {table,rev,rows,ready,cfg,items:out,invalid:bad,range:r,max,gid:ca.sheetId,title:meta.properties.title};
}
function apply(s){synced=Date.now();items=s.items;invalid=s.invalid;title=s.title;writeReady=s.ready;loaded=true;const cat=$("category").value,medium=$("medium").value;config=s.cfg;updateOptions(cat,medium);$("connectionStatus").textContent="Planilla: "+title+(s.ready?" · escritura habilitada.":" · lectura OK. La columna H debe estar preparada antes de permitir escrituras.");render();}
async function refresh(){const s=await snapshot();apply(s);return s;}
function assertReady(s){if(!s.ready)throw Error("La columna H no está habilitada para MiCaja. No se realizó ninguna escritura.");}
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
 if(had){if(!rawRecord(s,had)||!C.same(rawRecord(s,had),q.entry))throw Error("El ID ya existe con datos diferentes. No se duplicará ni sobrescribirá.");return;}
 C.validate(q.entry,s.cfg);
 const [raw]=await ranges([s.range],"FORMULA");
 if(!C.schema(raw))throw Error("Cambió la estructura de CAJA.");if(!C.find(raw,q.entry.id)){
 const full=[0,2,3,4,5,6,7].some(i=>C.present(raw[s.max-1]?.[i]));
 if(full&&!C.correctFormula(raw[s.max-1]?.[1],s.max))throw Error("Revisá la fórmula de la última fila.");
 const row=full?s.max+1:C.nextRow(raw,s.max);
 await write(s,row,q.entry,full?expand(s):[]);
 }
 const check=await snapshot(),found=C.find(check.rows,q.entry.id);
 if(!found||!rawRecord(check,found)||!C.same(rawRecord(check,found),q.entry))throw Error("No se pudo verificar el envío. El movimiento sigue pendiente.");
}
async function sendQueue(){
 for(const q of pend()){await addOne(q);put("queue",allQueue().filter(x=>!(x.sheet===q.sheet&&x.entry.id===q.entry.id)));}
}
async function lock(fn){if(navigator.locks)return navigator.locks.request("micaja-"+target,fn);return fn();}
async function sync(showMessage=true){
 if(busy)return;if(mode!=="cloud"){items=get("demo",[]);render();return;}
 setBusy(true);let err=null;
 try{await lock(async()=>{await refresh();if(pend().length&&writeReady){try{await sendQueue();}catch(e){err=e;}await refresh();}});if(err)throw err;message(showMessage?"Datos actualizados.":"");if(!showMessage&&writeReady)show("load");}
 catch(e){message(e.message,true);$("connectionStatus").textContent=e.message;}
 finally{setBusy(false);}
}
function connect(){
 if(busy)return;
 let id;try{id=C.sheetId($("target").value);if(id!==target&&pend().length)throw Error("Sincronizá los pendientes antes de cambiar de planilla.");put("target",id);}catch(e){message(e.message,true);return;}
 if(!window.google?.accounts?.oauth2){message("Google todavía no cargó. Revisá Internet y volvé a intentar.",true);return;}
 synced=0;target=id;mode="cloud";put("mode","cloud");title="";loaded=false;writeReady=false;token=null;items=[];invalid=0;config={Gasto:[],Ingreso:[],medium:[]};resetForm();message("Completá la autorización en Google.");const stamp=++session;setBusy(true);
 client=google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,callback:r=>{if(stamp!==session)return;setBusy(false);if(r.error||!r.access_token){message("Google no autorizó la conexión: "+(r.error||"sin token"),true);return;}token=r.access_token;expiry=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{token=null;message("Sesión vencida. Tocá Ajustes y luego Conectar con Google para continuar.",true);render();},Math.max(0,expiry-Date.now()));sync(false);},error_callback:e=>{if(stamp!==session)return;setBusy(false);message("No se completó la ventana de Google: "+(e.type||"error"),true);}});
 try{client.requestAccessToken({prompt:""});}catch(e){setBusy(false);message(e.message,true);}
}
function demo(){if(busy)return;if(pend().length&&!confirm("Hay movimientos pendientes. Seguirán guardados en este navegador. ¿Volver al modo prueba?"))return;++session;clearTimeout(expiryTimer);synced=0;token=null;mode="demo";put("mode","demo");writeReady=false;items=get("demo",[]);invalid=0;config=DEMO_CONFIG;loaded=false;title="";resetForm(false);message("Modo prueba local. No se modificó ninguna planilla.");show("load");}
async function save(e){
 e.preventDefault();if(busy)return;
 let data,old=editing;
 try{data=C.validate({date:C.serial($("date").value),type,cat:$("category").value,detail:$("detail").value.trim(),amount:C.amount($("amount").value),medium:$("medium").value,id:old?.id||"mc_"+crypto.randomUUID()},config);}
 catch(err){formMessage(err.message,true);return;}
 if(mode==="demo"){
  try{const now=get("demo",[]);if(old){const at=now.findIndex(x=>x.id===old.id);if(at<0||!C.same(now[at],old))throw Error("El movimiento cambió. Volvé a abrirlo.");now[at]=data;}else now.push(data);put("demo",now);items=now;resetForm();formMessage("Guardado en modo prueba.");render();}catch(err){formMessage(err.message,true);}return;
 }
 if(!writeReady){formMessage("La planilla está en solo lectura.",true);return;}
 setBusy(true);message();try{
  if(old){
   await lock(async()=>{const s=await snapshot();assertReady(s);C.validate(data,s.cfg);const row=C.find(s.rows,old.id);if(!row||!rawRecord(s,row)||!C.same(rawRecord(s,row),old))throw Error("El movimiento cambió o ya no existe. Actualizá antes de editar.");await write(s,row,data);const after=await refresh(),found=C.find(after.rows,data.id);if(!found||!C.same(rawRecord(after,found)||{},data))throw Error("No se pudo confirmar el cambio; actualizá antes de editar de nuevo.");});
   resetForm();formMessage("Cambio verificado en Google Sheets.");
  }else{
   await lock(async()=>{put("queue",[...allQueue(),{sheet:target,entry:data}]);});resetForm();render();await lock(async()=>{await sendQueue();await refresh();});formMessage("Movimiento guardado y verificado en Google Sheets.");
  }
 }catch(err){formMessage(old?err.message:(pend().some(x=>x.entry.id===data.id)?"Quedó pendiente. No lo cargues de nuevo: sincronizá desde Ajustes. "+err.message:err.message),true);}
 finally{setBusy(false);}
}
function beginEdit(e){if(busy||e.pending)return;editing=e;type=e.type;chooseType(type);$("date").value=C.iso(e.date);$("amount").value=groupAmount(e.amount.toFixed(2).replace(".",","));$("detail").value=e.detail;updateOptions(e.cat,e.medium);formMessage();show("load");}
async function removeEntry(e){
 if(busy||e.pending||!confirm("¿Borrar "+e.cat+" por "+price(e.amount)+"?"))return;
 setBusy(true);try{
  if(mode==="demo"){const now=get("demo",[]),found=now.find(x=>x.id===e.id);if(!found||!C.same(found,e))throw Error("El movimiento cambió. Actualizá antes de borrar.");items=now.filter(x=>x.id!==e.id);put("demo",items);}
  else await lock(async()=>{const s=await snapshot();assertReady(s);const row=C.find(s.rows,e.id);if(!row||!C.same(rawRecord(s,row)||{},e))throw Error("El movimiento cambió o ya no existe. No se borró.");await write(s,row,null);const after=await refresh();if(C.find(after.rows,e.id))throw Error("No se pudo confirmar el borrado. Actualizá antes de repetirlo.");});
  if(editing?.id===e.id)resetForm();message(mode==="demo"?"Movimiento de prueba borrado.":"Borrado verificado. La fórmula Mes quedó intacta.");
 }catch(err){message(err.message,true);}finally{setBusy(false);}
}
$("expenseType").onclick=()=>chooseType("Gasto");$("incomeType").onclick=()=>chooseType("Ingreso");$("entry").onsubmit=save;$("cancelEdit").onclick=()=>resetForm();$("connect").onclick=()=>show("settings");
$("authorize").onclick=connect;$("demo").onclick=demo;$("refresh").onclick=()=>sync();$("retry").onclick=()=>sync();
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
if(target&&get("mode","cloud")==="cloud"){mode="cloud";items=[];config={Gasto:[],Ingreso:[],medium:[]};}resetForm(false);render();
window.addEventListener("storage",e=>{if(e.key==="mc_demo"&&mode==="demo"&&!busy){items=get("demo",[]);render();}if(e.key==="mc_queue"&&!busy)render();});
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
window.addEventListener("online",()=>{if(mode==="cloud"&&pend().length&&!busy){if(token&&Date.now()<expiry)sync();else message("Internet disponible. Reconectá Google para sincronizar.",true)}});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
