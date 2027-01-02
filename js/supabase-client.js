(function (global) {
  "use strict";

  const PROJECT_URL = "https://fzsdkagsjvlgontioubs.supabase.co";
  const PUBLISHABLE_KEY = "sb_publishable_IdFz8Fd7RUVzSwZFUXa__Q_zhKcWA-m";
  const TABLE = "vitaquest_qa_user_state";
  // Recovery stays read-only. Only an explicit cloud build can use the guarded writer.
  let nexus=false,verifiedOwner=null;
  const partialQA=false;
  let confirmedCopy=null;
  function changesFor(user,snapshot,proposed,operations){
    if(!partialQA||TABLE!=="vitaquest_qa_user_state"||!base||confirmedCopy?.owner!==user||
       confirmedCopy.revision!==base||!validRevision(base))return null;
    const before=confirmedCopy.state;
    if(Object.keys(before).some(k=>!Object.hasOwn(snapshot,k)))return null;
    const changes=Object.fromEntries(Object.entries(snapshot).filter(([k,v])=>
      stableStringify(v)!==stableStringify(before[k])));
    if(!Object.keys(changes).length)return null;
    if(!operations?.length||operations.length>64||new Set(operations).size!==operations.length||
       !operations.every(id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)))return null;
    const delta={expected:base,proposed,changes,operations};
    return JSON.stringify(delta).length<JSON.stringify(snapshot).length*.85?delta:null;
  }
  function allowedMutation(method,url,options){
    if(!nexus || readOnly || !writing || !unconfirmed || !currentUser ||
       verifiedOwner!==currentUser || !onlineSession() || locked ||
       !["POST","PATCH"].includes(method))return false;
    if(partialQA&&method==="POST"&&url.pathname==="/rest/v1/rpc/vq_qa_delta"&&!url.search){
      const expected=changesFor(currentUser,unconfirmed.snapshot,unconfirmed.updated_at,unconfirmed.sentIds);
      return !!expected&&unconfirmed.user_id===currentUser.id&&options.body===JSON.stringify(expected);
    }
    if(url.pathname!=="/rest/v1/"+TABLE)return false;
    const q=url.searchParams,insert=method==="POST";
    if(q.get("select")!=="user_id,updated_at" || [...q].length!==(insert?1:3))return false;
    if(insert ? base!==null : (!validRevision(base) || q.get("user_id")!=="eq."+currentUser.id ||
       q.get("updated_at")!=="eq."+base))return false;
    try{
      const body=JSON.parse(options.body);
      return Object.keys(body).sort().join(",")===(insert?"state,updated_at,user_id":"state,updated_at") &&
        (!insert || body.user_id===currentUser.id) && body.updated_at===unconfirmed.updated_at &&
        unconfirmed.user_id===currentUser.id && stableStringify(body.state)===stableStringify(unconfirmed.snapshot);
    }catch{return false}
  }
  let readOnly=true, preview=null;
  // Injected only into the QA web and Linux builds.
  function pairReady(){
    return TABLE==="vitaquest_qa_user_state" && nexus && !readOnly && !locked &&
      currentUser && verifiedOwner===currentUser && onlineSession() && !localError;
  }
  function pairAllowed(method,url,options){
    if(method!=="POST"||url.pathname!=="/rest/v1/rpc/vitaquest_qa_pair"||url.search||!pairReady())return false;
    try{
      const body=JSON.parse(options.body);
      return body.actor===currentUser.id && ["read","rotate","invite","accept","leave","save","gift","need","bought","mission","receive","portrait","private","card","meet","wave","journey","home"].includes(body.cmd.op);
    }catch{return false}
  }
  global.vqPairRequest=async cmd=>{
    if(!pairReady())throw Error("session");
    const user=currentUser;
    const {data,error}=await client.rpc("vitaquest_qa_pair",{actor:user.id,cmd});
    if(user!==currentUser||!pairReady())throw Error("session");
    if(error?.code==="P0001"&&error.message==="Invalid"&&cmd.op==="home")throw Error("home-format");
    if(error)throw Error(error.code==="PGRST202"?"missing":"conflict");
    return data;
  };
  function circleAllowed(method,url,options){
    if(method!=="POST"||url.pathname!=="/rest/v1/rpc/vitaquest_qa_circle"||url.search||!pairReady())return false;
    try{
      const {actor,cmd}=JSON.parse(options.body);
      return actor===currentUser.id && ["read","create","join","mark","invite","mission","block","leave","greet","rank","gift"].includes(cmd.op);
    }catch{return false}
  }
  global.vqCircleRequest=async cmd=>{
    if(!pairReady())throw Error("session");
    const user=currentUser;
    const {data,error}=await client.rpc("vitaquest_qa_circle",{actor:user.id,cmd});
    if(user!==currentUser||!pairReady())throw Error("session");
    if(error)throw Error(error.code==="PGRST202"?"missing":"conflict");
    return data;
  };

  function recoveryFetch(input,options={}) {
    const url=new URL(typeof input==="string"?input:input.url||input.href);
    const method=(options.method||input.method||"GET").toUpperCase();
    const auth=method==="POST" && passkeyOrigin() && /^\/auth\/v1\/passkeys\/(registration|authentication)\/(options|verify)$/.test(url.pathname) ||
      method==="GET" && url.pathname==="/auth/v1/user" ||
      method==="POST" && /^\/auth\/v1\/(otp|verify|token|logout)$/.test(url.pathname);
    const query=url.searchParams;
    const state=method==="GET" && url.pathname==="/rest/v1/"+TABLE &&
      currentUser && onlineSession() && query.getAll("user_id").length===1 &&
      query.get("user_id")==="eq."+currentUser.id && query.getAll("select").length===1 &&
      (query.get("select")==="user_id,state,updated_at" || (nexus&&query.get("select")==="user_id,updated_at")) &&
      [...query.keys()].every(key=>key==="select"||key==="user_id");
    if(url.origin!==PROJECT_URL || !(auth||state||pairAllowed(method,url,options)||circleAllowed(method,url,options)||allowedMutation(method,url,options))) throw Error("Petición bloqueada por recuperación");
    return global.fetch(input,{...options,redirect:"error"});
  }

  function clearReview(){
    preview=null;
    document.getElementById("cloud-compare").textContent="";
    const diff=document.getElementById("cloud-diff");
    if(diff){diff.textContent="";diff.hidden=true}
    document.getElementById("cloud-restore").hidden=true;
  }
  function showComparison(local,remote,proposed){
    const panel=document.getElementById("cloud-diff");
    if(!panel || !local)return;
    const metrics=[
      ["Rutinas",s=>s.routines?.length],
      ["Hábitos",s=>s.habits?.length],
      ["Días de historial",s=>s.dailyHistory?.length],
      ["Sesiones",s=>s.routineSessions?.length],
      ["Agua (ml)",s=>s.water?.currentMl],
      ["Comidas",s=>s.calories?.foodLogs?.length],
      ["Lotes",s=>s.calories?.pantryItems?.length],
      ["XP",s=>s.companion?.xp]
    ];
    const table=document.createElement("table");
    table.createCaption().textContent=proposed?"Vista previa de la combinación":"Comparar registros";
    const row=table.createTHead().insertRow();
    function header(tr,text,scope){
      const th=document.createElement("th");th.scope=scope;th.textContent=text;tr.append(th);
    }
    for(const label of ["Dato","Aquí","Nube",...(proposed?["Unión"]:[])])header(row,label,"col");
    const body=table.createTBody();
    for(const [label,read] of metrics){
      const tr=body.insertRow();
      header(tr,label,"row");
      const values=[read(local),read(remote)];
      if(proposed)values.push(read(proposed));
      if(new Set(values).size>1)tr.className="different";
      for(const n of values)tr.insertCell().textContent=Number.isFinite(n)?String(n):"—";
    }
    const note=document.createElement("small");
    note.textContent="— Sin dato. Las cantidades pueden coincidir aunque los registros sean distintos.";
    panel.replaceChildren(table,note);panel.hidden=false;
  }
  function counts(s){
    return [s.routines?.length||0,"rutinas ·",s.habits?.length||0,"hábitos ·",
      s.dailyHistory?.length||0,"días ·",s.routineSessions?.length||0,"sesiones ·",
      s.companion?.xp||0,"XP"].join(" ");
  }
  // Supabase timestamptz may return +00:00 or Z and fractional seconds.
  function validRevision(value){
    return typeof value==="string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
      && Number.isFinite(Date.parse(value));
  }
  // Preserve PostgreSQL microseconds without changing millisecond-only proof codes.
  function revisionKey(value){
    if(!validRevision(value))return null;
    const fraction=(value.match(/\.(\d+)/)?.[1]||"").padEnd(6,"0");
    const micros=fraction.slice(3);
    return String(Date.parse(value))+(micros==="000"?"":"."+micros);
  }
  const archive=(key,value)=>{
      const prior=localStorage.getItem(key);
      if(prior===null)localStorage.setItem(key,value);
      if(localStorage.getItem(key)!==value)throw Error();
    };
  function reviewCloud(user,row,approval){
    clearReview();
    if(!row) return status("Sin copia remota. Se conserva el perfil local, sin subir datos.","warning");
    if(row.user_id!==user.id || !validRevision(row.updated_at)) throw Error();
    const raw=JSON.stringify(row.state);
    const original=global.VitaBackup.parse(raw);
    const incoming=global.VitaBackup.prepare(raw);
    // Normalization may roll over days and add routines. Keep the exact source
    // for recovery and compare the same normalized schema on both sides.
    const localRaw=global.VitaStore.accountSnapshot(user.id);
    const local=localRaw===null?null:global.VitaBackup.prepare(localRaw);
    const same=local && stableStringify(local)===stableStringify(incoming);
    const compare=document.getElementById("cloud-compare");
    compare.textContent="Nube · "+counts(original)+"\nDispositivo · "+(local?counts(local):"sin copia de esta cuenta");
    if(local){
      showComparison(local,incoming);
      compare.textContent="Nube · "+new Date(row.updated_at).toLocaleString("es");
    }
    if(same) return status("Los perfiles coinciden. Nube de solo lectura.","success");
    const archiveKey="vq-qa-original:"+user.id+":"+row.updated_at;
    let candidate=incoming, mode="recover";
    const commonRaw=localStorage.getItem(anchor(user));
    const common=commonRaw && JSON.parse(commonRaw);
    if(local && common?.state && common.revision &&
       localStorage.getItem("vq-qa-original:"+user.id+":"+common.revision)!==null){
      if(common.revision===row.updated_at){
        if(localStorage.getItem(archiveKey)!==raw)throw Error();
        return status("Solo lectura. Esta revisión ya se recuperó. Conservamos los cambios locales.","success");
      }
      const ancestor=global.VitaBackup.prepare(JSON.stringify(common.state));
      const merged=global.VitaMerge.reconcile(ancestor,local,incoming);
      if(merged.conflicts.length){
        mode="conflict";
        if(merged.stockConflict)compare.textContent+="\nRevisa la despensa. No se pudieron conciliar los consumos de un mismo lote.";
        compare.textContent+="\n"+merged.conflicts.length+" conflictos. Mantén tu copia local cerrando esta ventana o elige recuperar la nube completa.";
      }else{
        mode="merge";
        candidate=global.VitaBackup.prepare(JSON.stringify(merged.state));
        showComparison(local,incoming,candidate);
      }
    }
    const offer={user,raw,localRaw,commonRaw,mode,revision:row.updated_at};
    if(!approval || approval.user!==user || approval.raw!==raw ||
       approval.commonRaw!==commonRaw || approval.mode!==mode || approval.revision!==row.updated_at || approval.localRaw!==localRaw){
      preview=offer;
      const button=document.getElementById("cloud-restore");
      button.textContent=mode==="merge"?"Combinar en el dispositivo":local?"Sustituir copia local por la nube":"Recuperar en este dispositivo";
      button.hidden=false;
      return status(approval?"Cambió una copia. Compara de nuevo antes de continuar.":"Solo lectura. Revisa las dos copias en Respaldo de datos.","pending");
    }
    if(!onlineSession() || user!==currentUser || global.VitaStore.accountSnapshot(user.id)!==localRaw)throw Error();
    // Atomic single-key replacement only after both originals are recoverable.
    try {
      archive(archiveKey,raw);
      if(local) protectLocal(user,JSON.parse(localRaw));
      applyRemoteState(candidate);
      clearReview();
      const anchored=checkpoint(user,incoming,row.updated_at);
      dirty=stableStringify(candidate)!==stableStringify(incoming);
      const queued=remember(user);
      if(!anchored || !queued)return status("Perfil recuperado. Falta espacio para registrar la revisión. Exporta una copia antes de continuar.","warning");
    }catch{
      return status("No se completó la recuperación. Comprueba el almacenamiento y vuelve a comparar. La nube sigue intacta.","warning");
    }
    status("Copia recuperada en este dispositivo. Nube de solo lectura.","success");
  }
  function configureRecovery(){
    for(const id of ["enter-signup","cloud-delete-account-btn","access-switch"])
      document.getElementById(id).hidden=true;
    document.documentElement.dataset.cloudReview="true";
    document.getElementById("backup-access").textContent="Entrar con mi cuenta";
    document.getElementById("cloud-review").hidden=false;
    document.getElementById("cloud-refresh").onclick=()=>loadCloudState(currentUser);
    document.getElementById("cloud-restore").onclick=()=>{
      const selected=preview;
      if(!selected || selected.user!==currentUser || !onlineSession() || loading)return;
      const action=selected.mode==="merge"?"¿Combinar los cambios en el dispositivo?":"¿Usar la copia completa de la nube en este dispositivo?";
      if(!global.confirm(action+" Se guardará la copia local anterior. La nube no cambiará."))return;
      void loadCloudState(currentUser,null,selected);
    };
  }

  let client = null;
  let currentUser = null;
  const emailKey=value=>String(value||"").trim().toLowerCase();
  const nativeApp=global.Capacitor?.getPlatform?.()==="android";
  let redirectUri;
  let lastCode;
  let locked=false, sessionKey;
  const lockKey="vitaquest-qa-explicit-logout";
  const intentKey="vitaquest-qa-login-start";
  const freshIntent=()=>{
    try {
      const age=Date.now()-Number(localStorage.getItem(intentKey));
      return age>=0 && age<3600000;
    } catch {return false;}
  };
  function purgeSession(keepVerifier=false){
    // Leave profile snapshots, common revisions and pending operations intact.
    for(const suffix of ["","-user"]) localStorage.removeItem(sessionKey+suffix);
    if(!keepVerifier) localStorage.removeItem(sessionKey+"-code-verifier");
  }
  function maskProfile(){
    // Keep DOM references valid for outstanding timers until navigation commits.
    for(const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    for(const child of document.body.children) {
      child.hidden=true;
      child.inert=true;
      child.style.setProperty("display","none","important");
    }
  }
  async function logout(){
    if(leaving || !client) return;
    if(nexus && currentUser && (localError || dirty || unconfirmed || writing)){
      const warning=localError?"Hay cambios sin guardar. Si sales podrías perderlos. Cancela para exportar una copia.":
        "Quedan cambios por confirmar. Vuelve a entrar con esta cuenta en el mismo navegador para recuperarlos.";
      if(!global.confirm(warning+" ¿Cerrar sesión de todos modos?"))return;
    }
    leaving=true;
    locked=true;
    currentUser=null;
    clearTimeout(saveTimer);
    clearTimeout(expiryTimer);
    try {
      localStorage.setItem(lockKey,"yes");
      localStorage.removeItem(intentKey);
    } catch {}
    maskProfile();
    const note=document.createElement("p");
    note.textContent="Cerrando sesión en este dispositivo…";
    document.body.append(note);
    try {
      await Promise.race([client.auth.signOut({scope:"local"}),new Promise(r=>setTimeout(r,2000))]);
    } catch {}
    try {purgeSession();} catch {
      note.textContent="No se pudo limpiar la sesión. Cierra la ventana y revisa el almacenamiento.";
      return;
    }
    global.location.replace(global.location.origin+global.location.pathname);
  }
  function unlock(){
    locked=false;
    try{localStorage.removeItem(lockKey);localStorage.removeItem(intentKey);}catch{}
  }
  async function consumeCallback(event) {
    if (!redirectUri || !event?.url || currentUser || leaving || !freshIntent()) return;
    let url;
    try {url=new URL(event.url);} catch {return;}
    if (url.href.split("?")[0]!==redirectUri || url.hash || [...url.searchParams.keys()].some(k=>k!=="code") || url.searchParams.getAll("code").length!==1) return;
    const code=url.searchParams.get("code");
    if (!code || code===lastCode || code.length>2048) return;
    lastCode=code;
    try {
      const {data,error}=await client.auth.exchangeCodeForSession(code);
      if(error || !data?.session) throw Error();
      unlock();
      await handleSession(data.session);
    } catch {
      status("Enlace inválido o vencido. Solicita otro código en este dispositivo.", "warning");
    }
  }
  let channel = null, channelGeneration=0, checkTimer=null, checkPending=false;
  // A clean foreground check needs only the revision. A changed row still
  // uses full identity checks, validation and reconciliation before application.
  let probe=null, lastProbe=0;
  async function checkRevision(user){
    if(!nexus||!user||user!==currentUser||!onlineSession()||localError||unconfirmed||document.hidden)return;
    if(base===undefined||dirty||writing||loading||verifiedOwner!==user)return requestFreshCopy(user);
    if(probe===user)return;
    const expected=base, epoch=networkEpoch;
    probe=user;
    lastProbe=Date.now();
    try{
      const result=await client.from(TABLE).select("user_id,updated_at").eq("user_id",user.id).maybeSingle();
      if(user!==currentUser||epoch!==networkEpoch||expected!==base||dirty||writing||loading||!onlineSession()||localError)return;
      if(result.error){
        if(!pauseOnRejection(result.status,result.error))status("Volveremos a comprobar la conexión.","warning");
        return;
      }
      if(expected===null && result.data===null)return;
      if(result.data?.user_id===user.id && revisionKey(result.data.updated_at)===revisionKey(expected) && validRevision(expected)){
        probes++;traceSync("Revisión sin cambios");checkedAt=new Date();renderSync();
      }else requestFreshCopy(user);
    }catch{
      if(user===currentUser&&epoch===networkEpoch&&expected===base&&!dirty)status("No se pudo comprobar la revisión. Revisa la conexión.","warning");
    }finally{if(probe===user)probe=null}
  }

  function chooseCopies(entries){
    const dialog=document.getElementById("copy-review");
    const fields=document.getElementById("copy-fields");
    fields.replaceChildren();
    const updateSelection=()=>{
      const selected=[...fields.querySelectorAll("input:checked")];
      const cloud=selected.filter(x=>x.value==="Nube").length;
      document.getElementById("resolution-count").textContent="Dispositivo "+(selected.length-cloud)+" · Nube "+cloud+" · Por decidir "+(entries.length-selected.length);
    };
    fields.onchange=updateSelection;
    updateSelection();
    for(const [i,[path,local,remote]] of entries.entries()){
      const group=document.createElement("fieldset"),legend=document.createElement("legend");
      legend.textContent=path.replace(/^state\./,"");
      group.append(legend);
      for(const [name,value] of [["Dispositivo",local],["Nube",remote]]){
        const label=document.createElement("label"),radio=document.createElement("input");
        radio.type="radio";radio.name="choice"+i;radio.value=name;radio.required=true;
        label.append(radio,name+" · "+(value===undefined?"Eliminado":JSON.stringify(value)));
        group.append(label);
      }
      fields.append(group);
    }
    return new Promise(resolve=>{
      dialog.returnValue="";
      dialog.onclose=()=>{
        const choices=entries.map((_,i)=>fields.querySelector('input[name="choice'+i+'"]:checked')?.value);
        fields.replaceChildren();fields.onchange=null;dialog.onclose=null;
        resolve(dialog.returnValue==="apply"&&choices.every(Boolean)?choices:null);
      };
      dialog.showModal();
    });
  }
  function requestFreshCopy(user){
    if(user!==currentUser || !onlineSession() || readOnly)return;
    checkPending=true;
    if(loading || writing || checkTimer!==null)return;
    checkTimer=setTimeout(()=>{
      checkTimer=null;
      if(!checkPending || user!==currentUser || !onlineSession() || loading || writing)return;
      checkPending=false;
      if(base!==undefined && !unconfirmed)void loadCloudState(user);
    },250);
  }
  let realtimeConnected = false;
  let saveTimer = null;
  let dirty = false;
  let saveRevision = 0;
  let applyingRemote = false;

  let checkedAt=null, localError=false;
  // An explicit choice applies only to the two snapshots actually reviewed.
  let pendingChoice=null;
  function renderChoice(){
    const panel=document.getElementById("pending-choice");
    if(!panel)return;
    const active=pendingChoice && currentUser && pendingChoice.owner===currentUser;
    panel.hidden=!active;
    const link=document.getElementById("connection");
    if(link?.setAttribute){
      if(active){
        link.setAttribute("role","button");
        link.tabIndex=0;
        link.onclick=()=>{
          if(!pendingChoice || pendingChoice.owner!==currentUser)return;
          document.getElementById("open-profile").click();
          panel.open=true;
          panel.querySelector("summary").focus();
        };
        link.onkeydown=e=>{
          if(e.key==="Enter" || e.key===" "){e.preventDefault();link.click()}
        };
      }else{
        link.onclick=link.onkeydown=null;
        link.removeAttribute("tabindex");
        link.removeAttribute("role");
      }
    }
    if(!active){panel.open=false;return}
    const {remote,canSend,areas}=pendingChoice;
    const title=document.getElementById("choice-title");
    if(title)title.textContent=remote?"Hay dos versiones · Revisar":"Solo en este dispositivo · Guardar";
    document.getElementById("choice-copy").textContent=remote?
      "Diferencias en "+areas+". Si usas la nube, guardaremos antes una copia local.":
      "Guarda tu progreso en tu cuenta para verlo en otros dispositivos.";
    document.getElementById("choice-send").textContent=remote?"Subir y reemplazar la copia de la nube":"Guardar en mi cuenta";
    for(const id of ["choice-send","choice-restore"]){
      const btn=document.getElementById(id);
      btn.hidden=id==="choice-send"?!canSend:!remote;
      btn.disabled=loading || writing || !onlineSession() || localError;
    }
  }
  function syncLabel(){
    if(localError)return "Sin guardar";
    if(!navigator.onLine)return dirty?"Pendiente · sin red":"Sin conexión";
    if(!currentUser)return "En este dispositivo";
    if(readOnly)return "Nube · solo lectura";
    if(unconfirmed)return writing?"Guardando…":"Sin confirmar";
    if(loading)return "Comprobando…";
    if(pendingChoice?.owner===currentUser)return "Revisar copia";
    if(base===undefined)return "Sincronización en pausa";
    if(dirty)return "Pendiente";
    return base===null?"Cuenta lista":"Sincronizado";
  }
  function saveSummary(){
    if(localError)return "No pude guardar los cambios. Revisa el espacio libre antes de cerrar la app.";
    if(!currentUser)return "En modo invitado, el progreso queda en este dispositivo. Inicia sesión para usar una cuenta.";
    if(readOnly)return "Esta copia es de solo lectura. No se envían cambios.";
    if(pendingChoice?.owner===currentUser)return "Hay dos copias distintas. Revisa tu perfil para elegir sin perder datos.";
    if(!navigator.onLine)return "Sin conexión. Conservamos tus datos aquí y volveremos a comprobarlos al conectar.";
    if(loading||writing)return "Estoy comprobando tu progreso. Espera un momento.";
    if(unconfirmed||dirty)return "Hay cambios locales que la nube aún no ha confirmado.";
    if(base===undefined)return "No puedo confirmar el guardado. Revisa tu cuenta en Mi perfil.";
    if(base===null)return "Tu cuenta está lista. El primer registro se guardará automáticamente.";
    return "Tu progreso está sincronizado. Usa la misma cuenta en tus otros dispositivos.";
  }
  let diagnosticsOwner=null, proofKey="", probes=0, sent=0;
  const events=[];
  function traceSync(label){
    if(!nexus||!currentUser)return;
    if(diagnosticsOwner!==currentUser)resetTrace();
    events.unshift(new Date().toLocaleTimeString("es")+" · "+label);
    events.length=Math.min(events.length,5);
  }
  let checkToken=0;
  async function inspectCloud(compare){
    const user=currentUser,token=++checkToken,epoch=networkEpoch;
    const result=document.getElementById("probe-result");
    if(!user||!onlineSession()){result.textContent="Sin conexión. Conserva tus registros locales.";return}
    result.textContent="Consultando sin enviar cambios…";
    try{
      const {data,error}=await client.from(TABLE).select(compare?"user_id,state,updated_at":"user_id,updated_at").eq("user_id",user.id).maybeSingle();
      if(currentUser!==user||token!==checkToken)return;
      if(error||epoch!==networkEpoch||!onlineSession()||(data&&data.user_id!==user.id))throw Error();
      if(!data){result.textContent="Conexión activa · Cuenta sin copia remota";return}
      if(!compare){result.textContent="Conexión activa · Respuesta de la cuenta recibida";return}
      const areas=changedAreas(localState(),withCurrentDefaults(global.VitaBackup.prepare(JSON.stringify(data.state))));
      result.textContent=areas.length?"Diferencias · "+areas.join(", ")+". Revisa los pendientes antes de sincronizar.":"Las dos copias coinciden en esta consulta.";
    }catch{if(user===currentUser&&token===checkToken)result.textContent="No se pudo verificar. Revisa la red y la sesión."}
  }
  function resetTrace(){
    checkToken++;
    for(const id of ["probe-result","pending-topics","queue-lines"]){
      const el=document.getElementById(id);if(el)el.textContent="";
    }
    diagnosticsOwner=currentUser;
    events.length=0;
    probes=sent=0;
    proofKey="";
  }
  function diagnostics(){
    const proof=document.getElementById("pair-proof");
    if(!proof)return;
    if(currentUser!==diagnosticsOwner)resetTrace();
    const log=document.getElementById("pair-events");
    log.replaceChildren(...events.map(text=>{
      const row=document.createElement("li");row.textContent=text;return row;
    }));
    document.getElementById("pair-stats").textContent=currentUser?
      probes+" comprobaciones sin descarga de perfil · "+sent+" envíos confirmados":"";
    const context=document.getElementById("ce-sync");
    if(context)context.textContent=currentUser?[syncLabel(),realtimeConnected?"Avisos activos":"Avisos en pausa",navigator.connection?.saveData?"Ahorro de datos":"",checkedAt?"Última comprobación "+checkedAt.toLocaleTimeString("es"):""].filter(Boolean).join(" · "):"";
    const step=document.getElementById("pair-step");
    const key=currentUser&&base&&validRevision(base)&&verifiedOwner===currentUser&&
      !dirty&&!writing&&!loading&&!localError&&!unconfirmed&&onlineSession()?currentUser.id+"|"+TABLE+"|"+revisionKey(base):"";
    step.textContent=!currentUser?"":localError?"Exporta una copia antes de continuar.":
      !onlineSession()?"Reconecta este equipo para comparar.":dirty||unconfirmed?"Confirma el envío local primero.":
      key?"Compara los códigos en ambos equipos. Identifican la cuenta y la revisión confirmada.":"Sincroniza este equipo antes de comparar.";
    if(!key){proofKey="";proof.textContent="";return}
    if(key===proofKey)return;
    proofKey=key;
    proof.textContent="";
    if(!global.crypto?.subtle)return;
    global.crypto.subtle.digest("SHA-256",new TextEncoder().encode(key)).then(bytes=>{
      if(proofKey===key)proof.textContent="Código de revisión · "+Array.from(new Uint8Array(bytes).slice(0,6),n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
    }).catch(()=>{proofKey=""});
  }
  function renderSync(){
    if(!nexus)return;
    const label=syncLabel(),card=document.getElementById("sync-card");
    document.getElementById("connection").textContent=label;
    card.hidden=!currentUser;
    renderChoice();
    diagnostics();
    const revision=document.getElementById("sync-revision");
    if(revision)revision.textContent=currentUser&&base&&validRevision(base)?
      "Revisión de nube · "+new Date(base).toISOString().replace("T"," ").replace("Z"," UTC"):"";
    if(!currentUser)return;
    document.getElementById("sync-label").textContent=pendingChoice?"Copia pendiente":label;
    const time=document.getElementById("save-time");
    if(time)time.textContent=checkedAt && base && !localError && !dirty && !unconfirmed ?
      "Confirmado · "+checkedAt.toLocaleString("es",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):
      base===null && !dirty && !unconfirmed && !localError ? "Guardado automático activo" : "";
    const queue=document.getElementById("sync-queue");
    if(queue){
      let text;
      try{
        const lines=document.getElementById("queue-lines");
        lines?.replaceChildren();
        const record=pendingRecord(currentUser);
        if(lines){
          const ops=Array.isArray(record?.journal)?record.journal:[];
          for(const op of [...ops].reverse()){
            const item=document.createElement("li");
            const age=Math.max(0,Math.floor((Date.now()-op.at)/60000));
            item.textContent=(op.batch?"Lote":"Cambio")+" · "+op.areas.join(", ")+" · "+(age<1?"ahora":age+" min")+" · "+String(op.id).slice(0,8);
            lines.append(item);
          }
          if(!ops.length)lines.textContent="Sin operaciones individuales en cola.";
        }
        const topics=document.getElementById("pending-topics");
        if(topics){
          const ops=record?.journal||[];
          topics.textContent=ops.length?"Cambios locales · "+[...new Set(ops.flatMap(x=>x.areas))].join(", ")+" · "+ops.length+" grupos":"";
        }
        text=localError?"Falló el guardado local":unconfirmed||record?.receipt?"Envío sin confirmar":
          record?.localOnly?"Perfil recuperado · solo lectura":dirty||record?"Una copia local pendiente":"Sin envíos pendientes";
      }catch{text="Cola local sin verificar"}
      queue.textContent=text;
    }
    const live=document.getElementById("sync-live");
    if(live)live.textContent=!onlineSession()?"Avisos en pausa":realtimeConnected?
      "Tiempo real activo":"Sin avisos en vivo";
    document.getElementById("sync-date").textContent=checkedAt?
      "Última confirmación · "+checkedAt.toLocaleString("es",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",second:"2-digit"}):
      "Sin confirmación en esta sesión";
    for(const id of ["sync-now","cloud-refresh-sync"]){
      const btn=document.getElementById(id);
      if(id==="sync-now")btn.hidden=base!==undefined && !unconfirmed && !localError;
      btn.disabled=!onlineSession() || loading || writing || localError;
      btn.textContent=loading || writing?"Comprobando…":id==="sync-now"?"Revisar":"Sincronizar ahora";
    }
  }
  const status = (message, kind = "muted") => {
    renderSync();
    const node = document.getElementById("cloud-status");
    if (!node) return;
    node.textContent = message;
    node.dataset.kind = kind;
    for(const id of ["access-status","profile-status"]){
      const target=document.getElementById(id);
      if(!target)continue;
      target.textContent=message;
      if(id==="profile-status")target.toggleAttribute?.("data-important",kind==="warning" || (kind==="pending" && base===undefined));
    }
  };

  function updateAccountUi(user) {
    const form = document.getElementById("cloud-login-form");
    const controls = document.getElementById("cloud-account-controls");
    const link=document.getElementById("backup-access");
    if(link) link.hidden=nexus || Boolean(user);
    const email = document.getElementById("cloud-user-email");
    if (form) form.classList.toggle("hidden", Boolean(user));
    document.getElementById("cloud-code-form")?.classList.toggle("hidden", Boolean(user));
    if (controls) controls.classList.toggle("hidden", !user);
    if (email) email.textContent = user ? user.email || "Cuenta VitaQuest" : "";
  }

  function localState() {
    return global.VitaStore.loadState();
  }

  function withCurrentDefaults(remote) {
    const defaults = global.VitaStore.createDefaultState();
    return {
      ...defaults,
      ...remote,
      water: { ...defaults.water, ...(remote.water || {}) },
      calories: { ...defaults.calories, ...(remote.calories || {}) },
      companion: {
        ...defaults.companion,
        ...(remote.companion || {}),
        unlockedSpecies: Array.from(new Set([...(defaults.companion.unlockedSpecies || []), ...(Array.isArray(remote.companion?.unlockedSpecies) ? remote.companion.unlockedSpecies : []), ...(remote.companion?.species ? [remote.companion.species] : [])])),
        petNames: remote.companion?.petNames
          ? { ...(defaults.companion.petNames || {}), ...remote.companion.petNames }
          : { ...(defaults.companion.petNames || {}), [remote.companion?.species || "sprout"]: remote.companion?.name || "Lumi" },
        stats: { ...defaults.companion.stats, ...(remote.companion?.stats || {}) }
      },
      routines: Array.isArray(remote.routines)
        ? remote.routines.map((routine) => ({
            ...routine,
            category: routine.category || defaults.routines.find((item) => item.id === routine.id)?.category || "strength",
            equipment: routine.equipment || defaults.routines.find((item) => item.id === routine.id)?.equipment || "none"
          })).concat(defaults.routines.filter((routine) => !remote.routines.some((item) => item.id === routine.id)))
        : defaults.routines
    };
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (value && typeof value === "object") {
      return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value);
  }

  // Immutable account-specific recovery points before interactive replacement.
  const recoveryPrefix = user => "vq-qa-before-merge:" + user.id + ":";
  function recoveryKeys() {
    if (!currentUser) return [];
    const prefix=recoveryPrefix(currentUser);
    return Object.keys(localStorage).filter(key=>key.startsWith(prefix)).sort().reverse();
  }
  function recoveryData(key) {
    if (!currentUser || !key.startsWith(recoveryPrefix(currentUser))) throw Error("Otra cuenta");
    return global.VitaBackup.prepare(localStorage.getItem(key));
  }
  function protectLocal(user,state) {
    const text=global.VitaBackup.serialize(state);
    global.VitaBackup.prepare(text);
    const key=recoveryPrefix(user)+new Date().toISOString();
    if(localStorage.getItem(key)) throw Error("Copia existente");
    localStorage.setItem(key,text);
    if(localStorage.getItem(key)!==text) throw Error("Sin espacio");
    global.dispatchEvent(new CustomEvent("vitaquest:recovery"));
  }

  function applyRemoteState(remoteState) {
    if (!remoteState || typeof remoteState !== "object" || Array.isArray(remoteState)) return;
    applyingRemote = true;
    try {
    if (!global.VitaStore.saveState(remoteState, { remote: true })) throw new Error("Sin espacio local");
    dirty = false;
    global.dispatchEvent(new CustomEvent("vitaquest:remote-state", { detail: { state: remoteState } }));
    } finally { applyingRemote = false; }
  }

  // The durable outbox is the last local snapshot plus the acknowledged server
  // revision. Coalesce edits, never replay an older snapshot over a newer one.
  let networkEpoch=0;
  let base, unconfirmed = null, writing = false, retries = 0, loading = false;
  const marker = user => "vq-qa-pending:" + user.id;
  const anchor = user => "vq-qa-common:" + user.id;
  function checkpoint(user,state,revision=base) {
    if (!global.VitaMerge) return false;
    try { localStorage.setItem(anchor(user),JSON.stringify({revision,state})); return true; }
    catch { localStorage.removeItem(anchor(user)); status("Sin espacio para combinar cambios.", "warning"); }
  }
  function pendingRecord(user) {
    const raw=localStorage.getItem(marker(user));
    if(raw==null)return null;
    const entry=JSON.parse(raw);
    if(!entry || typeof entry!=="object" || Array.isArray(entry) ||
       (entry.localOnly!==undefined && entry.localOnly!==true) ||
       (entry.base!=null && !validRevision(entry.base)))throw Error("Invalid marker");
    if(entry.receipt!==undefined){
      const r=entry.receipt;
      if(entry.localOnly || !r || r.user_id!==user.id || !validRevision(r.updated_at) ||
         !r.snapshot || typeof r.snapshot!=="object" || Array.isArray(r.snapshot))throw Error("Invalid receipt");
    }
    return entry;
  }
  const sections={water:"Agua",calories:"Nutrición y despensa",habits:"Hábitos",routines:"Rutinas",routineSessions:"Sesiones",personalProfile:"Perfil",companion:"Lumi",pointsBank:"Puntos",sharedWorkout:"Entrenamiento"};
  function changedAreas(a,b){
    const names=new Set();
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
      if(stableStringify(a[k])!==stableStringify(b[k]))names.add(Object.hasOwn(sections,k)?sections[k]:"Otros ajustes");
    }
    return [...names];
  }
  function operation(event){
    if(!nexus||readOnly||!event?.detail?.state||!global.crypto?.randomUUID)return;
    let areas=[];
    try{areas=changedAreas(JSON.parse(event.detail.previousRaw||"{}"),event.detail.state)}catch{}
    return {id:global.crypto.randomUUID(),areas,at:Date.now()};
  }
  function remember(user,settled=false,change,ack=[]) {
    try {
      const prior=pendingRecord(user);
      if(!readOnly && prior?.localOnly && !(nexus && settled && verifiedOwner===user)){
        status("La copia procede de recuperación en solo lectura. Exporta el perfil antes de cambiar de entorno.","warning");
        return false;
      }
      if (dirty) {
        const revision=readOnly ? JSON.parse(localStorage.getItem(anchor(user))||"null")?.revision : base;
        // Keep evidence across offline edits, including before the first verified read.
        const receipt=readOnly || settled ? undefined : unconfirmed ?? prior?.receipt;
        const journal=Array.isArray(prior?.journal)?prior.journal.filter(x=>x?.id&&!ack.includes(x.id)):[];
        if(change)journal.push(change);
        if(journal.length>64){
          const first=journal.splice(0,journal.length-63);
          journal.unshift({id:global.crypto.randomUUID(),areas:[...new Set(first.flatMap(x=>x.areas))],at:first[0].at,batch:true});
        }
        localStorage.setItem(marker(user), JSON.stringify({...(journal.length?{journal}:{}),base:revision===undefined?prior?.base:revision,receipt,
          ...(readOnly?{localOnly:true}:{})}));
      }
      else localStorage.removeItem(marker(user));
      return true;
    } catch { status("No hay espacio para guardar la cola.", "warning"); }
  }
  let accessDenied=null,permissionCheckAt=0,denials=0;
  function recheckPermission(){
    if(!permissionCheckAt || Date.now()<permissionCheckAt || !currentUser ||
       accessDenied!==currentUser || document.hidden || !onlineSession() || localError ||
       writing || loading || readOnly || pendingChoice || !nexus)return;
    permissionCheckAt=0;
    void loadCloudState(currentUser);
  }
  function pauseOnRejection(code,error,operation="leer"){
    if(!error)return false;
    if(error.code==="42501")code=403;
    const explanation={
      401:"La sesión caducó. Vuelve a iniciar sesión.",
      403:"El servidor no permitió "+operation+" tu progreso.",
      413:"La copia supera el tamaño permitido. Exporta tus datos.",
      429:"Se alcanzó el límite de solicitudes. Inténtalo más tarde."
    }[code];
    if(!explanation)return false;
    if(code===403){
      accessDenied=currentUser;
      if(nexus && !readOnly && currentUser){
        // A rejected write was never committed. Preserve the journal and base,
        // but do not treat the preflight receipt as an ambiguous timeout.
        if(operation==="guardar"){
          unconfirmed=null;
          if(!remember(currentUser,true)){base=undefined;localError=true;return true}
        }
        permissionCheckAt=Date.now()+Math.min(900000,60000*2**Math.min(denials++,4));
      }
    }
    clearTimeout(saveTimer);
    verifiedOwner=null;
    base=undefined;
    status(code===403 && permissionCheckAt
      ?"Guardado en este dispositivo. Reintentaremos cuando la cuenta tenga acceso."
      :explanation+" Conservamos la copia local.","warning");
    return true;
  }
  function retry(user) {
    clearTimeout(saveTimer);
    const automatic=navigator.onLine && (nexus || retries < 5);
    const delay=automatic?Math.min(300000,1000 * 2 ** Math.min(retries,9)):0;
    const hint=!navigator.onLine?"Sin conexión.":automatic?"Próximo intento en "+delay/1000+" s.":"Revisa la conexión y pulsa Sincronizar ahora.";
    status(nexus?"Guardado en este dispositivo. Reintentaremos automáticamente.":"Sin sincronizar. Conservamos la copia local. "+hint, "warning");
    if (automatic) {
      retries++;
      saveTimer = setTimeout(() => {
        if (currentUser === user) void (base === undefined || unconfirmed ? loadCloudState(user) : persistNow());
      }, delay);
    }
  }
  async function persistNow() {
    const user = currentUser;
    if (localError || readOnly || !user || writing || unconfirmed || applyingRemote || !dirty || !onlineSession() || base === undefined) return;
    writing = true;
    const epoch=networkEpoch;
    const revision = saveRevision;
    let conflict = false;
    try {
      const snapshot = localState();
      if(nexus){
        if(verifiedOwner!==user || !global.VitaStore.accountSnapshot(user.id)){
          base=undefined;
          return status("Falta una copia de esta cuenta. Envío pausado.","warning");
        }
        try{global.VitaBackup.prepare(JSON.stringify(snapshot));}
        catch{base=undefined;return status("Perfil incompleto. Revisa tu copia antes de sincronizar.","warning");}
      }
      const updated_at = new Date(Math.max(Date.now(), (Date.parse(base) || 0) + 1)).toISOString();
      const table = client.from(TABLE);
      const sentIds=(pendingRecord(user)?.journal||[]).map(op=>op.id);
      const delta=changesFor(user,snapshot,updated_at,sentIds);
      const query = delta?client.rpc("vq_qa_delta",delta):base === null
        ? table.insert({user_id:user.id, state:snapshot, updated_at})
        : table.update({state:snapshot, updated_at}).eq("user_id", user.id).eq("updated_at", base);
      // From this point a timeout does not tell us whether the server committed.
      unconfirmed={user_id:user.id,updated_at,snapshot,...(sentIds.length?{sentIds}:{})};
      if(!remember(user)){
        unconfirmed=null;
        base=undefined;
        return;
      }
      renderSync();
      const {data,error,status:responseCode} = await (delta?query:query.select("user_id,updated_at")).maybeSingle();
      if (user !== currentUser) return;
      if(epoch!==networkEpoch)return;
      if(pauseOnRejection(responseCode,error,"guardar"))return;
      if (error && error.code !== "23505") return retry(user);
      if(delta&&data&&!error&&JSON.stringify(data.accepted)!==JSON.stringify(sentIds)){
        traceSync("Confirmación incompleta · revisando copia");
        return retry(user);
      }
      if (data && !error && (data.user_id!==user.id || !validRevision(data.updated_at) ||
          revisionKey(data.updated_at)!==revisionKey(updated_at) || !onlineSession())) {
        return retry(user);
      }
      unconfirmed=null;
      if (!data || error) {
        base = undefined;
        conflict = true;
      } else {
        base = data.updated_at;
        if(partialQA)confirmedCopy={owner:user,revision:base,state:structuredClone(snapshot)};
        denials=0;permissionCheckAt=0;accessDenied=null;
        sent++;traceSync(delta?"Envío parcial confirmado":"Envío confirmado");
        checkedAt=new Date();
        if(!checkpoint(user,snapshot) && nexus){
          base=undefined;
          return;
        }
        retries = 0;
        dirty = revision !== saveRevision;
        remember(user,true,null,sentIds);
        if (dirty) scheduleSave();
        else status("Sincronizado con tu cuenta", "success");
      }
    } catch {
      if (user === currentUser && epoch===networkEpoch) retry(user);
    } finally {
      if (user === currentUser){
        writing=false;
        renderSync();
        if(epoch!==networkEpoch){
          if(onlineSession())void loadCloudState(user);
        }else if(checkPending)requestFreshCopy(user);
      }
    }
    if (conflict) {
      if (++retries > 5) return status("Ediciones simultáneas. Reanuda al reconectar.", "warning");
      await loadCloudState(user);
    }
  }

  function scheduleSave(event) {
    if (!currentUser || applyingRemote) return;
    localError=false;
    dirty = true;
    saveRevision += 1;
    if(readOnly)clearReview();
    const queued=remember(currentUser,false,operation(event));
    if(!queued){base=undefined;renderSync();return}
    if(readOnly){
      status("Guardado en este dispositivo. Nube de solo lectura. Vuelve a comparar antes de recuperar.","pending");
      return;
    }
    if(base===undefined && navigator.onLine){
      if(!loading && !unconfirmed)status("Cambios guardados aquí. Sincronización en pausa.","pending");
      renderSync();
      return;
    }
    status(navigator.onLine ? "Cambios pendientes de sincronizar…" : "Sin conexión; cambios guardados en este dispositivo.", "pending");
    clearTimeout(saveTimer);
    const user=currentUser;
    saveTimer = setTimeout(() => {
      if(user===currentUser)void (unconfirmed ? loadCloudState(user) : persistNow());
    }, 700);
  }

  async function loadCloudState(user,verifiedIdentity,approval) {
    if (localError || !onlineSession() || !client || !user || user !== currentUser || loading || writing) return;
    checkPending=false;
    loading = true;
    renderSync();
    if(readOnly)clearReview();
    verifiedOwner=null;
    const epoch=networkEpoch;
    const previous = base;
    base = undefined;
    let result;
    try {
      const identity = verifiedIdentity || await client.auth.getUser();
      if(user!==currentUser) return;
      if(epoch!==networkEpoch || !onlineSession()){
        loading=false;
        renderSync();
        if(onlineSession())return loadCloudState(user);
        return;
      }
      if(identity.error || identity.data?.user?.id!==user.id || !identity.data.user.email_confirmed_at) {
        loading=false;
        renderSync();
        if(identity.error?.status===429)return pauseOnRejection(429,identity.error);
        if(identity.error && ![401,403].includes(identity.error.status)) return retry(user);
        status("No se pudo acreditar la cuenta. Sincronización bloqueada.","warning");
        await client.auth.signOut({scope:"local"});
        return;
      }
      result = await client.from(TABLE).select("user_id,state,updated_at").eq("user_id", user.id).maybeSingle();
    } catch { result = {error:true}; }
    if (currentUser !== user) return;
    loading = false;
    renderSync();
    if(localError || !onlineSession())return;
    if(epoch!==networkEpoch)return loadCloudState(user);
    if(checkPending)requestFreshCopy(user);
    if(pauseOnRejection(result.status,result.error))return;
    if (result.error) return retry(user);
    if(readOnly){
      if(!onlineSession())return;
      retries=0;
      try{reviewCloud(user,result.data,approval);}
      catch{clearReview();status("No se pudo validar la cuenta o una de sus copias. Se conservan ambas.","warning");}
      return;
    }
    const data = result.data;
    if(!onlineSession())return;
    if(data!==null && (!data || data.user_id!==user.id || !validRevision(data.updated_at))) {
      status("No se pudo verificar el propietario o la revisión. Copia local intacta.","warning");
      return;
    }

    if(nexus && global.VitaStore.localScope()!=="vitaquest_qa_state_v1:user:"+encodeURIComponent(user.id))
      return status("El perfil activo cambió. Vuelve a iniciar sesión.","warning");
    if(nexus && data && (!data.state?.lastActiveDate || !Array.isArray(data.state.habits) || !data.state.calories)){
      return status("La copia remota está incompleta. Sincronización pausada.","warning");
    }
    const next = data?.updated_at ?? null;
    const local = localState();
    let incoming;
    try {
      incoming=data && withCurrentDefaults(global.VitaBackup ? global.VitaBackup.prepare(JSON.stringify(data.state)) : data.state);
    } catch {
      status("Copia remota incompatible. Sincronización pausada sin sobrescribir datos.", "warning");
      return;
    }
    const same = incoming && (stableStringify(local) === stableStringify(incoming) ||
      stableStringify(local) === stableStringify(data.state));
    // Never automatically upload a shared device snapshot after a session switch.
    let queued;
    try { queued=pendingRecord(user); }
    catch { return status("No se pudo comprobar la cola local. Conserva una copia antes de continuar.","warning"); }
    if(queued?.localOnly && !(nexus && approval==="link"))return status("Perfil recuperado en solo lectura. Pulsa Revisar para activarlo.","warning");
    if(nexus && queued && !global.VitaStore.hasSnapshot()){
      return status("Falta el perfil local con cambios pendientes. Sincronización pausada.","warning");
    }
    const receipt=unconfirmed ?? queued?.receipt;
    unconfirmed=null;
    const confirmed=receipt && incoming && revisionKey(next)===revisionKey(receipt.updated_at) &&
      stableStringify(receipt.snapshot)===stableStringify(data.state);
    const resume = dirty && previous !== undefined && previous === next;
    const decision=approval?.choice;
    if(nexus){
      pendingChoice=null;
      renderChoice();
      if(decision && (decision.owner!==user || decision.epoch!==networkEpoch ||
          decision.local!==stableStringify(local) || decision.revision!==next ||
          decision.source!==stableStringify(data?.state??null) ||
          decision.marker!==localStorage.getItem(marker(user)) || checkPending)){
        return status("Una copia cambió. Pulsa Revisar para ver los datos actuales.","warning");
      }
    }
    let common;
    try { common = JSON.parse(localStorage.getItem(anchor(user))); } catch {}
    if(queued?.localOnly){
      if(!common?.state || !incoming || !global.VitaStore.hasSnapshot() ||
         !validRevision(common.revision) || common.revision!==queued.base)
        return status("No hay una base común verificable. Exporta el perfil antes de continuar.","warning");
      if(!global.confirm("¿Activar sincronización de este perfil recuperado? Los cambios locales se podrán enviar a tu cuenta. Se guardará una copia previa."))return status("Perfil recuperado en solo lectura. No se enviaron cambios.","muted");
      try{
        global.VitaBackup.prepare(JSON.stringify(common.state));
        protectLocal(user,local);
      }catch{return status("No se pudo proteger el perfil. No se han enviado cambios.","warning");}
    }
    if(nexus && !incoming && (common || queued?.base!=null)){
      return status("Ya no está la copia remota conocida. Se conserva este dispositivo sin recrearla.","warning");
    }
    if(nexus && data && !common){
      try{archive("vq-qa-original:"+user.id+":"+next,JSON.stringify(data.state));}
      catch{return status("No se pudo respaldar la copia remota. No se enviaron cambios.","warning");}
    }
    if (!incoming && global.VitaStore.hasSnapshot?.() === false && !queued && !common) {
      // Both sides are new. Do not copy guest data or create a row until an edit.
      dirty=false;
    } else if (incoming && global.VitaStore.hasSnapshot?.() === false) {
      // An empty device must never replace an existing cloud account with defaults.
      try { applyRemoteState(incoming); }
      catch { status("Espacio local insuficiente. La nube permanece intacta.","warning"); return; }
    } else if (confirmed) {
      // A newer edit may have arrived while this exact revision was in flight.
      dirty=!same;
    } else if (!same && incoming && common?.state && global.VitaMerge) {
      let result = global.VitaMerge.reconcile(common.state, local, incoming);
      if(result.ledgerConflict){
        const reason=result.ledgerConflict==="plate"?"El mismo plato cambió en ambos dispositivos.":result.ledgerConflict==="day"?"Hay cambios en días distintos.":"Hay registros de agua editados o deshechos en paralelo.";
        return status(reason+" Conservamos ambas copias. Exporta la local antes de revisar la nube.","warning");
      }
      if(result.stockConflict)return status("Revisa la despensa. Los consumos del mismo lote no cuadran. Ambas copias se conservan.","warning");
      if (result.conflicts.length) {
        const paused = () => status("Se conservan ambas copias. Pulsa Revisar para ver las diferencias.", "warning");
        if(!nexus||result.conflicts.length>12||!document.getElementById("copy-review")?.showModal)return paused();
        if(approval!=="link")return status("Hay cambios distintos en ambos dispositivos. Revísalos en Mi perfil.","warning");
        const entries=[],revision=saveRevision;
        global.VitaMerge.reconcile(common.state,local,incoming,(path,a,b)=>{entries.push([path,a,b]);return a});
        loading=true;
        renderSync();
        let choices;
        try{choices=await chooseCopies(entries)}
        finally{if(currentUser===user){loading=false;renderSync()}}
        if(user!==currentUser)return;
        if(!choices||!onlineSession()||networkEpoch!==epoch||revision!==saveRevision||
           localError||checkPending||stableStringify(local)!==stableStringify(localState()))return paused();
        let index=0;
        result=global.VitaMerge.reconcile(common.state,local,incoming,(_,a,b)=>choices[index++]==="Nube"?b:a);
        try { protectLocal(user,local); }
        catch { return paused(); }
      }
      try { applyRemoteState(result.state); }
      catch { status("Sin espacio para la combinación. Copia remota intacta.","warning"); return; }
      dirty = result.needsWrite;
    } else if (same) dirty = false;
    else if (resume) dirty = true;
    // Verified account snapshot only. An empty server uses INSERT, never upsert.
    // A queued edit may resume only against the exact revision it was based on.
    else if (nexus && !queued?.localOnly &&
             // An old pilot may retain a rejected first INSERT receipt.
             // Retry only as INSERT after a verified empty read, never upsert.
             (!receipt || (!incoming && !common && queued?.base===null)) &&
             ((!incoming && !common && queued?.base == null) ||
              (incoming && queued?.base === next))) dirty = true;
    else if (nexus) {
      const canSend=!incoming || (!!queued && !queued.localOnly && queued.base===next);
      if(decision && approval.action==="send" && canSend)dirty=true;
      else if(decision && approval.action==="restore" && incoming){
        try{protectLocal(user,local);applyRemoteState(incoming)}
        catch{return status("No se pudo proteger la copia local. Se conservan ambas.","warning")}
      }else{
        pendingChoice={owner:user,epoch:networkEpoch,revision:next,marker:localStorage.getItem(marker(user)),
          local:stableStringify(local),source:stableStringify(data?.state??null),
          remote:!!incoming,canSend,areas:incoming?changedAreas(local,incoming).join(", "):""};
        return status("Tus datos siguen aquí. Revisa la copia pendiente en Mi perfil.","pending");
      }
    }
    else if (queued && !queued.localOnly && queued.base === next && window.confirm("Hay cambios pendientes. ¿Subir la copia de este dispositivo a tu cuenta?")) dirty = true;
    else if (incoming && window.confirm("Las copias difieren. ¿Reemplazar los datos locales con la nube? Cancelar conserva ambas y cierra la sesión local.")) {
      try {
        protectLocal(user,local);
        applyRemoteState(incoming);
      } catch { status("No se pudo guardar la copia local. Sincronización pausada.", "warning"); return; }
    } else if (incoming) {
      await client.auth.signOut({scope:"local"});
      status("Ambas copias se conservan. Sincronización pausada hasta revisar los cambios.","warning");
      return;
    } else if (window.confirm(
      "No existe copia en la cuenta. ¿Subir los datos locales a esta cuenta?")) dirty = true;
    else {
      await client.auth.signOut({scope:"local"});
      status("Se conservaron ambas copias.", "muted");
      return;
    }
    if(incoming && !checkpoint(user,confirmed?receipt.snapshot:incoming,next) && nexus)return;
    accessDenied=null;permissionCheckAt=0;
    if(!dirty)denials=0;
    verifiedOwner=user;
    if(partialQA)confirmedCopy=data?{owner:user,revision:next,state:data.state}:null;
    base = next;
    traceSync("Lectura verificada");
    checkedAt=incoming?new Date():null;
    global.dispatchEvent(new CustomEvent("vitaquest:cloud-ready"));
    if(!remember(user,true,null,confirmed?receipt.sentIds:[]) && nexus){base=undefined;return;}
    if (!channel || previous === undefined) subscribeToChanges(user);
    if (!dirty) retries=0;
    if (dirty) await persistNow();
    else status(incoming ? "Sincronizado con tu cuenta" : "Guardado automático activo.", "success");
  }

  function subscribeToChanges(user) {
    const generation=++channelGeneration;
    if (channel) void client.removeChannel(channel);
    realtimeConnected = false;
    channel = client.channel(`vitaquest-qa-state-${user.id}`)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: TABLE,
        filter: `user_id=eq.${user.id}`
      }, (payload) => {
        if (generation!==channelGeneration || user !== currentUser || (base && payload.new?.updated_at === base)) return;
        // Re-read instead of trusting delayed events or applying partial DELETE records.
        requestFreshCopy(user);
      })
      .subscribe((state) => {
        if(generation!==channelGeneration || user!==currentUser || leaving)return;
        if (state === "SUBSCRIBED") {
          if(!realtimeConnected)requestFreshCopy(user);
          realtimeConnected = true;
          if (!dirty && base!==undefined && !unconfirmed) status("Sincronización en tiempo real activa", "success");
        } else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT" || state==="CLOSED") {
          realtimeConnected = false;
          if(base!==undefined && !dirty && !localError && !unconfirmed)
            status(nexus?"Actualización periódica activa.":"Avisos en vivo pausados.", "muted");
        }
        renderSync();
        global.dispatchEvent(new CustomEvent("vitaquest:realtime-status", { detail: { connected: realtimeConnected } }));
      });
  }

  let selected = false;
  let leaving = false;
  let expiryTimer;
  let expiresAt = Infinity;
  const onlineSession = () => navigator.onLine && Date.now() < expiresAt && !leaving;
  function checkExpiry() {
    clearTimeout(expiryTimer);
    if (!Number.isFinite(expiresAt)) return;
    const left=expiresAt-Date.now();
    if (left <= 0) void handleSession(null);
    else expiryTimer=setTimeout(checkExpiry,Math.min(left,2147483647));
  }
  function selectProfile(user) {
    if (selected) return;
    global.VitaStore.selectAccount?.(user?.id);
    selected = true;
    global.dispatchEvent(new CustomEvent("vitaquest:profile-selected"));
    if(global.document) document.documentElement.dataset.profileReady="true";
  }
  async function handleSession(session,verifiedIdentity) {
    if (leaving || (session && locked)) return;
    clearTimeout(expiryTimer);
    expiresAt=session?.expires_at == null ? Infinity : Number(session.expires_at)*1000;
    const user = session?.user?.id && expiresAt>Date.now() ? session.user : null;
    if(user){
      checkExpiry();
      if(nexus)try{localStorage.removeItem("vitaquest.entry.guest")}catch{}
    }
    const nextId = user ? user.id : null;
    if (selected && (currentUser?.id ?? null) === nextId) return;
    pendingChoice=null;
    accessDenied=null;permissionCheckAt=denials=0;
    clearTimeout(saveTimer);
    base = undefined;
    ++channelGeneration;
    clearTimeout(checkTimer);
    checkTimer=null;
    checkPending=false;
    dirty = writing = loading = false;
    unconfirmed=null;
    retries = 0;
    if (channel) void client.removeChannel(channel);
    channel = null;
    // A full reload clears dialogs, in-memory exercise timers and image URLs.
    if (selected && global.location) {
      leaving = true;
      confirmedCopy=null;
      currentUser = null;
      maskProfile();
      global.location.reload();
      return;
    }
    verifiedOwner=null;
    checkedAt=null;
    localError=false;
    currentUser = user;
    selectProfile(user);
    updateAccountUi(user);
    global.dispatchEvent(new CustomEvent("vitaquest:cloud-session", { detail: { signedIn: Boolean(user) } }));
    if (!user) {
      if (channel && client) void client.removeChannel(channel);
      channel = null;
      realtimeConnected = false;
      global.dispatchEvent(new CustomEvent("vitaquest:realtime-status", { detail: { connected: false } }));
      dirty = false;
      status(readOnly?"Inicia sesión para revisar la nube sin subir datos.":"Modo local: inicia sesión para sincronizar entre dispositivos.", "muted");
      return;
    }
    if (!onlineSession()) {
      status("Solo datos del dispositivo. Sesión remota sin verificar.","pending");
      return;
    }
    await loadCloudState(user,verifiedIdentity);
  }

  // Only the QA clients with a fixed return address can request additional methods.
  const pagesReturn="https://nandoxzt.github.io/vitaquest-qa-web/";
  const linuxReturn="http://127.0.0.1:48672/";
  const passkeyOrigin=()=>nexus && !nativeApp && redirectUri===pagesReturn &&
    global.isSecureContext && !!global.PublicKeyCredential;
  function bindSecurity(isSending){
    const el=id=>document.getElementById(id);
    if(!nexus || !el("security-center"))return;
    const center=el("security-center"), msg=el("security-message");
    center.hidden=false;

    el("profile-access").textContent="Volver a la portada";
    el("cloud-signout-btn").textContent="Cerrar sesión aquí";
    let busy=false, google=false, passkey=false;
    const supported=nativeApp || [pagesReturn,linuxReturn].includes(redirectUri);
    async function providers(){
      if(!supported || !navigator.onLine)return;
      try{
        const res=await global.fetch(PROJECT_URL+"/auth/v1/settings",{
          headers:{apikey:PUBLISHABLE_KEY},redirect:"error",cache:"no-store",
          signal:AbortSignal.timeout(7000)
        });
        if(!res.ok)throw Error();
        const data=await res.json();
        google=data.external?.google===true;
        passkey=data.passkeys_enabled===true && passkeyOrigin();
      }catch{google=passkey=false}
      el("login-google").hidden=!google;
      el("login-passkey").hidden=!passkey;
      el("register-passkey").hidden=!passkey;
      el("alternative-login").hidden=!navigator.onLine || !(google || passkey);
    }
    el("access-dialog").addEventListener("identity:access",()=>{if(!currentUser)void providers()});
    center.ontoggle=async()=>{
      if(!center.open || !currentUser)return;
      const owner=currentUser;
      msg.textContent="Comprobando la sesión…";
      if(!onlineSession()){msg.textContent="Conéctate para verificar la sesión.";return}
      void providers();
      try{
        const {data,error}=await client.auth.getUser();
        if(owner!==currentUser || leaving)return;
        if(error || data?.user?.id!==owner.id)throw Error();
        const user=data.user;
        const methods=user.identities?.map(i=>({google:"Google",email:"Correo"})[i.provider]).filter(Boolean);
        const last=Date.parse(user.last_sign_in_at);
        const factor=user.factors?.some(f=>f.factor_type==="totp" && f.status==="verified");
        msg.textContent=[methods?.length?methods.join(" · "):"Cuenta verificada",
          Number.isFinite(last)?"Último acceso registrado el "+new Date(last).toLocaleString("es"):null,
          factor?"Autenticador vinculado":null].filter(Boolean).join(" · ");
      }catch{msg.textContent="No se pudo verificar la sesión."}
    };
    async function run(button,task){
      if(busy || leaving)return;
      const owner=currentUser;
      const say=t=>{
        if(owner)msg.textContent=t;
        else if(el("entry-alert") && el("welcome").open)el("entry-alert").textContent=t;
        else status(t,"warning");
      };
      if(!navigator.onLine)return say("Conéctate a internet para continuar.");
      busy=true;button.disabled=true;
      try{await task(owner,say)}
      catch{if(!leaving && owner===currentUser)say("No se completó la solicitud. Puedes volver a intentarlo o usar tu correo.")}
      finally{button.disabled=false;busy=false}
    }
    el("close-others").onclick=e=>run(e.currentTarget,async(owner,say)=>{
      if(!owner || !onlineSession() || !global.confirm("¿Cerrar las demás sesiones? Este dispositivo seguirá conectado. Los accesos ya emitidos pueden durar hasta que caduquen."))return;
      const {data,error}=await client.auth.getUser();
      if(error || data?.user?.id!==owner.id || currentUser!==owner)throw Error();
      const result=await client.auth.signOut({scope:"others"});
      if(result.error)throw Error();
      say("Las otras sesiones no se renovarán. Este dispositivo sigue conectado.");
    });
    el("login-google").onclick=e=>run(e.currentTarget,async owner=>{
      if(!google || owner || isSending())return;
      const {data,error}=await client.auth.signInWithOAuth({provider:"google",options:{
        redirectTo:redirectUri,skipBrowserRedirect:true,queryParams:{prompt:"select_account"}
      }});
      if(error || currentUser || leaving)throw Error();
      const url=new URL(data.url);
      if(url.origin!==PROJECT_URL || url.pathname!=="/auth/v1/authorize" ||
        url.searchParams.get("provider")!=="google" || url.searchParams.get("redirect_to")!==redirectUri ||
        url.searchParams.get("code_challenge_method")?.toLowerCase()!=="s256" ||
        !url.searchParams.get("code_challenge"))throw Error();
      localStorage.setItem(intentKey,String(Date.now()));
      global.location.assign(url.href);
    });
    el("login-passkey").onclick=e=>run(e.currentTarget,async owner=>{
      if(!passkey || owner || isSending())return;
      const {data,error}=await client.auth.signInWithPasskey();
      if(error || !data?.session)throw Error();
      unlock();
      await handleSession(data.session);
    });
    el("register-passkey").onclick=e=>run(e.currentTarget,async(owner,say)=>{
      if(!passkey || !owner || !onlineSession())return;
      const {error}=await client.auth.registerPasskey();
      if(error || currentUser!==owner)throw Error();
      say("Llave de acceso registrada. Conserva el correo como respaldo.");
    });
  }

  async function init() {
    updateAccountUi(null);
    const form = document.getElementById("cloud-login-form");
    const send = document.getElementById("cloud-login-btn");
    const cooldownKey = "vitaquest-qa-email-retry-at";
    let requestedEmail="";
    let sending = false;
    let until = 0;
    try { until = Number(localStorage.getItem(cooldownKey)) || 0; } catch (_) {}
    function refreshSend() {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if(!seconds)until=0;
      send.disabled = sending || seconds > 0;
      send.textContent = sending ? "Enviando…" : seconds ? "Reintentar en " + seconds + " s" : "Enviar código";
    }
    function waitForRetry() {
      until = Date.now() + 60000;
      try { localStorage.setItem(cooldownKey, String(until)); } catch (_) {}
    }
    refreshSend();
    setInterval(()=>{if(sending || until || send.disabled)refreshSend();},1000);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (sending) return;
      if (!client || !navigator.onLine) {status("Tu perfil está guardado aquí. Revisa la conexión y vuelve a intentar el envío.", "warning");return;}
      if (Date.now() < until) {status("Revisa tu bandeja de entrada y spam. Puedes introducir el código mientras esperas.", "pending");return;}
      sending = true; refreshSend();
      status("Solicitando tu código…", "pending");
      const signup=!readOnly && document.getElementById("cloud-mode").value==="signup";
      try {
        const field=document.getElementById("cloud-email");
        const email=emailKey(field.value);
        field.value=email;
        const options={shouldCreateUser:signup};
        if(redirectUri) options.emailRedirectTo=redirectUri;
        const {error}=await client.auth.signInWithOtp({email,options});
        if (error) throw error;
        requestedEmail=email;
        try{localStorage.setItem(intentKey,String(Date.now()));}catch{}
        global.VitaIdentity?.access("otp");
        waitForRetry();
        document.getElementById("cloud-code").focus();
        status("Revisa el último correo de VitaQuest e introduce aquí el código.","success");
      } catch (error) {
        if (error.status === 429 || /rate.limit/i.test(error.code || error.message)) {
          waitForRetry();
          status("El servicio alcanzó su límite de envíos. Usa el último código recibido o vuelve a intentarlo más tarde. Tu perfil sigue aquí.","warning");
        } else if(error.code==="signup_disabled" || /signups? not allowed/i.test(error.message||"")){
          status(signup?"El registro está cerrado temporalmente.":"Comprueba el correo o elige Crear cuenta si es tu primera vez.","warning");
        } else if(!navigator.onLine || error.status>=500 || !error.status){
          status("No pudimos conectar. Revisa tu conexión e inténtalo más tarde.","warning");
        } else status("No pudimos enviar el código. Comprueba el correo e inténtalo de nuevo.","warning");
      } finally {sending=false;refreshSend();}
    });
    const otpField=document.getElementById("cloud-code");
    otpField.addEventListener("paste",event=>{
      const token=event.clipboardData?.getData("text")?.replace(/[\s-]+/g,"");
      if(/^\d{6,10}$/.test(token)){event.preventDefault();otpField.value=token;}
    });
    const codeForm = document.getElementById("cloud-code-form");
    codeForm.addEventListener("submit", async event => {
      event.preventDefault();
      const email = document.getElementById("cloud-email");
      email.value=emailKey(email.value);
      if (!email.reportValidity()) return;
      if (requestedEmail && requestedEmail!==email.value) {
        status("Usa el correo con el que solicitaste el código.","warning");
        return;
      }
      const input = document.getElementById("cloud-code");
      const button = document.getElementById("cloud-verify-btn");
      if (!client || !navigator.onLine) { status("Conéctate a internet para verificar tu código.", "warning"); return; }
      if (button.disabled) return;
      button.disabled = true;
      status("Verificando código…", "pending");
      try {
        const { data, error } = await client.auth.verifyOtp({email:email.value.trim(),token:input.value.trim(),type:"email"});
        if (error || !data.session) {
          status(error?.status === 429 ? "Demasiados intentos. Espera antes de volver a verificar." : "El código no es válido o caducó. Revisa el correo y el último código recibido.", "warning");
          return;
        }
        input.value = "";
        unlock();
        await handleSession(data.session);
      } catch (_) { status("No se pudo verificar el código. Revisa la conexión.", "warning"); }
      finally { button.disabled = false; }
    });
    if (!global.supabase || typeof global.supabase.createClient !== "function") {
      status("No se pudo cargar el servicio de sincronización. La app seguirá funcionando localmente.", "warning");
      return;
    }
    let appPlugin, endpoint=PROJECT_URL, publicKey=PUBLISHABLE_KEY;
    if(nativeApp) {
      try {
        appPlugin=global.Capacitor.Plugins.App;
        const {id}=await appPlugin.getInfo();
        if(!["com.nandoxzt.vitaquest","com.nandoxzt.vitaquest.pilot"].includes(id)) throw Error();
        redirectUri=id+"://auth/callback";
        if(id.endsWith(".pilot")) {
          const pilot=global.VitaPilot;
          // Only the pinned public configuration can be used for recovery.
          if(pilot?.mode!=="recover" && pilot?.mode!=="nexus"){
            if(!pilot || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(pilot.url) ||
                !/^sb_publishable_[\w-]+$/.test(pilot.key) || pilot.url===PROJECT_URL || pilot.key===PUBLISHABLE_KEY) {
              status("Piloto local. Para probar correo hace falta un proyecto de pruebas aislado.","warning");
              document.documentElement.dataset.localPilot="true";
              const choice=document.querySelector('input[name="storage"][value="email"]').closest("label");
              choice.hidden=true;
              choice.closest("fieldset").querySelector("p").textContent="Este piloto guarda el progreso solo en este dispositivo.";
              document.querySelector("#welcome-intro p").textContent="Este piloto funciona sin cuenta. Guarda y recupera tu progreso con un respaldo JSON.";
              for (const id of ["enter-login","enter-signup","backup-access","profile-access"]) document.getElementById(id).hidden=true;
              document.getElementById("access-dialog").close();
              form.hidden=codeForm.hidden=true;
              return;
            }
            endpoint=pilot.url;
            publicKey=pilot.key;
          }
          document.getElementById("cloud-delete-account-btn").hidden=true;
        }
      } catch {
        status("No se identificó la aplicación. Correo desactivado por seguridad.","warning");
        return;
      }
    } else if(global.location) {
      redirectUri=global.location.origin+global.location.pathname;
    }
    nexus=endpoint===PROJECT_URL && global.VitaPilot?.mode==="nexus" &&
      (nativeApp ? redirectUri==="com.nandoxzt.vitaquest.pilot://auth/callback" :
        global.location?.protocol==="https:" || global.location?.hostname==="127.0.0.1");
    readOnly=endpoint===PROJECT_URL && !nexus;
    if(nexus){
      document.getElementById("cloud-delete-account-btn").hidden=true;
      document.getElementById("cloud-refresh-sync").hidden=false;
      const manual=()=>loadCloudState(currentUser,null,"link");
      document.getElementById("cloud-refresh-sync").onclick=manual;
      document.getElementById("sync-now").onclick=manual;
      for(const action of ["send","restore"]){
        const button=document.getElementById("choice-"+action);
        if(button)button.onclick=()=>{
          if(!pendingChoice || pendingChoice.owner!==currentUser || button.hidden)return;
          void loadCloudState(currentUser,null,{choice:pendingChoice,action});
        };
      }
      const later=document.getElementById("choice-later");
      if(later)later.onclick=()=>{document.getElementById("pending-choice").open=false};
      for(const id of ["probe-only","probe-diff"]){
        const btn=document.getElementById(id);if(btn)btn.onclick=()=>inspectCloud(id==="probe-diff");
      }
      global.addEventListener("vitaquest:save-error",()=>{
        if(!currentUser || applyingRemote)return;
        localError=true;
        clearTimeout(saveTimer);
        status("Hay cambios sin guardar. Exporta tu progreso antes de salir.","warning");
      });
    }
    if(readOnly)configureRecovery();
    sessionKey="qa-sb-"+endpoint.split("//")[1].split(".")[0]+"-auth-token";
    try{
      locked=localStorage.getItem(lockKey)==="yes";
      if(locked) purgeSession(freshIntent());
    }catch{}
    const callback=!nativeApp && global.location?.search ? new URL(global.location.href) : null;
    const incomingLink=callback && freshIntent() && !callback.hash &&
      callback.searchParams.getAll("code").length===1 && !!callback.searchParams.get("code") &&
      [...callback.searchParams.keys()].every(key=>key==="code") &&
      !!localStorage.getItem(sessionKey+"-code-verifier");
    if(callback && !incomingLink && (callback.searchParams.has("code") || callback.searchParams.has("error")))
      global.history.replaceState(null,"",callback.pathname);
    client = global.supabase.createClient(endpoint,publicKey,{
      ...(endpoint===PROJECT_URL?{global:{fetch:recoveryFetch}}:{}),
      auth: { persistSession: true, autoRefreshToken: true, flowType:"pkce", storageKey:sessionKey, detectSessionInUrl: Boolean(incomingLink) }
    });

    bindSecurity(()=>sending);
    const signout = document.getElementById("cloud-signout-btn");
    if (signout) signout.addEventListener("click",logout);

    const deleteButton = document.getElementById("cloud-delete-account-btn");
    if (deleteButton) deleteButton.addEventListener("click", async () => {
      if (readOnly || nexus || !currentUser) return;
      const phrase = window.prompt("Esta acción elimina permanentemente tu cuenta y tus datos de VitaQuest. Escribe ELIMINAR para continuar.");
      if (phrase !== "ELIMINAR") return;
      deleteButton.disabled = true;
      status("Eliminando cuenta y datos…", "pending");
      const { error } = await client.functions.invoke("delete-vitaquest-account");
      deleteButton.disabled = false;
      if (error) {
        status("No se pudo eliminar la cuenta. Conservamos tus datos; inténtalo de nuevo.", "warning");
        return;
      }
      await client.auth.signOut();
      status("Cuenta y datos eliminados.", "success");
    });

    let bootstrapping=true;
    let signedOutDuringBoot=false;
    client.auth.onAuthStateChange((_event, session) => {
      if (bootstrapping) {
        if (_event==="SIGNED_OUT") signedOutDuringBoot=true;
        return;
      }
      if (_event==="INITIAL_SESSION") return;
      setTimeout(() => { void handleSession(session); }, 0);
    });
    global.addEventListener("vitaquest:state-saved", scheduleSave);
    global.addEventListener("online", () => {
      checkExpiry();
      if (currentUser) {
        status("Conexión recuperada; reconectando tiempo real…", "pending");
        renderSync();
        global.dispatchEvent(new CustomEvent("vitaquest:realtime-status", { detail: { connected: realtimeConnected } }));
      }
      retries = 0;
      if (currentUser) void loadCloudState(currentUser);
    });
    global.addEventListener("offline", () => {
      networkEpoch++;
      traceSync("Conexión interrumpida");
      clearTimeout(saveTimer);
      if(readOnly)clearReview();
      base = undefined;
      realtimeConnected = false;
      if (currentUser) status("Sin conexión; los cambios quedan guardados en este dispositivo.", "warning");
      global.dispatchEvent(new CustomEvent("vitaquest:realtime-status", { detail: { connected: false } }));
    });
    const { data } = await client.auth.getSession();
    if(incomingLink)global.history.replaceState(null,"",global.location.pathname);
    if (locked && incomingLink && data.session) unlock();
    if (locked) data.session=null;
    let identity;
    if(data.session?.user && navigator.onLine && !selected) {
      try { identity=await client.auth.getUser(); } catch { identity=null; }
      if(identity && ([401,403].includes(identity.error?.status) || (!identity.error &&
          (identity.data?.user?.id!==data.session.user.id || !identity.data.user.email_confirmed_at)))) {
        await client.auth.signOut({scope:"local"});
        bootstrapping=false;
        await handleSession(null);
        status("Identidad sin confirmar. Vuelve a solicitar un código.","warning");
        return;
      }
    }
    bootstrapping=false;
    if(data.session) unlock();
    await handleSession(signedOutDuringBoot?null:data.session,identity);
    if(appPlugin) {
      try {
        await appPlugin.addListener("appUrlOpen",consumeCallback);
        await consumeCallback(await appPlugin.getLaunchUrl());
      } catch {status("Usa el código. No se pudo recibir el enlace.","warning");}
    }

    global.addEventListener("storage",event=>{
      if(event.key!==lockKey || leaving) return;
      locked=event.newValue==="yes";
      if(locked && currentUser) void handleSession(null);
    });

    let lastResume=0;
    function resumeSync(event){
      checkExpiry();
      if(permissionCheckAt){recheckPermission();return}
      const now=Date.now();
      if(!nexus || !currentUser || document.hidden || localError || unconfirmed ||
         !onlineSession() || (base===undefined&&!loading))return;
      // Visibility can return before the SDK detects a dead socket. Coalesce
      // focus bursts without suppressing the next genuine foreground transition.
      if(event.type==="focus" && now-lastResume<5000)return;
      lastResume=now;
      void checkRevision(currentUser);
    }
    if(nexus)setInterval(()=>{
      if(permissionCheckAt){recheckPermission();return}
      if(!currentUser||document.hidden||!onlineSession()||dirty||loading||writing||base===undefined||
         localError||unconfirmed||navigator.connection?.saveData)return;
      const delay=realtimeConnected?300000:90000;
      if(Date.now()-Math.max(lastProbe,checkedAt?.getTime()||0)>=delay)void checkRevision(currentUser);
    },30000);
    global.addEventListener("pageshow",resumeSync);
    global.addEventListener("focus",resumeSync);
    document.addEventListener("visibilitychange",resumeSync);

  }

  global.VitaCloud = { accessDenied:()=>Boolean(currentUser&&accessDenied===currentUser), init, logout, syncLabel, saveSummary, recoveryKeys, recoveryData, getUser: () => currentUser, isReady: () => Boolean(currentUser && onlineSession() && !unconfirmed && base !== undefined), isReadOnly:()=>readOnly, getClient: () => readOnly||nexus?null:client, isNexus:()=>nexus, isConfigured: () => Boolean(client), isRealtimeConnected: () => realtimeConnected };
  function boot() {
    const localWeb=global.VitaPilot?.mode==="web-local";
    if(localWeb || (global.location?.hostname==="127.0.0.1" && global.VitaPilot?.mode==="desktop-local")){
      document.documentElement.dataset.localPilot="true";
      for(const id of ["enter-login","enter-signup","backup-access","profile-access","install-app-btn","open-updates"])
        document.getElementById(id).hidden=true;
      if(localWeb)document.getElementById("install-app-btn").hidden=false;
      for(const id of ["water-realtime-hint","workout-realtime-hint"])
        document.getElementById(id).textContent="Solo se guarda en este dispositivo.";
      const emailChoice=document.querySelector('input[name="storage"][value="email"]');
      emailChoice.closest("label").hidden=true;
      emailChoice.closest("fieldset").querySelector("p").textContent="Almacenamiento local en este equipo.";
      document.querySelector("#welcome-intro p").textContent="Tu aventura se guarda en este equipo. Puedes importar una copia JSON desde Perfil.";
      status((localWeb?"Web":"Linux")+" · 1.6.0 · Solo en este equipo. Exporta una copia antes de cambiar de navegador.","success");
      selectProfile(null);
      return;
    }
    // Boot locally when the optional SDK is absent or session recovery stalls.
    const fallback=setTimeout(()=>selectProfile(null),5000);
    void init().catch(()=>status("No se recuperó la sesión. Modo local.","warning"))
      .finally(()=>{ clearTimeout(fallback); selectProfile(null); });
  }

  // Hold one writer for the lifetime of this origin's active document.
  // Waiting documents do not read a profile or start sync until the lock passes.
  document.addEventListener("DOMContentLoaded", () => {
    if (!navigator.locks?.request) {
      boot();
      return;
    }
    const wait=document.createElement("dialog");
    wait.id="window-wait";
    wait.setAttribute("aria-label","Otra ventana activa");
    wait.textContent="VitaQuest está abierta en otra ventana. Ciérrala para continuar aquí sin perder cambios.";
    wait.oncancel=e=>e.preventDefault();
    document.body.append(wait);
    const notice=setTimeout(()=>wait.showModal(),200);
    global.addEventListener("pageshow",e=>{if(e.persisted)global.location.reload();});
    void navigator.locks.request("vitaquest-qa-profile-writer",async()=>{
      clearTimeout(notice);
      wait.close();
      wait.remove();
      await new Promise(release=>{
        global.addEventListener("pagehide",()=>{
          leaving=true;
          clearTimeout(saveTimer);
          currentUser=null;
          release();
        },{once:true});
        boot();
      });
    });
  }, { once: true });
})(window);


