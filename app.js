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
function list(el,rows){el.replaceChildren();if(!rows.length){el.append(node("div","empty","Todavía no hay movimientos para mostrar."));return;}for(const e of rows){const inc=e.type==="Ingreso",d=node("article","record "+(inc?"income":"expense"));d.append(node("span","bubble",inc?"+":"−"));const inf=node("div","item-info");inf.append(node("b","",e.cat||"Sin categoría"));const dt=C.iso(e.date).split("-").reverse().join("/");inf.append(node("small","",[dt,e.detail,e.medium,e.pending?"Pendiente de sincronizar":""].filter(Boolean).join(" · ")));d.append(inf,node("div","value",(inc?"+":"−")+money.format(e.amount)));if(!e.pending&&(mode==="demo"||C.ID.test(e.id))){const a=node("div","actions");const edit=node("button","","Editar"),del=node("button","","Borrar");edit.type=del.type="button";edit.disabled=del.disabled=busy||mode==="cloud"&&!writeReady;edit.onclick=()=>beginEdit(e);del.onclick=()=>removeEntry(e);a.append(edit,del);d.append(a);}el.append(d);}}
function render(){
 const cloud=mode==="cloud",p=cloud?pend():[];
 $("connect").textContent=cloud?(token?"Google conectado":"Conectar Google"):"Modo prueba";
 $("banner").textContent=!cloud?"Modo prueba · Los movimientos no se envían a Finanzas.":!loaded?"Google Sheets · Conectá para leer CAJA.":!writeReady?"Solo lectura · Falta habilitar el identificador de MiCaja en la planilla.":title+" · "+(p.length?p.length+" pendiente(s)":"CAJA conectada");
 $("banner").className="banner "+(!cloud?"demo":!writeReady||p.length?"warn":"");
 $("save").textContent=busy?"Procesando…":editing?"Guardar cambios":type==="Gasto"?"Guardar gasto":"Guardar ingreso";
 $("formTitle").textContent=editing?"Editar movimiento":"Nuevo movimiento";
 $("cancelEdit").hidden=!editing;
 $("save").disabled=busy||(cloud&&!writeReady);$("authorize").disabled=busy;$("demo").disabled=busy;$("retry").disabled=busy||!cloud;$("refresh").disabled=busy;
 for(const id of ["expenseType","incomeType","amount","date","category","medium","detail","cancelEdit"])$(id).disabled=busy;
 $("pendingInfo").textContent=p.length+" pendiente(s) de esta planilla. "+allQueue().length+" pendiente(s) en total en este navegador.";
 const sorted=listData();list($("recent"),sorted.slice(0,5));
 const monthly=sorted.filter(x=>C.iso(x.date).startsWith($("month").value)&&!x.pending);
 const total=C.totals(monthly);$("incomeTotal").textContent=money.format(total.income);$("expenseTotal").textContent=money.format(total.expense);$("initial").hidden=!total.initial;$("initial").textContent="Saldo inicial (separado de ingresos): "+money.format(total.initial);
 const term=C.norm($("search").value),ft=$("filterType").value;
 const filtered=sorted.filter(e=>(!$("month").value||C.iso(e.date).startsWith($("month").value))&&(!ft||e.type===ft)&&(!term||C.norm([e.cat,e.detail,e.medium].join(" ")).includes(term)));
 $("historyInfo").textContent=filtered.length+" movimiento(s) · Totales del mes sin pendientes"+(invalid?" · "+invalid+" fila(s) no válidas en CAJA":"");
 list($("history"),filtered);
}
function requireToken(){if(!token||Date.now()>=expiry){token=null;throw Error("Sesión vencida. Volvé a conectar con Google; no se perderán los pendientes.");}}
async function api(path,method="GET",body){
 requireToken();const requestToken=token,requestTarget=target;
 const r=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(requestTarget)+path,{method,headers:{Authorization:"Bearer "+requestToken,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(r.status===401){token=null;throw Error("Sesión vencida. Volvé a conectar con Google.");}
 if(r.status===403)throw Error("Google no permite el acceso. Verificá la cuenta, los permisos de la planilla y la API de Sheets.");
 if(!r.ok)throw Error("Google Sheets respondió con error "+r.status+". Verificá antes de volver a intentar.");
 return r.json();
}
const qrange=r=>encodeURIComponent(r);
async function ranges(rs,opt="UNFORMATTED_VALUE"){const result=await api("/values:batchGet?"+rs.map(x=>"ranges="+qrange(x)).join("&")+"&valueRenderOption="+opt+"&dateTimeRenderOption=SERIAL_NUMBER");return (result.valueRanges||[]).map(r=>r.values||[]);}
async function snapshot(){
 const meta=await api("?fields=properties(title),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)) )".replace(/ /g,""));
 const ca=meta.sheets?.find(s=>s.properties.title==="CAJA")?.properties,co=meta.sheets?.find(s=>s.properties.title==="CONFIG")?.properties;
 if(!ca||!co||ca.gridProperties.columnCount<8||co.gridProperties.columnCount<13)throw Error("No se encontraron CAJA y CONFIG con la estructura esperada.");
 const max=ca.gridProperties.rowCount;if(max>30000)throw Error("CAJA supera el límite de seguridad de esta versión.");
 const n=Math.min(co.gridProperties.rowCount,1000),r="CAJA!A1:H"+max;
 const [rows,bc,m]=await ranges([r,"CONFIG!B1:C"+n,"CONFIG!M1:M"+n]);
 const ready=C.schema(rows),cfg=C.config(bc,m);
 const {out,invalid:bad}=C.records(rows);
 return {rows,ready,cfg,items:out,invalid:bad,range:r,max,gid:ca.sheetId,title:meta.properties.title};
}
function apply(s){items=s.items;invalid=s.invalid;title=s.title;writeReady=s.ready;loaded=true;const cat=$("category").value,medium=$("medium").value;config=s.cfg;updateOptions(cat,medium);$("connectionStatus").textContent="Planilla: "+title+(s.ready?" · escritura habilitada.":" · lectura OK. La columna H debe estar preparada antes de permitir escrituras.");render();}
async function refresh(){const s=await snapshot();apply(s);return s;}
function assertReady(s){if(!s.ready)throw Error("La columna H no está habilitada para MiCaja. No se realizó ninguna escritura.");}
function rawRecord(s,row){return s.items.find(e=>e.row===row);}
async function write(s,row,e){await api(":batchUpdate","POST",{requests:C.buildRequests(s.gid,row,e)});}
async function addOne(q){
 const s=await snapshot();assertReady(s);const had=C.find(s.rows,q.entry.id);
 if(had){if(!rawRecord(s,had)||!C.same(rawRecord(s,had),q.entry))throw Error("El ID ya existe con datos diferentes. No se duplicará ni sobrescribirá.");return;}
 C.validate(q.entry,s.cfg);
 const [raw]=await ranges([s.range],"FORMULA");C.schema(raw);
 if(!C.find(raw,q.entry.id)){const row=C.nextRow(raw,s.max);await write(s,row,q.entry);}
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
 try{await lock(async()=>{await refresh();if(pend().length&&writeReady){try{await sendQueue();}catch(e){err=e;}await refresh();}});if(err)throw err;if(showMessage)message("Datos actualizados.");}
 catch(e){message(e.message,true);$("connectionStatus").textContent=e.message;}
 finally{setBusy(false);}
}
function connect(){
 if(busy)return;
 let id;try{id=C.sheetId($("target").value);put("target",id);}catch(e){message(e.message,true);return;}
 if(!window.google?.accounts?.oauth2){message("Google todavía no cargó. Revisá Internet y volvé a intentar.",true);return;}
 target=id;mode="cloud";put("mode","cloud");title="";loaded=false;writeReady=false;token=null;items=[];invalid=0;config={Gasto:[],Ingreso:[],medium:[]};resetForm();message("Completá la autorización en Google.");const stamp=++session;setBusy(true);
 client=google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:SCOPE,callback:r=>{if(stamp!==session)return;setBusy(false);if(r.error||!r.access_token){message("Google no autorizó la conexión: "+(r.error||"sin token"),true);return;}token=r.access_token;expiry=Date.now()+Math.max(0,Number(r.expires_in||3600)-60)*1000;sync(false);},error_callback:e=>{if(stamp!==session)return;setBusy(false);message("No se completó la ventana de Google: "+(e.type||"error"),true);}});
 try{client.requestAccessToken({prompt:""});}catch(e){setBusy(false);message(e.message,true);}
}
function demo(){if(busy)return;++session;if(token&&window.google?.accounts?.oauth2)google.accounts.oauth2.revoke(token,()=>{});token=null;mode="demo";put("mode","demo");writeReady=false;items=get("demo",[]);invalid=0;config=DEMO_CONFIG;loaded=false;title="";resetForm(false);message("Modo prueba local. No se modificó ninguna planilla.");show("load");}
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
 }catch(err){formMessage(old?err.message:(pend().some(x=>x.entry.id===data.id)?"Quedó pendiente. No lo cargues de nuevo: sincronizá desde Conexión. "+err.message:err.message),true);}
 finally{setBusy(false);}
}
function beginEdit(e){if(busy||e.pending)return;editing=e;type=e.type;chooseType(type);$("date").value=C.iso(e.date);$("amount").value=String(e.amount).replace(".",",");$("detail").value=e.detail;updateOptions(e.cat,e.medium);formMessage();show("load");}
async function removeEntry(e){
 if(busy||e.pending||!confirm("¿Borrar "+e.cat+" por "+money.format(e.amount)+"?"))return;
 setBusy(true);try{
  if(mode==="demo"){const now=get("demo",[]),found=now.find(x=>x.id===e.id);if(!found||!C.same(found,e))throw Error("El movimiento cambió. Actualizá antes de borrar.");items=now.filter(x=>x.id!==e.id);put("demo",items);}
  else await lock(async()=>{const s=await snapshot();assertReady(s);const row=C.find(s.rows,e.id);if(!row||!C.same(rawRecord(s,row)||{},e))throw Error("El movimiento cambió o ya no existe. No se borró.");await write(s,row,null);const after=await refresh();if(C.find(after.rows,e.id))throw Error("No se pudo confirmar el borrado. Actualizá antes de repetirlo.");});
  if(editing?.id===e.id)resetForm();message(mode==="demo"?"Movimiento de prueba borrado.":"Borrado verificado. La fórmula Mes quedó intacta.");
 }catch(err){message(err.message,true);}finally{setBusy(false);}
}
$("expenseType").onclick=()=>chooseType("Gasto");$("incomeType").onclick=()=>chooseType("Ingreso");$("entry").onsubmit=save;$("cancelEdit").onclick=()=>resetForm();$("connect").onclick=()=>show("settings");
$("authorize").onclick=connect;$("demo").onclick=demo;$("refresh").onclick=()=>sync();$("retry").onclick=()=>sync();
document.querySelectorAll("[data-open]").forEach(el=>el.onclick=()=>show(el.dataset.open));for(const id of ["search","month","filterType"])$(id).addEventListener("input",render);
$("target").value=target;$("month").value=today().slice(0,7);if(target&&get("mode","cloud")==="cloud"){mode="cloud";items=[];config={Gasto:[],Ingreso:[],medium:[]};}resetForm(false);render();
window.addEventListener("storage",e=>{if(e.key==="mc_demo"&&mode==="demo"&&!busy){items=get("demo",[]);render();}if(e.key==="mc_queue"&&!busy)render();});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
