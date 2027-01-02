(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const ui=name=>$("update-"+name);
  const plugin=window.Capacitor?.Plugins?.VitaUpdate;
  const center=$("updates");
  const integratedTitle=$("updates-title").textContent;
  let state={},offer=null,busy=false;
  const interval=30*60000;
  let ready=false,timer,retry=60000,due=0;
  const checks=new Map();
  function lastCheck(data,verified=false){
    const key="vq-last-check-"+(data.channel||"stable");
    let previous=checks.get(key)||0;
    try{previous=Math.max(previous,Number(localStorage.getItem(key))||0)}catch{}
    const now=Date.now();
    // APK 5 reports only the remaining time on its six-hour native timer.
    const native=data.lastCheckMs??(data.nextCheckMs>0?now-21600000+data.nextCheckMs:0);
    const at=verified?now:Math.max(...[previous,native,0].filter(t=>t<=now));
    checks.set(key,at);
    if(verified)try{localStorage.setItem(key,String(at))}catch{}
    const label=ui("last");
    label.hidden=!data.configured;
    if(data.configured)label.textContent=at?"Última comprobación · "+new Intl.DateTimeFormat("es",{
      day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"
    }).format(at):"Sin comprobaciones registradas";
    return at;
  }
  function schedule(delay){
    clearTimeout(timer);
    due=Date.now()+delay;
    if(ready && state.configured && state.automatic && !state.queued && offer?.kind!=="apk")
      timer=setTimeout(checkWhenActive,delay);
  }
  function checkWhenActive(){
    if(!ready||busy||document.hidden||navigator.onLine===false||!state.automatic||
       !state.configured||state.queued||offer?.kind==="apk")return;
    const wait=due-Date.now();
    if(wait>0 && wait<=interval)return schedule(wait);
    // The deployed APK 5 exposes a verified check/apply pair with the same Wi-Fi policy.
    const useCheck=Number.isFinite(state.nextCheckMs)&&(state.lastCheckMs==null||retry>60000);
    command(useCheck?"check":"auto");
  }
  const text=message=>ui("message").textContent=message;
  function buttons(){
    ui("options").disabled=busy||!state.configured;
    ui("check").disabled=busy||!state.configured||state.queued;
    ui("channel").disabled=!!state.queued;
    ui("rollback").disabled=busy||!state.canRevert;
    ui("install").disabled=busy;
    ui("install").hidden=!offer;
    ui("offer").hidden=!offer;
    ui("progress").hidden=!busy;
  }
  function notifyVersion(data){
    if(!data.configured||!data.version||!data.web)return;
    try{
      const key="vq-installed-version",current=data.version+" · "+data.web;
      const previous=localStorage.getItem(key);
      if(previous===current)return;
      localStorage.setItem(key,current);
      if(!previous&&data.web==="Integrada")return;
      const note=document.createElement("div");
      note.className="toast";
      note.textContent=(previous&&data.web!=="Integrada"?"Actualización instalada · ":"Versión activa · ")+(data.web==="Integrada"?data.version:data.web);
      $("toast-container").append(note);
      setTimeout(()=>note.remove(),4000);
    }catch{/* El aviso no bloquea el arranque. */}
  }
  function display(data){
    state=data;
    if(plugin&&ready)window.dispatchEvent?.(new CustomEvent("vq:active-build",{detail:{
      version:data.version,web:data.web,queued:!!data.queued
    }}));
    $("updates-title").textContent=data.web&&data.web!=="Integrada"?"✦ Lumi OTA activa":integratedTitle;
    offer=data.offer&&!data.queued?data:null;
    ui("version").textContent=[data.version,data.web].filter(Boolean).join(" · ");
    ui("history").textContent=data.history||"Sin cambios web registrados.";
    ui("channel").value=data.channel||"stable";
    ui("auto").checked=!!data.automatic;
    ui("wifi").checked=data.wifi!==false;
    ui("rollback").textContent=data.queued?"Cancelar versión pendiente":"Recuperar versión anterior";
    if(offer){
      const native=data.kind==="apk";
      ui("kind").textContent=native?"INSTALACIÓN ANDROID":"MEJORA WEB";
      ui("number").textContent=data.available;
      ui("notes").textContent=data.notes;
      ui("install").textContent=native?"Descargar y abrir instalador":"Preparar para el próximo inicio";
      text(native?"APK disponible. Android pedirá confirmar la instalación.":"Mejora web disponible para el próximo inicio.");
    }else if(!data.configured)text("Este piloto funciona sin un canal de actualizaciones configurado.");
    else if(data.queued)text("Descarga verificada. Se activará al cerrar y volver a abrir la app.");
    else if(data.current)text("Estás al día en este canal.");
    else text("Podemos buscar mejoras sin interrumpir tu aventura.");
  }
  async function command(action,params={}){
    if(busy||!plugin)return;
    if(action==="apply"&&offer?.kind==="apk"){
      try{
        const session=window.VitaStore.loadState().sharedWorkout;
        if(["running","paused"].includes(session?.status)){
          text("Termina tu entrenamiento antes de instalar la APK.");return;
        }
      }catch{ text("Revisa tu progreso antes de instalar.");return; }
    }
    clearTimeout(timer);
    let failed=false,checkedAt=0;
    busy=true;ui("progress").value=0;buttons();
    if(action==="apply")text("Descargando y verificando…");
    if(action==="check")text("Buscando una versión firmada…");
    try{
      let data=await plugin.command({action,...params});
      if(data){
        const verified=action==="check"||action==="auto"&&!!(data.current||data.offer||data.queued);
        checkedAt=lastCheck(data,verified);
        if(action==="check"&&data.automatic&&data.offer&&data.kind==="web"&&!data.queued){
          text("Descargando y verificando…");
          data=await plugin.command({action:"apply",offer:data.offer});
        }
      }
      if(data)display(data);
      else text("Completa la instalación en Android.");
    }catch(error){
      failed=true;
      if(error.message==="Pendiente de reinicio"){
        try{
          const fresh=await plugin.command({action:"status"});
          if(fresh.queued){display(fresh);failed=false;return}
        }catch{}
      }
      if(action==="settings")display(state);
      if(action==="check")offer=null;
      if(action==="check" && error.message==="Versión nativa incompatible")
        text("La actualización del canal es para otra versión de la APK. Puedes seguir usando la app instalada.");
      else text(error.message||"Sin conexión. Tu versión sigue disponible.");
    }finally{
      busy=false;buttons();
      if(failed){
        schedule(retry);
        retry=Math.min(interval,retry*2);
      }else{
        retry=60000;
        const elapsed=Date.now()-checkedAt;
        const delay=checkedAt?Math.max(0,interval-elapsed):0;
        // A throttled native check must never cause a zero-delay polling loop.
        schedule(action==="auto"&&!delay?interval:Math.min(interval,delay));
      }
    }
  }
  $("open-updates").onclick=()=>center.showModal();
  $("updates-close").onclick=()=>center.close();
  ui("check").onclick=()=>command("check");
  ui("install").onclick=()=>offer && command("apply",{offer:offer.offer});
  ui("options").onchange=()=>command("settings",{
    channel:ui("channel").value,automatic:ui("auto").checked,wifi:ui("wifi").checked
  });
  ui("rollback").onclick=()=>{
    if(confirm(state.queued?"¿Cancelar la versión pendiente?":"¿Reiniciar con la interfaz anterior? Guarda cualquier edición antes de continuar."))command("revert");
  };
  if(!plugin){
    if(window.Capacitor?.isNativePlatform?.()){ $("open-updates").hidden=true; return; }
    display({version:"VitaQuest · Web"});
    text("El navegador administra esta versión. El instalador está disponible en el piloto Android compatible.");
    buttons();return;
  }
  plugin.addListener("progress",event=>{ui("progress").value=event.percent;});
  window.addEventListener("online",checkWhenActive);
  window.addEventListener("pageshow",checkWhenActive);
  document.addEventListener("visibilitychange",checkWhenActive);
  window.addEventListener("vitaquest:rendered",()=>{
    // Require the actual first render and active local profile, not just DOMContentLoaded.
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{
      if(document.documentElement.dataset.profileReady!=="true" ||
          !$("dash-companion-svg")?.querySelector("svg,canvas#arc-pet") || !window.VitaBackup?.prepare)return;
      try{
        await plugin.ready();
        ready=true;
        await command("status");
        notifyVersion(state);
      }catch{ text("No se pudo confirmar el inicio."); }
    }));
  },{once:true});
})();
