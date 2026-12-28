(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const ui=name=>$("update-"+name);
  const plugin=window.Capacitor?.Plugins?.VitaUpdate;
  const center=$("updates");
  const integratedTitle=$("updates-title").textContent;
  let state={},offer=null,busy=false;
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
  function display(data){
    state=data;
    $("updates-title").textContent=data.web&&data.web!=="Integrada"?"✦ Lumi OTA activa":integratedTitle;
    offer=data.offer?data:null;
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
      text("Hay una versión disponible.");
    }else if(!data.configured)text("Este piloto funciona sin un canal de actualizaciones configurado.");
    else if(data.queued)text("Descarga verificada. Cierra la app y vuelve a abrirla para probarla.");
    else if(data.current)text("Estás al día en este canal.");
    else text("Podemos buscar mejoras sin interrumpir tu aventura.");
  }
  async function command(action,params={}){
    if(busy||!plugin)return;
    busy=true;ui("progress").value=0;buttons();
    if(action==="apply")text("Descargando y verificando…");
    if(action==="check")text("Buscando una versión firmada…");
    try{
      const data=await plugin.command({action,...params});
      if(data)display(data);
      else text("Completa la instalación en Android.");
    }catch(error){
      if(action==="settings")display(state);
      if(action==="check")offer=null;
      if(action==="check" && error.message==="Versión nativa incompatible")
        text("La actualización del canal es para otra versión de la APK. Puedes seguir usando la app instalada.");
      else text(error.message||"Sin conexión. Tu versión sigue disponible.");
    }finally{busy=false;buttons();}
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
  window.addEventListener("vitaquest:rendered",()=>{
    // Require the actual first render and active local profile, not just DOMContentLoaded.
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{
      if(document.documentElement.dataset.profileReady!=="true" ||
          !$("dash-companion-svg")?.querySelector("svg") || !window.VitaBackup?.prepare)return;
      try{
        await plugin.ready();
        await command("status");
        if(state.configured && state.automatic && !state.queued)await command("auto");
      }catch{ text("No se pudo confirmar el inicio."); }
    }));
  },{once:true});
})();
