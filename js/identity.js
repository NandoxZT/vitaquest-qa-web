(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  // Page, surface, elevated surface, ink, secondary ink, action, highlight, edge.
  const themes = {
    cherry:["Cherry Ribbon","#fff1f4","#fffafb","#ffe3eb","#52182e","#85455c","#ac174d","#8c3967","#edbccb"],
    sakura:["Midnight Sakura","#18142e","#29203f","#392851","#fff4ff","#dbc0dc","#ffacd5","#c8acff","#553a63"],
    stellar:["Celestial","#0a1330","#162343","#263860","#f0f6ff","#b4c7ec","#a6dfff","#edbdff","#344879"],
    forest:["Emerald Forest","#062622","#113a32","#1a493c","#ecfff2","#a6dac6","#9ef4be","#ffdf91","#376655"],
    gold:["Obsidian Gold","#141417","#212026","#302c32","#fff7e7","#d1c5b3","#ffda84","#ffc894","#534837"],
    ocean:["Ocean Dreams","#e4f8fc","#f9ffff","#cceef9","#083957","#285d78","#00617c","#315a94","#a5d7e6"],
    cottage:["Cozy Cottage","#fff1de","#fffaf1","#f6e3cb","#48281e","#79523c","#8b381f","#4a6734","#d8b69d"],
    tokyo:["Cyber Tokyo","#100c24","#211739","#362355","#fff1fe","#d8bde8","#ff95ee","#4de9ef","#554480"],
    shadow: ["Shadow", "#161225","#241e39","#2e2746","#faf7ff","#cfc4e7","#ccb1ff","#73e9ce","#53486e"],
    pink: ["Pink Bloom","#fff0f6","#fffafd","#ffe5f0","#412137","#784364","#972453","#763c82","#dfbbcf"],
    royal: ["Royal","#0e0d0b","#1c1914","#2a251b","#fff7dd","#ddceaa","#f9cd68","#ffaf82","#594a32"],
    zen: ["Zen","#edf5ec","#fcfffa","#e3efe0","#143828","#40634b","#186344","#365e75","#b2cbb8"],
    cyber: ["Cyber","#06122a","#0c203d","#102e50","#effcff","#accdeb","#46edff","#95ffbc","#29557a"],
    pure: ["Pure","#f3f6fb","#ffffff","#e9eff8","#132339","#475975","#194fb4","#006966","#c5d1e3"]
  };
  const light = id => ["pink","zen","pure","cherry","ocean","cottage"].includes(id);
  const selected = s => Object.hasOwn(themes,s.visualTheme) ? s.visualTheme :
    new Map([["female","pink"],["male","cyber"],["sunset","royal"]]).get(s.styleProfile) || (s.theme==="light"?"pure":"shadow");
  let preview;
  function apply(s) {
    const id = preview || selected(s);
    const [title,bg,card,elev,text,muted,accent,alt,edge]=themes[id];
    const root=document.documentElement;
    // Reassigning the same data attributes wakes the landscape and WebGL observers.
    const mode=s.reduceMotion?"reduced":"system";
    if(root.dataset.motion!==mode)root.dataset.motion=mode;
    const theme=light(id)?"light":"dark";
    if(root.dataset.skin!==id)root.dataset.skin=id;
    if(root.dataset.theme!==theme)root.dataset.theme=theme;
    root.style.colorScheme=root.dataset.theme;
    const tokens={bg,card,"bg-elev":elev,text,muted,"card-border":edge,line:edge,
      primary:accent,"primary-hover":accent,cyan:alt,blue:alt,purple:accent,
      rose:light(id)?"#992444":"#ffa6bc",amber:light(id)?"#864706":"#ffd580",
      "game-accent":accent,"game-ink":light(id)?"#ffffff":bg,"game-edge":edge};
    for(const [key,value] of Object.entries(tokens)) root.style.setProperty("--"+key,value);
    document.querySelector('meta[name="theme-color"]').content=bg;
    $("topbar-style-label").textContent=title;
    $("style-profile-select").value=id;
    $("sound-toggle").textContent=s.soundEnabled?"🔊":"🔇";
    $("open-profile").title=(s.personalProfile?.avatar || "🌱")+" Mi perfil";
    for(const b of $("style-cards-grid").children) b.setAttribute("aria-pressed",String(b.dataset.id===id));
  }
  function access(view) {
    if(document.documentElement.dataset.localPilot) return;
    const otp=view==="otp", signup=view==="signup";
    if(!otp) $("cloud-mode").value=view;
    $("access-title").textContent=otp?"Verifica tu correo":signup?"Crea tu cuenta":"Inicia sesión";
    $("access-copy").textContent=otp?"Código enviado a "+$("cloud-email").value:
      signup?"Crea una aventura independiente. El perfil de invitado se conserva aparte.":
      "Vuelve a tu aventura con tu cuenta de siempre.";
    $("cloud-login-form").hidden=otp;
    if(!otp && !$("welcome").classList.contains("entry-screen"))$("access-dialog").dispatchEvent(new Event("identity:access"));
    if($("welcome").classList.contains("entry-screen") && $("welcome").open)$("welcome").close();
    $("cloud-code-form").hidden=!otp;
    $("access-switch").hidden=otp || !!document.documentElement.dataset.cloudReview;
    $("access-resume").hidden=otp;
    $("access-switch").textContent=signup?"Ya tengo cuenta":"Crear cuenta";
    $("cloud-code").value="";
    $("access-status").textContent=$("cloud-status").textContent;
    if(!$("access-dialog").open) $("access-dialog").showModal();
    $(otp?"cloud-code":"cloud-email").focus();
  }
  function bind(read,save) {
    const profile=$("identity-profile"), appearance=$("appearance-dialog");
    for(const mode of ["login","signup"]) $("enter-"+mode).onclick=()=>access(mode);
    $("access-resume").onclick=()=>{
      if($("cloud-email").reportValidity()){
        access("otp");
        $("access-status").textContent="Usa el código más reciente para este correo.";
      }
    };
    $("access-switch").onclick=()=>access($("cloud-mode").value==="login"?"signup":"login");
    $("access-dialog").onclose=()=>{ $("cloud-code").value=""; };
    $("access-back").onclick=()=>$("cloud-code-form").hidden ? $("access-dialog").close():access($("cloud-mode").value);
    $("profile-access").onclick=$("backup-access").onclick=()=>{
      if(!$("welcome").classList.contains("entry-screen"))return access("login");
      if(!profile.hidden)$("close-profile").click();
      $("backup-dialog").close();
      $("welcome").dispatchEvent(new Event("entry:return"));
    };
    const commit=id=>{
      preview=null;
      read().visualTheme=id;
      read().theme=light(id)?"light":"dark";
      save();
    };
    const select=$("style-profile-select");
    select.replaceChildren();
    for(const [id,[title,bg,card,,text,,accent]] of Object.entries(themes)){
      select.add(new Option(title,id));
      const button=document.createElement("button");
      button.className="world";
      button.type="button";
      button.dataset.id=id;
      button.style.cssText="background:linear-gradient(125deg,"+card+","+bg+");color:"+text+";--sample:"+accent;
      button.textContent=title;
      button.onclick=()=>{preview=id;apply(read());};
      $("style-cards-grid").append(button);
    }
    select.onchange=()=>commit(select.value);
    $("profile-theme").onclick=$("open-appearance-btn").onclick=()=>appearance.showModal();
    $("close-appearance-dialog").onclick=()=>appearance.close();
    appearance.onclose=()=>{preview=null;apply(read());};
    $("use-theme").onclick=()=>{commit(preview || selected(read()));appearance.close();};
    $("theme-toggle").onclick=()=>commit(light(selected(read()))?"shadow":"pure");
    $("modal-theme-toggle").onclick=()=>{preview=light(preview||selected(read()))?"shadow":"pure";apply(read());};
    $("sound-toggle").onclick=$("modal-sound-toggle").onclick=()=>{
      read().soundEnabled=!read().soundEnabled;
      $("identity-sound").checked=read().soundEnabled;
      save();
    };
    $("profile-backup").onclick=$("modal-open-backup").onclick=()=>{
      appearance.close();
      $("backup-dialog").showModal();
    };
    for(const swatch of document.querySelectorAll("#companion-palettes [data-palette]"))
      $("lumi-color").add(new Option(swatch.title,swatch.dataset.palette));
    const shell=document.querySelector(".app-shell");
    const compact=on=>{
      document.documentElement.dataset.density=on?"compact":"normal";
      $("density").checked=on;
    };
    try{compact(localStorage.getItem("vq.display.compact")==="1")}catch{compact(false)}
    $("density").onchange=()=>{
      compact($("density").checked);
      try{
        localStorage.setItem("vq.display.compact",$("density").checked?"1":"0");
        $("density-status").textContent="";
      }catch{$("density-status").textContent="Cambio temporal. No se pudo guardar la vista."}
    };
    let previous;
    $("close-profile").onclick=()=>{
      profile.hidden=true;
      shell.inert=false;
      previous?.focus({preventScroll:true});
    };
    profile.onkeydown=e=>{
      if(e.key==="Escape"&&!e.defaultPrevented){
        e.preventDefault();
        $("close-profile").click();
      }
    };
    $("profile-security").onclick=()=>{
      const panel=$("security-center");
      if(!window.VitaCloud.getUser() || panel.hidden)return;
      $("profile-backup").click();
      panel.open=true;
      panel.querySelector("summary").focus();
      panel.scrollIntoView({block:"center"});
    };
    $("profile-logout").onclick=()=>window.VitaCloud.logout();
    $("profile-notify").onclick=()=>$("request-notif-btn").click();
    const search=$("find-setting"),matches=$("setting-results");
    const normalize=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
    function resetSearch(){
      search.value="";matches.hidden=true;matches.replaceChildren();
    }
    function jump(target){
      for(let node=target.parentElement;node&&node!==profile;node=node.parentElement)if(node.tagName==="DETAILS")node.open=true;
      const folder=target.closest(".settings-fold");
      if(folder)folder.open=true;
      resetSearch();
      if(target.tagName==="DETAILS"){
        target.open=true;
        target.querySelector("summary").focus({preventScroll:true});
      }else target.focus({preventScroll:true});
      target.scrollIntoView({block:"center"});
    }
    $("jump-settings").onclick=()=>{
      search.focus({preventScroll:true});
      search.scrollIntoView({block:"start"});
    };
    function weeklyCard(state){
      const {rank,score,summary}=window.VitaStore.getWeeklyRank(state);
      $("rank-crystal").style.setProperty("--gem",rank.color);
      $("week-tier").textContent="Rango semanal · "+rank.name;
      const left=rank.next?.min-score;
      $("week-gap").textContent=rank.next?left+(left===1?" punto":" puntos")+" para "+rank.next.name:score+" puntos · Rango máximo";
      const chart=$("week-chart");
      chart.replaceChildren();
      for(const [label,value] of [["Días activos",summary.activeDays],["Días con hábitos",summary.habitDays],["Días con ≥80 % de agua",summary.waterDays]]){
        const row=document.createElement("div");
        const count=document.createElement("b");
        count.textContent=value+" / 7";
        row.append(label,count);
        const bar=document.createElement("span");
        bar.style.setProperty("--fill",Math.min(100,value*100/7)+"%");
        row.append(bar);
        chart.append(row);
      }
      const total=document.createElement("strong");
      total.textContent=summary.workouts+(summary.workouts===1?" rutina":" rutinas")+" · "+score+" puntos esta semana";
      chart.append(total);
    }
    $("profile-edit-now").onclick=()=>jump($("edit-personal"));
    search.oninput=()=>{
      const term=normalize(search.value);
      matches.replaceChildren();matches.hidden=!term;
      if(!term)return;
      const choices=profile.querySelectorAll("#week-rank,#hero-kit,#profile-theme,#astralis-history,#weight-history,#astralis-week,#astralis-focus,#atlas-gallery,.profile-list>details,.profile-list>button,#sync-card,.profile-list>label");
      for(const item of choices){
        if(item.hidden||getComputedStyle(item).display==="none")continue;
        const title=item.id==="sync-card"?"Sincronización":(item.querySelector("summary")||item).textContent.trim();
        const tags=({"astralis-history":"álbum recuerdos récords evolución","weight-history":"gráficas cintura sueño pasos energía","sync-card":"nube guardar cuenta","profile-backup":"exportar importar respaldo","edit-personal":"meta","profile-theme":"apariencia oscuro claro","wardrobe":"ropa avatar","journey-record":"progreso historial","versions":"version actualizar recuperar diagnóstico ia local fotos","astralis-focus":"pausa enfoque estudiar","astralis-week":"descanso resumen","astralis-report":"problemas ayuda encuesta"})[item.id]||"";
        if(!normalize(title+" "+tags).includes(term))continue;
        const button=document.createElement("button");
        button.type="button";button.textContent=title;
        button.onclick=()=>{
          resetSearch();
          if(item.tagName==="BUTTON")item.click();
          else jump(item.querySelector("input,button")&&item.tagName!=="DETAILS"?item.querySelector("input,button"):item);
        };
        matches.append(button);
      }
      for(const control of profile.querySelectorAll("#atlas-style select")){
        const label=control.closest("label").firstChild.textContent.trim();
        const selected=control.selectedOptions[0]?.textContent||"";
        if(!normalize(label+" "+Array.from(control.options,o=>o.text).join(" ")).includes(term))continue;
        const result=document.createElement("button");
        result.type="button";result.textContent=label+" · "+selected;
        result.onclick=()=>jump(control);
        matches.append(result);
      }
      for(const field of profile.querySelectorAll("#identity-form label")){
        const text=Array.from(field.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();
        const target=field.querySelector("input,select");
        if(!target||!text||!normalize(text).includes(term)||normalize(text).includes("objetivo"))continue;
        const button=document.createElement("button");
        button.type="button";button.textContent=text;
        button.onclick=()=>{$("edit-personal").open=true;jump(target)};
        matches.append(button);
      }
      if(!matches.children.length)matches.textContent="Prueba con «tema», «avatar» o «copias».";
    };
    search.onkeydown=e=>{
      if(e.key==="Enter")matches.querySelector("button")?.click();
      if(e.key==="Escape"&&search.value){e.stopPropagation();resetSearch()}
    };
    $("try-feedback").onclick=()=>{
      $("feedback-result").textContent=window.VitaAudio.milestone({
        soundEnabled:$("identity-sound").checked,haptic:$("identity-haptic").checked,
        reduceMotion:!$("identity-motion").checked
      },$("try-feedback").firstElementChild);
    };
    for(const key of ["sound","motion","haptic"]){
      $("identity-"+key).addEventListener("change",()=>{$("feedback-result").textContent=""});
    }
    $("open-profile").onclick=()=>{
      $("feedback-result").textContent="";
      resetSearch();
      const s=read(), p=s.personalProfile||{}, user=window.VitaCloud.getUser();
      $("profile-access").hidden=!!user || !!document.documentElement.dataset.localPilot;
      $("profile-logout").hidden=!user;
      $("profile-security").hidden=!user || $("security-center").hidden;
      $("identity-account").textContent=user?.email || "Invitado · solo en este dispositivo";
      $("profile-status").textContent=$("cloud-status").textContent;
      $("identity-name").value=p.name||"";
      $("identity-avatar").value=p.avatar||"🌱";
      $("identity-goal").value=p.goal||"";
      $("identity-sound").checked=s.soundEnabled;
      $("identity-haptic").checked=s.haptic===true;
      $("identity-motion").checked=!s.reduceMotion;
      $("identity-reminders").checked=s.water.reminderEnabled;
      $("lumi-name").value=s.companion.name||"";
      $("lumi-color").value=s.companion.palette||"emerald";
      const log=$("reward-log");
      log.replaceChildren();
      for(const event of s.companion.progressHistory||[]){
        if(!event || !(event.xp>0 || ["mission","award"].includes(event.type)))continue;
        const li=document.createElement("li");
        li.textContent=String(event.at||"").slice(0,10)+" · "+event.title+" · +"+event.xp+" XP";
        log.append(li);
      }
      if(!log.children.length)log.textContent="Aquí aparecerán tus próximas recompensas.";
      $("profile-name").textContent=p.name||"Mi aventura";
      $("profile-goal").textContent=p.goal||"Define tu objetivo";
      $("rank-medal").textContent=$("rank-name").textContent;
      $("profile-face").textContent=p.avatar||"🌱";
      $("profile-pet").dataset.species=s.companion.species||"sprout";
      $("profile-level").textContent=s.companion.name+" · "+$("asc-level").textContent;
      const stage=window.VitaCompanion.getStageInfo(s.companion.xp);
      const journey=window.VitaCompanion.ascension(s.companion);
      const outfit=window.VitaCompanion.ACCESSORIES.find(a=>a.id===s.companion.accessory);
      $("hero-outfit").textContent=s.companion.name+" · "+(outfit&&outfit.id!=="none"?outfit.label:"Sin accesorio");
      $("hero-medals").replaceChildren(...journey.awards.map(a=>{
        const li=document.createElement("li");
        li.dataset.earned=String(a.earned);
        li.textContent=a.title+(a.earned?"":" · "+a.days+" d de misión");
        return li;
      }));
      $("hero-xp").value=stage.progressPct;
      $("hero-next").textContent=s.companion.xp+" XP · "+(stage.next?stage.missingXp+" para "+stage.next.name:"Nivel máximo");
      Lumina.profile(s);
      Lumina.avatar();
      weeklyCard(s);
      $("hero-days").textContent=journey.days;
      $("hero-awards").textContent=journey.awards.filter(a=>a.earned).length+" / "+journey.awards.length;
      $("hero-points").textContent=s.pointsBank;
      for(const panel of profile.querySelectorAll("details"))panel.open=false;
      $("rank-medal").setAttribute("aria-label","Constancia "+$("rank-name").textContent);
      previous=document.activeElement;
      shell.inert=true;
      profile.hidden=false;
      profile.scrollTop=0;
      $("close-profile").focus({preventScroll:true});
    };
    $("identity-form").onsubmit=e=>{
      e.preventDefault();
      const s=read();
      s.personalProfile={...s.personalProfile,name:$("identity-name").value.trim(),goal:$("identity-goal").value.trim(),avatar:$("identity-avatar").value};
      s.companion.name=$("lumi-name").value.trim() || "Lumi";
      s.companion.petNames={...s.companion.petNames,[s.companion.species || "sprout"]:s.companion.name};
      s.companion.palette=$("lumi-color").value;
      s.soundEnabled=$("identity-sound").checked;
      s.haptic=$("identity-haptic").checked;
      s.reduceMotion=!$("identity-motion").checked;
      const reminders=$("identity-reminders").checked;
      if(reminders!==s.water.reminderEnabled){
        $("water-reminder-enabled").checked=reminders;
        $("water-reminder-enabled").dispatchEvent(new Event("change"));
      } else save();
      $("close-profile").click();
    };
  }
  const native=window.Capacitor?.isNativePlatform?.();
  const desktop=location.hostname==="127.0.0.1" && location.port==="48672";
  $("edition-copy").onclick=()=>$("profile-backup").click();
  // Keep only the running build, never the offer, release notes or account data.
  const build=$("client-edition").textContent.match(/web [0-9]+/)?.[0]||"web";
  let active="",changed="",pending=false,ai="Comprobando…",report="",generation=0;
  function observeBuild(value){
    active=value;
    changed="";
    const key="vq-device-build-v1";
    try{
      let old;
      try{old=JSON.parse(localStorage.getItem(key))}catch{}
      const at=old?.active===value?old.at:old?.active?Date.now():0;
      if(Number.isSafeInteger(at)&&at>0&&at<=Date.now())changed=new Date(at).toLocaleString("es");
      localStorage.setItem(key,JSON.stringify({active:value,at:changed?at:0}));
    }catch{}
  }
  function renderDiagnostic(){
    const platform=native?"Android":desktop?"Linux":navigator.standalone||matchMedia("(display-mode: standalone)").matches?"Web instalada":"Navegador";
    const status=active||build+" · versión nativa sin confirmar";
    const lines=[status,changed?"Cambio detectado el "+changed:"Sin fecha de cambio registrada"];
    if(pending)lines.push("Actualización pendiente de reinicio");
    lines.push("IA local para fotos · "+ai);
    report=["VitaQuest · "+platform,...lines].join("\n");
    $("device-diagnostic").textContent=lines.join("\n");
    $("device-manual").value=report;
  }
  if(!native)window.addEventListener("vitaquest:rendered",()=>observeBuild(build),{once:true});
  window.addEventListener("vq:active-build",({detail})=>{
    if(!native)return;
    const apk=String(detail.version).match(/\((\d{1,7})\)$/)?.[1];
    const ota=String(detail.web);
    const valid=/^(?:Integrada|[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}-(?:aurora|elysia|celestia|aetheria)-beta)$/.test(ota);
    if(apk&&valid)observeBuild("APK "+apk+" · "+ota+" · "+build);
    pending=!!detail.queued;
    if($("versions").open)renderDiagnostic();
  });
  $("device-copy").onclick=async()=>{
    const field=$("device-manual"),note=$("device-feedback");
    field.hidden=true;
    try{
      await navigator.clipboard.writeText(report);
      note.textContent="Diagnóstico copiado";
    }catch{
      field.hidden=false;field.focus();field.select();
      note.textContent="Copia el texto seleccionado.";
    }
  };
  $("versions").ontoggle=()=>{
    const request=++generation;
    if($("versions").open){
      $("device-manual").hidden=true;
      $("device-feedback").textContent="";
      ai="Comprobando…";
      renderDiagnostic();
      const labels=new Map([["available","Disponible"],["downloadable","Modelo sin descargar"],
        ["downloading","Modelo en descarga"],["unsupported","Sin soporte"],["unavailable","No disponible"]]);
      Promise.race([window.VitaPhotos.availability(),new Promise(resolve=>setTimeout(resolve,4000))])
        .catch(()=>null).then(result=>{
          if(request!==generation)return;
          ai=labels.get(result)||"Sin confirmar";
          renderDiagnostic();
        });
    }
    if(!$("versions").open)return;
    const cloud=window.VitaCloud;
    $("edition-platform").textContent=native?"Android · OTA":desktop?"Pop!_OS · VitaQuest QA":navigator.standalone||matchMedia("(display-mode: standalone)").matches?"Web instalada":"Navegador";
    $("edition-help").textContent=native?"En Actualizaciones comprueba el canal Beta.":desktop?"Cierra VitaQuest y ejecuta vitaquest-qa-update en Terminal para comprobar la versión y descargar el paquete firmado.":"Las mejoras se aplican al volver a abrir. Guarda tu sesión antes de cerrar.";
    $("edition-session").textContent=(navigator.onLine?"Con red":"Sin red")+" · "+(!cloud?.getUser()?"Perfil local":cloud.isReadOnly()?"Recuperación de solo lectura":cloud.isRealtimeConnected()?"Avisos en vivo":"Avisos en pausa")+". Antes de cambiar de dispositivo, exporta una copia.";
  };
  window.VitaIdentity={apply,bind,access};
})();
