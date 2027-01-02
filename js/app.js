(function () {
  "use strict";
  if (window.Capacitor?.getPlatform?.()==="android") document.documentElement.dataset.android="true";
  function reveal(id) {
    const target=document.getElementById(id);
    const folder=target.closest(".settings-fold");
    if(folder)folder.open=true;
    target.open=true;
    target.scrollIntoView({block:"start"});
  }

  const { loadState, saveState, handleDailyRollover, getAllFoods, createDefaultState } = window.VitaStore;
  const { STAGES, ACCESSORIES, getStageInfo, getMood, renderSvg, transferPoints } = window.VitaCompanion;
  const { createWorkoutController, formatMMSS } = window.VitaWorkout;

  let state = createDefaultState();
  let pantryPhotoUrl = null;
  let selectedPantryFood = null;
  state.calories.pantryItems = Array.isArray(state.calories.pantryItems) ? state.calories.pantryItems : [];
  state.calories.pantryPlan = Array.isArray(state.calories.pantryPlan) ? state.calories.pantryPlan : [];
  let foodPhotoUrl = null;
  let photoPlateItems = [];
  let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let waterAlertActive = false;
  let cameraStream = null;
  let barcodeLoopId = null;
  let scannedProduct = null;
  let minigameTimerId = null;
  let minigameSpawnId = null;
  let clientInstanceId;
  try {
    clientInstanceId = sessionStorage.getItem("vitaquest-client-instance");
    if (!clientInstanceId) {
      clientInstanceId = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem("vitaquest-client-instance", clientInstanceId);
    }
  } catch (_) {
    clientInstanceId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  const BARCODE_PRESETS = {
    "3017620422003": {
      name: "Nutella Crema de Avellanas",
      brand: "Ferrero",
      kcal100: 539,
      prot100: 6.3,
      carbs100: 57.5,
      fat100: 30.9
    },
    "5449000000996": {
      name: "Coca-Cola Original",
      brand: "Coca-Cola",
      kcal100: 42,
      prot100: 0,
      carbs100: 10.6,
      fat100: 0
    },
    "7501000673209": {
      name: "Avena Tradicional",
      brand: "Quaker",
      kcal100: 375,
      prot100: 13.3,
      carbs100: 66.7,
      fat100: 6.7
    }
  };

  const TAB_TITLES = {
    dashboard: "VitaQuest",
    habits: "Hábitos",
    calories: "Nutrición",
    workouts: "Entrenamiento",
    companion: "Misiones"
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer, missionCount = 0;
  function showToast(message) {
    clearTimeout(toastTimer);
    if (message.startsWith("Mision completada")) {
      if (++missionCount > 1) message = missionCount + " misiones completadas · Ver recompensas en Mi perfil";
    } else missionCount = 0;
    const container = $("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.replaceChildren(el);
    toastTimer = setTimeout(() => {
      missionCount = 0;
      el.remove();
    }, 3200);
  }

  function recordPetEvent(type, title, detail, xp = 0) {
    const comp = state.companion;
    if (!comp) return;
    if (!Array.isArray(comp.progressHistory)) comp.progressHistory = [];
    comp.progressHistory.unshift({
      id: type==="mission" ? "mission-"+state.lastActiveDate+"-"+title : (window.crypto?.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2)),
      type, title: String(title || "").slice(0, 80), detail: String(detail || "").slice(0, 120),
      xp: Math.max(0, Number(xp) || 0), species: comp.species || "sprout", name: comp.name || "Compañero",
      at: new Date().toISOString()
    });
    comp.progressHistory = comp.progressHistory.slice(0, 40);
  }

  let petHistoryFilter = "all";
  function renderPetHistory() {
    const comp = state.companion;
    const list = $("pet-history-list");
    if (!list) return;
    const events = Array.isArray(comp.progressHistory) ? comp.progressHistory : [];
    const xpTotal = Object.values(comp.perSpeciesXp || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
    const missionCount = events.filter(event => event.type === "mission").length;
    $("pet-history-count").textContent = events.length + (events.length === 1 ? " hito" : " hitos");
    $("pet-history-summary").textContent = events.length
      ? "Tu colección acumula " + xpTotal + " XP. " + missionCount + (missionCount===1?" misión registrada.":" misiones registradas.")
      : "Aquí aparecerán las próximas experiencias y misiones de tus compañeros. Tu XP anterior se conserva como progreso acumulado.";
    const roster = $("pet-roster");
    roster.innerHTML = "";
    (comp.unlockedSpecies || ["sprout"]).forEach(species => {
      const info = window.VitaCompanion.getCreatureInfo(species);
      const xp = Math.max(0, Number(comp.perSpeciesXp?.[species]) || (species === comp.species ? Number(comp.xp) || 0 : 0));
      const stage = getStageInfo(xp);
      const item = document.createElement("div");
      item.className = "pet-roster-item" + (species === comp.species ? " is-active" : "");
      const name = comp.petNames?.[species] || (species === comp.species ? comp.name : info.name);
      const label = document.createElement("strong");
      label.textContent=name;
      const portrait=new Image();portrait.alt="";portrait.src="icons/lumi-"+encodeURIComponent(species)+".webp";
      label.prepend(portrait);
      const progress = document.createElement("span");
      progress.textContent = "Nivel " + stage.current.level + " · " + xp + " XP" + (species === comp.species ? " · Activo" : "");
      item.append(label, progress);
      roster.appendChild(item);
    });
    list.innerHTML = "";
    const filtered = events.filter(event => petHistoryFilter === "all" || event.type === petHistoryFilter);
    $("more-events").hidden=filtered.length<=3;
    if (!filtered.length) {
      const empty = document.createElement("li");
      empty.className = "pet-history-empty muted";
      empty.textContent = events.length ? "Todavía no hay eventos en este filtro." : "Completa hábitos o misiones para iniciar tu bitácora.";
      list.appendChild(empty);
      return;
    }
    filtered.slice(0, 12).forEach(event => {
      const item = document.createElement("li");
      item.className = "pet-history-entry";
      const heading = document.createElement("strong");
      heading.textContent = (event.type === "mission" ? "✦ " : "↑ ") + event.title;
      const detail = document.createElement("span");
      detail.textContent = event.detail + (event.xp ? " · +" + event.xp + " XP para " + (event.name || "tu compañero") : "");
      const date = document.createElement("time");
      const stamp = Date.parse(event.at);
      date.dateTime = Number.isFinite(stamp) ? new Date(stamp).toISOString() : "";
      date.textContent = Number.isFinite(stamp) ? new Intl.DateTimeFormat("es-EC", {dateStyle:"medium",timeStyle:"short"}).format(stamp) : "Fecha no disponible";
      item.append(heading, detail, date);
      list.appendChild(item);
    });
  }

  function earnPoints(pts, reason) {
    if (pts <= 0) return;
    const comp = state.companion;
    comp.perSpeciesXp = comp.perSpeciesXp || {};
    const species = comp.species || "sprout";
    const currentXp = Math.max(0, Number(comp.perSpeciesXp[species] ?? comp.xp) || 0);
    const previousLevel = getStageInfo(currentXp).current.level;
    state.pointsBank = (state.pointsBank || 0) + pts;
    comp.xp = currentXp + pts;
    comp.perSpeciesXp[species] = comp.xp;
    if (reason) recordPetEvent("xp", reason, "Actividad completada", pts);
    const stage = getStageInfo(comp.xp).current;
    if (stage.level > previousLevel) {
      state.companion.lastMessage = `¡Evolucioné a ${stage.name}! Tus hábitos me hicieron crecer.`;
      showToast(`🌟 ¡${state.companion.name} evolucionó a nivel ${stage.level}!`);
    }
    else if (reason) {
      showToast(`+${pts} pts · ${reason}`);
    }
  }

  function spendOrRevertPoints(pts) {
    const comp = state.companion;
    const species = comp.species || "sprout";
    comp.perSpeciesXp = comp.perSpeciesXp || {};
    state.pointsBank = Math.max(0, (state.pointsBank || 0) - pts);
    comp.xp = Math.max(0, (Number(comp.perSpeciesXp[species] ?? comp.xp) || 0) - pts);
    comp.perSpeciesXp[species] = comp.xp;
  }

  function completeCompanionQuest(type, waterMl) {
    const quest = state.companion.dailyQuest || (state.companion.dailyQuest = { date: "", type: "", completed: false });
    const today = window.VitaStore.getTodayKey();
    if(state.lastActiveDate>today || state.companion.missions?.dailyDate>today)return;
    if (quest.date !== today || quest.type !== type || quest.completed) return;
    if (type === "water" && waterMl < 250) return;
    quest.completed = true;
    const attr = { water: "vitality", habit: "discipline", workout: "strength", game: "discipline" }[type];
    state.companion.stats[attr] = (state.companion.stats[attr] || 1) + 1;
    state.companion.lastMessage = "Reto diario cumplido. ¡Gracias por cuidar de nosotros!";
    earnPoints(15, "Reto diario de Lumi");
  }

  function renderCompanionQuest(level) {
    const quest = state.companion.dailyQuest || (state.companion.dailyQuest = { date: "", type: "", completed: false });
    const today = window.VitaStore.getTodayKey();
    if (quest.date < today) Object.assign(quest, { date: today, type: "", completed: false });
    const names = { water: "registrar 250 ml de agua", habit: "completar un hábito", workout: "terminar una rutina", game: "completar un minijuego" };
    $("pet-quest-title").textContent = `Reto diario de ${state.companion.name}`;
    document.querySelectorAll("[data-pet-quest]").forEach((btn) => {
      const type = btn.dataset.petQuest;
      btn.classList.toggle("active", quest.type === type);
      btn.disabled = quest.date>today || quest.completed || (type === "workout" && level < 2);
      btn.title = type === "workout" && level < 2 ? "Se habilita al alcanzar nivel 2" : "";
    });
    $("pet-quest-status").textContent = quest.completed
      ? `¡Reto cumplido! +15 puntos, +1 atributo y 15 XP. Mañana habrá otro.`
      : quest.type
        ? `Tu reto: ${names[quest.type]}. Al lograrlo ganas 15 puntos, 15 XP y +1 atributo.`
        : "Elige un reto diario. Completarlo da 15 puntos, 15 XP y +1 atributo.";
  }

  function persistAndRender() {
    handleDailyRollover(state);
    const saved=saveState(state);
    renderAll();
    return saved;
  }

  // ---------------- NAVIGATION & THEME ----------------
  function showRoutineHistory(active){
    $("catalog-library").hidden=active;
    $("catalog-history").hidden=!active;
  }
  function showWorkoutView(view) {
    if(view==="catalog")showRoutineHistory(false);
    $("trainer").hidden=view!=="coach";
    document.querySelector(".workout-layout").hidden=view==="coach";
    if(view==="coach")window.VitaInsights.draw(state);
    document.querySelector(".workout-layout").dataset.workoutPanel = view;
    document.querySelectorAll("[data-workout-view]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.workoutView === view));
    });
  }
  function switchTab(tabName) {
    const previousArea=document.querySelector(".app-shell").dataset.area;
    if(tabName!=="dashboard"&&document.querySelector(".valley[data-way]"))$("stop-way").click();
    if(tabName==="workouts" && libraryPending)filterLibrary();
    if (tabName === "workouts") showWorkoutView(["paused","running"].includes(state.sharedWorkout?.status) ? "timer" : "catalog");
    if (tabName !== "calories") stopCameraScanner();
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
      if (btn.dataset.tab === tabName) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });
    window.scrollTo({top:0,behavior:"instant"});
    document.querySelector(".app-shell").dataset.area=tabName;
    const panel=$("tab-"+tabName);
    if(panel && previousArea && previousArea!==tabName){
      const origin=tabName==="dashboard"?previousArea:tabName;
      panel.dataset.travel=tabName==="dashboard"?"return":"enter";
      panel.style.setProperty("--journey-x",["workouts","habits"].includes(origin)?"-12px":"12px");
    }
    document.querySelectorAll(".route[open]").forEach(node=>node.open=false);
    const habits=document.querySelector("#atlas [data-tab=habits]");
    habits.setAttribute("aria-pressed",String(tabName==="habits"));
    $("page-title").textContent = TAB_TITLES[tabName] || "VitaQuest";
    const side=$("desk-guide");
    const places={
      workouts:["Mis rutinas","Sesión y cronómetro","Lumi Coach y biblioteca de ejercicios","Historial de sesiones"],
      calories:["Balance y nutrientes","Registrar alimento","Diario de comidas","Despensa","Lista de compras","Recetas","Planificación"],
      habits:["Registrar agua","Mis hábitos","Objetivo y recordatorios"],
      companion:["Mi mascota y accesorios","Misiones y logros","Minijuegos"]
    }[tabName];
    side.hidden=!places;
    side.replaceChildren();
    if(places){
      const heading=document.createElement("strong");
      heading.textContent=$("page-title").textContent;
      side.append(heading);
      for(const label of places){
        const item=document.createElement("button");item.type="button";item.textContent=label;
        item.onclick=()=>document.querySelector('#atlas button[aria-label="'+label+'"]')?.click();
        side.append(item);
      }
    }
  }

  function applyTheme() {
    window.VitaIdentity.apply(state);
  }

  // ---------------- WATER & REMINDERS ----------------
  function celebrateGoal(index){
    const target=$("quick-entry").open?$("check-count"):$("ring-"+index);
    window.VitaAudio.milestone(state,target);
  }

  function addWater(ml) {
    const amount=Math.round(Number(ml));
    if(!Number.isFinite(amount)||amount<10||amount>2500)return false;
    handleDailyRollover(state);

    waterDay=null;
    const reached=state.water.currentMl<state.water.goalMl&&state.water.currentMl+amount>=state.water.goalMl;
    state.water.currentMl += amount;
    completeCompanionQuest("water", amount);
    const rewarded = (state.water.rewardedTodayCount || 0) < 8;
    state.water.history.push({ id: window.crypto.randomUUID(), ml: amount, at: Date.now(), rewarded });

    let msg = `Registraste +${amount} ml de agua.`;
    if (rewarded) {
      state.water.rewardedTodayCount = (state.water.rewardedTodayCount || 0) + 1;
      earnPoints(5, "Hidratación");
      msg = `+${amount} ml de agua (+5 pts)`;
    }


    state.companion.lastMessage = "¡Bien hecho! Mantenerte hidratado me llena de vitalidad.";
    hideWaterAlert();
    resetWaterCountdown();
    const saved=persistAndRender();
    if(saved){
      showToast(reached?"✦ Meta de agua cumplida · +"+amount+" ml":"💧 "+msg);
      if(reached)celebrateGoal(0);
    }
    return saved;
  }

  function undoLastWater() {
    const day=state.lastActiveDate;
    handleDailyRollover(state);
    if(day!==state.lastActiveDate){
      persistAndRender();
      return showToast("Empezó otro día. Se conservan los registros de ayer.");
    }
    if (!state.water.history || state.water.history.length === 0) {
      showToast("No hay registros de agua para deshacer hoy.");
      return;
    }
    waterDay=null;
    const last = state.water.history.pop();
    state.water.currentMl = Math.max(0, state.water.currentMl - last.ml);
    // Older backups do not include a per-entry reward flag. Since the first
    // eight water entries were the rewarded ones, infer their status by index.
    const wasRewarded = typeof last.rewarded === "boolean"
      ? last.rewarded
      : state.water.history.length < (state.water.rewardedTodayCount || 0);
    if (wasRewarded) {
      state.water.rewardedTodayCount = Math.max(0, (state.water.rewardedTodayCount || 0) - 1);
      spendOrRevertPoints(5);
    }
    showToast(`↩️ Se eliminó el registro de ${last.ml} ml.`);
    persistAndRender();
  }

  function resetWaterCountdown() {
    const mins = Number(state.water.intervalMinutes) || 45;
    state.water.nextReminderAt = Date.now() + mins * 60 * 1000;
  }

  function triggerWaterAlert(isManualTest) {
    waterAlertActive = true;
    $("water-alert-banner").classList.remove("hidden");
    window.VitaAudio.waterChime(state.soundEnabled);

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        new Notification("VitaQuest · Hora de hidratarte 💧", {
          body: "Toma un vaso de agua para cuidar tu salud y ganar +5 puntos."
        });
      } catch (_) {
        // Algunos navegadores bloquean Notification en file://
      }
    }
    if (isManualTest) {
      showToast("🔔 Aviso de agua probado.");
    }
  }

  function hideWaterAlert() {
    waterAlertActive = false;
    $("water-alert-banner").classList.add("hidden");
  }

  function updateWaterCountdownTick() {
    if (!state.water.reminderEnabled) {
      $("next-water-countdown").textContent = "Pausado";
      $("water-timer-display").textContent = "Desactivado";
      return;
    }
    const diffMs = state.water.nextReminderAt - Date.now();
    if (diffMs <= 0) {
      if (!waterAlertActive) {
        triggerWaterAlert(false);
      }
      resetWaterCountdown();
      saveState(state);
    }
    const formatted = formatMMSS(Math.max(0, Math.ceil((state.water.nextReminderAt - Date.now()) / 1000)));
    $("next-water-countdown").textContent = formatted;
    $("water-timer-display").textContent = formatted;
  }

  // ---------------- HABITS ----------------
  function toggleHabit(habitId) {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;
    habit.done = !habit.done;
    if (habit.done) {
      earnPoints(habit.points, habit.title);
      completeCompanionQuest("habit");
      state.companion.lastMessage = `¡Genial! Completaste "${habit.title}".`;
    } else {
      spendOrRevertPoints(habit.points);
    }
    if(persistAndRender()&&habit.done&&state.habits.every(h=>h.done))celebrateGoal(2);
  }

  function addHabit(title, points) {
    const clean=title.trim().replace(/\s+/g," ");
    const key=text=>text.normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("es");
    if(!clean || state.habits.some(h=>key(h.title)===key(clean))){
      const input=$("new-habit-title");
      input.setCustomValidity(clean?"Ya tienes ese hábito. Usa otro nombre para distinguirlo.":"Escribe el nombre del hábito.");
      input.reportValidity();
      return false;
    }
    state.habits.push({
      id: "h-"+window.crypto.randomUUID(),
      title: clean,
      points: Number(points) || 10,
      done: false
    });
    showToast("✅ Hábito añadido.");
    return persistAndRender();
  }

  function deleteHabit(habitId) {
    const habit=state.habits.find(h=>h.id===habitId);
    if(!habit || !confirm("¿Eliminar «"+habit.title+"» de tus hábitos diarios?"))return;
    state.habits = state.habits.filter((h) => h.id !== habitId);
    persistAndRender();
  }

  // ---------------- CALORIES & FOODS ----------------
  let undoTimer;
  function rewardSnapshot(){
    const {xp,perSpeciesXp,progressHistory,lastMessage}=state.companion;
    return {points:state.pointsBank,count:state.calories.foodPointsTodayCount,
      pet:{xp,perSpeciesXp:{...perSpeciesXp},progressHistory:[...(progressHistory||[])],lastMessage}};
  }
  function offerFoodUndo(log,before){
    const notice=$("food-undo"),scope=VitaStore.localScope(),day=VitaStore.getTodayKey();
    const inventory=()=> (log.stockUsed||[]).map(u=>state.calories.pantryItems.find(l=>l.id===u.lot));
    const signature=()=>JSON.stringify([state.calories.foodLogs.find(l=>l.id===log.id),inventory(),state.companion.species,rewardSnapshot()]);
    const expected=signature();
    clearTimeout(undoTimer);
    notice.hidden=false;
    notice.querySelector("span").textContent="Registrado · "+log.kcal+" kcal";
    const close=()=>{notice.hidden=true;notice.querySelector("button").onclick=null};
    undoTimer=setTimeout(close,10000);
    notice.querySelector("button").onclick=()=>{
      close();
      if(scope!==VitaStore.localScope()||day!==VitaStore.getTodayKey()||expected!==signature()||inventory().some(x=>!x)){
        showToast("Los datos cambiaron. Revisa el diario antes de corregirlos.");return;
      }
      const after=rewardSnapshot(),logs=state.calories.foodLogs,lots=inventory(),qty=lots.map(l=>l.qtyG);
      function restore(snapshot){
        state.pointsBank=snapshot.points;
        state.calories.foodPointsTodayCount=snapshot.count;
        Object.assign(state.companion,snapshot.pet);
      }
      state.calories.foodLogs=logs.filter(l=>l.id!==log.id);
      lots.forEach((l,i)=>{l.qtyG+=log.stockUsed[i].grams});
      restore(before);
      if(saveState(state)===false){
        restore(after);state.calories.foodLogs=logs;lots.forEach((l,i)=>l.qtyG=qty[i]);
        showToast("No se pudo deshacer el registro.");return;
      }
      renderAll();showToast("Registro deshecho.");
    };
  }
  function logFoodEntry(entry, stockUsed, parts) {
    handleDailyRollover(state);
    const before=rewardSnapshot();
    state.calories.foodLogs.push({
      ...(stockUsed?.length ? {stockUsed} : {}),
      ...(parts?{plateParts:parts}:{}),
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: entry.name,
      meal: entry.meal,
      portion: entry.portion,
      kcal: Math.round(entry.kcal),
      prot: Number(entry.prot.toFixed(1)),
      carbs: Number(entry.carbs.toFixed(1)),
      fat: Number(entry.fat.toFixed(1))
    });

    if ((state.calories.foodPointsTodayCount || 0) < 6) {
      state.calories.foodPointsTodayCount = (state.calories.foodPointsTodayCount || 0) + 1;
      earnPoints(5, "Registro de comida");
    } else {
      showToast(`🍽️ ${entry.name} registrado (${Math.round(entry.kcal)} kcal).`);
    }
    state.companion.lastMessage = "¡Registrar tus comidas ayuda a mantener un balance saludable!";
    const log=state.calories.foodLogs.at(-1);
    if(persistAndRender()!==false){offerFoodUndo(log,before);return true}
    state.calories.foodLogs=state.calories.foodLogs.filter(x=>x!==log);
    state.pointsBank=before.points;state.calories.foodPointsTodayCount=before.count;
    Object.assign(state.companion,before.pet);
    for(const item of stockUsed||[]){
      const lot=state.calories.pantryItems.find(x=>x.id===item.lot);
      if(lot)lot.qtyG+=item.grams;
    }
    renderAll();return false;
  }

  function deleteFoodLog(logId) {
    state.calories.foodLogs = state.calories.foodLogs.filter((item) => item.id !== logId);
    persistAndRender();
  }

  function getCalorieTotals() {
    return state.calories.foodLogs.reduce(
      (acc, item) => {
        acc.kcal += item.kcal;
        acc.prot += item.prot;
        acc.carbs += item.carbs;
        acc.fat += item.fat;
        return acc;
      },
      { kcal: 0, prot: 0, carbs: 0, fat: 0 }
    );
  }

  // ---------------- WORKOUT CONTROLLER ----------------
  // Only the initiating device keeps this record. Never include it in a backup.
  const timerKey=()=>VitaStore.localScope()+":active-timer";
  const workoutCtrl = createWorkoutController({
    isSoundEnabled: () => state.soundEnabled,
    onExerciseChange: () => { if (state.workoutVibration) navigator.vibrate?.(100); },
    onRender: renderWorkoutPlayer,
    clientInstanceId,
    claimRestAlert(id,step,deadline){
      const key=timerKey()+":last-rest";
      const marker=JSON.stringify([id,step,deadline]);
      try{
        if(localStorage.getItem(key)===marker)return false;
        localStorage.setItem(key,marker);
      }catch{/* Keep in-memory alerts when device storage is unavailable. */}
      return true;
    },
    ownsTimer(id,leader){
      try{
        const proof=JSON.parse(localStorage.getItem(timerKey()));
        return !!id && !!leader && proof?.sessionId===id && proof.leaderId===leader;
      }catch{return false}
    },
    onSessionChange: (session) => {
      try{
        if(session.status==="idle" || session.status==="done")localStorage.removeItem(timerKey());
        else if(session.leaderId===clientInstanceId)
          localStorage.setItem(timerKey(),JSON.stringify({sessionId:session.sessionId,leaderId:session.leaderId}));
      }catch{showToast("Mantén abierta la sesión. No se pudo guardar el control del cronómetro.");}
      state.sharedWorkout = session;
      persistAndRender();
    },
    onComplete: ({ routine, minutes, burnedKcal, points, sessionId, exerciseLogs }) => {
      state.completedWorkoutSessionIds = Array.isArray(state.completedWorkoutSessionIds) ? state.completedWorkoutSessionIds : [];
      if (sessionId && (state.completedWorkoutSessionIds.includes(sessionId) || state.routineSessions?.some(s=>s.workoutSessionId===sessionId))) return;
      handleDailyRollover(state);
      if (sessionId) state.completedWorkoutSessionIds = [...state.completedWorkoutSessionIds, sessionId].slice(-100);
      state.workoutsCompletedToday += 1;
      completeCompanionQuest("workout");
      state.routineSessions = Array.isArray(state.routineSessions) ? state.routineSessions : [];
      state.routineSessions.unshift({
        id: sessionId ? "workout-"+sessionId : window.crypto.randomUUID(),
        workoutSessionId: sessionId || null,
        ...(exerciseLogs?.length?{exerciseLogs}:{}),
        routineId: routine.id,
        routineName: routine.name,
        level: routine.level || "Personalizada",
        focus: routine.focus || "Rutina personalizada",
        completedAt: new Date().toISOString(),
        minutes, burnedKcal, points
      });
      state.routineSessions = state.routineSessions.slice(0, 1000);
      state.workoutMinutesToday += minutes;
      state.calories.burnedToday += burnedKcal;
      earnPoints(points, `Rutina "${routine.name}"`);
      state.companion.lastMessage = `¡Brutal! Terminaste "${routine.name}" y quemaste ${burnedKcal} kcal.`;
      persistAndRender();
    }
  });

  let shownTimeline=null,shownIndex=-1;
  function compareSeries(previous,current,timed){
    const changes=[];
    for(const [key,unit] of [["reps",timed?"s":"reps"],["loadKg","kg"],["rir","RIR"]]){
      const before=previous?.[key],after=current?.[key];
      if(!Number.isFinite(before)||!Number.isFinite(after))continue;
      const delta=Number((after-before).toFixed(2));
      changes.push((delta>0?"+":"")+delta+" "+unit);
    }
    return changes.join(" · ");
  }
  let equipmentKey="",equipment=null;
  function renderEquipment(vm,ex){
    const panel=$("load-gear"),min=$("gear-min"),step=$("gear-step"),list=$("gear-list");
    panel.hidden=$("live-set").hidden||!ex||VitaInsights.timed(ex.reps);
    if(panel.hidden){panel.open=false;equipmentKey="";equipment=null;return}
    const key="vq.load.v1."+JSON.stringify([VitaStore.localScope(),vm.routine.id,vm.current.exerciseIndex,ex.name]);
    const display=()=>{
      min.value=equipment?.minimum??"";
      step.value=equipment?.interval??"";
      list.value=equipment?.weights?.join(" ")||"";
      panel.querySelector("summary").textContent="Pesos disponibles"+(equipment?.weights?" · "+equipment.weights.length+" cargas":equipment?" · saltos de "+equipment.interval+" kg":"");
      $("gear-error").textContent="";
      panel.open=false;
    };
    if(key!==equipmentKey){
      equipmentKey=key;equipment=null;
      try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(saved)equipment=VitaInsights.loadEquipment(saved.minimum??"",saved.interval??"",saved.weights?.join(" ")||"")||null;
      }catch{}
      display();
    }
    const apply=value=>{
      try{
        if(value)localStorage.setItem(key,JSON.stringify(value));
        else localStorage.removeItem(key);
      }catch{$("gear-error").textContent="No se pudo guardar en este dispositivo.";return}
      equipment=value;display();guideSession(vm,ex);
    };
    $("gear-clear").onclick=()=>apply(null);
    $("gear-save").onclick=()=>{
      if(!min.reportValidity()||!step.reportValidity())return;
      const value=VitaInsights.loadEquipment(min.value,step.value,list.value);
      if(value===false){
        $("gear-error").textContent="Usa un salto con mínimo opcional o escribe pesos separados por espacios. Elige solo un método.";
        return;
      }
      apply(value);
    };
  }
  function guideSession(vm,ex){
    $("gear-note").hidden=true;
    const box=$("lumi-set"),reuse=$("ely-load");
    const repeat=$("repeat-load");
    const lighter=$("lighter-load");
    lighter.hidden=true;
    repeat.hidden=true;
    reuse.hidden=true;
    box.hidden=vm.routine?.format!=="sets"||!ex||vm.status==="done";
    if(box.hidden)return;
    const s=vm.current;
    if(s.type==="rest"){
      box.textContent=vm.ready?"Lumi · ¿Recuperaste el aliento? Puedes añadir más tiempo.":"Lumi · Relaja los hombros y respira. El descanso se puede ampliar.";
      return;
    }
    const key=s.exerciseIndex+":"+ex.name;
    let previous;
    for(const session of sessionsByRoutine.get(vm.routine.id)||[]){
      if(session.workoutSessionId && session.workoutSessionId===vm.sessionId)continue;
      previous=session.exerciseLogs?.find(log=>log.exerciseKey===key)?.sets?.[s.setNumber-1];
      if(previous&&[previous.reps,previous.loadKg,previous.rir].some(Number.isFinite))break;
      previous=null;
    }
    const option=VitaInsights.lighterLoad(ex,vm.previousSet,equipment);
    if(equipment&&option===null&&!$("live-set").hidden&&VitaInsights.lighterLoad(ex,vm.previousSet)!==null){
      $("gear-note").textContent="No hay una carga menor en tu equipo.";
      $("gear-note").hidden=false;
    }
    if(option!==null&&!$("live-set").hidden){
      lighter.hidden=false;
      lighter.textContent="RIR 0 · Probar "+option.toLocaleString("es")+" kg"+(equipment?"":" (−5 %)");
      lighter.onclick=()=>{
        const input=$("live-kg");
        input.value=option;
        input.dispatchEvent(new Event("input",{bubbles:true}));
        input.focus();
      };
    }
    const weight=vm.previousSet?.loadKg;
    if(Number.isFinite(weight)&&weight>0&&!$("live-set").hidden){
      repeat.hidden=false;
      repeat.textContent="Repetir "+weight+" kg";
      repeat.onclick=()=>{
        const input=$("live-kg");
        input.value=weight;
        input.dispatchEvent(new Event("input",{bubbles:true}));
      };
    }
    if(Number.isFinite(previous?.loadKg)&&previous.loadKg>0&&previous.loadKg!==weight&&!$("live-set").hidden){
      reuse.hidden=false;
      reuse.textContent="Usar "+previous.loadKg+" kg";
      reuse.onclick=()=>{
        const input=$("live-kg");
        input.value=previous.loadKg;
        input.dispatchEvent(new Event("input",{bubbles:true}));
      };
    }
    const label=previous&&[[previous.reps,VitaInsights.timed(ex.reps)?"s":"reps"],[previous.loadKg,"kg"],[previous.rir,"RIR"]].filter(([n])=>Number.isFinite(n)).map(([n,u])=>n+" "+u).join(" · ");
    box.textContent="Lumi · "+(label?"Último registro de esta serie · "+label+
      (previous.rir===0?" · Sin reserva. Prioriza la técnica antes de subir la carga.":""):
      VitaInsights.timed(ex.reps)?"Usa el tiempo indicado como referencia. Detente si pierdes la postura.":"Elige una carga que puedas controlar. RIR indica cuántas repeticiones te quedaban.");
  }
  function renderWorkoutPlayer(vm) {
    const gym=vm.routine?.format==="sets", free=gym&&vm.current?.type==="work"&&vm.status!=="done";
    $("timer-total-remaining").parentElement.hidden=gym;
    $("rest-tools").hidden=!(gym&&vm.current?.type==="rest"&&vm.status==="running");
    $("timer-next-exercise").hidden=!$("rest-tools").hidden;
    if(!$("rest-tools").hidden){
      const series=$("rest-series");
      if(series.max!==vm.current.setCount)series.max=vm.current.setCount;
      if(series.value!==vm.current.setNumber)series.value=vm.current.setNumber;
      const upcoming=vm.nextWork;
      const nextLabel=upcoming?"Sigue · "+upcoming.title+" · Serie "+upcoming.setNumber+"/"+upcoming.setCount:"";
      if($("rest-next").textContent!==nextLabel)$("rest-next").textContent=nextLabel;
      const last=vm.lastSet;
      const summary=last?[last.reps!=null?last.reps+(VitaInsights.timed(vm.routine.exercises[vm.current.exerciseIndex]?.reps||"")?" s":" reps"):"",last.loadKg!=null?last.loadKg+" kg":""].filter(Boolean).join(" · "):"";
      const label=summary?"Serie "+vm.current.setNumber+" · "+summary:"";
      if($("rest-last").textContent!==label)$("rest-last").textContent=label;
      $("rest-last").hidden=!label;
      const end=$("rest-end");
      const stamp=String(vm.restEndsAt);
      if(end.dataset.stamp!==stamp){
        end.dataset.stamp=stamp;
        end.textContent=vm.ready?"Sigue a tu ritmo":vm.restEndsAt?"Fin a las "+new Date(vm.restEndsAt).toLocaleTimeString("es",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"Ajustar desde ahora";
      }
      $("rest-left").style.setProperty("--remaining",100*vm.remainingSec/vm.stepTotalSec+"%");
      const left=vm.ready?"Listo":formatMMSS(vm.remainingSec);
      if($("rest-left").textContent!==left)$("rest-left").textContent=left;
    }
    const recovery=$("ce-recovery");
    const ex=vm.routine?.exercises[vm.current?.exerciseIndex];
    const advice=$("rest-tools").hidden?null:VitaInsights.setAdvice(ex,vm.lastSet,vm.previousSet,
      vm.current.seconds,vm.nextWork?.exerciseIndex===vm.current.exerciseIndex);
    recovery.hidden=!advice;
    const smart=$("rest-smart");
    smart.hidden=!advice||!vm.isSessionLeader;
    if(advice){
      const text="RIR "+vm.restRir+" · "+advice.tip;
      if(recovery.textContent!==text)recovery.textContent=text;
      const caption="Desde ahora · "+advice.duration+" s sugeridos";
      if(smart.textContent!==caption)smart.textContent=caption;
    }
    smart.onclick=smart.hidden?null:()=>workoutCtrl.setRest(advice.duration);
    const editor=$("live-set");
    editor.hidden=!(free&&vm.isSessionLeader&&vm.status==="running");
    const key=[VitaStore.localScope(),vm.sessionId,vm.stepIndex].join("/");
    const edit=$("rest-edit"),fix=$("fix-set");
    edit.hidden=$("rest-tools").hidden||!vm.isSessionLeader;
    const closeFix=()=>{
      fix.hidden=true;
      edit.setAttribute("aria-expanded","false");
      $("fix-save").onclick=null;
    };
    if(edit.hidden||fix.dataset.key!==key)closeFix();
    if(!edit.hidden){
      edit.textContent=vm.lastSet?"Corregir":"Registrar serie";
      edit.onclick=()=>{
        if(!fix.hidden)return closeFix();
        const scope=VitaStore.localScope();
        fix.dataset.key=key;
        $("fix-unit").textContent=VitaInsights.timed(ex?.reps)?"Segundos":"Reps";
        const fields=Array.from(fix.querySelectorAll("input"));
        const last=vm.lastSet;
        [last?.reps,last?.loadKg,last?.rir].forEach((v,i)=>fields[i].value=v??"");
        fix.hidden=false;
        edit.setAttribute("aria-expanded","true");
        fields[0].focus();
        $("fix-cancel").onclick=()=>{closeFix();edit.focus()};
        $("fix-save").onclick=()=>{
          for(const field of fields)if(!field.reportValidity())return;
          const [reps,loadKg,rir]=fields.map(f=>f.value===""?null:f.valueAsNumber);
          if(scope===VitaStore.localScope()&&workoutCtrl.correctSet(vm.sessionId,vm.stepIndex,{reps,loadKg,rir})){
            closeFix();edit.focus();
          }
        };
      };
    }
    if(editor.dataset.key!==key){
      editor.dataset.key=key;
      for(const input of editor.querySelectorAll("input"))input.value="";
      $("live-unit").textContent=VitaInsights.timed(ex?.reps)?"Segundos":"Reps";
      $("live-reference").textContent="";
    }
    renderEquipment(vm,ex);
    guideSession(vm,ex);
    $("guide-open").hidden=vm.status==="done"||vm.current?.type!=="work"||!Expedition.guide(ex);
    $("guide-open").onclick=()=>Expedition.showGuide(ex);
    $("timer-total-remaining").textContent = formatMMSS(Math.ceil(vm.totalRemainingSec));
    renderSyncHints();
    const live=$("live-session");
    live.hidden=!vm.routine || !["paused","running"].includes(vm.status);
    const training=$("quick-training");
    if(live.hidden && training.dataset.active==="true"){
      training.dataset.active="false";
      training.firstElementChild.textContent="Entrenar";
      training.lastElementChild.textContent="→";
      training.removeAttribute("aria-label");
    }else if(!live.hidden){
      if(training.dataset.active!=="true")training.dataset.active="true";
      const phase=vm.status==="paused"?"Pausa":vm.current?.type==="rest"?"Descanso":"En curso";
      if(live.firstElementChild.textContent!==phase)live.firstElementChild.textContent=phase;
      const clock=free?"Libre":vm.ready?"Listo":formatMMSS(vm.remainingSec);
      if(live.lastElementChild.textContent!==clock)live.lastElementChild.textContent=clock;
      live.dataset.phase=vm.current?.type==="rest"?"rest":"work";
      live.title="Volver a "+vm.routine.name;
      const resume="Volver · "+phase;
      if(training.firstElementChild.textContent!==resume)training.firstElementChild.textContent=resume;
      if(training.lastElementChild.textContent!==clock)training.lastElementChild.textContent=clock;
      const description=live.title+". "+phase+". "+clock;
      if(training.getAttribute("aria-label")!==description){
        training.setAttribute("aria-label",description);
        live.setAttribute("aria-label",description);
      }
    }
    const stage = $("timer-stage");
    const report=$("finish-report");
    $("player-reward-badge").hidden=vm.status==="done";
    report.hidden=vm.status!=="done"||!vm.routine;
    if(report.hidden)report.replaceChildren();
    stage.classList.remove("is-rest", "is-done");

    if (!vm.routine) {
      $("player-routine-title").textContent = "Selecciona una rutina";
      $("player-reward-badge").textContent = "+0 pts";
      $("timer-clock").textContent = "00:00";
      $("movement").replaceChildren();
      $("timer-phase").textContent = "LISTO";
      $("timer-step-count").textContent = "Paso 0 / 0";
      $("workout-start-btn").disabled = true;
      $("workout-pause-btn").disabled = true;
      $("workout-skip-btn").disabled = true;
      $("workout-reset-btn").disabled = true;
      shownTimeline=null;
      $("player-steps-list").innerHTML = "";
      return;
    }

    $("player-routine-title").textContent = vm.routine.name;
    $("player-reward-badge").textContent = `+${vm.routine.pointsReward} pts`;

    const circumference = 2 * Math.PI * 70; // r=70 => 439.82
    const ratio = free?vm.current.setNumber/vm.current.setCount:vm.stepTotalSec > 0 ? vm.remainingSec / vm.stepTotalSec : 0;
    $("timer-ring-progress").style.strokeDasharray = circumference.toFixed(1);
    $("timer-ring-progress").style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(1);
    $("timer-clock").textContent = free?"Libre":formatMMSS(vm.remainingSec);

    if (vm.status === "done") {
      $("movement").replaceChildren();
      stage.classList.add("is-done");
      $("timer-phase").textContent = "¡COMPLETADO!";
      $("timer-step-count").textContent = `${vm.timeline.length} / ${vm.timeline.length}`;
      $("timer-current-exercise").textContent = "¡Rutina finalizada con éxito!";
      const logged=vm.sessionId&&state.routineSessions.find(s=>s.workoutSessionId===vm.sessionId);
      report.hidden=!logged;
      report.replaceChildren();
      if(logged){
        for(const best of Expedition.personalBests(logged,state.routineSessions)){
          const badge=document.createElement("strong");badge.textContent="Nueva carga máxima · "+best;report.append(badge);
        }
        const previous=state.routineSessions.find(s=>s!==logged&&s.routineId===logged.routineId&&s.completedAt<logged.completedAt);
        const items=[[logged.minutes,"min programados"],[logged.burnedKcal,"kcal estimadas"],[logged.points,"puntos"]];
        for(const [value,label] of items){
          const cell=document.createElement("span"),num=document.createElement("b");
          num.textContent=value;cell.append(num,label);report.append(cell);
        }
        $("timer-exercise-cue").textContent=previous?"Sesión anterior · "+previous.minutes+" min programados":"Primera sesión registrada de esta rutina.";
      }else $("timer-exercise-cue").textContent="Cronómetro finalizado. Comprueba el registro en el equipo que inició la rutina.";
      $("timer-next-exercise").textContent = "";
    } else if (vm.current) {
      if (vm.current.type === "rest") stage.classList.add("is-rest");
      $("timer-phase").textContent = free?"A TU RITMO":vm.ready?"LISTO":vm.current.type === "rest" ? "DESCANSO" : "EJERCICIO";
      $("timer-step-count").textContent = gym ? `Serie ${vm.current.setNumber} / ${vm.current.setCount}` : `Paso ${vm.stepIndex + 1} / ${vm.timeline.length}`;
      const art=$("movement");
      const movement=vm.current.type==="rest"?"Descanso":vm.current.title;
      if(!art.firstChild||art.dataset.title!==movement){
        art.dataset.title=movement;
        art.innerHTML=Expedition.exercise(movement);
      }
      $("timer-current-exercise").textContent = vm.current.title;
      $("timer-exercise-cue").textContent = gym&&!free ? (vm.ready?"Cuando estés listo, inicia la siguiente serie.":"Recupera el aliento. Ajusta el descanso si lo necesitas.") : free ? vm.current.cue.replace(/^Serie [0-9]+\/[0-9]+ · /,"") : vm.current.cue;
      $("timer-next-exercise").textContent = vm.nextWork ? `Siguiente: ${vm.nextWork.title}${gym?"":" ("+vm.nextWork.seconds+"s)"}` : "Último bloque de la rutina";
    }

    stage.closest(".workout-player-card")?.classList.toggle("free-lifting",gym&&vm.status==="running");
    $("workout-start-btn").disabled = vm.status === "running";
    $("workout-start-btn").textContent = vm.status === "paused" ? "▶ Reanudar" : vm.status === "done" ? "↻ Repetir" : "▶ Iniciar";
    $("workout-pause-btn").disabled = vm.status !== "running";
    $("workout-skip-btn").disabled = (gym&&vm.status!=="running") || vm.status === "done" || vm.timeline.length === 0;
    $("workout-skip-btn").textContent = vm.routine.format === "sets" ? (vm.current?.type === "work" ? "Serie terminada" : "Empezar serie") : vm.routine.format === "circuit" ? "Siguiente estación" : "⏭ Siguiente";
    $("workout-reset-btn").disabled = vm.status === "idle";

    const ol = $("player-steps-list");
    const active=vm.status==="done"?-1:(vm.current?.exerciseIndex??-1);
    if(shownTimeline!==vm.timeline){
      shownTimeline=vm.timeline;
      shownIndex=-1;
      ol.replaceChildren(...vm.routine.exercises.map(ex=>{
        const li=document.createElement("li");
        li.textContent=vm.routine.format==="sets" ? `${Number(ex.sets)||Number(vm.routine.rounds)||3} × ${ex.reps||"reps"} · ${ex.name}` : vm.routine.format==="circuit" ? `${vm.routine.rounds} rondas · ${ex.reps||formatMMSS(ex.seconds)} · ${ex.name}` : `${ex.name} — ${ex.seconds}s`;
        return li;
      }));
    }
    if(active!==shownIndex){
      ol.children[shownIndex]?.classList.remove("active-step");
      ol.children[active]?.classList.add("active-step");
      shownIndex=active;
    }
  }

  function renderSyncHints() {
    const signedIn = Boolean(window.VitaCloud?.getUser());
    const connected = Boolean(window.VitaCloud?.isRealtimeConnected?.());
    if(document.documentElement.dataset.localPilot || window.VitaCloud?.isReadOnly?.()){
      $("workout-realtime-hint").textContent="Esta sesión se guarda en este dispositivo.";
      $("water-realtime-hint").textContent="Avisos locales. Pueden detenerse si el sistema suspende la app.";
      return;
    }
    const workoutHint = $("workout-realtime-hint");
    const waterHint = $("water-realtime-hint");
    const issue=signedIn&&!navigator.onLine?"Sin conexión. El cronómetro sigue en este dispositivo.":
      signedIn&&!connected?"Sin actualización en vivo.":"";
    if(workoutHint){
      workoutHint.hidden=!issue;
      if(workoutHint.textContent!==issue)workoutHint.textContent=issue;
    }
    if(waterHint)waterHint.textContent="Mantén VitaQuest abierta para recibir los avisos de agua.";
  }

  // ---------------- RENDER FUNCTIONS ----------------
  function renderHeaderAndNav() {
    const now = new Date();
    $("current-date-label").textContent = now.toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "short"
    });
    const streakDays = state.streakDays || 1;
    $("streak-count").textContent = streakDays;
    $("streak-unit").textContent = streakDays === 1 ? "día" : "días";
    $("topbar-points").textContent = state.pointsBank;
    $("sidebar-points").textContent = `${state.pointsBank} pts`;
    $("nav-points-badge").textContent = `${state.pointsBank} pts`;
    $("dash-available-pts").textContent = state.pointsBank;
  }

  let weekMetric="waterMl",weekDate="",weekOwner;
  function renderWeeklyProgress() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const savedDays = new Map((state.dailyHistory || []).map((day) => [day.date, day]));
    const days = [];

    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = new Date(today);
      date.setDate(today.getDate() - offset);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      const saved = savedDays.get(key);
      days.push(key === todayKey ? {
        waterMl: Number(state.water.currentMl) || 0,
        waterGoalMl: Number(state.water.goalMl) || 2000,
        habitsDone: state.habits.filter((habit) => habit.done).length,
        habitsTotal: state.habits.length,
        workouts: Number(state.workoutsCompletedToday) || 0
      } : saved ? {...saved} : {});
      days[days.length - 1].date = date;
      days[days.length - 1].recorded = key===todayKey || Number.isFinite(saved?.waterMl);
    }

    const activeDays=days.filter(d=>d.waterMl>0 || d.habitsDone>0 || d.workouts>0);
    const memory=$("lumi-memory");
    memory.querySelector("strong").textContent="✦ Memorias de "+(state.companion.name||"Lumi");
    const milestones=activeDays.map(d=>{
      const marks=[];
      if(d.workouts)marks.push(d.workouts===1?"una sesión":d.workouts+" sesiones");
      if(d.habitsDone)marks.push(d.habitsDone===1?"un hábito":d.habitsDone+" hábitos");
      if(d.waterMl)marks.push(d.waterMl+" ml de agua");
      return d.date.toLocaleDateString("es",{weekday:"short",day:"numeric"})+" · "+marks.join(", ");
    });
    memory.querySelector("p").textContent=milestones.length
      ? "Últimos siete días · "+milestones.length+(milestones.length===1?" día con registros":" días con registros")
      : "Aquí recordaré tus hábitos, sesiones y registros de agua de los últimos siete días.";
    let list=memory.querySelector("ul");
    if(!list){list=document.createElement("ul");memory.append(list)}
    list.replaceChildren(...milestones.reverse().map(text=>{
      const li=document.createElement("li");li.textContent=text;return li;
    }));
    const goalDays = days.filter((day) => day.recorded && day.waterMl >= (Number(day.waterGoalMl)||2000)).length;
    const habitsDone = days.reduce((total, day) => total + (Number(day.habitsDone) || 0), 0);
    const workouts = days.reduce((total, day) => total + (Number(day.workouts) || 0), 0);
    const waterLiters = days.reduce((total, day) => total + (Number(day.waterMl) || 0), 0) / 1000;

    $("week-goal-days").textContent = `Meta de agua: ${goalDays} de 7`;
    $("week-habits-total").textContent = habitsDone;
    $("week-workouts-total").textContent = workouts;
    $("week-water-total").textContent = `${waterLiters.toLocaleString("es-CO", { maximumFractionDigits: 3 })} L`;

    const chart = $("weekly-water-chart");
    const owner=VitaStore.localScope();
    if(owner!==weekOwner){weekOwner=owner;weekMetric="waterMl";weekDate=""}
    const labels={waterMl:"Agua",habitsDone:"Hábitos",workouts:"Rutinas"};
    for(const button of document.querySelectorAll("[data-week-metric]")){
      const metric=button.dataset.weekMetric;
      button.setAttribute("aria-pressed",String(metric===weekMetric));
      button.onclick=()=>{weekMetric=metric;renderWeeklyProgress()};
    }
    chart.setAttribute("aria-label",labels[weekMetric]+" · últimos siete días");
    const previous=days.map(day=>{
      const date=new Date(day.date);
      date.setDate(date.getDate()-7);
      return savedDays.get(localDateKey(date));
    });
    const has=row=>Number.isFinite(row?.[weekMetric])&&row[weekMetric]>=0;
    const scale=Math.max(1,...[...days,...previous].filter(has).map(row=>row[weekMetric]));
    const compare=previous.some(has);
    const water=weekMetric==="waterMl";
    $("week-key").textContent="Toca un día · — Sin registro"+(compare?" · ━ Semana anterior":"")+(weekMetric==="workouts"?"":" · ● Rutina");
    chart.replaceChildren();
    $("week-detail").textContent="";
    days.forEach((day,index) => {
      const goal = Math.max(500, Number(day.waterGoalMl) || 2000);
      const percent = has(day)?day[weekMetric]*100/scale:0;
      const prior=previous[index];
      const unit=water?" ml":weekMetric==="workouts"?" rutinas":" hábitos";
      const describe=row=>row[weekMetric]+(row[weekMetric]===1&&!water?unit.slice(0,-1):unit);
      const name = new Intl.DateTimeFormat("es-CO", { weekday: "short" }).format(day.date).replace(/\.$/, "");
      const column = document.createElement("div");
      column.className = "weekly-day";
      column.setAttribute("role", "listitem");
      const dayButton=document.createElement("button");
      dayButton.type="button";
      const detail=day.date.toLocaleDateString("es-EC",{weekday:"long",day:"numeric",month:"short"})+" · "+
        (has(day)?water?day.waterMl+" de "+goal+" ml":describe(day):"Sin registro de "+labels[weekMetric].toLowerCase())+
        (has(prior)?" · Semana anterior: "+describe(prior):"")+
        (weekMetric!=="workouts"&&day.workouts>0?" · "+day.workouts+(day.workouts===1?" rutina":" rutinas"):"");
      const key=localDateKey(day.date);
      dayButton.setAttribute("aria-label",detail);
      dayButton.setAttribute("aria-pressed",String(weekDate===key));
      if(weekDate===key)$("week-detail").textContent=detail;
      dayButton.onclick=()=>{
        weekDate=key;
        $("week-detail").textContent=detail;
        chart.querySelectorAll("button").forEach(el=>el.setAttribute("aria-pressed",String(el===dayButton)));
      };

      const track = document.createElement("div");
      track.className = "weekly-bar-track";
      track.setAttribute("aria-hidden", "true");
      const fill = document.createElement("div");
      fill.className = "weekly-bar-fill";
      fill.style.height = percent === 0 ? "0%" : `${Math.max(5, percent)}%`;
      track.appendChild(fill);
      if(has(prior)){
        const tick=document.createElement("i");
        tick.className="week-prior";
        tick.style.bottom="clamp(0px,"+(prior[weekMetric]*100/scale)+"%,calc(100% - 3px))";
        track.append(tick);
      }

      const value = document.createElement("span");
      value.className = "weekly-water-value";
      value.textContent = `${(Number(day.waterMl) / 1000).toLocaleString("es-CO", { maximumFractionDigits: 3 })} L`;
      const label = document.createElement("span");
      label.className = "weekly-day-label";
      if(!water)value.textContent=String(day[weekMetric]);
      if(!has(day))value.textContent="—";
      label.textContent = name;
      const marker = document.createElement("span");
      marker.className = "week-workout-mark";
      marker.setAttribute("aria-hidden","true");
      marker.textContent = Number(day.workouts) > 0 ? "●" : "·";
      marker.hidden=weekMetric==="workouts";
      if (day.date.getTime() === today.getTime()) column.classList.add("week-current-day");
      dayButton.append(track,value,label,marker);
      column.append(dayButton);
      chart.appendChild(column);
    });
  }

  function renderPetGuidance() {
    const store = window.VitaStore;
    const host = $("pet-guidance-title");
    if (!host || !store?.buildDailyMissions) return;
    const weekly = store.getWeeklyRank(state);
    const missions = store.buildDailyMissions(state).filter(m => m.kind === "daily");
    const claimed = state.companion?.missions?.claimed || {};
    const mission = missions.find(m => !claimed[m.kind + ":" + m.id]) || missions[0];
    const action = $("pet-guidance-action");
    const progressText = $("pet-guidance-progress");
    const copy = $("pet-guidance-copy");
    const bar = $("pet-guidance-bar");
    if (!mission) {
      host.textContent = "Tu aventura de hoy";
      progressText.textContent = "Vuelve mañana para una nueva misión.";
      copy.textContent = "Cada pequeño hábito ayuda a tu compañero a crecer.";
      action.textContent = "Ver mascota";
      action.dataset.goTab = "companion";
      bar.style.width = "0%";
      return;
    }
    const progress = Math.min(mission.target, store.getMissionProgress(state, mission, weekly.summary));
    const done = progress >= mission.target;
    const isClaimed = Boolean(claimed[mission.kind + ":" + mission.id]);
    const pct = Math.min(100, Math.round(progress / mission.target * 100));
    host.textContent = mission.title;
    progressText.textContent = isClaimed ? "Misión reclamada" : done ? "¡Lista para reclamar!" : progress + " de " + mission.target;
    copy.textContent = done && !isClaimed
      ? "¡Lo lograste! Reclama la recompensa para sumar experiencia a " + state.companion.name + "."
      : mission.desc + ". Recompensa: " + mission.rewardXp + " XP y " + mission.rewardPoints + " puntos.";
    bar.style.width = pct + "%";
    bar.parentElement.setAttribute("aria-valuenow", String(pct));
    action.removeAttribute("data-claim-mission");
    action.removeAttribute("data-go-tab");
    if (done && !isClaimed) {
      action.textContent = "Reclamar recompensa";
      action.dataset.claimMission = mission.id;
    } else if (mission.id === "water") {
      action.textContent = isClaimed ? "Ver misiones" : "Registrar agua";
      if (isClaimed) action.dataset.goTab = "companion";
      else action.dataset.addWater = "250";
    } else {
      action.textContent = isClaimed ? "Ver misiones" : (mission.id === "workout" ? "Elegir rutina" : "Ver hábitos");
      action.dataset.goTab = isClaimed ? "companion" : (mission.id === "workout" ? "workouts" : "habits");
    }
  }

  function renderDailyFocus() {
    renderPetGuidance();
    const goal = Math.max(1, Number(state.water.goalMl) || 2000);
    const water = Math.max(0, Number(state.water.currentMl) || 0);
    const habitsDone = state.habits.filter((habit) => habit.done).length;
    const habitsTotal = state.habits.length;
    const button = $("dash-focus-action");
    document.querySelector(".daily-focus-copy .eyebrow").textContent = state.personalProfile?.name ? "Hoy con " + state.personalProfile.name : "Hoy";
    $("dash-focus-progress").textContent = `Agua: ${Math.min(100, Math.round(water / goal * 100))}% · Hábitos: ${habitsDone}/${habitsTotal}`;
    button.removeAttribute("data-go-tab");
    button.removeAttribute("data-add-water");

    delete button.dataset.claimMission;
    const session = state.sharedWorkout;
    const store = window.VitaStore;
    store.ensureMissionState(state);
    const weekly = store.getWeeklyRank(state);
    const reward = store.buildDailyMissions(state).find(m =>
      !state.companion.missions.claimed[m.kind + ":" + m.id] &&
      store.getMissionProgress(state, m, weekly.summary) >= m.target);
    if (session && ["running","paused"].includes(session.status)) {
      $("dash-focus-title").textContent = session.status === "paused" ? "Tu rutina está en pausa" : "Tu rutina está en marcha";
      $("dash-focus-subtitle").textContent = state.routines.find(r => r.id === session.routineId)?.name || "Rutina actual";
      button.textContent = "Volver al cronómetro";
      button.dataset.goTab = "workouts";
    } else if (reward) {
      $("dash-focus-title").textContent = reward.title + " completada";
      $("dash-focus-subtitle").textContent = "Tu mascota puede recibir " + reward.rewardXp + " XP.";
      button.textContent = "Reclamar recompensa";
      button.dataset.claimMission = reward.id;
    } else if (water < goal) {
      $("dash-focus-title").textContent = "Haz una pausa para tomar agua";
      $("dash-focus-subtitle").textContent = "Un vaso ahora te acerca a tu meta de hidratación.";
      button.textContent = "+250 ml";
      button.dataset.addWater = "250";
    } else if (habitsDone < habitsTotal) {
      $("dash-focus-title").textContent = "Continúa con uno de tus hábitos";
      $("dash-focus-subtitle").textContent = "La constancia se construye con pasos pequeños.";
      button.textContent = "Ver hábitos";
      button.dataset.goTab = "habits";
    } else if (state.workoutsCompletedToday > 0) {
      $("dash-focus-title").textContent = "Buen trabajo por hoy";
      $("dash-focus-subtitle").textContent = "Ya registraste agua, hábitos y movimiento. Puedes descansar o seguir a tu ritmo.";
      button.textContent = "Ver a Lumi";
      button.dataset.goTab = "companion";
    } else {
      $("dash-focus-title").textContent = "Agua y hábitos, al día";
      $("dash-focus-subtitle").textContent = "Si hoy te apetece, elige una rutina. El descanso también forma parte del progreso.";
      button.textContent = "Ver rutinas";
      button.dataset.goTab = "workouts";
    }
  }

  let waterDay=null;
  function renderWaterJournal(){
    const entries=$("water-entries");
    entries.replaceChildren();
    const week=$("week-water");
    week.replaceChildren();
    $("day-water").textContent="";
    if(!$("water-journal").open){waterDay=null;return;}
    const today=VitaStore.getTodayKey();
    const first=new Date(today+"T00:00:00Z");
    first.setUTCDate(first.getUTCDate()-6);
    const key=()=>first.toISOString().slice(0,10);
    if(!waterDay || waterDay<key() || waterDay>=today)waterDay=null;
    const chosen=waterDay||today;
    const dates=new Map((state.dailyHistory||[]).filter(d=>d.date>=key()).map(d=>[d.date,d]));
    dates.set(today,{waterMl:state.water.currentMl,waterEntries:state.water.history});
    const dateFormat=new Intl.DateTimeFormat("es",{day:"numeric",month:"short",weekday:"short",timeZone:"UTC"});
    for(let i=0;i<7;i++){
      const day=key(),data=dates.get(day),value=data?.waterMl;
      const label=(day===today?"Hoy":dateFormat.format(first))+" · "+(Number.isFinite(value)?value+" ml":"Sin datos");
      const button=document.createElement("button");
      button.type="button";
      button.textContent=day===today?"Hoy":String(first.getUTCDate());
      button.setAttribute("aria-label",label);
      button.setAttribute("aria-pressed",String(day===chosen));
      button.onclick=()=>{
        waterDay=day===today?null:day;
        renderWaterJournal();
        week.children[i].focus({preventScroll:true});
      };
      week.append(button);
      if(chosen===day)$("day-water").textContent=label;
      first.setUTCDate(first.getUTCDate()+1);
    }
    const selected=dates.get(chosen);
    const records=Array.isArray(selected?.waterEntries)?selected.waterEntries:[];
    if(!records.length && selected?.waterMl>0)$("day-water").textContent+=" · Sin desglose";

    const clock=new Intl.DateTimeFormat("es",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    for(const entry of [...records].reverse()){
      const row=document.createElement("li"),amount=document.createElement("strong");
      const date=new Date(entry.at);
      amount.textContent=entry.ml+" ml";
      row.append(entry.at!=null && Number.isFinite(+date)?clock.format(date):"Sin hora",amount);
      entries.append(row);
    }
  }

  function renderWater() {
    const goal = Math.max(500, state.water.goalMl || 2000);
    const curr = state.water.currentMl || 0;
    const pct = Math.min(100, Math.round((curr / goal) * 100));

    $("quick-total").textContent=curr+" / "+goal+" ml";
    $("quick-progress").max=goal;
    $("quick-progress").value=Math.min(curr,goal);
    $("dash-water-current").textContent = curr;
    $("dash-water-goal").textContent = goal;
    $("dash-water-bar").style.width = `${pct}%`;

    const history=state.water.history||[];
    const latest=history.at(-1);
    $("sip-undo").hidden=!latest;
    $("sip-undo").textContent=latest?"Deshacer · "+latest.ml+" ml":"";
    $("water-undo-btn").disabled=!latest;
    $("water-undo-btn").setAttribute("aria-label",latest?"Deshacer hoy el último registro de "+latest.ml+" ml":"Deshacer");
    $("water-recap").textContent=latest?
      (history.length===1?"1 registro":history.length+" registros")+" · Último de "+latest.ml+" ml":"Todavía no hay registros hoy";
    renderWaterJournal();
    $("water-pct-badge").textContent = `${pct}%`;
    $("water-bottle-fill").style.height = `${pct}%`;
    $("water-bottle-label").textContent = `${curr} ml`;

    $("water-reminder-enabled").checked = Boolean(state.water.reminderEnabled);
    $("water-goal-input").value = goal;
    $("water-interval-select").value = String(state.water.intervalMinutes || 45);
  }

  function renderHabits() {
    const total = state.habits.length;
    const doneCount = state.habits.filter((h) => h.done).length;

    $("check-count").textContent=total&&doneCount===total?"✓ "+total+" de "+total:doneCount+" / "+total;
    const checks=$("quick-checks");
    const focused=document.activeElement;
    const rows=state.habits.map(h=>{
      const label=document.createElement("label");
      const input=document.createElement("input");
      input.type="checkbox";
      input.checked=h.done;
      input.onchange=()=>toggleHabit(h.id);
      label.append(input,h.title);
      return {label,input};
    });
    const activeIndex=Array.from(checks.querySelectorAll("input")).indexOf(focused);
    checks.replaceChildren(...rows.map(row=>row.label));
    if(!rows.length)checks.textContent="Crea tu primer hábito para marcarlo aquí.";
    if(activeIndex>=0)rows[activeIndex]?.input.focus({preventScroll:true});
    $("dash-habits-done").textContent = doneCount;
    $("dash-habits-total").textContent = total;
    $("habits-score-badge").textContent = `${doneCount} / ${total}`;

    // Dashboard mini list
    const mini = $("dash-habits-list");
    mini.innerHTML = "";
    state.habits.slice(0, 4).forEach((h) => {
      const li = document.createElement("li");
      if (h.done) li.classList.add("done");
      li.textContent = `${h.done ? "✅" : "⬜"} ${h.title}`;
      mini.appendChild(li);
    });

    // Full habit list
    const list = $("habits-list");
    list.innerHTML = "";
    if (state.habits.length === 0) {
      list.innerHTML = '<li class="muted">No hay hábitos configurados. Añade uno arriba.</li>';
      return;
    }

    const visible=state.habits.filter(h=>!$("only-pending").checked || !h.done);
    if(!visible.length)list.textContent="Todos los hábitos de hoy están completos.";
    visible.forEach((h,index) => {
      const li = document.createElement("li");
      li.className = `habit-item${h.done ? " completed" : ""}`;

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = h.done;
      cb.addEventListener("change", () => {
        toggleHabit(h.id);
        const next=list.querySelectorAll('input[type="checkbox"]');
        (next[index]||next[index-1]||$("only-pending")).focus({preventScroll:true});
      });

      const span = document.createElement("span");
      span.className = "habit-title";
      span.textContent = h.title;

      const pts = document.createElement("span");
      pts.className = "habit-pts";
      pts.textContent = `+${h.points} pts`;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "icon-btn-sm";
      del.title = "Eliminar hábito";
      del.textContent = "🗑";
      del.addEventListener("click", () => deleteHabit(h.id));

      del.setAttribute("aria-label","Eliminar hábito "+h.title);
      const label=document.createElement("label");
      label.append(cb,span);
      li.append(label,pts,del);
      list.appendChild(li);
    });
  }

  function renderCalories() {
    const totals = getCalorieTotals();
    const goal = Math.max(1000, state.calories.goalKcal || 2000);
    const burned = state.calories.burnedToday || 0;
    const netBudget = goal + burned;
    const remaining = netBudget - totals.kcal;
    mealInsights(totals);
    const pct = Math.min(100, Math.round((totals.kcal / netBudget) * 100));

    // Dashboard card
    $("dash-cal-current").textContent = totals.kcal;
    $("dash-cal-goal").textContent = goal;
    $("dash-cal-bar").style.width = `${pct}%`;
    $("dash-prot").textContent = `${Math.round(totals.prot)}g`;
    $("dash-carbs").textContent = `${Math.round(totals.carbs)}g`;
    $("dash-fat").textContent = `${Math.round(totals.fat)}g`;
    $("dash-burned").textContent = burned;

    // Ring gauge (r=50 -> circ=314.16)
    const circ = 2 * Math.PI * 50;
    const ring = $("cal-ring-circle");
    ring.style.strokeDasharray = circ.toFixed(1);
    ring.style.strokeDashoffset = (circ * (1 - pct / 100)).toFixed(1);
    ring.style.stroke = remaining < 0 ? "var(--rose)" : "var(--primary)";

    $("cal-remaining").textContent = Math.abs(remaining);
    $("cal-remaining-label").textContent = remaining >= 0 ? "kcal restantes" : "kcal excedidas";
    $("cal-goal-display").textContent = `${goal} kcal`;
    $("cal-consumed-display").textContent = `${totals.kcal} kcal`;
    $("cal-burned-display").textContent = `${burned} kcal`;

    // Macro targets approx 25% P (4 kcal/g), 45% C (4 kcal/g), 30% F (9 kcal/g)
    const {prot:protTarget,carbs:carbsTarget,fat:fatTarget}=VitaInsights.dailyTargets(state.calories);

    $("macro-prot-val").textContent = `${Math.round(totals.prot)}g / ${protTarget}g`;
    $("macro-carbs-val").textContent = `${Math.round(totals.carbs)}g / ${carbsTarget}g`;
    $("macro-fat-val").textContent = `${Math.round(totals.fat)}g / ${fatTarget}g`;

    for(const [key,target] of Object.entries({prot:protTarget,carbs:carbsTarget,fat:fatTarget})){
      const percent=target>0?Math.max(0,100*totals[key]/target):0;
      const fill=Math.min(100,percent)+"%";
      $("macro-"+key+"-bar").style.width=fill;
      const dial=$("realm-"+key);
      dial.style.setProperty("--fill",fill);
      dial.textContent=Math.round(percent)+"%";
    }

    renderFoodCatalog();
    renderFoodLogs();
    renderPantry();
  }

  let photoRequest=null,reference=null;
  const memoryKey=()=>"vq.plates.v1."+VitaStore.localScope();
  function memories(){
    try{
      const rows=JSON.parse(localStorage.getItem(memoryKey()));
      return Array.isArray(rows)?rows.slice(0,24):[];
    }catch{return []}
  }
  function rememberable(){
    return reference?.key===memoryKey()&&photoPlateItems.length>0&&
      photoPlateItems.every(item=>VitaStore.DEFAULT_FOODS.includes(item.food));
  }
  function rememberPlate(){
    if(!$("remember-plate").checked||!rememberable())return;
    const ids=[...new Set(photoPlateItems.map(x=>x.food.id))].sort();
    const vector=reference.vector;
    const other=memories().filter(r=>JSON.stringify(r?.vector)!==JSON.stringify(vector));
    try{
      localStorage.setItem(memoryKey(),JSON.stringify([{ids,vector},...other].slice(0,24)));
      $("forget-plates").hidden=false;
    }catch{showToast("Plato registrado. No se pudo guardar la referencia local.")}
  }
  function recallPlate(){
    const box=$("recall-options");
    box.replaceChildren();
    if(reference?.key===memoryKey()){
      for(const id of VitaPhotos.closest(reference.vector,memories())){
        const food=VitaStore.DEFAULT_FOODS.find(f=>f.id===id);
        if(!food||!catalogAllowed(food))continue;
        const chip=document.createElement("button");
        chip.type="button";chip.className="chip-btn";chip.textContent=food.name;
        chip.onclick=()=>{
          if(reference?.key!==memoryKey())return;
          $("photo-food-search").value=food.name;
          renderPhotoFoodOptions();
          $("photo-food-search").focus();
        };
        box.append(chip);
        const portions=[];
        const base=VitaInsights.portionWeight(food.portion);
        for(const day of [...state.dailyHistory.slice(-14),state.calories]){
          for(const log of day.foodLogs||[]){
            const grams=(log.plateParts||[]).filter(p=>p.food.name===food.name).reduce((sum,p)=>sum+(p.grams??p.qty*base),0);
            if(base&&grams>=1&&grams<=Math.min(5000,20*base))portions.push(grams);
          }
        }
        if(portions.length){
          portions.sort((a,b)=>a-b);
          const g=portions[Math.floor(portions.length/2)];
          const add=document.createElement("button");
          add.className="chip-btn";add.type="button";
          add.textContent="+ "+food.name+" · "+g+" g según tu diario";
          add.onclick=()=>{
            if(reference?.key!==memoryKey()||window.vqAtlas?.allowed(food.name)===false)return;
            add.remove();addMeasured(food,g);
          };
          box.append(add);
        }
      }
    }
    $("photo-recall").hidden=!box.childElementCount;
    $("forget-plates").hidden=!memories().length;
  }
  function addMeasured(food,grams){
    photoPlateItems.push({food,grams,qty:grams/VitaInsights.portionWeight(food.portion)});
    renderPhotoPlateDraft();
    $("photo-plate-items").lastElementChild.querySelector("input").focus();
  }
  const scaleFoods=()=>VitaStore.DEFAULT_FOODS.filter(f=>/^1 taza /.test(f.portion)&&
    VitaInsights.portionWeight(f.portion)&&catalogAllowed(f));
  function updateScale(){
    const diameter=$("scale-diameter"),height=$("scale-height");
    const food=scaleFoods().find(f=>f.id===$("scale-food").value);
    $("scale-manual").hidden=!diameter.validity.valid||!diameter.value||!$("scale-food").options[1];
    $("scale-portion").hidden=!food;
    const grams=food&&height.validity.valid&&diameter.validity.valid?
      VitaPhotos.estimate(diameter.valueAsNumber,Number($("scale-area").value),height.valueAsNumber,VitaInsights.portionWeight(food.portion)):null;
    $("scale-result").textContent=grams?"Aprox. "+grams+" g · "+Math.round(grams*food.kcal/VitaInsights.portionWeight(food.portion))+" kcal":
      height.value&&$("scale-area").value?"Revisa las medidas.":"";
    $("scale-use").hidden=!grams;
    return grams?{food,grams}:null;
  }
  async function analyzePhoto(blob){
    const size=$("scale-diameter");
    if(!size.validity.valid){$("plate-scale").open=true;size.reportValidity();return}
    const diameter=size.valueAsNumber;
    const request=photoRequest=new AbortController();
    const button=$("photo-analyze"),status=$("photo-status"),box=$("photo-suggestions");
    button.disabled=true;
    status.textContent="Analizando en este dispositivo…";
    const timer=setTimeout(()=>request.abort(),45000);
    try{
      const foods=VitaStore.DEFAULT_FOODS.filter(f=>VitaInsights.portionWeight(f.portion)&&catalogAllowed(f));
      const results=await VitaPhotos.suggest(blob,foods,request.signal,diameter);
      request.signal.throwIfAborted();
      status.textContent=results.length?(Number.isFinite(diameter)?"Referencia enviada al modelo local · "+diameter+" cm. ":"")+"Estimación aproximada. Toca para añadir y corrige los gramos. Revisa también aceites y salsas.":"Sin coincidencias claras. Busca los ingredientes abajo.";
      for(const {food,low,high} of results){
        const chip=document.createElement("button");
        chip.type="button";chip.className="chip-btn";
        chip.textContent="+ "+food.name+" · "+low+"–"+high+" g";
        const row=document.createElement("div"),weight=document.createElement("input");
        const base=VitaInsights.portionWeight(food.portion);
        Object.assign(weight,{type:"range",min:low,max:high,value:Math.round((low+high)/2)});
        weight.setAttribute("aria-label","Gramos estimados de "+food.name);
        weight.oninput=()=>chip.textContent="+ "+food.name+" · "+weight.value+" g · ≈ "+Math.round(food.kcal*weight.valueAsNumber/base)+" kcal";
        weight.oninput();
        chip.onclick=()=>{
          if(window.vqAtlas?.allowed(food.name)===false)return;
          row.remove();addMeasured(food,weight.valueAsNumber);
        };
        row.append(chip,weight,low+"–"+high+" g");box.append(row);
      }
      button.hidden=!!results.length;
    }catch{
      if(photoRequest===request)status.textContent="No se pudo analizar. Puedes añadir los alimentos manualmente.";
    }finally{
      clearTimeout(timer);
      if(photoRequest===request){photoRequest=null;button.disabled=false}
    }
  }
  function renderPhotoFoodOptions() {
    const {matches,grams}=VitaInsights.catalogSearch($("photo-food-search").value);
    const list = $("photo-food-results");
    const foods = getAllFoods(state).filter(food => matches(food)&&catalogAllowed(food)&&
      (grams===null||grams>=1&&Number.isInteger(grams*10)&&grams<=Math.min(5000,20*VitaInsights.portionWeight(food.portion)))).slice(0,25);
    list.replaceChildren();
    foods.forEach(food => {
      const row = document.createElement("div"); row.className = "food-catalog-item";
      const info = document.createElement("div"); info.className = "food-catalog-info";
      const name = document.createElement("strong"); name.textContent = food.name;
      const detail = document.createElement("span"); detail.textContent = food.portion + " · " + food.kcal + " kcal";
      info.append(name, detail);
      const add = document.createElement("button"); add.type = "button"; add.className = "btn btn-secondary btn-sm photo-add-food"; add.textContent = "Añadir";
      if(grams!==null)detail.textContent=grams+" g · "+Math.round(food.kcal*grams/VitaInsights.portionWeight(food.portion))+" kcal";
      add.addEventListener("click", () => { if(grams!==null)return addMeasured(food,grams); photoPlateItems.push({food,qty:1}); renderPhotoPlateDraft(); });
      row.append(info, add); list.append(row);
    });
    if (!foods.length) { const empty=document.createElement("p"); empty.className="muted"; empty.textContent="No encontramos alimentos. Prueba otra búsqueda o usa el catálogo."; list.append(empty); }
  }

  function plateSummary(parts=photoPlateItems,prior=[]){
    const totals={kcal:0,prot:0,carbs:0,fat:0},needed=new Map();
    for(const item of parts){
      if("grams" in item){
        if(!Number.isFinite(item.grams)||item.grams<1||item.grams>5000||item.qty>20)return {error:"Revisa los gramos de "+item.food.name};
      }else if(!Number.isFinite(item.qty)||item.qty<.25||item.qty>20||!Number.isInteger(item.qty*4))
        return {error:"Usa entre 0,25 y 20 porciones en pasos de 0,25."};
      if(item.pantryId)needed.set(item.pantryId,(needed.get(item.pantryId)||0)+item.qty*100);
      for(const key of Object.keys(totals))totals[key]+=Number(item.food[key]||0)*item.qty;
    }
    const stockUsed=[],changes=[];
    const before=new Map(prior.map(x=>[x.lot,x.grams]));
    for(const id of new Set([...needed.keys(),...before.keys()])){
      const grams=needed.get(id)||0;
      if(grams)stockUsed.push({lot:id,grams});
      const delta=grams-(before.get(id)||0);
      if(!delta)continue;
      const lot=state.calories.pantryItems.find(x=>x.id===id);
      if(!lot || !Number.isFinite(lot.qtyG) || (lot.expiry&&lot.expiry<VitaStore.getTodayKey()))
        return {error:"Revisa el lote y su caducidad antes de registrar."};
      if(lot.qtyG<delta)return {error:lot.name+" · necesitas "+delta+" g y quedan "+Number(lot.qtyG.toFixed(3))+" g."};
      changes.push({lot,delta});
    }
    return {totals,stockUsed,changes};
  }
  function plateEntry(parts,meal,totals){
    const description=parts.map(i=>i.food.name+("grams" in i?" "+i.grams+" g":" ×"+i.qty)).join(", ");
    return {name:"Plato con foto: "+description,meal,portion:parts.length+" alimentos (porciones confirmadas)",...totals};
  }
  function snapshotParts(parts){
    return parts.map(({food,qty,grams,pantryId})=>{
      const {name,portion,kcal,prot,carbs,fat}=food;
      return {food:{name,portion,kcal,prot,carbs,fat},qty,...(grams!=null?{grams}:{}),...(pantryId?{pantryId}:{})};
    });
  }
  function editPlate(item){
    const dialog=$("edit-plate"),save=$("edit-plate-save"),message=$("edit-plate-total");
    const original=JSON.stringify(item),scope=VitaStore.localScope(),day=VitaStore.getTodayKey();
    const simple=!item.plateParts?.length;
    const grams=simple&&/^([0-9.]+)\s*g$/.test(item.portion)?VitaInsights.portionWeight(item.portion):null;
    const parts=snapshotParts(simple?[{food:item,qty:1,...(grams>=1?{grams}:{})}]:item.plateParts);
    $("edit-destination").value=item.meal;
    $("edit-plate-title").textContent=simple?"Editar cantidad":"Editar ingredientes";
    function review(){
      const current=state.calories.foodLogs.find(x=>x.id===item.id);
      if(scope!==VitaStore.localScope()||day!==VitaStore.getTodayKey()||JSON.stringify(current)!==original){
        message.textContent="El diario cambió. Vuelve a abrir el plato.";
        save.disabled=true;return;
      }
      const result=plateSummary(parts,simple?[]:item.stockUsed);
      if(simple&&parts.length&&!result.error&&item.stockUsed?.length){
        for(const used of item.stockUsed){
          const lot=state.calories.pantryItems.find(l=>l.id===used.lot);
          const grams=used.grams*parts[0].qty,delta=grams-used.grams;
          if(!lot||!Number.isFinite(lot.qtyG)||lot.qtyG<delta||(lot.expiry&&lot.expiry<day)){
            result.error="Revisa el lote y la cantidad disponible.";break;
          }
          result.changes.push({lot,delta});
          result.stockUsed.push({lot:used.lot,grams});
        }
      }
      const error=!parts.length?"Conserva al menos un ingrediente.":result.error;
      save.disabled=!!error;
      if(error){message.textContent=error;return}
      const {totals:t,changes}=result;
      message.textContent=[Math.round(t.kcal)+" kcal · P "+t.prot.toFixed(1)+" g · C "+t.carbs.toFixed(1)+" g · G "+t.fat.toFixed(1)+" g",
        ...changes.map(({lot,delta})=>lot.name+" · "+(delta>0?"descontar ":"devolver ")+Math.abs(delta)+" g")].join(" · ");
      return {...result,current};
    }
    const draw=()=>renderPlateRows($("edit-plate-rows"),parts,review,draw);
    $("edit-plate-cancel").onclick=()=>dialog.close();
    dialog.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      const plan=review();
      if(!plan)return;
      const {current,totals,changes,stockUsed}=plan;
      const next={...current,...plateEntry(parts,current.meal,totals),plateParts:parts};
      if(!current.name.startsWith("Plato con foto:")){next.name=current.name;next.portion=current.portion}
      next.meal=$("edit-destination").value||current.meal;
      if(simple){
        delete next.plateParts;next.name=current.name;
        next.portion=parts[0].grams!=null?parts[0].grams+" g":(parts[0].qty===1?"":parts[0].qty+" × ")+current.portion;
      }
      next.kcal=Math.round(next.kcal);
      for(const k of ["prot","carbs","fat"])next[k]=Number(next[k].toFixed(1));
      if(stockUsed.length)next.stockUsed=stockUsed;else delete next.stockUsed;
      const index=state.calories.foodLogs.indexOf(current);
      state.calories.foodLogs[index]=next;
      for(const {lot,delta} of changes)lot.qtyG-=delta;
      if(saveState(state)===false){
        state.calories.foodLogs[index]=current;
        for(const {lot,delta} of changes)lot.qtyG+=delta;
        message.textContent="No se pudo guardar. Vuelve a intentarlo.";return;
      }
      dialog.close();renderAll();
    };
    dialog.onclose=()=>{dialog.querySelector("form").onsubmit=null;$("edit-plate-rows").replaceChildren()};
    draw();dialog.showModal();
  }
  function updatePlateTotals(){
    const {error,totals:t,stockUsed}=plateSummary();
    $("remember-wrap").hidden=!rememberable()||!!error;
    if($("remember-wrap").hidden)$("remember-plate").checked=false;
    $("photo-plate-save").disabled=!photoPlateItems.length||!!error;
    const focus=$("plate-focus");
    focus.textContent=!error&&photoPlateItems.length?
      VitaInsights.plateFocus(VitaInsights.dailyTargets(state.calories),getCalorieTotals(),t):"";
    focus.hidden=!focus.textContent;
    const summary=$("photo-plate-totals");
    if(error){summary.textContent=error;return;}
    summary.textContent="Estimación · "+Math.round(t.kcal)+" kcal · Proteína "+t.prot.toFixed(1)+" g · Carbohidratos "+t.carbs.toFixed(1)+" g · Grasas "+t.fat.toFixed(1)+" g";
    if(stockUsed.length)summary.textContent+=" · Se descontarán "+stockUsed.reduce((n,x)=>n+x.grams,0)+" g de la despensa.";
  }
  function renderPhotoPlateDraft() {
    renderPlateRows($("photo-plate-items"),photoPlateItems,updatePlateTotals,renderPhotoPlateDraft);
  }
  function renderPlateRows(list,parts,update,redraw){
    list.replaceChildren();
    parts.forEach((item,index)=>{
      const row=document.createElement("div"); row.className="photo-plate-row";
      const label=document.createElement("span"),unit=document.createElement("small");
      label.textContent=item.food.name;
      unit.textContent=item.pantryId?"1 porción = 100 g":item.food.portion||"1 porción";
      label.append(unit);
      const qty=document.createElement("input");
      Object.assign(qty,{type:"number",min:"0.25",max:"20",step:"0.25",required:true,inputMode:"decimal",value:item.qty??""});
      const measured="grams" in item;
      const base=VitaInsights.portionWeight(item.food.portion);
      if(measured){
        unit.textContent="Gramos · "+item.food.portion;
        Object.assign(qty,{min:"1",max:String(Math.min(5000,20*base)),step:"0.1",value:item.grams??""});
      }
      qty.setAttribute("aria-label",(measured?"Gramos de ":"Porciones de ")+item.food.name);
      qty.addEventListener("input",()=>{
        item.qty=qty.validity.valid?qty.valueAsNumber:null;
        if(measured){item.grams=item.qty;if(item.qty!==null)item.qty/=base}
        qty.setAttribute("aria-invalid",String(item.qty===null));
        update();
      });
      const remove=document.createElement("button");remove.type="button";remove.className="btn btn-ghost btn-sm";remove.textContent="Quitar";
      remove.setAttribute("aria-label","Quitar "+item.food.name);
      remove.onclick=()=>{parts.splice(index,1);redraw()};
      row.append(label,qty,remove);list.append(row);
    });
    if(!parts.length)list.textContent="Todavía no has añadido alimentos.";
    update();
  }

  function clearFoodPhoto() {
    $("plate-scale").hidden=true;
    $("plate-scale").open=false;
    for(const id of ["scale-diameter","scale-height","scale-area","scale-food"])$(id).value="";
    updateScale();
    reference=null;
    $("remember-wrap").hidden=true;
    $("remember-plate").checked=false;
    recallPlate();
    photoRequest?.abort();photoRequest=null;
    $("photo-analyze").hidden=true;
    $("photo-analyze").disabled=false;
    $("photo-analyze").onclick=null;
    $("photo-status").textContent="";
    $("photo-suggestions").replaceChildren();
    if(foodPhotoUrl){URL.revokeObjectURL(foodPhotoUrl);foodPhotoUrl=null;}
    $("food-photo-input").value="";
    $("food-photo-preview").removeAttribute("src");
    $("food-photo-preview-wrap").classList.add("hidden");
  }

  let draftParts=[], composing=false;
  function catalogAllowed(food){
    if(window.vqAtlas?.allowed(food.name)===false)return false;
    const recipe=VitaStore.DEFAULT_FOODS.find(f=>f.ingredients&&f.name===food.name);
    return !recipe||Object.keys(recipe.ingredients).every(id=>window.vqAtlas?.allowed(VitaStore.DEFAULT_FOODS.find(f=>f.id===id).name)!==false);
  }
  const mealAllowed=parts=>parts.every(p=>catalogAllowed(p.food));
  function scaleMeal(parts,factor){
    return snapshotParts(parts).map(p=>{
      delete p.pantryId;
      if(factor===1)return p;
      p.qty*=factor;
      const base=VitaInsights.portionWeight(p.food.portion);
      const grams=base?Number((base*p.qty).toFixed(1)):0;
      if(grams>=1&&grams<=5000&&p.qty<=20){
        p.grams=grams;p.qty=grams/base;
      }else if(p.grams!=null||!Number.isInteger(p.qty*4)||p.qty>20){
        const unit=p.food.portion||"porción";
        for(const key of ["kcal","prot","carbs","fat"])p.food[key]*=p.qty;
        p.food.portion=Number(p.qty.toFixed(3))+" × "+unit;
        delete p.grams;p.qty=1;
      }
      return p;
    });
  }
  function dishPlan(){
    const weighed=$("dish-weighed").checked;
    const size=$(weighed?"cooked-weight":"dish-yield"),count=$(weighed?"served-weight":"dish-eaten");
    if(!size.validity.valid||!count.validity.valid||count.valueAsNumber>size.valueAsNumber)
      return {error:weighed?"Indica ambos pesos en gramos. Tu plato no puede superar el total.":"Indica de 1 a 30 porciones y cuánto vas a comer, sin superar el total."};
    const result=plateSummary(draftParts);
    if(result.error)return result;
    const parts=scaleMeal(draftParts,count.valueAsNumber/size.valueAsNumber);
    if(weighed){
      const cooked=size.valueAsNumber,served=count.valueAsNumber;
      const totals={},per100={};
      for(const [key,value] of Object.entries(result.totals)){
        totals[key]=value*served/cooked;
        per100[key+"100"]=value*100/cooked;
      }
      if(per100.kcal100>1000||[per100.prot100,per100.fat100,per100.carbs100].some(n=>n>100))
        return {error:"Revisa el peso cocinado de la receta completa."};
      return {parts,totals,per100,cooked,served};
    }
    return {...plateSummary(parts),parts};
  }
  function draftBars(totals){
    const box=$("dish-bars");box.replaceChildren();
    if(!totals)return;
    const targets=VitaInsights.dailyTargets(state.calories);
    const summary=document.createElement("strong");
    summary.textContent="Tu parte · % de la meta diaria";
    box.append(summary);
    for(const [k,title] of Object.entries({kcal:"Energía",prot:"Proteína",carbs:"Carbohidratos",fat:"Grasas"})){
      const line=document.createElement("label"),bar=document.createElement("progress");
      bar.max=targets[k];bar.value=totals[k];
      line.textContent=title+" · "+Number(totals[k].toFixed(k==="kcal"?0:1))+(k==="kcal"?" kcal":" g")+" · "+Math.round(100*totals[k]/bar.max)+" %";
      line.append(bar);box.append(line);
    }
  }
  function mealInsights(totals){
    const today=VitaStore.getTodayKey(),c=state.calories;
    const [week,prior]=VitaInsights.nutritionWeek(state.dailyHistory,c.foodLogs,today,c.goalKcal||2000);
    const report=$("diet-report");
    const delta=week.kcal-prior.kcal;
    report.textContent=week.daysLogged?[
      week.daysLogged+" de 7 días registrados · "+week.kcal+" kcal/día",
      "Promedio diario · "+week.prot+" g de proteína · "+week.carbs+" g de carbohidratos · "+week.fat+" g de grasa",
      week.onTarget+" días cerca de la meta base actual (±10 %).",
      prior.daysLogged?(delta>0?"+":"")+delta+" kcal/día frente a los 7 días anteriores ("+prior.daysLogged+" registrados).":"Aún sin semana anterior para comparar.",
      "Incluye hoy. Se omiten los días sin registros."
    ].join("\n"):"Registra una comida para ver tu promedio semanal.";
    if(week.daysLogged)report.textContent+="\n"+VitaInsights.weekAdvice(week,c,name=>window.vqAtlas?.allowed(name)!==false);
    const idea=$("pantry-idea");
    idea.hidden=true;
    const best=pantryChoice(totals);
    if(best){
      idea.hidden=false;
      idea.textContent="Con tu despensa · "+best.recipe.name+" · "+Math.round(best.portion.kcal)+" kcal ›";
      idea.onclick=()=>openPantryChoice(best.recipe.id);
    }
  }
  function pantryChoice(totals){
    const c=state.calories;
    const allowed=x=>window.vqAtlas?.allowed(x.name||"")!==false;
    const recipes=(c.recipes||[]).filter(r=>allowed(r)&&r.items.every(allowed));
    if(!recipes.length)return;
    const stock=(c.pantryItems||[]).filter(allowed);
    const ready=Expedition.readyRecipes(recipes,stock,VitaStore.getTodayKey());
    return VitaInsights.balancedRecipes(ready,VitaInsights.dailyTargets(c),totals).rows.find(r=>r.fits);
  }
  function openPantryChoice(id){
    const best=pantryChoice(getCalorieTotals());
    if(best?.recipe.id!==id){renderCalories();showToast("La disponibilidad cambió. Revisa tu despensa.");return}
    document.querySelector('[data-food-view="recipes"]').click();
    const picker=$("recipe-pick");
    picker.value=id;picker.dispatchEvent(new Event("change"));picker.scrollIntoView({block:"center"});
  }
  function draftStock(plan){
    if(!$("dish-stock").checked||plan.error||!draftParts.length)return {used:[]};
    const batch=plan.cooked>plan.served&&$("save-leftovers").checked;
    const items=(batch?draftParts:plan.parts).map(p=>({name:p.food.name,grams:p.grams??VitaInsights.portionWeight(p.food.portion)*p.qty}));
    if(items.some(x=>!Number.isFinite(x.grams)||x.grams<=0))return {error:"Para descontar, usa ingredientes con peso en gramos."};
    const stock=state.calories.pantryItems,date=VitaStore.getTodayKey();
    const {lots,missing}=VitaInsights.allocation([{date,recipeId:"draft",qty:1}],[{id:"draft",serves:1,items}],stock,date);
    if(missing.length)return {error:"Falta en la despensa · "+missing.join(", ")+". Revisa los nombres o desmarca el descuento."};
    const next=new Map(lots.map(l=>[l.id,l.qtyG]));
    const used=stock.filter(l=>next.get(l.id)<l.qtyG).map(l=>({lot:l.id,grams:l.qtyG-next.get(l.id)}));
    return {used,info:(batch?"Receta completa · ":"Solo tu porción · ")+items.map(x=>x.name+" "+Number(x.grams.toFixed(2))+" g").join(", ")+(batch?". Deshacer devuelve tu porción al lote cocinado.":"")};
  }
  function reviewDraft(){
    const plan=dishPlan();
    const {totals,error,cooked,served,per100}=plan;
    $("weight-inputs").hidden=!$("dish-weighed").checked;
    $("servings-inputs").hidden=$("dish-weighed").checked;
    $("leftover-label").hidden=!(cooked>served);
    if(!(cooked>served))$("save-leftovers").checked=false;
    draftBars(draftParts.length&&!error?totals:null);
    $("draft-whole").textContent=draftParts.length&&!error?"Receta completa · "+Math.round(plateSummary(draftParts).totals.kcal)+" kcal":"";
    if(cooked&&draftParts.length)$("draft-whole").textContent+=" · "+Math.round(per100.kcal100)+" kcal/100 g · Quedan "+(cooked-served)+" g";
    $("draft-parts").querySelectorAll("small").forEach((label,i)=>{
      const part=draftParts[i];
      const unit=part.grams!=null?"Gramos":part.food.portion;
      label.textContent=unit+(part.qty>0?" · "+Math.round(part.food.kcal*part.qty)+" kcal":"");
    });
    const invalid=error||(!mealAllowed(draftParts)?"Revisa los alimentos que prefieres evitar.":"");
    $("draft-total").textContent=invalid||(!draftParts.length?"Busca un ingrediente y toca Añadir.":
      Math.round(totals.kcal)+" kcal · "+totals.prot.toFixed(1)+" g de proteína");
    $("save-dish").disabled=$("log-dish").disabled=!draftParts.length||!!invalid;
    const stock=draftStock(plan);
    $("stock-check").textContent=stock.error||stock.info||"";
    if(stock.error)$("log-dish").disabled=true;
    $("log-dish").textContent="Registrar en "+$("food-meal-select").value.toLowerCase();
  }
  function drawDraft(){
    $("meal-draft").hidden=!composing;
    $("compose-meal").setAttribute("aria-pressed",String(composing));
    $("compose-meal").textContent=composing?"Salir del plato":draftParts.length?"Continuar plato":"＋ Armar plato";
    renderPlateRows($("draft-parts"),draftParts,reviewDraft,drawDraft);
  }
  function dishEntry(){
    const {totals,error}=dishPlan();
    if(error||!draftParts.length||!mealAllowed(draftParts)){reviewDraft();return}
    const name=$("draft-title").value.trim()||draftParts.map(p=>p.food.name).join(" + ").slice(0,60);
    return {name,meal:$("food-meal-select").value,portion:"1 plato",...totals};
  }
  function resetDish(){
    composing=false;draftParts=[];
    $("dish-stock").checked=$("dish-weighed").checked=$("save-leftovers").checked=false;
    $("cooked-weight").value=$("served-weight").value="";
    $("dish-yield").value=$("dish-eaten").value="1";
    $("draft-title").value="";
    drawDraft();
  }

  window.addEventListener("vitaquest:food-preferences",()=>{
    renderFoodCatalog();reviewDraft();mealInsights(getCalorieTotals());suggestFromPantry();
  });
  function renderFoodCatalog() {
    const count=state.calories.favoriteMeals?.length||0;
    $("my-meals").textContent="Mis platos"+(count?" · "+count:"");
    $("catalog-tip").textContent=composing?"Añade ingredientes y revisa el total debajo.":"Registrar suma al diario. Armar plato combina ingredientes. Valores aproximados.";
    $("food-catalog-list").scrollTop=0;
    const {grams,matches,similar}=VitaInsights.catalogSearch($("food-search-input").value);
    const list = $("food-catalog-list");
    const pool=getAllFoods(state).filter(catalogAllowed);
    let foods=pool.filter(matches);
    if(!$("food-search-input").value.trim()){
      const meal=$("food-meal-select").value;
      const top=VitaInsights.regularForMeal(state.dailyHistory,state.calories.foodLogs,VitaStore.getTodayKey(),meal,foods);
      const rank=f=>top.includes(f.name)?top.indexOf(f.name):4;
      if(top.length){
        foods.sort((a,b)=>rank(a)-rank(b));
        $("catalog-tip").textContent="Primero tus habituales de "+meal.toLowerCase()+".";
      }
    }
    if(!foods.length){
      foods=pool.filter(similar);
      if(foods.length)$("catalog-tip").textContent="Resultados parecidos. Verifica el alimento antes de añadirlo.";
    }
    if(grams!==null&&!foods.some(f=>VitaInsights.portionWeight(f.portion))&&foods.length){
      list.textContent="Sin peso en gramos. Busca solo el nombre para usar porciones.";
      return;
    }
    list.innerHTML = "";
    if (foods.length === 0) {
      list.innerHTML = '<p class="muted">No se encontraron alimentos. Usa "Alimento personalizado".</p>';
      return;
    }

    const available=grams===null?foods:foods.filter(f=>VitaInsights.portionWeight(f.portion));
    const more=document.createElement("button");
    more.type="button";more.className="btn btn-secondary";
    let cursor=0;
    function appendPage(){
      more.remove();
      const page=available.slice(cursor,cursor+12);
      cursor+=page.length;
      page.forEach(appendFood);
      if(cursor<available.length){
        more.textContent="Ver más alimentos · "+cursor+" de "+available.length;
        list.append(more);
      }
    }
    more.onclick=appendPage;
    appendPage();
    function appendFood(food){
      const base=VitaInsights.portionWeight(food.portion);
      let weight=grams!==null||food.portion==="100 g"?base:null;
      const row = document.createElement("div");
      row.className = "food-catalog-item";

      const info = document.createElement("div");
      info.className = "food-catalog-info";
      info.innerHTML = `<strong>${escapeHtml(food.name)}</strong><span>${escapeHtml(food.portion)} · ${food.kcal} kcal (P:${food.prot}g C:${food.carbs}g G:${food.fat}g)</span>`;

      if(food.ingredients){
        const label=document.createElement("small");
        label.textContent="Receta estimada · "+Object.entries(food.ingredients).map(([id,g])=>VitaStore.DEFAULT_FOODS.find(x=>x.id===id).name+" "+g+" g").join(", ");
        info.append(label);
      }
      if(food.fdc){
        const origin=document.createElement("small");
        origin.textContent="USDA · FDC "+food.fdc;
        info.append(origin);
      }
      const icon=document.createElement("i");
      icon.setAttribute("aria-hidden","true");icon.textContent=foodSymbol(food.name);
      info.querySelector("strong").prepend(icon);
      const actions = document.createElement("div");
      actions.className = "food-qty-actions";

      const qtyInput = document.createElement("input");
      qtyInput.type = "number";
      qtyInput.min = weight?"0.1":"0.25";
      qtyInput.max = weight?String(Math.min(5000,20*weight)):"20";
      qtyInput.step = weight?"0.1":"0.25";
      qtyInput.value = String(grams??weight??1);
      qtyInput.title = weight?"Gramos":"Cantidad de porciones";
      qtyInput.required=true;
      qtyInput.inputMode="decimal";
      qtyInput.setAttribute("aria-label",(weight?"Gramos de ":"Porciones de ")+food.name);

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn-primary btn-sm";
      addBtn.textContent = composing?"Añadir":"Registrar";
      addBtn.setAttribute("aria-label",addBtn.textContent+" "+food.name);
      let measure=0;
      const preview=()=>{
        const value=qtyInput.valueAsNumber;
        const label=info.querySelector("span");
        if(!qtyInput.validity.valid){
          label.textContent="Usa de "+qtyInput.min+" a "+qtyInput.max+(weight?" g":" porciones")+" en pasos de "+qtyInput.step;
          return;
        }
        const factor=measure?Number((value*measure).toFixed(1))/weight:value/(weight||1);
        const unit=weight?Number((value*(measure||1)).toFixed(1))+" g":(value===1?"":value+" × ")+food.portion;
        const macro=n=>Number((n*factor).toFixed(1));
        label.textContent=unit+" · "+Math.round(food.kcal*factor)+" kcal (P:"+macro(food.prot)+"g C:"+macro(food.carbs)+"g G:"+macro(food.fat)+"g)";
      };
      qtyInput.addEventListener("input",preview);
      preview();
      addBtn.addEventListener("click", () => {
        if(!qtyInput.reportValidity())return;
        const gramsUsed=Number((qtyInput.valueAsNumber*(measure||1)).toFixed(1));
        const mult=weight?gramsUsed/weight:qtyInput.valueAsNumber;
        if(composing){
          if(weight&&gramsUsed<1){showToast("Usa al menos 1 g.");return}
          draftParts.push({food,qty:mult,...(weight?{grams:gramsUsed}:{})});
          $("food-search-input").value="";
          drawDraft();renderFoodCatalog();
          $("meal-draft").scrollIntoView({block:"nearest"});
          return;
        }
        const meal = $("food-meal-select").value;
        logFoodEntry({
          name: weight||mult === 1 ? food.name : `${food.name} (x${mult})`,
          meal,
          portion: weight?gramsUsed+" g":food.portion,
          kcal: food.kcal * mult,
          prot: food.prot * mult,
          carbs: food.carbs * mult,
          fat: food.fat * mult
        });
      });

      const unit=document.createElement(base?"select":"span");
      if(base){
        unit.add(new Option("Porción","portion"));
        unit.add(new Option("Gramos","grams"));
        const measures={...food.measures};
        if(/^1 (taza|cucharada|rebanada|unidad) /i.test(food.portion))measures[food.portion.split(" ")[1]]=base;
        for(const [title,g] of Object.entries(measures))unit.add(new Option(title+" · "+g+" g",String(g)));
        unit.value=weight?"grams":"portion";
        unit.setAttribute("aria-label","Unidad de "+food.name);
        unit.onchange=()=>{
          measure=Number(unit.value)||0;
          weight=unit.value==="portion"?null:base;
          if(measure){
            Object.assign(qtyInput,{min:"0.25",step:"0.25",max:String(Math.min(20,20*base/measure)),value:"1",title:unit.selectedOptions[0].text});
            qtyInput.setAttribute("aria-label",qtyInput.title+" de "+food.name);
            preview();return;
          }
          const label=weight?"Gramos":"Porciones";
          Object.assign(qtyInput,{min:weight?"0.1":"0.25",max:weight?String(Math.min(5000,20*base)):"20",
            step:weight?"0.1":"0.25",value:String(weight||1),title:label});
          qtyInput.setAttribute("aria-label",label+" de "+food.name);
          preview();
        };
      }else unit.textContent="Porción";
      actions.append(qtyInput,unit,addBtn);
      row.append(info, actions);
      list.appendChild(row);
    }
  }

  function renderPantryCatalogResults() {
    const host=$("pantry-catalog-results");if(!host)return;
    const query=searchable($("pantry-catalog-search").value);host.replaceChildren();
    selectedPantryFood=null;
    $("pantry-selected-add").disabled=true;
    $("pantry-selected-label").textContent="Selecciona un alimento del catálogo para agregarlo.";
    if(!query)return;
    const matches=getAllFoods(state).filter(food=>searchable(food.name).includes(query)).slice(0,8);
    matches.forEach(food=>{const button=document.createElement("button");button.type="button";button.className="chip-btn";const weight=String(food.portion||"").match(/(\d+(?:[.,]\d+)?)\s*g\b/i);button.textContent=food.name+" · "+food.kcal+" kcal/"+food.portion;button.disabled=!weight;button.title=weight?"Añadir usando equivalencia del catálogo":"Agrega manualmente con el peso de la etiqueta";button.addEventListener("click",()=>{const grams=Number(weight[1].replace(",","."));const factor=100/grams;selectedPantryFood={name:food.name,kcal100:food.kcal*factor,prot100:food.prot*factor,carbs100:food.carbs*factor,fat100:food.fat*factor};$("pantry-selected-label").textContent=food.name+" · nutrientes estimados por 100 g según porción del catálogo";$("pantry-selected-add").disabled=false;});host.append(button);});
    if(!matches.length){const p=document.createElement("p");p.className="muted";p.textContent="Sin coincidencias; usa el formulario manual.";host.append(p);}
  }

  function addPantryProduct(product, quantityG) {
    const name=String(product.name||"").trim();
    if(!name)return showToast("Escribe el nombre del alimento.");
    const amount=Number(quantityG);
    if(!Number.isFinite(amount)||amount<1||amount>100000)return showToast("Usa de 1 a 100 000 gramos.");
    const items=state.calories.pantryItems;
    const match=items.find(item=>(item.expiry||"")===(product.expiry||"") &&
      ["kcal100","prot100","carbs100","fat100"].every(k=>item[k]===(Number(product[k])||0)) &&
      (product.barcode || item.barcode ? item.barcode===product.barcode : item.name.toLowerCase()===name.toLowerCase()));

    if(match && match.qtyG+amount>100000)return showToast("Este lote superaría los 100 kg. Revisa la cantidad.");
    if(match){
      match.qtyG+=amount;
      // Keep a bounded record to distinguish equal purchases on two devices.
      match.restocks=[...(match.restocks||[]).slice(-127),{id:crypto.randomUUID(),grams:amount}];
    }
    else items.unshift({id:"pantry-"+Date.now()+"-"+Math.random().toString(36).slice(2,6),name,expiry:product.expiry||"",qtyG:amount,kcal100:Number(product.kcal100)||0,prot100:Number(product.prot100)||0,carbs100:Number(product.carbs100)||0,fat100:Number(product.fat100)||0,barcode:product.barcode||null});
    if(persistAndRender())showToast(name+" añadido a la despensa.");
    return true;
  }

  function searchable(value){
    return String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  }
  function renderPantry() {
    const list=$("pantry-list");
    if(!list)return;
    const items=state.calories.pantryItems||[];
    const choices=$("buy-item"),selected=choices.value;
    $("purchase").hidden=!items.length;
    choices.replaceChildren(new Option("Elegir un lote",""));
    for(const item of items)choices.add(new Option(item.name+" · "+(item.expiry||"sin fecha")+" · "+item.kcal100+" kcal/100 g",item.id));
    if(items.some(x=>x.id===selected))choices.value=selected;
    else $("buy-again").reset();
    $("pantry-count").textContent=items.length + (items.length === 1 ? " producto" : " productos");
    const today=VitaStore.getTodayKey();
    const available=items.filter(x=>x.qtyG>0 && (!x.expiry || x.expiry>=today));
    const totals = ["kcal","prot","carbs","fat"].map(key => Math.round(available.reduce(
      (total,item) => total + (Number(item[key+"100"]) || 0) * Number(item.qtyG) / 100, 0)));
    $("pantry-summary").textContent = items.length
      ? "Disponible estimado · " + totals[0] + " kcal · " + totals[1] + " g proteína · " +
        totals[2] + " g carbohidratos · " + totals[3] + " g grasa. Se excluyen los lotes caducados."
      : "Agrega un alimento para ver los nutrientes disponibles.";
    const cook=$("stock-cook"),recipes=state.calories.recipes||[];
    cook.replaceChildren();
    const ready=Expedition.readyRecipes(recipes,items,today);
    const candidates=ready.slice(0,2);
    const week=$("use-week"),plan=week.querySelector("div");
    const soon=VitaInsights.stockView(items,today,"soon","date");
    week.hidden=!soon.length;
    week.querySelector("summary").textContent="Plan de la semana · "+soon.length+(soon.length===1?" lote":" lotes");
    plan.replaceChildren();
    let date="";
    for(const {item} of soon){
      if(item.expiry!==date){
        date=item.expiry;
        const heading=document.createElement("strong");
        heading.textContent=date===today?"Hoy":date===Expedition.dayOffset(today,1)?"Mañana":date.slice(5).split("-").reverse().join("/");
        plan.append(heading);
      }
      const btn=document.createElement("button");
      btn.type="button";btn.className="chip-btn";
      const match=ready.find(row=>row.lotIds.includes(item.id));
      btn.textContent=item.name+" · "+item.qtyG+" g → "+(match?match.recipe.name:"Ver lotes");
      btn.onclick=()=>{
        if(match)return showRecipe(match.recipe);
        $("stock-query").value=item.name;
        $("stock-kind").value="";
        $("stock-view").value="soon";
        $("stock-order").value="date";
        renderStockRows();
        $("pantry-list").scrollIntoView({block:"nearest"});
      };
      plan.append(btn);
    }
    function showRecipe(recipe){
      document.querySelector('[data-food-view="recipes"]').click();
      $("recipe-pick").value=recipe.id;
      $("recipe-pick").dispatchEvent(new Event("change"));
      $("recipe-pick").focus();
    }
    const suggestions=candidates.map(({recipe,expiry})=>({recipe,detail:expiry?"Usar pronto":"Disponible hoy"}));
    if(!suggestions.length && available.length){
      for(const recipe of recipes){
        const {missing}=VitaInsights.capacity(recipe,items,today);
        if(missing.length===1 && recipe.items.length>1){
          suggestions.push({recipe,detail:"Falta "+missing[0]});
          if(suggestions.length===2)break;
        }
      }
    }
    cook.hidden=!suggestions.length;
    for(const {recipe,detail} of suggestions){
      const button=document.createElement("button");
      button.type="button";button.className="chip-btn";
      button.textContent=recipe.name+" · "+detail+" →";
      button.onclick=()=>showRecipe(recipe);
      cook.append(button);
    }
    renderStockRows();
    $("stock-min").value=state.calories.stockMin||500;
    const {shopping}=window.VitaInsights.inventory(items,today,+$("stock-min").value);
    renderCart(shopping,today);
    renderPantryPlan();
    renderPantryPhotoOptions();
    if(photoPlateItems.length)updatePlateTotals();
  }
  function cartMarks(lines,day){
    try{
      const saved=JSON.parse(localStorage.getItem("vq.cart."+VitaStore.localScope()));
      if(saved?.day===day && Array.isArray(saved.items)){
        const valid=new Set(saved.items);
        return new Set(lines.filter(line=>valid.has(line)));
      }
    }catch{}
    return new Set();
  }
  let cartSession=null;
  function renderCart(lines,day){
    const host=$("cart-items"),copy=$("copy-shopping"),clear=$("cart-clear");
    const key="vq.cart."+VitaStore.localScope();
    const checked=cartMarks(lines,day);
    if(cartSession?.key!==key || cartSession.day!==day)cartSession={key,day,filter:false,undo:null};
    const session=cartSession,mode=$("cart-mode"),undo=$("cart-undo");
    const valid=()=>session===cartSession && day===VitaStore.getTodayKey() && key==="vq.cart."+VitaStore.localScope();
    if(session.undo?.lines!==JSON.stringify(lines))session.undo=null;
    function rememberCart(){session.undo={lines:JSON.stringify(lines),before:[...checked]}}
    function showRows(){
      mode.setAttribute("aria-pressed",String(session.filter));
      for(const row of host.children)row.hidden=session.filter&&row.firstElementChild.checked;
    }
    function restore(items){
      checked.clear();
      for(const item of items)checked.add(item);
      lines.forEach((line,i)=>host.children[i].firstElementChild.checked=checked.has(line));
      refresh();
    }
    mode.onclick=()=>{
      if(!valid())return renderPantry();
      session.filter=!session.filter;
      showRows();
    };
    undo.onclick=()=>{
      if(!valid()||!session.undo)return renderPantry();
      const before=session.undo.before;
      session.undo=null;
      restore(before);
      mode.focus({preventScroll:true});
    };
    function refresh(save=true){
      const left=lines.filter(line=>!checked.has(line));
      $("cart-tools").hidden=!lines.length;
      $("cart-progress").max=Math.max(1,lines.length);
      $("cart-progress").value=checked.size;
      undo.hidden=!session.undo;
      showRows();
      $("shopping").hidden=true;
      $("shopping").textContent=left.join("\n");
      $("cart-status").textContent=!lines.length?"Tienes la reserva prevista.":left.length?
        checked.size+" de "+lines.length+" en el carrito · Solo hoy en este dispositivo":"Todo en el carrito. Añade la compra a tu despensa al llegar.";
      copy.disabled=!left.length;
      copy.textContent=checked.size?"Copiar pendientes":"Copiar lista completa";
      clear.hidden=!checked.size;
      $("copy-result").textContent="";
      if(!save)return;
      try{
        if(checked.size)localStorage.setItem(key,JSON.stringify({day,items:[...checked]}));
        else localStorage.removeItem(key);
      }catch{$("cart-status").textContent+=" Marcas temporales."}
    }
    host.replaceChildren(...lines.map(line=>{
      const label=document.createElement("label"),box=document.createElement("input"),name=document.createElement("span");
      box.type="checkbox";box.checked=checked.has(line);name.textContent=line;
      box.onchange=()=>{
        if(!valid())return renderPantry();
        rememberCart();
        if(box.checked)checked.add(line);else checked.delete(line);
        refresh();
        if(label.hidden){
          const next=[...host.children].find(row=>!row.hidden);
          (next?.firstElementChild||undo).focus({preventScroll:true});
        }
      };
      label.append(box,name);return label;
    }));
    clear.onclick=()=>{
      if(!valid())return renderPantry();
      rememberCart();
      restore([]);
      undo.focus({preventScroll:true});
    };
    refresh(false);
  }
  function renderStockRows(){
    const list=$("pantry-list"), items=state.calories.pantryItems||[];
    const today=VitaStore.getTodayKey(), query=searchable($("stock-query").value);
    const view=$("stock-view").value, order=$("stock-order").value;
    const rows=VitaInsights.stockView(items,today,view,order).filter(r=>searchable(r.item.name).includes(query)&&(!$("stock-kind").value||Lumina.category(r.item.name)[1]===$("stock-kind").value));
    const all=VitaInsights.stockView(items,today,"all","date");
    const shelves=$("shelves");
    shelves.hidden=!all.length;
    if(!shelves.childElementCount){
      for(const [kind,label] of [["usable","Disponibles"],["soon","Vencen en ≤7 días"],["expired","Caducados"],["empty","Agotados"]]){
        const b=document.createElement("button");
        b.type="button";b.dataset.kind=kind;b.append(label,document.createElement("b"));
        b.onclick=()=>{
          $("stock-view").value=$("stock-view").value===kind?"all":kind;
          $("stock-query").value=$("stock-kind").value="";
          $("stock-order").value="date";
          renderStockRows();
        };
        shelves.append(b);
      }
    }
    for(const b of shelves.children){
      const key=b.dataset.kind;
      const n=all.filter(r=>r.kind===key||(key==="usable"&&r.kind==="soon")).length;
      b.lastElementChild.textContent=n;
      b.setAttribute("aria-pressed",String(view===key));
      b.style.setProperty("--share",100*n/Math.max(1,all.length)+"%");
    }
    const priority=all.find(row=>row.kind==="soon"),jump=$("stock-priority");
    jump.hidden=!priority;
    jump.textContent=priority?(priority.item.expiry===today?"Caduca hoy":"Próximo vencimiento")+" · "+priority.item.name+" →":"";
    jump.onclick=()=>{
      $("stock-query").value=$("stock-kind").value="";
      $("stock-view").value="soon";$("stock-order").value="date";
      renderStockRows();
      list.scrollIntoView({block:"nearest"});
    };
    for(const option of $("stock-view").options){
      option.dataset.title??=option.textContent;
      const count=all.filter(r=>option.value==="all"||r.kind===option.value||(option.value==="usable"&&r.kind==="soon")).length;
      option.textContent=option.dataset.title+" ("+count+")";
    }
    $("stock-status").textContent=rows.length+" de "+items.length+" lotes";
    $("stock-clear").hidden=!query && !$("stock-kind").value && view==="all" && order==="original";
    list.replaceChildren();
    rows.forEach(({item,index,kind})=>{
      const row=document.createElement("div");row.className="pantry-row";
      const name=document.createElement("strong");name.textContent=item.name;
      const note=document.createElement("small");
      note.textContent=kind==="empty"?"Agotado":!item.expiry?"Sin fecha":item.expiry===today?"Caduca hoy":
        (kind==="expired"?"Caducado · ":"Caduca · ")+item.expiry.split("-").reverse().join("/");
      name.append(note);Lumina.illustrate(name,item.name);
      row.dataset.stock=kind;
      const qty=document.createElement("input");qty.type="number";qty.min="0";qty.max="100000";qty.step="any";qty.inputMode="decimal";qty.value=String(Number(Number(item.qtyG).toFixed(3)));qty.setAttribute("aria-label","Cantidad en gramos de "+item.name);
      qty.addEventListener("change",()=>{if(!qty.value || !qty.checkValidity()){qty.value=String(item.qtyG);return;}item.qtyG=qty.valueAsNumber;persistAndRender();});
      const macros=document.createElement("span");macros.textContent=item.kcal100+" kcal / 100 g";
      const remove=document.createElement("button");remove.type="button";remove.className="btn btn-ghost btn-sm";remove.textContent="Quitar";remove.setAttribute("aria-label","Quitar lote de "+item.name);
      remove.addEventListener("click",()=>{
        if(!confirm("¿Quitar el lote de "+item.name+" ("+Number(Number(item.qtyG).toFixed(3))+" g)? También desaparecerá de la lista de compras si es el último lote."))return;
        items.splice(index,1);persistAndRender();
      });
      const mass=document.createElement("label");mass.className="stock-mass";mass.append(qty,"g");
      row.append(name,mass,macros,remove);list.append(row);
    });
    if(items.length&&!list.children.length)list.textContent="Sin coincidencias en el inventario.";
    if(!items.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="Tu despensa está vacía. Escanea un producto o agrégalo a mano.";list.append(empty);}

  }

  function renderPantryPhotoOptions() {
    const host=$("photo-pantry-options");if(!host)return;
    host.replaceChildren();
    (state.calories.pantryItems||[]).filter(item=>item.qtyG>=25 && (!item.expiry||item.expiry>=window.VitaStore.getTodayKey())).forEach(item=>{
      const button=document.createElement("button");button.type="button";button.className="chip-btn";button.textContent=item.name+" · "+Math.round(item.qtyG)+" g";
      button.addEventListener("click",()=>{const food={name:item.name,portion:"100 g",kcal:item.kcal100,prot:item.prot100,carbs:item.carbs100,fat:item.fat100};photoPlateItems.push({food,qty:Math.min(1,Math.floor(item.qtyG/25)/4),pantryId:item.id});renderPhotoPlateDraft();});
      host.append(button);
    });
  }

  function renderPantryPlan() {
    const host=$("pantry-plan-list");if(!host)return;
    host.replaceChildren();
    (state.calories.pantryPlan||[]).forEach(day=>{const row=document.createElement("p");row.className="pantry-plan-row";row.textContent=day.day+": "+day.items.join(" + ")+" · ≈ "+day.kcal+" kcal";host.append(row);});
    if(!state.calories.pantryPlan?.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="Crea un borrador con los alimentos disponibles.";host.append(empty);}
  }

  function createPantryPlan() {
    const {plan}=window.VitaInsights.inventory(state.calories.pantryItems,window.VitaStore.getTodayKey(),0);
    state.calories.pantryPlan=plan;
    if(!plan.length){persistAndRender();showToast("Necesitas al menos 100 g vigentes.");return;}
    persistAndRender();showToast("Borrador creado. Revisa que las combinaciones tengan sentido para ti.");
  }

  function suggestFromPantry() {
    const suggest=$("ely-recipe"),best=pantryChoice(getCalorieTotals());
    suggest.hidden=!best;
    if(best){
      suggest.textContent="De tu despensa · "+best.recipe.name+" ›";
      suggest.onclick=()=>openPantryChoice(best.recipe.id);
    }
  }
  function renderFoodLogs() {
    if(!$("food-section-diary").classList.contains("hidden"))suggestFromPantry();
    const container = $("food-log-container");
    const meals = ["Desayuno", "Almuerzo", "Cena", "Snack"];
    $("food-log-count").textContent = `${state.calories.foodLogs.length} alimento(s)`;

    container.innerHTML = "";
    const totalLogged=state.calories.foodLogs.reduce((sum,x)=>sum+Number(x.kcal),0);
    $("diary-total").textContent=state.calories.foodLogs.length?Math.round(totalLogged)+" kcal registradas hoy · Las barras muestran el reparto por comida.":"Elige ＋ para registrar tu primera comida.";
    $("today-meals").replaceChildren();
    meals.forEach((mealName) => {
      const items = state.calories.foodLogs.filter((l) => l.meal === mealName);
      const mealKcal = Math.round(items.reduce((sum, i) => sum + Number(i.kcal), 0));
      const link=document.createElement("button");
      link.type="button";
      link.textContent=mealName;
      const amount=document.createElement("strong");
      amount.textContent=(items.length?mealKcal+" kcal":"Sin registro")+"  ›";
      link.append(amount);
      $("today-meals").append(link);
      link.onclick=()=>{
        $("food-jump-diary").click();
        box.scrollIntoView({block:"center"});
        box.tabIndex=-1;box.focus({preventScroll:true});
      };

      const box = document.createElement("div");
      box.className = "meal-group-box";

      Expedition.diary(box,mealName,items,mealKcal,totalLogged);
      const ul = document.createElement("ul");
      ul.className = "meal-log-list";
      if (items.length === 0) {
        ul.innerHTML = '<li class="muted" style="font-size:0.8rem">Sin registros aún</li>';
      } else {
        items.forEach((item) => {
          const li = document.createElement("li");
          li.className = "meal-log-item";

          const left = document.createElement("span");
          const measured=/^\d+(?:\.\d+)? g$/.test(item.portion)&&!/[ (]x\d/.test(item.name);
          left.textContent = foodSymbol(item.name)+" "+item.name+(measured?" · "+item.portion:"")+" · "+item.kcal+" kcal";
          const star=document.createElement("button"),key="food-"+item.name;
          star.type="button";star.className="icon-btn-sm";
          star.setAttribute("aria-label","Favorito · "+item.name);
          star.setAttribute("aria-pressed",String(!!state.favouriteFoods?.[key]));
          star.textContent=state.favouriteFoods?.[key]?"★":"☆";
          star.onclick=()=>window.vqAtlas.toggleFood(item);

          const del = document.createElement("button");
          del.type = "button";
          del.className = "icon-btn-sm";
          del.textContent = "✕";
          del.title = "Eliminar alimento";
          del.addEventListener("click", () => deleteFoodLog(item.id));

          {
            const edit=document.createElement("button");
            edit.type="button";edit.className="chip-btn edit-food-parts";edit.textContent="Editar";
            edit.onclick=()=>editPlate(item);
            left.append(document.createElement("br"),edit);
          }
          li.append(left, star, del);
          ul.appendChild(li);
        });
      }
      box.appendChild(ul);
      if (items.length) {
        const save = document.createElement("button");
        save.className = "btn btn-secondary btn-sm";
        save.type = "button";
        save.textContent = "Guardar en Mis platos";
        save.onclick = () => {
          const name = window.prompt("Nombre de la comida favorita", mealName)?.trim().slice(0,60);
          if (!name) return;
          const list = state.calories.favoriteMeals || [];
          if(list.some(f=>f.name===name)){
            if(!confirm("¿Actualizar «"+name+"» con esta comida?"))return;
          }else if(list.length>=20){showToast("Quita un plato para guardar otro.");return}
          state.calories.favoriteMeals = [{name,meal:mealName,foods:items.map(food=>({...food}))}, ...list.filter(item=>item.name!==name)].slice(0,20);
          if(persistAndRender()===false){
            state.calories.favoriteMeals=list;renderFoodCatalog();showToast("No se pudo guardar el plato.");return;
          }
          showToast("Guardado en Mis platos.");
        };
        box.appendChild(save);
      }
      container.appendChild(box);
    });
  }

  function renderRoutineProgress() {
    const el = $("routine-progress-summary");
    if (!el || !window.VitaRoutineProgress) return;
    const sessions=window.VitaInsights.completed(state.routineSessions||[]);
    const progress = window.VitaRoutineProgress.getProgress(sessions);
    $("routine-rank").textContent = progress.rank;
    $("routine-week-progress").textContent = `${Math.min(progress.daysThisWeek, 2)} / 2 días activos esta semana`;
    $("routine-week-streak").textContent = `${progress.weeklyStreak} ${progress.weeklyStreak === 1 ? "semana" : "semanas"} seguidas con 2+ días`;
    $("routine-total-sessions").textContent = `${progress.totalSessions} sesiones completadas`;
    $("routine-next-rank").textContent = progress.nextRankAt ? `Siguiente: ${progress.nextRankName} · ${Math.max(0, progress.nextRankAt - progress.rankScore)} pts de constancia` : "Rango Máster alcanzado";
    renderProgressHub(sessions);
  }

  function startOfLocalWeek(value) {
    const date = new Date(value.getFullYear(), value.getMonth(), value.getDate());
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date;
  }

  function localDateKey(value) {
    return value.getFullYear() + "-" + String(value.getMonth() + 1).padStart(2, "0") + "-" + String(value.getDate()).padStart(2, "0");
  }

  function renderProgressHub(sessions) {
    const charts = $("routine-progress-charts");
    if (!charts) return;
    charts.replaceChildren();
    const weekStart = startOfLocalWeek(new Date());
    const buckets = Array.from({ length: 8 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(date.getDate() - (7 * (7 - index)));
      return { date, key: localDateKey(date), sessions: 0, sets: 0, volume: 0 };
    });
    const byDate = new Map();
    sessions.forEach(session => {
      const parsed = new Date(session.completedAt);
      if (!session.completedAt || !Number.isFinite(parsed.getTime())) return;
      const monday = startOfLocalWeek(parsed);
      const bucket = buckets.find(item => item.key === localDateKey(monday));
      if (bucket) {
        bucket.sessions += 1;
        for (const exercise of session.exerciseLogs || []) {
          for (const set of exercise.sets || []) {
            if (!(set.reps > 0)) continue;
            bucket.sets++;
            if (window.VitaInsights.loaded(set) && !window.VitaInsights.timed(exercise.targetReps)) {
              bucket.volume += set.reps * set.loadKg;
            }
          }
        }
      }
      const key = localDateKey(parsed);
      byDate.set(key, (byDate.get(key) || 0) + 1);
    });
    charts.append(createProgressChart("Sesiones completadas por semana", buckets, "sessions", "sesiones"));
    charts.append(createProgressChart("Series registradas por semana", buckets, "sets", "series"));

    charts.append(createProgressChart("Volumen con carga · kg × repeticiones", buckets, "volume", "kg"));
    const monthTitle = $("progress-calendar-title");
    const monthName = new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric" }).format(calendarMonth);
    monthTitle.textContent = "Calendario · " + monthName;
    const headings = $("progress-calendar-weekdays");
    headings.replaceChildren();
    ["L", "M", "X", "J", "V", "S", "D"].forEach((day, index) => {
      const item = document.createElement("li");
      item.textContent = day;
      item.title = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][index];
      headings.append(item);
    });
    const days = $("progress-calendar-days");
    days.replaceChildren();
    const first = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
    for (let blank = 0; blank < offset; blank++) {
      const empty = document.createElement("li");
      empty.className = "progress-calendar-empty";
      empty.setAttribute("aria-hidden", "true");
      days.append(empty);
    }
    for (let day = 1; day <= count; day++) {
      const date = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
      const key = localDateKey(date);
      const countForDay = byDate.get(key) || 0;
      const cell = document.createElement("li");
      cell.className = "progress-calendar-day" + (countForDay ? " is-active" : "");
      const stamp = document.createElement("time");
      stamp.dateTime = key;
      stamp.textContent = String(day);
      cell.append(stamp);
      if (countForDay) {
        const mark = document.createElement("span");
        mark.className = "progress-calendar-count";
        mark.textContent = countForDay + (countForDay === 1 ? " rutina" : " rutinas");
        cell.append(mark);
        cell.setAttribute("aria-label", new Intl.DateTimeFormat("es-EC", { dateStyle: "full" }).format(date) + ": " + countForDay + (countForDay === 1 ? " rutina completada" : " rutinas completadas"));
      } else {
        cell.setAttribute("aria-label", new Intl.DateTimeFormat("es-EC", { dateStyle: "full" }).format(date) + ": sin rutinas registradas");
      }
      days.append(cell);
    }
    $("progress-calendar-prev").onclick = () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1); renderProgressHub(sessions); };
    $("progress-calendar-next").onclick = () => { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1); renderProgressHub(sessions); };
    $("progress-calendar-current").onclick = () => { calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); renderProgressHub(sessions); };
  }

  function createProgressChart(title, buckets, field, unit) {
    const figure = document.createElement("figure");
    figure.className = "progress-chart";
    const caption = document.createElement("figcaption");
    caption.textContent = title;
    const summary=document.createElement("p");
    summary.className="chart-summary";
    summary.textContent="Esta semana · "+buckets.at(-1)[field].toLocaleString("es")+" "+unit;
    figure.append(caption,summary);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 360 142");
    svg.setAttribute("role", "img");
    const values = buckets.map(item => item[field]);
    const peak = Math.max(1, ...values);
    svg.setAttribute("aria-label", buckets.map(item => item.date.toLocaleDateString("es-EC", { day: "numeric", month: "short" }) + ": " + item[field] + " " + unit).join("; "));
    const titleNode = document.createElementNS(svg.namespaceURI, "title");
    titleNode.textContent = title + " durante las últimas ocho semanas";
    svg.append(titleNode);
    const baseline = document.createElementNS(svg.namespaceURI, "line");
    baseline.setAttribute("x1", "8"); baseline.setAttribute("x2", "352");
    baseline.setAttribute("y1", "108"); baseline.setAttribute("y2", "108");
    baseline.setAttribute("class", "progress-chart-baseline");
    svg.append(baseline);
    buckets.forEach((item, index) => {
      const x = 14 + index * 43;
      const height = item[field] ? Math.max(4, (item[field] / peak) * 76) : 0;
      const rect = document.createElementNS(svg.namespaceURI, "rect");
      rect.setAttribute("x", String(x)); rect.setAttribute("y", String(108 - height));
      rect.setAttribute("width", "24"); rect.setAttribute("height", String(height));
      rect.setAttribute("rx", "7"); rect.setAttribute("class", "progress-chart-bar");
      svg.append(rect);
      const value = document.createElementNS(svg.namespaceURI, "text");
      value.setAttribute("x", String(x + 12)); value.setAttribute("y", String(height ? 99 - height : 99));
      value.setAttribute("text-anchor", "middle"); value.setAttribute("class", "progress-chart-value");
      value.textContent = String(item[field]);
      svg.append(value);
      const label = document.createElementNS(svg.namespaceURI, "text");
      label.setAttribute("x", String(x + 12)); label.setAttribute("y", "128");
      label.setAttribute("text-anchor", "middle"); label.setAttribute("class", "progress-chart-label");
      label.textContent = item.date.toLocaleDateString("es-EC", { day: "numeric", month: "short" }).replace(".", "");
      svg.append(label);
    });
    figure.append(svg);
    return figure;
  }

  // Bind a draft to the session object so a replacement profile cannot inherit it.
  const sessionDrafts=new WeakMap();
  function renderRoutineHistory(card, routine, sessions) {
    const last = sessions[0];
    const history = document.createElement("details");
    history.className = "arena-console";
    history.innerHTML = '<summary>Mi registro de entrenamiento</summary>';
    sessions.slice(0, 3).forEach(item => {
      const line = document.createElement("p");
      const date = Number.isFinite(Date.parse(item.completedAt)) ? new Date(item.completedAt).toLocaleDateString("es-EC") : "Fecha sin dato";
      const exerciseCount = Array.isArray(item.exerciseLogs) ? item.exerciseLogs.length : 0;
      line.textContent = date + " · " + item.minutes + " min" +
        (item.reps != null ? " · " + item.reps + " repeticiones" : "") +
        (item.loadKg != null ? " · " + item.loadKg + " kg" : "") +
        (exerciseCount ? " · " + exerciseCount + " ejercicios con series guardadas" : "");
      history.append(line);
    });

    const structured = ["sets", "circuit"].includes(routine.format) && Array.isArray(routine.exercises) && routine.exercises.length;
    const form = document.createElement("form");
    if (structured) {
      form.className = "exercise-log-form";
      const prior = sessions.find(item => item !== last && Array.isArray(item.exerciseLogs) && item.exerciseLogs.length);
      routine.exercises.forEach((exercise, index) => {
        const timed=window.VitaInsights.timed(exercise.reps);
        const key = index + ":" + exercise.name;
        const oldLog = (last.exerciseLogs || []).find(item => item.exerciseKey === key);
        const priorLog = (prior?.exerciseLogs || []).find(item => item.exerciseKey === key);
        const fieldset = document.createElement("fieldset");
        fieldset.className = "exercise-log-group";
        const legend = document.createElement("legend");
        legend.textContent = exercise.name + " · " + (Number(exercise.sets) || Number(routine.rounds) || 1) + (routine.format === "circuit" ? " rondas" : " series");
        fieldset.append(legend);
        const target = document.createElement("p");
        target.className = "exercise-log-hint";
        target.textContent = "Objetivo: " + (exercise.reps || "según la rutina") + (exercise.load ? " · " + exercise.load : "");
        fieldset.append(target);
        const rows = document.createElement("div");
        rows.className = "exercise-log-rows";
        const count = Number(exercise.sets) || Number(routine.rounds) || 1;
        for (let setIndex = 0; setIndex < count; setIndex++) {
          const row = document.createElement("div");
          row.className = "exercise-log-row";
          const currentSet = oldLog?.sets?.[setIndex] || {};
          const prevSet = priorLog?.sets?.[setIndex] || {};
          for (const [field, label, step, max] of [["reps", timed ? "Segundos" : "Reps", "1", "9999"], ["loadKg", "Carga (kg)", "0.5", "1000"], ["rir","RIR","1","10"]]) {
            const wrap = document.createElement("label");
            wrap.textContent = (field==="reps"?(setIndex + 1)+" · ":"")+(field==="loadKg"?"kg":label);
            const input = document.createElement("input");
            input.type = "number";
            input.setAttribute("aria-label",exercise.name+" · "+(routine.format==="circuit"?"Ronda ":"Serie ")+(setIndex+1)+" · "+label);
            input.name = "log-" + index + "-" + setIndex + "-" + field;
            input.min = "0";
            input.max = max;
            input.step = field==="loadKg"?"0.01":step;
            input.inputMode = "decimal";
            input.value = currentSet[field] ?? "";
            if (prevSet[field] != null) input.placeholder = "↶ " + prevSet[field];
            wrap.append(input);
            row.append(wrap);
          }
          const change=document.createElement("small");
          change.className="set-change";
          const refresh=()=>{
            const values={};
            for(const input of row.querySelectorAll("input"))if(input.validity.valid)values[input.name.split("-").pop()]=input.valueAsNumber;
            const delta=compareSeries(prevSet,values,timed);
            change.textContent=delta?"Cambio frente a la anterior · "+delta:"";
            change.hidden=!delta;
          };
          row.addEventListener("input",refresh);
          refresh();
          row.append(change);
          rows.append(row);
        }
        if(count>1){
          const copy=document.createElement("button");
          copy.type="button";
          copy.className="btn btn-secondary reuse-set";
          copy.textContent="Repetir reps y kg en la siguiente serie";
          if(timed)copy.textContent="Repetir tiempo y kg en la siguiente serie";
          const note=document.createElement("small");
          note.setAttribute("role","status");
          copy.onclick=()=>{
            for(let i=1;i<count;i++){
              const from=rows.children[i-1].querySelectorAll("input");
              const to=Array.from(rows.children[i].querySelectorAll("input"));
              if(!to.every(el=>el.value===""&&el.validity.valid)||!(from[0].valueAsNumber>0)||!from[0].checkValidity()||!from[1].checkValidity())continue;
              to[0].value=from[0].value;
              to[1].value=from[1].value;
              to[0].dispatchEvent(new Event("input",{bubbles:true}));
              to[2].focus();
              note.textContent="Serie "+(i+1)+" copiada sin RIR. Revisa y guarda al terminar.";
              return;
            }
            note.textContent="Completa la serie anterior y deja vacía la siguiente.";
          };
          fieldset.append(rows,copy,note);
        }else fieldset.append(rows);
        const techniqueLabel = document.createElement("label");
        techniqueLabel.className = "exercise-log-technique";
        const technique = document.createElement("input");
        technique.type = "checkbox";
        technique.name = "technique-" + index;
        technique.checked = oldLog?.techniqueOk === true;
        const techniqueText = document.createElement("span");
        techniqueText.textContent = "Técnica sólida y, aproximadamente, 1–3 repeticiones en reserva en todas las series";
        techniqueLabel.append(technique, techniqueText);
        fieldset.append(techniqueLabel);
        const targetNumbers = String(exercise.reps || "").match(/\d+/g) || [];
        const cap = targetNumbers.length ? Number(targetNumbers[targetNumbers.length - 1]) : null;
        const entered = current => current ? current.sets || [] : [];
        const recommendation = document.createElement("p");
        recommendation.className = "exercise-log-hint";
        const completePrevious = priorLog && priorLog.sets?.length && priorLog.sets.every(set => set.reps != null);
        recommendation.textContent = completePrevious
          ? "Sesión anterior guardada: " + priorLog.sets.map(set => (set.reps ?? "—") + (set.loadKg != null ? " reps · " + set.loadKg + " kg" : " reps")).join(" / ") + "."
          : "Guarda esta sesión para comparar tu siguiente entrenamiento.";
        fieldset.append(recommendation);
        const advise = document.createElement("p");
        advise.className = "exercise-log-hint";
        advise.textContent = oldLog
          ? (cap && entered(oldLog).length && entered(oldLog).every(set => Number(set.reps) >= cap) && oldLog.techniqueOk
              ? "Si mantuviste esa técnica y te quedaron 1–3 reps en reserva, considera el menor aumento de carga disponible la próxima sesión."
              : "Sugerencia: conserva la carga y busca una repetición más con buena técnica; registra el esfuerzo con honestidad.")
          : "Sugerencia: registra cada serie. La progresión depende de técnica, esfuerzo y recuperación; no es necesario subir carga en cada sesión.";
        const efforts = entered(oldLog).filter(set => set.rir != null && set.reps > 0);
        if (efforts.length) {
          const reserve = Math.min(...efforts.map(set=>set.rir));
          if (reserve === 0) advise.textContent = "Llegaste al límite en una serie. Revisa la fatiga y la técnica antes de aumentar la carga.";
          const effort = document.createElement("p");
          effort.textContent = "Menor reserva registrada · " + reserve + " RIR" +
            (reserve <= 3 ? " (RPE aproximado " + (10-reserve) + "/10)" : "");
          fieldset.append(effort);
        }
        if(timed){
          recommendation.textContent=recommendation.textContent.replaceAll(" reps"," s");
          advise.textContent="Compara el tiempo y la técnica. Las series por tiempo se excluyen del volumen con carga.";
        }else if(!efforts.length || efforts.length!==count || !oldLog.techniqueOk){
          advise.textContent="Registra la técnica y la reserva de todas las series antes de progresar.";
        }
        fieldset.append(advise);
        form.append(fieldset);
      });
      const save = document.createElement("button");
      save.type = "submit";
      save.className = "btn btn-secondary";
      save.textContent = "Guardar series de esta sesión";
      form.append(save);
      form.onsubmit = event => {
        event.preventDefault();
        last.exerciseLogs = routine.exercises.map((exercise, index) => {
          const key = index + ":" + exercise.name;
          const count = Number(exercise.sets) || Number(routine.rounds) || 1;
          const sets = Array.from({ length: count }, (_, setIndex) => {
            const getValue = field => {
              const input = form.elements["log-" + index + "-" + setIndex + "-" + field];
              return input.value === "" ? null : input.valueAsNumber;
            };
            return { reps: getValue("reps"), loadKg: getValue("loadKg"), rir: getValue("rir") };
          });
          return { exerciseKey: key, exerciseName: exercise.name, targetReps: exercise.reps || null,
            techniqueOk: form.elements["technique-" + index].checked, sets };
        });
        sessionDrafts.delete(last);
        if(persistAndRender())showToast("Series de esta sesión guardadas.");
      };
    } else {
      const formBody = document.createElement("div");
      formBody.innerHTML = '<label>Repeticiones totales de la última sesión<input name="reps" type="number" min="0" max="9999"></label><label>Carga utilizada (kg)<input name="loadKg" type="number" min="0" max="1000" step="0.1"></label>';
      form.append(formBody);
      for (const field of ["reps", "loadKg"]) form.elements[field].value = last[field] ?? "";
      const save = document.createElement("button");
      save.type = "submit";
      save.className = "btn btn-secondary";
      save.textContent = "Guardar registro";
      form.append(save);
      form.onsubmit = event => {
        event.preventDefault();
        for (const field of ["reps", "loadKg"]) last[field] = form.elements[field].value === "" ? null : form.elements[field].valueAsNumber;
        sessionDrafts.delete(last);
        if(persistAndRender())showToast("Registro de entrenamiento guardado.");
      };
    }
    const fields=Array.from(form.querySelectorAll("input"));
    const draft=sessionDrafts.get(last);
    if(draft){
      history.open=true;
      for(const field of fields)if(draft.has(field.name))field[field.type==="checkbox"?"checked":"value"]=draft.get(field.name);
    }
    form.addEventListener("input",()=>sessionDrafts.set(last,new Map(fields.map(f=>[f.name,f.type==="checkbox"?f.checked:f.value]))));
    history.append(form);
    card.append(history);
  }

  function getRoutineTrack(routine) {
    const source = [routine.name, routine.focus, routine.program].filter(Boolean).join(" ").toLowerCase();
    if (/ppl|upper.?lower|hipertrof|masa muscular|volumen/.test(source)) return "hypertrophy";
    if (routine.category === "calisthenics" || /calistenia/.test(source)) return "calisthenics";
    if (routine.category === "resistance" || /resistencia|cardio|circuito/.test(source)) return "resistance";
    if (routine.category === "flexibility" || routine.category === "balance" || routine.level === "Suave" || /movilidad|rehabilit|recuperacion/.test(source)) return "mobility";
    return "strength";
  }

  let libraryPending=true;
  const sessionsByRoutine=new Map();
  function renderRoutinesList() {
    $("dash-workouts-today").textContent = `${state.workoutsCompletedToday} rutina(s)`;
    $("dash-workout-mins").textContent = `${state.workoutMinutesToday} min`;

    renderRoutineProgress();
    const completed=window.VitaInsights.completed(state.routineSessions || []).sort((x,y)=>Date.parse(y.completedAt)-Date.parse(x.completedAt));
    sessionsByRoutine.clear();
    for(const session of completed){
      if(!sessionsByRoutine.has(session.routineId))sessionsByRoutine.set(session.routineId,[]);
      sessionsByRoutine.get(session.routineId).push(session);
    }
    const feed=$("session-feed");
    feed.replaceChildren();
    completed.slice(0,20).forEach(session=>{
      const row=document.createElement("li");
      const date=new Date(session.completedAt);
      row.textContent=(isNaN(date)?"Sin fecha":date.toLocaleDateString("es-EC"))+" · "+(session.routineName||state.routines.find(r=>r.id===session.routineId)?.name||"Sesión");
      feed.append(row);
    });
    if(!completed.length) feed.textContent="Aquí verás tus últimas 20 sesiones completadas.";
    if($("tab-workouts").classList.contains("active"))filterLibrary();
    else libraryPending=true;
  }
  function filterLibrary(){
    libraryPending=false;
    const list = $("routines-list");
    list.innerHTML = "";
    const selectedId = workoutCtrl.getSelectedRoutineId();
    const maxMinutes = Number($("routine-filter-time").value) || 0;
    const selectedEquipment = $("routine-filter-equipment").value;
    const selectedCategory = $("routine-filter-category").value;
    const minMinutes = Number($("routine-filter-min-time").value);
    const equipmentNames = { none: "Sin equipo", chair: "Silla", mat: "Colchoneta", weights: "Mancuernas", gym: "Barra y banco" };
    const categoryNames = { hypertrophy: "Masa muscular", strength: "Fuerza", calisthenics: "Calistenia", mobility: "Movilidad y recuperación", resistance: "Resistencia" };
    const query=searchable($("find-routine").value);
    const words=query.split(/\s+/);
    const active=[maxMinutes,minMinutes,selectedEquipment!=="all",selectedCategory!=="all"].filter(Boolean).length;
    $("filters-open").textContent=active?"Filtros · "+active:"Filtros";
    $("reset-library").hidden=!query && !active;
    const routines = state.routines.filter((routine) => {
      if(query){
        const text=searchable([routine.name,routine.focus,categoryNames[getRoutineTrack(routine)],equipmentNames[routine.equipment||"none"],
          ...(routine.exercises||[]).map(ex=>ex.name)].join(" "));
        if(!words.every(word=>text.includes(word)))return false;
      }
      const durationSec = workoutCtrl.getTotalDurationSec(routine);
      return durationSec >= minMinutes * 60
        && (!maxMinutes || durationSec <= maxMinutes * 60)
        && (selectedEquipment === "all" || (routine.equipment || "none") === selectedEquipment)
        && (selectedCategory === "all" || getRoutineTrack(routine) === selectedCategory);
    });
    $("routine-filter-count").textContent = `${routines.length} ${routines.length === 1 ? "rutina disponible" : "rutinas disponibles"} para tus filtros.`;
    if(maxMinutes && minMinutes>maxMinutes){
      $("routine-filter-count").textContent="El mínimo supera el máximo. Ajusta la duración.";
      return;
    }
    if (!routines.length) {
      list.innerHTML = '<p class="muted routine-empty">No encontramos una rutina con esos filtros. Prueba con más tiempo, otro objetivo o cualquier equipo.</p>';
      return;
    }

    routines.forEach((r) => {
      const card = document.createElement("div");
      card.className = `routine-card${r.id === selectedId ? " selected" : ""}`;

      const totalSec = workoutCtrl.getTotalDurationSec(r);
      const mins = Math.max(1, Math.round(totalSec / 60));

      const left = document.createElement("div");
      const evidence = r.evidence || "Rutina personalizada: ajusta la intensidad a tu nivel.";
      const modification = r.modification || "Haz una pausa o reduce el rango si lo necesitas.";
      const totalSets = (r.exercises || []).reduce((sum, ex) => sum + (Number(ex.sets) || Number(r.rounds) || 1), 0);
      const trainingSummary = r.format === "sets" ? totalSets + " series · rangos de reps"
        : r.format === "circuit" ? (Number(r.rounds) || 1) + " rondas · " + r.exercises.length + " estaciones"
        : r.exercises.length + " ejercicios";
      const allSources = [...(r.sourceUrl ? [{label:"Consultar fuente",url:r.sourceUrl}] : []), ...(Array.isArray(r.sources) ? r.sources : [])];
      const sourceLinks = allSources.filter(source => /^https:\/\//i.test(source.url || ""))
        .map(source => '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(source.label || "Consultar fuente") + "</a>").join(" · ");
      const programNote = r.program ? '<div class="routine-program"><strong>' + escapeHtml(r.program) + "</strong>" + (r.schedule ? "<span>" + escapeHtml(r.schedule) + "</span>" : "") + "</div>" : "";
      const progressionNote = r.progression ? '<p class="routine-progression"><strong>Progresión:</strong> ' + escapeHtml(r.progression) + "</p>" : "";
      const meta = [r.level || "Personalizada", categoryNames[getRoutineTrack(r)] || "Fuerza", (r.equipmentLabel || equipmentNames[r.equipment || "none"]), trainingSummary, "~" + mins + " min", "+" + r.pointsReward + " pts"].join(" · ");
      left.innerHTML = "<strong>" + escapeHtml(r.name) + '</strong><div class="routine-meta">' + escapeHtml("~"+mins+" min · "+(r.level||"Personalizada")+" · "+(categoryNames[getRoutineTrack(r)]||"Fuerza")) + '</div><details class="routine-notes"><summary>Detalles</summary><p>'+escapeHtml(meta)+'</p><div class="routine-focus">' + escapeHtml(r.focus || "Rutina personalizada") + "</div>" + programNote + '<p class="routine-evidence">' + escapeHtml(evidence) + "</p>" + progressionNote + '<p class="routine-modification"><strong>Adapta:</strong> ' + escapeHtml(modification) + '</p><p class="routine-sources">' + sourceLinks + "</p></details>";

      const notes=left.querySelector(".routine-notes");
      const demos=r.exercises.filter(Expedition.guide);
      if(demos.length){
        const preview=document.createElement("button");
        preview.type="button";
        preview.className="demo-start";
        preview.dataset.count=demos.length;
        preview.textContent="▷ Ver técnica";
        preview.setAttribute("aria-label","Ver técnica de "+r.name);
        preview.onclick=e=>{e.stopPropagation();Expedition.showGuide(demos[0],demos)};
        notes.before(preview);
      }
      notes.addEventListener("toggle",()=>{
        const guides=document.createElement("div");
        guides.className="tech-links";
        for(const ex of demos){
          const b=document.createElement("button");
          b.type="button"; b.textContent="▷ "+ex.name;
          b.onclick=e=>{e.stopPropagation(); Expedition.showGuide(ex,demos)};
          guides.append(b);
        }
        notes.firstElementChild.after(guides);
      },{once:true});
      const cover=document.createElement("span");
      cover.className="routine-cover";
      cover.innerHTML=Expedition.exercise(r.exercises?.[0]?.name||r.name);
      left.firstElementChild.prepend(cover);
      const last=sessionsByRoutine.get(r.id)?.[0];
      if(last){
        const history=document.createElement("small");
        history.textContent="Última sesión · "+new Date(last.completedAt).toLocaleDateString("es")+" · "+last.minutes+" min";
        left.append(history);
      }
      const right = document.createElement("div");
      right.className = "btn-group";

      const pickBtn = document.createElement("button");
      pickBtn.type = "button";
      pickBtn.className = "btn btn-secondary btn-sm";
      const isSelectedRoutine = r.id === selectedId;
      pickBtn.textContent = isSelectedRoutine ? "Activa" : "Cargar";
      pickBtn.setAttribute("aria-pressed", String(isSelectedRoutine));
      if (isSelectedRoutine) pickBtn.title = "Rutina seleccionada";
      pickBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const active = state.sharedWorkout;
        if (["running","paused"].includes(active?.status)) {
          showWorkoutView("timer");
          showToast("Ya tienes una rutina en curso. Puedes continuarla o reiniciarla.");
          return;
        }
        workoutCtrl.selectRoutine(r);
        showWorkoutView("timer");
        $("timer-stage").scrollIntoView({block:"center"});
        renderRoutinesList();
      });

      right.appendChild(pickBtn);

      if (r.isCustom) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "icon-btn-sm";
        delBtn.textContent = "🗑";
        delBtn.title = "Eliminar rutina";
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if(!confirm("¿Eliminar la rutina "+r.name+"? Se conservará el historial."))return;
          state.routines = state.routines.filter((item) => item.id !== r.id);
          if (selectedId === r.id && state.routines.length > 0) {
            workoutCtrl.selectRoutine(state.routines[0]);
          }
          persistAndRender();
        });
        right.appendChild(delBtn);
      }



      card.append(left, right);
      const previous = sessionsByRoutine.get(r.id)||[];
      if (previous.length) renderRoutineHistory(card, r, previous);
      list.appendChild(card);
    });
  }

  function renderBodyPlanSummary(plan, profile) {
    const result = $("body-plan-result");
    result.classList.remove("warning");
    const bodyComposition = plan.bodyFatPercent === null
      ? "<p class=\"muted small-note\">El porcentaje de grasa es opcional y no modifica la estimación de calorías.</p>"
      : `<p><strong>Composición orientativa:</strong> ${plan.fatMassKg} kg de grasa y ${plan.leanMassKg} kg de masa libre de grasa, a partir de ${plan.bodyFatPercent}% autodeclarado. Puede variar según el método de medición.</p>`;
    const meals = [
      "<strong>Desayuno:</strong> avena con leche o yogur y fruta; añade huevo si te apetece.",
      "<strong>Almuerzo:</strong> pollo, pescado o legumbres; arroz o papa; verduras y aguacate.",
      "<strong>Refrigerio:</strong> fruta con yogur, queso fresco o frutos secos.",
      "<strong>Cena:</strong> atún, huevo o lentejas con tortilla de maíz y ensalada."
    ];
    result.innerHTML = `<strong>Mantenimiento estimado:</strong> ${window.VitaCaloriePlanner.formatRange(plan.maintenanceMin, plan.maintenanceMax)}<br><strong>${profile.goal === "deficit" ? "Déficit moderado (10%)" : "Recomposición cerca de mantenimiento"}:</strong> ${window.VitaCaloriePlanner.formatRange(plan.targetMin, plan.targetMax)}<br><strong>IMC calculado:</strong> ${plan.bmi} (${plan.bmiCategory}; no distingue grasa y músculo). ${bodyComposition}<p><strong>Proteína orientativa:</strong> ${plan.proteinLow}–${plan.proteinHigh} g/día ${plan.strengthTraining ? "con entrenamiento de fuerza" : "según peso y objetivo"}.</p><p class="muted small-note">El IMC y la grasa corporal no son diagnósticos. Mifflin estima el gasto; la ingesta real puede diferir. Ajusta porciones a tu meta y preferencias.</p><h4>Menú de ejemplo · ajusta las porciones</h4><ul class="sample-meals">${meals.map((meal) => `<li>${meal}</li>`).join("")}</ul><p class="small muted">Referencias: <a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noopener noreferrer">Mifflin et al. (1990)</a> · <a href="https://www.niddk.nih.gov/bwp" target="_blank" rel="noopener noreferrer">NIDDK Body Weight Planner</a>.</p><button id="apply-body-target" class="btn btn-primary btn-sm" type="button">Usar ${plan.applyTarget} kcal como meta</button>`;
    $("apply-body-target").addEventListener("click", () => {
      state.calories.goalKcal = plan.applyTarget;
      showToast(`Meta diaria actualizada a ${plan.applyTarget} kcal (editable).`);
      persistAndRender();
    });
  }

  const zodiac = {
  "Aries": [
    "Fuego",
    "Se lanza a explorar en cuanto ve un camino nuevo. Le encantan los retos cortos con un final claro."
  ],
  "Tauro": [
    "Tierra",
    "Busca un lugar tranquilo y vuelve a él cada día. Disfruta de las pequeñas rutinas que ya conoce."
  ],
  "Géminis": [
    "Aire",
    "Todo despierta su curiosidad. Alterna juegos y aprende observando cómo resuelves cada reto."
  ],
  "Cáncer": [
    "Agua",
    "Es atento y protector. Después de una aventura se queda cerca de su compañero para descansar."
  ],
  "Leo": [
    "Fuego",
    "Celebra cada victoria con entusiasmo. Cuando alguien duda, es el primero en animarle a seguir."
  ],
  "Virgo": [
    "Tierra",
    "Observa hasta el detalle más pequeño. Se toma su tiempo para aprender bien cada movimiento."
  ],
  "Libra": [
    "Aire",
    "Prefiere los juegos en pareja. Escucha a sus compañeros y encuentra un ritmo que les sirva a ambos."
  ],
  "Escorpio": [
    "Agua",
    "Explora en silencio antes de actuar. Cuando elige una misión, la sigue con paciencia."
  ],
  "Sagitario": [
    "Fuego",
    "Siempre quiere saber qué hay al otro lado del sendero. Las rutas nuevas le despiertan el ánimo."
  ],
  "Capricornio": [
    "Tierra",
    "Avanza paso a paso y recuerda el camino. Le gusta ver cuánto ha mejorado desde su primera misión."
  ],
  "Acuario": [
    "Aire",
    "Inventa maneras inesperadas de jugar. Su momento favorito llega cuando puede probar una idea propia."
  ],
  "Piscis": [
    "Agua",
    "Se detiene a mirar los reflejos del agua. Es imaginativo y convierte una caminata breve en una aventura."
  ]
};
  function starProfile() {
    return Object.hasOwn(zodiac, state.companion.sign) ? zodiac[state.companion.sign] : null;
  }

  function renderCompanion() {
    const comp = state.companion;
    if (!Array.isArray(comp.unlockedSpecies)) comp.unlockedSpecies = ["sprout", "fox", "dragon"];
    if (!comp.petNames || typeof comp.petNames !== "object") comp.petNames = { sprout: "Lumi" };
    comp.species = comp.species || "sprout";
    comp.perSpeciesXp = comp.perSpeciesXp || { [comp.species]: Math.max(0, Number(comp.xp) || 0) };
    comp.xp = Math.max(0, Number(comp.perSpeciesXp[comp.species]) || 0);
    comp.name = comp.petNames[comp.species] || comp.name || "Lumi";
    const creature = window.VitaCompanion.getCreatureInfo(comp.species);
    const info = getStageInfo(comp.xp);
    const stageText = `Nivel ${info.current.level} · ${info.current.name}`;

    // Dashboard hero
    $("today-pet-xp").textContent = info.next ? "A " + comp.name + " le faltan " + info.missingXp + " XP para evolucionar." : comp.name + " alcanzó su forma máxima.";
    $("dash-comp-name").textContent = comp.name;
    $("dash-comp-stage").textContent = stageText;
    $("dash-comp-speech").textContent = `"${comp.lastMessage}"`;
    $("dash-comp-xp-text").textContent = info.next
      ? `${comp.xp} / ${info.next.minXp} XP`
      : `${comp.xp} XP (Nivel Máximo)`;
    $("dash-comp-xp-bar").style.width = `${info.progressPct}%`;
    const journey=window.VitaCompanion.ascension(comp);
    const gift=journey.awards.find(x=>x.earned&&x.id===comp.gift)?.id;
    $("asc-badge").textContent="Rango "+journey.rank;
    $("asc-days").textContent=journey.days+(journey.days===1?" día":" días")+" con misiones reclamadas · sin exigir días seguidos";
    const collection=$("asc-gifts");
    collection.replaceChildren();
    for(const item of journey.awards){
      const btn=document.createElement("button");
      btn.className="chip-btn";btn.type="button";btn.disabled=!item.earned;
      btn.textContent=item.title+(item.earned?gift===item.id?" · quitar":" · equipar":" · "+journey.days+"/"+item.days);
      btn.setAttribute("aria-pressed",String(item.id===gift));
      btn.onclick=()=>{comp.gift=gift===item.id?"":item.id;persistAndRender()};
      collection.append(btn);
    }
    const compOpts = { gift, element: Expedition.chosenForm(comp)||starProfile()?.[0], species: comp.species || "sprout", accessory: comp.accessory || "none" };
    window.Lumina.orbit(info.current.level);
    $("dash-companion-svg").dataset.feeling=state.workoutsCompletedToday>0?"proud":state.sharedWorkout?.status==="running"?"focus":"relaxed";
    // Preserve the live SVG and its animation when only counters change.
    const appearance=JSON.stringify([info.current.level,comp.palette,compOpts]);
    for(const [id,prefix] of [["dash-companion-svg","dash"],["guide-avatar","guide"],["main-companion-svg","main"]]){
      const host=$(id);
      if(host.dataset.appearance===appearance && host.firstElementChild)continue;
      const live=host.querySelector("#arc-pet");
      host.innerHTML=renderSvg(comp.xp,comp.palette,prefix,compOpts);
      if(live)host.prepend(live);
      host.dataset.appearance=appearance;
    }
    $("guide-name").textContent=comp.name+" · Tu guía";
    // Main Companion tab
    $("comp-name-heading").textContent = comp.name;
    $("comp-stage-chip").textContent = stageText;
    $("comp-element-badge").textContent = `Elemento ${compOpts.element || creature.element}`;
    $("pet-collection-count").textContent = `Colección: ${comp.unlockedSpecies.length} criatura(s). Cada una evoluciona con su propio XP.`;
    $("companion-palettes").closest(".palette-picker").hidden = Boolean(starProfile());
    document.documentElement.dataset.element = starProfile()?.[0] || "";
    $("star-sign").value = starProfile() ? comp.sign : "";
    $("star-reading").textContent = starProfile() ? "Personalidad de " + comp.name + " · " + starProfile()[1] : "Elige tu signo para descubrir la afinidad y la personalidad de tu compañero en el juego.";
    $("comp-mood-badge").textContent = getMood(state);
    $("comp-affection-label").textContent = `Cariño: ${comp.affection || 0}`;

    $("comp-speech-bubble").textContent = `"${comp.lastMessage}"`;
    $("comp-xp-label").textContent = `${comp.xp} XP · ${comp.name}`;
    $("comp-next-level-label").textContent = info.next
      ? `Faltan ${info.missingXp} pts para ${info.next.name}`
      : "¡Forma máxima alcanzada!";
    $("comp-xp-bar").style.width = `${info.progressPct}%`;
    $("comp-wallet-badge").textContent = `${state.pointsBank} pts disponibles`;

    $("attr-vitality").textContent = comp.stats.vitality || 1;
    $("attr-strength").textContent = comp.stats.strength || 1;
    $("attr-discipline").textContent = comp.stats.discipline || 1;

    document.querySelectorAll("#companion-palettes .swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.palette === comp.palette);
    });

    document.querySelectorAll("#species-selector .chip-btn").forEach((btn) => {
      const item = window.VitaCompanion.getCreatureInfo(btn.dataset.species);
      const owned = !item.cost||comp.unlockedSpecies.includes(btn.dataset.species);
      btn.classList.toggle("active", btn.dataset.species === (comp.species || "sprout"));
      btn.classList.toggle("locked", !owned);
      btn.disabled = !owned && (state.pointsBank || 0) < item.cost;
      btn.textContent=owned?item.name:item.name+" · "+item.cost+" pts";
      const portrait=new Image();portrait.alt="";portrait.src="icons/lumi-"+encodeURIComponent(btn.dataset.species)+".webp";
      btn.prepend(portrait);
      btn.setAttribute("aria-pressed",String(btn.classList.contains("active")));
      btn.title = owned ? `Afinidad elemental: ${starProfile()?.[0] || item.element}` : `Desbloquear por ${item.cost} puntos`;
    });

    renderAccessorySelector(info.current.level);
    renderCompanionQuest(info.current.level);

    const hasPoints = state.pointsBank > 0;
    document.querySelectorAll(".transfer-btn").forEach((btn) => {
      btn.disabled = !hasPoints;
    });

    // Evolution roadmap
    const roadmap = $("evolution-roadmap");
    roadmap.innerHTML = "";
    STAGES.forEach((st) => {
      const unlocked = comp.xp >= st.minXp;
      const isCurrent = info.current.level === st.level;
      const div = document.createElement("div");
      div.className = `evo-step${unlocked ? " unlocked" : ""}${isCurrent ? " current" : ""}`;
      div.innerHTML = `
        <div>
          <strong>Nivel ${st.level} · ${st.name}</strong>
          <div class="muted" style="font-size:0.78rem">${st.desc}</div>
        </div>
        <span class="badge">${st.minXp} XP</span>
      `;
      roadmap.appendChild(div);
    });
  }

  function renderAccessorySelector(currentLevel) {
    const comp = state.companion;
    if (!Array.isArray(comp.unlockedAccessories)) {
      comp.unlockedAccessories = ["none", "glasses", "cap", "bow"];
    }
    const container = $("accessory-selector");
    container.innerHTML = "";

    const stock=$("arc-stock");
    stock.replaceChildren();
    $("arc-wallet").textContent=(state.pointsBank||0)+" pts";
    $("arc-sale").textContent="";
    ACCESSORIES.forEach((acc) => {
      const unlocked = comp.unlockedAccessories.includes(acc.id) || (acc.cost === 0 && currentLevel >= acc.minLevel);
      if (unlocked && !comp.unlockedAccessories.includes(acc.id)) {
        comp.unlockedAccessories.push(acc.id);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chip-btn${(comp.accessory || "none") === acc.id ? " active" : ""}`;
      btn.textContent = unlocked ? `${acc.icon} ${acc.label}` : `🔒 ${acc.icon} ${acc.label} (${acc.cost} pts · nivel ${acc.minLevel})`;
      btn.addEventListener("click", () => {
        if (unlocked) {
          comp.accessory = acc.id;
          persistAndRender();
          return;
        }
        if ((state.pointsBank || 0) < acc.cost) {
          showToast(`Necesitas ${acc.cost} pts y nivel ${acc.minLevel} para ${acc.label}.`);
          return;
        }
        if (currentLevel < acc.minLevel) { showToast(`Alcanza el nivel ${acc.minLevel} para desbloquear ${acc.label}.`); return; }
        state.pointsBank -= acc.cost;
        comp.unlockedAccessories.push(acc.id);
        comp.accessory = acc.id;
        window.VitaAudio.go(state.soundEnabled);
        showToast(`🎁 ¡Desbloqueaste y equipaste ${acc.icon} ${acc.label}!`);
        persistAndRender();
      });
      container.appendChild(btn);
      const offer=document.createElement("button");
      offer.type="button";
      offer.dataset.item=acc.id;
      const worn=comp.accessory===acc.id;
      const action=worn?"En uso":unlocked?"Usar":currentLevel<acc.minLevel?"Nivel "+acc.minLevel:acc.cost+" pts";
      offer.textContent=acc.icon+" "+acc.label+" · "+action;
      offer.disabled=worn||(!unlocked&&(currentLevel<acc.minLevel||(state.pointsBank||0)<acc.cost));
      offer.onclick=()=>{
        if(!stock.contains(offer)||state.companion!==comp)return;
        if(!unlocked&&offer.dataset.confirm!=="yes"){
          offer.dataset.original=offer.textContent;
          offer.dataset.confirm="yes";
          offer.textContent="Comprar "+acc.label+" · "+acc.cost+" pts";
          return;
        }
        btn.click();
        if(state.companion.accessory===acc.id){
          $("arc-sale").textContent=acc.id==="none"?"Sin accesorio":acc.label+" equipado";
          $("ce-pet").innerHTML=renderSvg(comp.xp,comp.palette,"celestia",{species:comp.species,accessory:comp.accessory,element:$("ce-form").value});
        }
      };
      stock.append(offer);
    });
  }

  function spawnFloatingHearts(emojiChar) {
    if (state.reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const host = $("arena-sparkles");
    for (let i = 0; i < 6; i++) {
      const el = document.createElement("span");
      el.className = "floating-heart";
      el.textContent = emojiChar || "💖";
      el.style.left = `${20 + Math.random() * 60}%`;
      el.style.bottom = `${25 + Math.random() * 25}%`;
      el.style.animationDelay = `${i * 0.08}s`;
      host.appendChild(el);
      setTimeout(() => el.remove(), 1300);
    }
  }

  function stopMinigame() {
    if (minigameTimerId) { clearInterval(minigameTimerId); minigameTimerId = null; }
    if (minigameSpawnId) { clearInterval(minigameSpawnId); minigameSpawnId = null; }
    $("minigame-layer").classList.add("hidden");
    $("minigame-field").innerHTML = "";
  }

  function startMinigame() {
    stopMinigame();
    const layer = $("minigame-layer");
    const field = $("minigame-field");
    layer.classList.remove("hidden");

    let timeLeft = 15;
    let score = 0;
    $("minigame-timer").textContent = `${timeLeft}s`;
    $("minigame-score").textContent = `${score} pts`;

    const creature = window.VitaCompanion.getCreatureInfo(state.companion.species);
    const elementOrb = { Planta: "🍃", Fuego: "🔥", Rayo: "⚡", Agua: "💧", Tierra: "🌿", Aire: "🌀" }[starProfile()?.[0] || creature.element] || "⭐";
    const icons = [elementOrb, "⭐", "🍎", "💧"];
    function spawnOrb() {
      const orb = document.createElement("button");
      orb.type = "button";
      orb.className = "minigame-orb";
      orb.textContent = icons[Math.floor(Math.random() * icons.length)];
      orb.style.left = `${8 + Math.random() * 76}%`;
      orb.style.top = `${8 + Math.random() * 72}%`;
      orb.addEventListener("click", () => {
        score += 1;
        $("minigame-score").textContent = `${score} pts`;
        window.VitaAudio.tick(state.soundEnabled);
        orb.remove();
      });
      field.appendChild(orb);
      setTimeout(() => { if (orb.parentNode) orb.remove(); }, 1500);
    }

    spawnOrb();
    minigameSpawnId = setInterval(spawnOrb, 650);
    minigameTimerId = setInterval(() => {
      timeLeft -= 1;
      $("minigame-timer").textContent = `${timeLeft}s`;
      if (timeLeft <= 0) {
        stopMinigame();
        completeCompanionQuest("game");
        const dailyCap = 15;
        const alreadyEarned = state.companion.minigamePointsToday || 0;
        const remainingCap = Math.max(0, dailyCap - alreadyEarned);
        const bonus = Math.min(remainingCap, Math.max(1, Math.round(score / 2)));

        if (bonus > 0) {
          state.companion.minigamePointsToday = alreadyEarned + bonus;
          earnPoints(bonus, "Mini-juego de energía");
          state.companion.lastMessage = `¡Qué reflejos! Atrapamos ${score} orbes y ganaste +${bonus} pts.`;
        } else {
          state.companion.lastMessage = `¡Partida genial (${score} orbes)! Ya completaste el bono diario de mini-juego.`;
          showToast(`🎮 ¡${score} orbes atrapados! (Bono diario ya completado hoy)`);
        }
        window.VitaAudio.victory(state.soundEnabled);
        persistAndRender();
      }
    }, 1000);
  }

  // ---------------- BARCODE & CAMERA SCANNER ----------------
  let cameraRequest=0,lookupRequest=0;
  function stopCameraScanner() {
    cameraRequest++;
    $("start-camera-btn").disabled=false;
    if (barcodeLoopId) {
      cancelAnimationFrame(barcodeLoopId);
      barcodeLoopId = null;
    }
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    const video = $("barcode-video");
    if (video) video.srcObject = null;
    $("scanner-viewport").classList.remove("scanning");
    $("start-camera-btn").classList.remove("hidden");
    $("stop-camera-btn").classList.add("hidden");
    $("scanner-status-text").textContent = "Cámara en espera";
  }

  async function startCameraScanner() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("Este navegador no permite acceso a la cámara. Ingresa el código manualmente.");
      return;
    }
    if(!("BarcodeDetector" in window)){
      $("scanner-status-text").textContent="Lectura automática no disponible. Escribe el código del envase.";
      $("barcode-manual-input").focus();
      return;
    }
    stopCameraScanner();
    const request=cameraRequest;
    $("start-camera-btn").disabled=true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } }
      });
      if(request!==cameraRequest || document.hidden){
        stream.getTracks().forEach(t=>t.stop());
        return;
      }
      cameraStream=stream;
      const video = $("barcode-video");
      video.srcObject = cameraStream;
      await video.play();
      if(request!==cameraRequest)return;
      $("scanner-viewport").classList.add("scanning");
      $("start-camera-btn").classList.add("hidden");
      $("stop-camera-btn").classList.remove("hidden");

      $("scanner-status-text").textContent = "Apunta al código de barras...";
      const detector = new window.BarcodeDetector({
        formats: ["ean_13", "ean_8", "upc_a"]
      });

      let lastCheck = 0;
      async function scanFrame(ts) {
        if (!cameraStream || request!==cameraRequest) return;
        if (ts - lastCheck > 320 && video.readyState >= 2) {
          lastCheck = ts;
          try {
            const barcodes = await detector.detect(video);
            if(request!==cameraRequest)return;
            if (barcodes && barcodes.length > 0) {
              const code = barcodes[0].rawValue;
              window.VitaAudio.go(state.soundEnabled);
              $("barcode-manual-input").value = code;
              stopCameraScanner();
              lookupBarcode(code);
              return;
            }
          } catch (_) {
            // Ignorar error de cuadro individual
          }
        }
        if(request===cameraRequest)barcodeLoopId = requestAnimationFrame(scanFrame);
      }
      barcodeLoopId = requestAnimationFrame(scanFrame);
    } catch (err) {
      if(request!==cameraRequest)return;
      showToast("No se pudo abrir la cámara (permiso denegado o sin cámara).");
      stopCameraScanner();
    }
  }

  function updateBarcodePreview() {
    if (!scannedProduct) return;
    const grams = Math.max(1, Number($("bc-grams").value) || 100);
    const factor = grams / 100;
    if (!Number.isFinite(scannedProduct.kcal100)) {
      $("bc-nutrition-preview").textContent = "La base no informa calorías para este producto. Revisa la etiqueta antes de registrarlo.";
      return;
    }
    const kcal = Math.round(scannedProduct.kcal100 * factor);
    const p = (scannedProduct.prot100 * factor).toFixed(1);
    const c = (scannedProduct.carbs100 * factor).toFixed(1);
    const f = (scannedProduct.fat100 * factor).toFixed(1);
    $("bc-nutrition-preview").textContent = `Para ${grams} g: ${kcal} kcal · Prot ${p}g · Carb ${c}g · Grasas ${f}g`;
  }

  window.addEventListener("vitaquest:profile-selected",()=>{
    resetDish();
    $("food-undo").hidden=true;
    ++lookupRequest;
    scannedProduct=null;
    $("barcode-result-card").classList.add("hidden");
    $("barcode-manual-input").value="";
    $("scanner-status-text").textContent="";
    stopCameraScanner();
  });
  async function lookupBarcode(rawCode) {
    const query=++lookupRequest;
    scannedProduct=null;
    $("barcode-result-card").classList.add("hidden");
    const code = String(rawCode || "").replace(/[\s-]/g, "");
    if (!code) {
      showToast("Ingresa un código de barras numérico válido.");
      return;
    }
    if (!/^\d+$/.test(code)||![8, 12, 13, 14].includes(code.length) || !hasValidGtinCheckDigit(code)) {
      showToast("Código GTIN/EAN/UPC inválido. Revisa los dígitos e inténtalo otra vez.");
      $("scanner-status-text").textContent = "Código no válido";
      return;
    }

    $("scanner-status-text").textContent = `Buscando ${code}...`;

    const saved=state.calories.pantryItems.find(item=>item.barcode===code&&["kcal100","prot100","carbs100","fat100"].every(k=>Number.isFinite(item[k])));
    if(saved){
      const {name,kcal100,prot100,carbs100,fat100}=saved;
      scannedProduct={name,barcode:code,kcal100,prot100,carbs100,fat100,image:""};
      renderScannedProduct();
      $("bc-source").textContent="Etiqueta guardada en este perfil. Comprueba que coincida con el envase actual.";
      $("scanner-status-text").textContent="Producto de tu despensa · sin consulta externa";
      return;
    }
    if (BARCODE_PRESETS[code]) {
      scannedProduct = { ...BARCODE_PRESETS[code],barcode:code, image: "" };
      renderScannedProduct();
      $("scanner-status-text").textContent = "Producto encontrado";
      return;
    }

    try {
      const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`);
      const data = await resp.json();
      if(query!==lookupRequest)return;
      if (data && data.status === 1 && data.product) {
        const prod = data.product;
        const n = prod.nutriments || {};
        const kcalValue = n["energy-kcal_100g"] ?? n["energy-kcal"];
        const kcal100 = kcalValue == null || kcalValue === "" ? null : Number(kcalValue);
        scannedProduct = {
          name: prod.product_name || prod.generic_name || `Producto ${code}`,
          brand: prod.brands || "Open Food Facts",
          barcode: code,
          image: prod.image_front_small_url || "",
          kcal100: Number.isFinite(kcal100) ? kcal100 : null,
          prot100: Number(n.proteins_100g || 0),
          carbs100: Number(n.carbohydrates_100g || 0),
          fat100: Number(n.fat_100g || 0)
        };
        renderScannedProduct();
        $("bc-source").textContent = `Fuente: Open Food Facts (base colaborativa). Prefijo ${code.startsWith("786") ? "GS1 Ecuador; no indica origen de fabricación. " : ""}Confirma los valores en la etiqueta.`;
        $("scanner-status-text").textContent = "Producto encontrado";
      } else {
        showToast(`No encontramos el código ${code}. Puedes agregarlo en "Personalizado".`);
        $("scanner-status-text").textContent = "No encontrado";
      }
    } catch (_) {
      if(query!==lookupRequest)return;
      showToast("Sin conexión a Open Food Facts. Usa los ejemplos rápidos o 'Personalizado'.");
      $("scanner-status-text").textContent = "Error de consulta";
    }
  }

  function hasValidGtinCheckDigit(code) {
    const body = code.slice(0, -1).split("").reverse().map(Number);
    const sum = body.reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(code.at(-1));
  }

  function renderScannedProduct() {
    if (!scannedProduct) return;
    $("barcode-result-card").classList.remove("hidden");
    $("bc-name").textContent = scannedProduct.name;
    $("bc-brand").textContent = scannedProduct.brand || "";
    const img = $("bc-img");
    if (scannedProduct.image) {
      img.src = scannedProduct.image;
      img.classList.remove("hidden");
    } else {
      img.classList.add("hidden");
    }
    $("bc-source").textContent = Object.values(BARCODE_PRESETS).some((product) => product.name === scannedProduct.name)
      ? "Fuente: ejemplo integrado en VitaQuest."
      : `Fuente: Open Food Facts (base colaborativa). ${scannedProduct.barcode?.startsWith("786") ? "Prefijo GS1 Ecuador; no indica origen de fabricación. " : ""}Confirma los datos en la etiqueta.`;
    $("bc-grams").value = "100";
    updateBarcodePreview();
  }

  function renderRank() {
    if (!window.VitaStore?.getWeeklyRank) return;
    const { summary, score, rank } = window.VitaStore.getWeeklyRank(state);
    const nameEl = $("rank-name");
    if (!nameEl) return;
    nameEl.textContent = rank.name;
    $("rank-chip").textContent = `${score} pts semana`;
    $("rank-subtitle").textContent = "Sube por días activos y rutinas esta semana (consistencia, no peso).";
    $("rank-bar").style.width = `${rank.progressPct}%`;
    $("rank-progress-label").textContent = rank.next ? `${score} / ${rank.next.min} para ${rank.next.name}` : `${score} pts · rango máximo`;
    $("rank-next-label").textContent = `Semana ${window.VitaStore.getIsoWeekKey(new Date())}`;
    $("rank-active-days").textContent = summary.activeDays;
    $("rank-workouts").textContent = summary.workouts;
    $("rank-water-days").textContent = summary.waterDays;
    if (window.VitaLeaderboard && navigator.onLine) window.VitaLeaderboard.refresh(state);
  }

  function renderMissions() {
    const paused=state.companion.pauseDate===window.VitaStore.getTodayKey();
    $("pause-record").disabled=paused;
    $("pause-record").textContent=paused?"Pausa registrada hoy":"He hecho una pausa";
    $("pause-record").onclick=()=>{
      state.companion.pauseDate=window.VitaStore.getTodayKey();
      persistAndRender();
    };
    const badges=state.companion.badges||{};
    $("pause-badges").textContent=[badges.pause?"✦ Tiempo para mí":"",badges.week_balance?"✦ Ritmo propio":""].filter(Boolean).join(" · ")||"Reclama las misiones para desbloquear insignias.";
    const host = $("missions-list");
    if (!host || !window.VitaStore?.buildDailyMissions) return;
    window.VitaStore.ensureMissionState(state);
    const weekly = window.VitaStore.getWeeklyRank(state);
    const missions = window.VitaStore.buildDailyMissions(state);
    const badge = $("missions-rank-badge");
    if (badge) badge.textContent = `Constancia · ${weekly.rank.name}`;
    host.innerHTML = "";
    function priority(m){
      if(state.companion.missions.claimed?.[m.kind+":"+m.id])return 3;
      return window.VitaStore.getMissionProgress(state,m,weekly.summary)>=m.target?0:m.kind==="daily"?1:2;
    }
    missions.slice().sort((a,b)=>priority(a)-priority(b)).forEach((m) => {
      const progress = window.VitaStore.getMissionProgress(state, m, weekly.summary);
      const done = progress >= m.target;
      const claimKey = `${m.kind}:${m.id}`;
      const claimed = Boolean(state.companion?.missions?.claimed?.[claimKey]);
      const row = document.createElement("div");
      row.className = `mission-row ${done ? "done" : ""} ${claimed ? "claimed" : ""}`;
      const pct = Math.min(100, Math.round((progress / m.target) * 100));
      const btnLabel = claimed ? "Reclamado" : (done ? "Reclamar" : `${progress}/${m.target}`);
      row.innerHTML = `
        <div class="mission-main">
          <div class="mission-title-row"><strong>${m.title}</strong><span class="badge">${m.kind === "daily" ? "Diaria" : "Semanal"}</span></div>
          <p class="muted">${m.desc}</p>
          <div class="progress-track sm"><div class="progress-fill" style="width:${pct}%"></div></div>
          <small class="muted">Recompensa: +${m.rewardXp} XP · +${m.rewardPoints} pts</small>
        </div>
        <button class="btn btn-secondary btn-sm mission-claim-btn" data-claim-mission="${m.id}" ${claimed || !done ? "disabled" : ""}>${btnLabel}</button>`;
      host.appendChild(row);
    });
  }

  function renderTimePick() {
    const budget = Number(document.querySelector('input[name="time-budget"]:checked').value) * 60;
    const gear = $("time-gear").value;
    const last = (state.routineSessions || []).slice().sort((a,b) => Date.parse(b.completedAt)-Date.parse(a.completedAt))[0];
    const running = ["paused","running"].includes(state.sharedWorkout?.status);
    const choices = state.routines.map(r => ({routine:r, seconds:workoutCtrl.getTotalDurationSec(r)}))
      .filter(({routine:r,seconds}) => seconds > 0 && seconds <= budget && (r.equipment === gear || (r.equipment || "none") === "none"))
      .sort((a,b) => Number(a.routine.id===last?.routineId)-Number(b.routine.id===last?.routineId) ||
        Number(b.routine.equipment===gear)-Number(a.routine.equipment===gear) || b.seconds-a.seconds);
    const pick = choices[0];
    const active = running && state.routines.find(r=>r.id===state.sharedWorkout.routineId);
    $("time-name").textContent = active ? active.name : pick?.routine.name || "Sin coincidencias";
    $("next-title").textContent=running?active?.name||"Volver a mi sesión":state.workoutsCompletedToday?"Explorar rutinas":$("time-name").textContent;
    $("next-caption").textContent=running?(state.sharedWorkout.status==="paused"?"Sesión en pausa":"Sesión en curso"):state.workoutsCompletedToday?"Para otro día":"Entrenamiento sugerido";
    $("time-detail").textContent = active ? "Ya tienes una sesión en curso." : pick ?
      formatMMSS(pick.seconds) + " con descansos · " + pick.routine.level : "Prueba con más minutos u otro equipo.";
    const btn = $("time-open");
    btn.textContent = active ? "Volver a mi sesión" : "Preparar rutina";
    btn.disabled = !active && !pick;
    btn.onclick = () => {
      if (!active && pick) workoutCtrl.selectRoutine(pick.routine);
      switchTab("workouts");
      showWorkoutView("timer");
      $("timer-stage").scrollIntoView({block:"center"});
    };
  }

  function foodSymbol(name){
    const groups=[[/avena|trigo|cereal|harina/i,"🌾"],[/arroz/i,"🍚"],[/huevo/i,"🥚"],[/lenteja|fr[ée]jol|menestra|garbanzo/i,"🫘"],[/pollo/i,"🍗"],[/leche|yogur/i,"🥛"],[/plátano|banan/i,"🍌"],[/queso/i,"🧀"],[/tomate/i,"🍅"],[/papa|patata/i,"🥔"],[/pescado|atún/i,"🐟"],[/pan /i,"🍞"],[/manzana/i,"🍎"],[/aguacate/i,"🥑"]];
    return groups.find(([pattern])=>pattern.test(name))?.[1]||"🍽️";
  }
  function plateView(host,items,serves=1){
    host.replaceChildren();
    const valid=items.filter(x=>Number.isFinite(x.grams)&&x.grams>0);
    const sum=valid.reduce((n,x)=>n+x.grams,0);
    host.hidden=!sum||!Number.isFinite(sum)||!Number.isInteger(serves)||serves<1||serves>30;
    if(host.hidden)return;
    const dish=document.createElement("div"),key=document.createElement("div");
    host.className="dish-view";
    const grams=n=>Number((n/serves).toFixed(1))+" g";
    const slices=valid.length>4?[...valid.slice(0,3),{name:"Otros",grams:valid.slice(3).reduce((n,x)=>n+x.grams,0)}]:valid;
    let offset=0;
    const colors=["#ffcd78","#86d6bd","#ff948a","#ad9aff"];
    const stops=slices.map((x,i)=>{
      const row=document.createElement("div");
      row.style.setProperty("--slice",colors[i]);
      row.textContent=x.name+" · "+grams(x.grams);
      key.append(row);
      const start=offset;
      offset+=100*x.grams/sum;
      return colors[i]+" "+start+"% "+offset+"%";
    });
    dish.style.background="conic-gradient("+stops.join(",")+")";
    const weight=document.createElement("b");
    weight.textContent=grams(sum);dish.append(weight);
    const title=document.createElement("strong");
    title.textContent=host.id==="plate-visual"?"Peso del plato":"Por porción";
    key.prepend(title);
    host.append(dish,key);
  }
  function kitchen(){
    const $=id=>document.getElementById("recipe-"+id);
    const draft=[];
    const recipes=()=>state.calories.recipes||[];
    const selected=()=>recipes().find(x=>x.id===$("pick").value);
    const pick=(node,options)=>{
      const old=node.value;
      node.replaceChildren(...options);
      if(options.some(x=>x.value===old))node.value=old;
    };
    const line=(parent,text,remove)=>{
      const row=document.createElement("div");
      row.className="ingredient";
      row.textContent=text;
      if(remove){
        const b=document.createElement("button");
        b.className="chip-btn";b.type="button";b.textContent="Quitar";b.onclick=remove;
        row.append(b);
      }
      parent.append(row);
    };
    function previewDraft(){
      const serves=$("serves").valueAsNumber;
      plateView($("preview"),draft,serves);
      if($("preview").hidden)return;
      const info=document.createElement("strong");
      const nutrients=VitaInsights.serving({items:draft,serves});
      info.textContent="≈ "+Math.round(nutrients.kcal)+" kcal · "+nutrients.prot.toFixed(1)+" g de proteína";
      $("preview").append(info);
    }
    document.getElementById("recipe-serves").addEventListener("input",previewDraft);
    function draftView(){
      previewDraft();
      $("draft").replaceChildren();
      draft.forEach((x,i)=>line($("draft"),x.name+" · "+x.grams+" g",()=>{draft.splice(i,1);draftView()}));
      $("error").textContent="";
    }
    let planKey="",checked=new Set(),completedGoods=new Set(),goodsOwner;
    function planView(days,week,ready){
      ready=ready.filter(({recipe})=>[recipe,...recipe.items].every(item=>window.vqAtlas?.allowed(item.name)!==false));
      if(!ready.length&&!$("tip").textContent)$("tip").textContent="Ninguna receta disponible coincide con tus filtros.";
      const r=selected(),owner=VitaStore.localScope();
      const key=JSON.stringify([owner,days[0],r?.id]);
      if(planKey!==key){checked.clear();planKey=key}
      if(goodsOwner!==owner){completedGoods.clear();goodsOwner=owner;$("mine").value="1"}
      const shelf=$("ready");
      shelf.replaceChildren();
      const urgent=$("urgent");
      urgent.hidden=!ready.some(x=>x.expiry);
      urgent.setAttribute("aria-pressed","false");
      urgent.onclick=()=>{
        const on=urgent.getAttribute("aria-pressed")!=="true";
        urgent.setAttribute("aria-pressed",String(on));
        for(const button of shelf.children)button.hidden=on&&!button.dataset.expiry;
      };
      const focus=$("focus");
      if(focus.dataset.owner!==owner){focus.value="balance";focus.dataset.owner=owner}
      focus.onchange=()=>planView(days,week,ready);
      $("sort").hidden=!ready.length;
      const nutrient=focus.value;
      const targets=VitaInsights.dailyTargets(state.calories),totals=getCalorieTotals();
      const balance=nutrient==="balance"?VitaInsights.balancedRecipes(ready,targets,totals):null;
      const ranked=balance?.rows||ready.map(item=>({...item,value:VitaInsights.serving(item.recipe)[nutrient]}));
      $("match").textContent="";
      if(balance&&ready.length){
        $("match").textContent=balance.active?"Según tus kcal y nutrientes pendientes.":"Orden por caducidad.";
      }else if(nutrient&&ready.length){
        const gap=Math.max(0,targets[nutrient]-totals[nutrient]);
        if(gap)ranked.sort((a,b)=>Math.abs(a.value-gap)-Math.abs(b.value-gap));
        $("match").textContent=gap?"Faltan "+gap.toFixed(1)+" g · Primero la porción más cercana.":"Objetivo alcanzado · Orden por caducidad.";
      }
      for(const {recipe,expiry,grams,value,portion} of ranked){
        const b=document.createElement("button"),caption=document.createElement("small");
        b.type="button"; b.textContent=recipe.name;
        b.dataset.expiry=expiry;
        caption.textContent=expiry?"Aprovecha "+grams+" g · "+expiry.split("-").reverse().join("/"):"Ingredientes disponibles";
        if(balance)caption.textContent=Math.round(portion.kcal)+" kcal · "+Math.round(portion.prot)+" g proteína"+(expiry?" · "+caption.textContent:"");
        else if(nutrient)caption.textContent=value.toFixed(1)+" g por porción · "+caption.textContent;
        b.append(caption);Lumina.illustrate(b,recipe.items[0].name);
        b.onclick=()=>{$("pick").value=recipe.id;draw();$("pick").focus()};
        shelf.append(b);
      }
      const tray=$("days");
      tray.replaceChildren();
      const update=()=>{
        const qty=$("qty").valueAsNumber,datesToAdd=new Set([$("date").value,...checked]);
        const valid=r&&Number.isInteger(qty)&&qty>=1&&qty<=30;
        $("plan").disabled=!valid;
        const mine=$("mine").valueAsNumber;
        $("mine").max=String(qty);
        const split=valid&&Number.isInteger(2*mine)&&mine>=0&&mine<=qty;
        const portion=n=>n+" porciones · ≈ "+Math.round(n*VitaInsights.serving(r).kcal)+" kcal";
        const personal=split?VitaInsights.serving(r):null;
        $("personal").textContent=split?"Por día (tú / otra persona) · "+["prot","carbs","fat"].map((key,i)=>["proteínas","carbohidratos","grasas"][i]+" "+(personal[key]*mine).toFixed(1)+" / "+(personal[key]*(qty-mine)).toFixed(1)+" g").join(" · "):"";
        $("division").textContent=split?"Tú · "+portion(mine)+" / Otra persona · "+portion(qty-mine):"Elige entre cero y el total en pasos de media porción.";
        for(const b of tray.children){
          b.setAttribute("aria-pressed",String(datesToAdd.has(b.dataset.date)));
          b.disabled=b.dataset.date===$("date").value;
        }
        if(!valid){$("forecast").textContent="Elige de 1 a 30 porciones por día.";return}
        const previous=week.filter(x=>x.recipeId===r.id&&datesToAdd.has(x.date));
        const proposed=week.filter(x=>!previous.includes(x)).concat([...datesToAdd].map(date=>({date,qty,recipeId:r.id})));
        const missing=VitaInsights.supplies(proposed,recipes(),state.calories.pantryItems,days[0]);
        $("forecast").textContent=datesToAdd.size*qty+" porciones de esta receta en los días elegidos. "+
          (previous.length?"Se sustituirán "+previous.length+" cantidades anteriores. ":"")+
          (missing.length?"Para todo el plan faltaría comprar "+missing.join(" / ")+".":"Hay ingredientes para todo el plan.");
      };
      for(const date of days){
        const b=document.createElement("button"),d=new Date(date+"T12:00"),n=document.createElement("b");
        b.type="button";b.dataset.date=date;n.textContent=d.getDate();
        b.append(d.toLocaleDateString("es",{weekday:"short"}).slice(0,2),n);
        b.setAttribute("aria-label",d.toLocaleDateString("es",{dateStyle:"long"}));
        b.onclick=()=>{if(checked.has(date))checked.delete(date);else checked.add(date);update()};
        tray.append(b);
      }
      $("half").onclick=()=>{if($("qty").reportValidity()){$("mine").value=String($("qty").valueAsNumber/2);update()}};
      $("mine").oninput=$("qty").oninput=update;
      $("date").onchange=()=>{checked.clear();update()};
      const empty=days.filter(day=>!week.some(x=>x.date===day));
      $("gaps").hidden=!r||!empty.length;
      $("gaps").textContent="Elegir días sin plan · "+empty.length;
      $("gaps").onclick=()=>{
        if(!empty.length)return;
        $("date").value=empty[0];
        checked=new Set(empty.slice(1));
        update();
      };
      const calendar=$("calendar"),info=$("day-info"),target=$("target");
      target.hidden=true;
      info.textContent=(days.length-empty.length)+" de 7 días con recetas. Toca un día para ver las porciones.";
      calendar.replaceChildren(...days.map(date=>{
        const rows=week.filter(x=>x.date===date);
        const qty=rows.reduce((sum,row)=>sum+row.qty,0);
        const d=new Date(date+"T12:00");
        const b=document.createElement("button"),n=document.createElement("b");
        b.type="button";b.textContent=d.toLocaleDateString("es",{weekday:"short"}).slice(0,2);
        b.setAttribute("aria-label",d.toLocaleDateString("es",{dateStyle:"long"})+" · "+qty+" porciones");
        n.textContent=qty||"–";b.append(n);b.dataset.filled=String(qty>0);
        b.onclick=()=>{
          target.hidden=!r;
          target.onclick=()=>{
            $("date").value=date;
            checked.clear();
            update();
            $("qty").focus();
            $("date").scrollIntoView({block:"center"});
          };
          for(const other of calendar.children)other.setAttribute("aria-pressed",String(other===b));
          info.textContent=d.toLocaleDateString("es",{day:"numeric",month:"short"})+" · "+
            (rows.map(row=>(recipes().find(x=>x.id===row.recipeId)?.name||"Receta no disponible")+" × "+row.qty).join(" / ")||"Sin plan");
        };
        return b;
      }));
      update();
      const missing=VitaInsights.supplies(week,recipes(),state.calories.pantryItems,days[0]);
      const goods=$("goods");
      goods.replaceChildren();
      const storageKey="vq.marked."+owner;
      const pending=$("pending");
      try{
        const saved=JSON.parse(sessionStorage.getItem(storageKey));
        if(saved?.day===days[0]&&Array.isArray(saved.items))completedGoods=new Set(saved.items);
        else completedGoods.clear();
      }catch{}
      completedGoods=new Set(missing.filter(x=>completedGoods.has(x)));
      let filtered=false;
      function showGoods(){
        const left=missing.length-completedGoods.size;
        if(!left)filtered=false;
        pending.hidden=!missing.length;
        pending.disabled=!left;
        pending.setAttribute("aria-pressed",String(filtered));
        pending.textContent=!left?"Lista completa":filtered?"Ver todo · "+left+" pendientes":"Solo pendientes · "+left;
        for(const label of goods.children)label.hidden=filtered&&label.firstChild.checked;
        $("copy").hidden=!left;
      }
      function saveGoods(){
        if(owner!==VitaStore.localScope())return;
        try{sessionStorage.setItem(storageKey,JSON.stringify({day:days[0],items:[...completedGoods]}))}catch{}
        showGoods();
      }
      pending.onclick=()=>{filtered=!filtered;showGoods()};
      for(const item of missing){
        const label=document.createElement("label"),tick=document.createElement("input");
        tick.type="checkbox";tick.checked=completedGoods.has(item);
        tick.onchange=()=>{
          if(tick.checked)completedGoods.add(item);else completedGoods.delete(item);
          saveGoods();
        };
        label.append(tick,item);goods.append(label);
      }
      saveGoods();
      $("copy").onclick=async()=>{
        if(owner!==VitaStore.localScope())return;
        const text=missing.filter(item=>!completedGoods.has(item)).join("\n");
        if(!text)return showToast("Ya marcaste todos los productos.");
        try{await navigator.clipboard.writeText(text);showToast("Pendientes copiados.")}
        catch{showToast("Selecciona las cantidades de la lista para copiarlas.")}
      };
    }
    function dates(){
      return Array.from({length:7},(_,i)=>{
        const date=new Date();date.setDate(date.getDate()+i);
        return date.toLocaleDateString("sv-SE");
      });
    }
    function draw(){
      $("proposal").replaceChildren();
      const stock=state.calories.pantryItems||[],days=dates(),today=days[0];
      const available=stock.filter(x=>x.qtyG>0&&(!x.expiry||x.expiry>=today));
      pick($("stock"),available.map(x=>new Option(x.name+" · "+x.qtyG+" g"+(x.expiry?" · "+x.expiry:""),x.id)));
      $("add").disabled=!available.length;
      const gallery=$("gallery");
      gallery.hidden=!available.length;
      gallery.replaceChildren();
      function markLot(){
        for(const tile of gallery.children)tile.setAttribute("aria-pressed",String(tile.dataset.lot===$("stock").value));
      }
      $("stock").onchange=markLot;
      for(const item of available.slice(0,8)){
        const tile=document.createElement("button");
        tile.type="button";tile.dataset.lot=item.id;
        const icon=document.createElement("span");
        icon.setAttribute("aria-hidden","true");icon.textContent=foodSymbol(item.name);
        const amount=document.createElement("small");
        amount.textContent=item.qtyG+" g"+(item.expiry?" · "+item.expiry.slice(5):"");
        tile.append(icon,item.name,amount);
        tile.onclick=()=>{$("stock").value=item.id;markLot();$("grams").focus()};
        gallery.append(tile);
      }
      markLot();
      pick($("date"),days.map(day=>new Option(new Date(day+"T12:00").toLocaleDateString("es-EC",{weekday:"short",day:"numeric"}),day)));
      pick($("pick"),recipes().map(x=>new Option(x.name,x.id)));
      const r=selected();
      $("card").hidden=!r;
      if(r){
        const v=window.VitaInsights.serving(r);
        const {count,missing}=VitaInsights.capacity(r,stock,today);
        $("availability").textContent=count?"Despensa hoy · "+count+(count===1?" porción disponible":" porciones disponibles"):"Para una porción falta "+missing.join(", ");
        const energy=[v.prot*4,v.carbs*4,v.fat*9];
        $("meter").replaceChildren(...energy.map(n=>{
          const bar=document.createElement("i");
          bar.style.flex=String(n);return bar;
        }));
        $("meter").hidden=!energy.some(n=>n>0);
        const sum=energy.reduce((a,b)=>a+b,0);
        $("key").hidden=!sum;
        if(sum)Array.from($("key").children).forEach((el,i)=>{
          el.textContent=["Proteínas","Carbohidratos","Grasas"][i]+" "+Math.round(100*energy[i]/sum)+"%";
        });
        plateView($("visual"),r.items,r.serves);
        $("macros").textContent=Math.round(v.kcal)+" kcal · P "+v.prot.toFixed(1)+" g · C "+v.carbs.toFixed(1)+" g · G "+v.fat.toFixed(1)+" g";
        $("list").replaceChildren();
        for(const x of r.items)line($("list"),x.name+" · "+(x.grams/r.serves).toFixed(1)+" g");
      }
      const supply=entries=>window.VitaInsights.supplies(entries,recipes(),stock,today);
      const ready=Expedition.readyRecipes(recipes(),stock,today);
      $("tip").textContent=ready.length?"":!available.length?"Añade alimentos con los valores de su etiqueta en Despensa.":"Combina tus ingredientes y calcula la energía de cada porción.";
      const week=(state.calories.menu||[]).filter(x=>days.includes(x.date)).sort((a,b)=>a.date.localeCompare(b.date));
      planView(days,week,ready);
      $("week").textContent=week.length?"":"Elige una receta y un día para empezar.";
      for(const entry of week){
        const food=recipes().find(x=>x.id===entry.recipeId);
        if(!food){
          line($("week"),"Receta no disponible. Revisa la copia antes de planificar.");
          continue;
        }
        line($("week"),entry.date.slice(5)+" · "+food.name+" × "+entry.qty,()=>{
          state.calories.menu=state.calories.menu.filter(x=>x.id!==entry.id);persistAndRender();
        });
      }
      $("message").textContent=week.length?(supply(week).length?"Marca lo comprado durante esta sesión. Las cantidades no se suman a tu despensa.":"Hay existencias para todo el plan."):"Se calculará cuando planifiques.";
    }
    function planningRecipes(){
      return recipes().length?recipes():VitaInsights.starterRecipes(VitaStore.DEFAULT_FOODS);
    }
    function proposal(){
      const all=planningRecipes().filter(r=>[r,...r.items].every(x=>window.vqAtlas?.allowed(x.name)!==false));
      return VitaInsights.weekIdeas(dates(),state.calories,all);
    }
    $("suggest").onclick=()=>{
      const proposed=proposal(),box=$("proposal"),scope=VitaStore.localScope();
      box.replaceChildren();
      if(!proposed.length){
        box.textContent=dates().every(date=>state.calories.menu?.some(x=>x.date===date))?"Ya tienes planes todos los días.":"Crea una receta compatible con tus preferencias y tu meta.";return;
      }
      const combined=[...(state.calories.menu||[]).filter(x=>dates().includes(x.date)),...proposed];
      const gaps=VitaInsights.supplies(combined,planningRecipes(),state.calories.pantryItems,dates()[0]);
      box.textContent="Una comida por día libre, buscando un tercio de tus metas de energía y proteína.";
      if(!recipes().length)box.textContent+=" Al confirmar se guardarán las recetas de ejemplo de esta semana.";
      for(const r of proposed)line(box,r.date.slice(5)+" · "+r.name+" · "+r.kcal+" kcal");
      const info=document.createElement("p"),apply=document.createElement("button");
      info.textContent=gaps.length?"Faltaría comprar · "+gaps.join(", "):"Hay existencias suficientes.";
      apply.type="button";apply.className="btn btn-primary";apply.textContent="Añadir al plan";
      apply.onclick=()=>{
        if(scope!==VitaStore.localScope()||JSON.stringify(proposed)!==JSON.stringify(proposal()))return $("suggest").click();
        const old=state.calories.menu||[],prior=recipes();
        if(!prior.length)state.calories.recipes=planningRecipes().filter(r=>proposed.some(x=>x.recipeId===r.id));
        state.calories.menu=old.concat(proposed.map(({date,qty,recipeId})=>({date,qty,recipeId,id:crypto.randomUUID()})));
        if(persistAndRender()===false){state.calories.menu=old;state.calories.recipes=prior;draw();showToast("No se pudo guardar el plan.");return}
        box.replaceChildren();$("needs").scrollIntoView({block:"center"});
      };
      box.append(info,apply);
    };
    $("shop").onclick=()=>document.querySelector('[data-food-view="pantry"]').click();
    $("add").onclick=()=>{
      const item=state.calories.pantryItems.find(x=>String(x.id)===$("stock").value);
      const grams=$("grams").valueAsNumber;
      if(!item || (item.expiry && item.expiry<window.VitaStore.getTodayKey()) || !item.qtyG)return $("error").textContent="Elige un lote disponible.";
      if(!Number.isInteger(grams)||grams<1||grams>10000)return $("error").textContent="Indica de 1 a 10 000 gramos enteros.";
      if(draft.length>=30)return $("error").textContent="Máximo 30 ingredientes.";
      const {name,kcal100,prot100,carbs100,fat100}=item;
      if(!name.trim()||name.length>160||!validLabel([kcal100,prot100,carbs100,fat100]))return $("error").textContent="Revisa los nutrientes por 100 g en despensa.";
      draft.push({name,grams,kcal100,prot100,carbs100,fat100});$("grams").value="";draftView();
    };
    function validLabel(values){return values.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=(i?100:1000))}
    $("form").onsubmit=e=>{
      e.preventDefault();
      const name=$("name").value.trim();
      if(!draft.length||!name)return $("error").textContent="Indica un nombre y añade al menos un ingrediente.";
      if(recipes().some(r=>r.name.toLowerCase()===name.toLowerCase()))return $("error").textContent="Ya hay una receta con ese nombre.";
      const id=crypto.randomUUID();
      state.calories.recipes=[...recipes(),{id,name,serves:$("serves").valueAsNumber,items:draft.splice(0)}];
      $("form").reset();$("new").open=false;draftView();persistAndRender();$("pick").value=id;$("pick").dispatchEvent(new Event("change"));
    };
    $("pick").onchange=draw;
    $("plan").onclick=()=>{
      const date=$("date").value,recipeId=$("pick").value,qty=$("qty").valueAsNumber;
      if(!selected()||!dates().includes(date)||!Number.isInteger(qty)||qty<1||qty>30)return showToast("Elige el día y de 1 a 30 porciones enteras.");
      const menu=state.calories.menu||=[];
      const targets=[...new Set([date,...checked])];
      if(targets.some(d=>!dates().includes(d)))return draw();
      for(const target of targets){
        const entry=menu.find(x=>x.date===target&&x.recipeId===recipeId);
        if(entry)entry.qty=qty;
        else menu.push({date:target,recipeId,qty,id:crypto.randomUUID()});
      }
      checked.clear();
      persistAndRender();
    };
    $("remove").onclick=()=>{
      const id=$("pick").value;
      if(!selected()||!confirm("¿Eliminar la receta y sus entradas del plan? El diario se conservará."))return;
      state.calories.recipes=recipes().filter(x=>x.id!==id);
      state.calories.menu=(state.calories.menu||[]).filter(x=>x.recipeId!==id);
      persistAndRender();
    };
    $("log").onclick=()=>{
      const r=selected();
      if(!r)return;
      let stockUsed;
      if($("consume").checked){
        const date=VitaStore.getTodayKey(),stock=state.calories.pantryItems;
        const {lots,missing}=VitaInsights.allocation([{date,recipeId:r.id,qty:1}],[r],stock,date);
        if(missing.length)return showToast("Falta en la despensa · "+missing.join(", "));
        const amounts=new Map(lots.map(x=>[x.id,x.qtyG]));
        if(amounts.size!==stock.length||stock.some(x=>!x.id))return showToast("Revisa los identificadores de los lotes.");
        const list=stock.filter(x=>x.qtyG>amounts.get(x.id)).map(x=>x.name+" · "+Number((x.qtyG-amounts.get(x.id)).toFixed(3))+" g");
        if(!confirm("¿Registrar una porción y descontar estos ingredientes? Se usarán primero los lotes que vencen antes. Borrar la comida no repone los ingredientes.\n"+list.join("\n")))return;
        if(date!==VitaStore.getTodayKey())return showToast("Cambió el día. Vuelve a revisar la receta.");
        stockUsed=stock.filter(x=>x.qtyG>amounts.get(x.id)).map(x=>({lot:x.id,grams:x.qtyG-amounts.get(x.id)}));
        for(const item of stock)item.qtyG=amounts.get(item.id);
        $("consume").checked=false;
      }
      logFoodEntry({name:r.name,meal:$("meal").value,portion:"1 porción · receta personal",...window.VitaInsights.serving(r)},stockUsed);
      $("log").disabled=true;setTimeout(()=>{$("log").disabled=false},900);
    };
    window.addEventListener("vitaquest:remote-state",()=>{
      draft.length=0;
      $("form").reset();
      $("new").open=false;
      draftView();
    });
    return draw;
  }
  let drawKitchen;
  function valleyGreeting(hour){
    const status=state.sharedWorkout?.status;
    if(status==="paused")return "Tu sesión está en pausa";
    if(status==="running")return "Tu entrenamiento sigue en curso";
    if(state.workoutsCompletedToday)return "¡Entrenamiento completado!";
    const left=state.habits.filter(h=>!h.done).length;
    if(state.habits.length && !left)return "¡Completaste tus hábitos!";
    if(hour>=19 || hour<5)return "¿Cerramos el día?";
    if(left===1)return "Te queda un hábito hoy";
    if(state.water.goalMl>0 && state.water.currentMl>=state.water.goalMl)return "¡Alcanzaste tu meta de agua!";
    return hour<12?"¿Planeamos tu mañana?":"¿Qué ruta elegimos?";
  }
  function homeSummary(){
    const hour=new Date().getHours(), name=state.personalProfile?.name;
    $("salute").textContent=(hour<5?"Buenas noches":hour<12?"Buenos días":hour<19?"Buenas tardes":"Buenas noches")+(name?", "+name:"");
    const info=getStageInfo(state.companion.xp);
    $("asc-level").textContent="NV. "+info.current.level+"   ·   "+$("asc-badge").textContent;
    $("asc-name").textContent=state.companion.name;
    const invite=$("lumi-invite");
    invite.textContent=(state.companion.name||"Lumi")+" · "+valleyGreeting(hour);
    invite.onclick=()=>$("asc-line").click();
    $("asc-xp").textContent=$("dash-comp-xp-text").textContent;
    $("asc-progress").value=info.progressPct;
    $("connection").textContent=window.VitaCloud?.syncLabel?.() || "En este dispositivo";
    $("my-avatar").textContent=state.personalProfile?.avatar || "🌱";
    Lumina.avatar();
    const values=[[state.water.currentMl,state.water.goalMl],[Number($("dash-cal-current").textContent),Number($("dash-cal-goal").textContent)],[state.habits.filter(h=>h.done).length,state.habits.length],[state.workoutsCompletedToday,null]];
    const garden=$("living-garden");
    garden.dataset.sky=Expedition.skyFor(state.companion.xp)[0];
    const stars=$("valley-sky").querySelectorAll("g path");
    stars.forEach((star,i)=>star.style.opacity=i<info.current.level?"1":".18");
    const beds=document.querySelectorAll("#living-garden .garden-bed");
    const blossoms=values[2][1]?Math.ceil(beds.length*values[2][0]/values[2][1]):0;
    beds.forEach((bed,i)=>bed.classList.toggle("lit",i<blossoms));
    $("garden-lights").classList.toggle("lit",values[3][0]>0);
    $("garden-spring").classList.toggle("lit",values[0][0]>0);
    values.forEach(([v,total],i)=>{
      $("number-"+i).textContent=i===2?v+" / "+total:String(v);
      $("ring-"+i).style.setProperty("--fill",(total===null?(v?100:0):total>0?Math.min(100,Math.max(0,100*v/total)):0)+"%");
      const metric=$("ring-"+i).parentNode;
      const unit=["ml de agua","kcal","hábitos","sesiones"][i];
      const progress=(total===null?String(v):v+" de "+total)+" "+unit;
      metric.title=progress;
      metric.setAttribute("aria-label",progress+". Abrir "+["hidratación","nutrición","hábitos","entrenamiento"][i]);
      metric.classList.toggle("daily-done",(i===0||i===2)&&total>0&&v>=total);
    });

  }

  function renderAll() {
    window.VitaInsights.draw(state);
    Expedition.draw(state);
    $("today-workout").textContent = ["paused","running"].includes(state.sharedWorkout?.status) ? "⏱ Volver al cronómetro" : "⏱ Ver rutinas";
    renderTimePick();
    renderSyncHints();
    applyTheme();
    renderHeaderAndNav();
    renderWater();
    renderWeeklyProgress();
    renderDailyFocus();
    renderPresets();
    renderRank();
    renderHabits();
    renderCalories();
    if(!$("food-section-recipes").classList.contains("hidden"))drawKitchen?.();
    renderRoutinesList();
    renderCompanion();
    renderMissions();
    renderPetHistory();
    homeSummary();
    window.vqAtlas?.refresh();
    updateWaterCountdownTick();
  }

  // ---------------- CUSTOM ROUTINE BUILDER ----------------
  function builderMode(row){
    const sets=$("rb-mode").value==="sets";
    const seconds=row.children[1];
    seconds.hidden=seconds.disabled=sets;
    row.lastElementChild.hidden=!sets;
    for(const input of row.lastElementChild.querySelectorAll("input"))input.disabled=!sets;
    const recovery=row.querySelector(".rb-recovery");
    recovery.disabled=!sets||row.querySelector(".atlas-set-kind")?.value==="pair";
    $("rb-units").textContent=sets?"Ejercicios · a tu ritmo":"Ejercicios · segundos";
  }
  function addBuilderExerciseRow(defaultName, defaultSec) {
    const row = document.createElement("div");
    row.className = "builder-ex-row";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.placeholder = "Nombre del ejercicio";
    nameInput.value = defaultName || "";
    nameInput.required = true;

    const secInput = document.createElement("input");
    secInput.type = "number";
    secInput.min = "5";
    secInput.max = "600";
    secInput.value = defaultSec || "30";
    secInput.title = "Duración en segundos";
    secInput.required = true;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-ghost btn-sm";
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => {
      if ($("rb-exercises-list").children.length > 1) {
        row.remove();
      }
    });

    const series=document.createElement("div");
    series.className="rb-series";
    series.innerHTML='<label>Series<input type="number" min="1" max="10" value="3" required></label><label>Reps o tiempo<input type="text" value="8–12" maxlength="24" required></label><label>Descanso (s)<input class="rb-recovery" type="number" inputmode="numeric" min="30" max="300" placeholder="General"></label>';
    const swap=document.createElement("select");
    swap.setAttribute("aria-label","Sustituir ejercicio por equipo");
    swap.style.gridColumn="1 / -1";
    const refresh=()=>{
      const options=VitaInsights.alternatives(state.routines,nameInput.value,$("rb-equipment").value);
      swap.replaceChildren(new Option(options.length?"Cambiar según equipo":"Sin alternativa con este equipo",""),...options.map(x=>new Option(x.name+" · "+x.gear,x.name)));
      swap.disabled=!options.length;
    };
    swap.onchange=()=>{if(swap.value){nameInput.value=swap.value;refresh();nameInput.focus()}};
    nameInput.onchange=refresh;
    swap.onfocus=refresh;
    swap.className="swap-gear";
    swap.refreshChoices=refresh;
    refresh();
    row.append(nameInput, secInput, delBtn,swap,series);
    builderMode(row);
    $("rb-exercises-list").appendChild(row);
  }

  // ---------------- EVENT LISTENERS ----------------
  const plateFoods = [["f6",150],["f16",170],["f1",50]];
  function readPlate() {
    const grams = plateFoods.map(([id]) => Number($("qty-"+id).value) * Number($("unit-"+id).value));
    const totals = {kcal:0, prot:0, fat:0, carbs:0};
    const parts = [];
    plateFoods.forEach(([id, portion],i) => {
      const food = getAllFoods(state).find(f => f.id === id);
      for (const key of Object.keys(totals)) totals[key] += food[key] * grams[i] / portion;
      if (grams[i]) parts.push(food.name + " " + Math.round(grams[i]) + " g");
    });
    return {...totals, grams, portion:parts.join(", "), name:$("plate-name").value.trim() || "Arroz con menestra", meal:$("plate-meal").value};
  }
  function refreshPlate() {
    const plate = readPlate();
    plateView($("plate-visual"),plate.grams.map((grams,i)=>({grams,name:["Arroz","Menestra","Huevo"][i]})));
    $("plate-total").textContent = "≈ " + Math.round(plate.kcal) + " kcal · " + Math.round(plate.prot) + " g de proteína";
  }
  function renderPresets() {
    const select = $("plate-presets");
    select.replaceChildren(new Option("Seleccionar plato",""));
    (state.calories.savedPlates || []).forEach((p,i) => select.add(new Option(p.name,String(i))));
  }
  const trails={
    workouts:["Entrenar","Arena del alba","Elige una rutina según el tiempo y el equipo disponibles.","Abre Detalles para revisar los ejercicios. Pulsa Cargar para prepararla.","En Sesión, usa Enfoque para ver el ejercicio y controlar el descanso."],
    calories:["Organizar comidas","Posada del bosque","En Despensa añade un producto desde el catálogo o su etiqueta.","En Recetas combina los ingredientes y elige las porciones.","En Diario pulsa ＋ en la comida que quieras registrar."],
    habits:["Crear hábitos","Manantial","Abre Agua y hábitos para elegir tu objetivo y los recordatorios.","Escribe un hábito pequeño que te gustaría repetir.","Marca el hábito solo cuando lo hagas. Puedes descansar cuando lo necesites."],
    companion:["Conocer a Lumi","Torre astral","Abre Lumi World y toca a tu compañero para saludarlo.","En Misiones elige un reto o una pausa.","Vuelve al Refugio de Lumi para cambiar el escenario con tus días de misión."]
  };
  function trailPicker(select,goal){
    select.replaceChildren(...Object.entries(trails).map(([key,row])=>new Option(row[0],key)));
    select.value=/comida|nutri|aliment|cocina|despensa/i.test(goal)?"calories":/agua|hidra|h[aá]bito/i.test(goal)?"habits":/lumi|mascota/i.test(goal)?"companion":"workouts";
  }
  function setupWelcome() {
    const dlg = $("welcome"), form = $("welcome-form");
    const intro = $("welcome-intro"), flow = $("welcome-profile-flow");
      const aim=document.createElement("div");
      aim.id="starter-goals";
      const prompt=document.createElement("strong");prompt.textContent="¿Qué deseas conseguir?";
      aim.append(prompt);
      for(const [id,[title]] of Object.entries(trails)){
        const b=document.createElement("button");
        b.className="chip-btn";b.type="button";b.textContent=title;b.dataset.aim=id;
        b.onclick=()=>{
          aim.dataset.aim=aim.dataset.aim===id?"":id;
          for(const item of aim.querySelectorAll("button"))item.setAttribute("aria-pressed",String(item.dataset.aim===aim.dataset.aim));
        };
        aim.append(b);
      }
      $("welcome-height").after(aim);
      const starter=document.createElement("div");
      starter.id="starter-team";
      $("welcome-name").after(starter);
      let previewPet,revision=0;
      function stopPreview(){
        revision++; previewPet?.close();previewPet=null;
      }
      function starterSetup(){
        stopPreview();starter.replaceChildren();
        const c=state.companion;
        starter.hidden=!!state.welcomeSeen||!!c.xp||!["sprout","fox","dragon"].includes(c.species||"sprout");
        if(starter.hidden)return;
        const frame=document.createElement("div"), picks=document.createElement("div");
        const title=document.createElement("strong");title.textContent="Elige a tu compañero";
        const trait=document.createElement("small");trait.setAttribute("aria-live","polite");
        starter.append(title,frame,picks,trait);
        async function select(id){
          stopPreview();const token=revision;
          starter.dataset.pet=id;
          trait.textContent={sprout:"Paciente · Le encantan los mimos",fox:"Travieso · Persigue la pelota",dragon:"Valiente · Le encantan los retos"}[id];
          const creature=VitaCompanion.getCreatureInfo(id);
          for(const b of picks.children)b.setAttribute("aria-pressed",String(b.dataset.pet===id));
          const poster=new Image();poster.src="icons/lumi-"+id+".webp";poster.alt=creature.name;
          frame.replaceChildren(poster);
          try{
            await window.loadAtlasStudio();
            if(token!==revision||!dlg.open||flow.hidden)return;
            const canvas=document.createElement("canvas");
            previewPet=window.arcadiaStudio(canvas,{species:id,xp:0,palette:creature.palette},creature.element);
            frame.replaceChildren(canvas);
          }catch{/* El retrato funciona sin WebGL. */}
        }
        for(const id of ["sprout","fox","dragon"]){
          const b=document.createElement("button");b.type="button";b.className="chip-btn";
          b.textContent=VitaCompanion.getCreatureInfo(id).name;b.dataset.pet=id;b.onclick=()=>select(id);picks.append(b);
        }
        select(starter.dataset.pet||c.species||"sprout");
      }
      dlg.addEventListener("close",stopPreview);
    const steps = [...flow.querySelectorAll("fieldset")];
    const stepCopy = [
      "Tu apodo y signo dan identidad a tu compañero. Puedes completar uno, ambos o ninguno.",
      "Estas medidas son opcionales y solo ayudan a crear estimaciones personalizadas de comida.",
      "Elige dónde guardar tu avance. La cuenta por correo es opcional."
    ];
    const entry=window.VitaCloud?.isNexus?.() && !document.documentElement.dataset.localPilot;
    const guestKey="vitaquest.entry.guest";
    let returningGuest=false;
    try{ returningGuest=localStorage.getItem(guestKey)==="yes"; }catch{}
    function rememberGuest(){
      if(entry && !window.VitaCloud.getUser())try{localStorage.setItem(guestKey,"yes")}catch{}
    }
    let step = 0, introMode = true;
    if(entry){
      const storageStep=steps.pop();
      storageStep.hidden=storageStep.disabled=true;
      dlg.classList.add("entry-screen");
      $("access-dialog").classList.add("entry-mail");
      $("welcome-title").textContent="VitaQuest";
      intro.querySelector(".welcome-kicker").textContent="TU AVENTURA DIARIA";
      intro.querySelector("p").textContent="Entra con la misma cuenta para continuar tu aventura en cualquier dispositivo.";
      $("enter-login").textContent="Iniciar sesión con correo";
      $("enter-signup").textContent="Crear cuenta con correo";
      const methods=$("alternative-login");
      methods.querySelector("small").hidden=true;
      methods.querySelector("span").hidden=true;
      $("enter-login").before(methods);
      const more=document.createElement("details");
      more.className="entry-more";
      const title=document.createElement("summary");
      title.textContent="Guía y perfil local";
      more.append(title,$("welcome-next"),intro.querySelector(".quick-tour"));
      form.append(more);
      const note=document.createElement("small");
      note.className="entry-note";
      note.textContent="El progreso de invitado se guarda solo aquí.";
      $("welcome-skip").after(note);
      const hint=document.createElement("p");
      hint.id="entry-alert";hint.setAttribute("role","status");
      intro.append(hint);
      function refresh(){
        if(!dlg.open || !introMode || window.VitaCloud.getUser())return;
        hint.textContent=navigator.onLine?"":"Sin conexión. Puedes continuar como invitado.";
        $("enter-login").disabled=!navigator.onLine;
        $("enter-signup").disabled=!navigator.onLine;
        methods.hidden=true;
        if(navigator.onLine)$("access-dialog").dispatchEvent(new Event("identity:access"));
      }
      window.addEventListener("online",refresh);
      window.addEventListener("offline",refresh);
      dlg.addEventListener("entry:open",refresh);
      dlg.addEventListener("entry:return",()=>{if(!dlg.open && !window.VitaCloud.getUser())open()});
      $("access-dialog").addEventListener("close",()=>{
        if(!window.VitaCloud.getUser() && !dlg.open)open();
      });
      $("backup-access").hidden=true;
      $("profile-access").textContent="Volver a la portada";
    }
    function showStep(index) {
      step = Math.max(0, Math.min(steps.length - 1, index));
      introMode = false;
      if(entry){
        const more=form.querySelector(".entry-more");
        more.hidden=true;
        $("welcome-skip").before($("welcome-next"));
        form.querySelector(".entry-note").hidden=true;
      }
      if(entry)$("welcome-skip").textContent="Cancelar";
      intro.hidden = true; flow.hidden = false;
      steps.forEach((field,i) => {field.hidden = i !== step; field.disabled = i !== step;});
      if(step===0)starterSetup();else stopPreview();
      $("welcome-step").textContent = "Paso " + (step+1) + " de " + steps.length;
      $("welcome-step-copy").textContent = step===2 && document.documentElement.dataset.localPilot
        ? "Tu progreso se guarda en este dispositivo. Puedes exportarlo desde Perfil." : stepCopy[step];
      $("welcome-progress-fill").style.width = ((step+1)/steps.length*100) + "%";
      $("welcome-profile-title").textContent = ["Tu compañero","Tu bienestar","Tu aventura"][step];
      $("welcome-back").hidden = false;
      $("welcome-next").textContent = step === steps.length - 1 ? (entry && state.welcomeSeen ? "Guardar cambios" : "Guardar y empezar") : "Continuar";
      (steps[step].querySelector("input:not([type=radio]),select") || steps[step].querySelector("input")).focus();
    }
    function showIntro() {
      stopPreview();
      introMode = true;
      flow.hidden = true; intro.hidden = false;
      $("welcome-back").hidden = true;
      $("welcome-next").textContent = "Crear perfil local";
      $("welcome-skip").textContent = "Continuar como invitado";
      if(entry){
        const more=form.querySelector(".entry-more");
        more.hidden=more.open=false;
        more.querySelector("summary").after($("welcome-next"));
        form.querySelector(".entry-note").hidden=false;
        dlg.dispatchEvent(new Event("entry:open"));
        dlg.scrollTop=0;
        $("welcome-title").tabIndex=-1;
        $("welcome-title").focus({preventScroll:true});
      }else $("welcome-next").focus();
    }
    function preview() {
      const sign = $("welcome-sign").value;
      $("welcome-preview").textContent = zodiac[sign]
        ? zodiac[sign][0] + " · " + zodiac[sign][1]
        : "El signo elige la afinidad elemental y personalidad de tu compañero.";
    }
    function updateStorageFields() {
      const needsEmail = form.elements.storage.value === "email" && !window.VitaCloud?.getUser();
      $("welcome-email-label").hidden = !needsEmail;
      $("welcome-email").hidden = !needsEmail;
      $("welcome-email").required = needsEmail;
    }
    function open() {
      const profile = state.personalProfile || {};
      aim.hidden=!!profile.goal||!!state.welcomeSeen;
      aim.dataset.aim="";delete starter.dataset.pet;
      for(const item of aim.querySelectorAll("button"))item.setAttribute("aria-pressed","false");
      $("welcome-name").value = profile.name || "";
      $("welcome-weight").value = state.calories.bodyProfile?.weightKg ?? profile.weightKg ?? "";
      $("welcome-height").value = state.calories.bodyProfile?.heightCm ?? profile.heightCm ?? "";
      $("welcome-sign").value = state.companion.sign || "";
      const prefersEmail = Boolean(window.VitaCloud?.getUser());
      form.querySelector('input[name="storage"][value="email"]').checked = prefersEmail;
      form.querySelector('input[name="storage"][value="local"]').checked = !prefersEmail;
      preview(); updateStorageFields(); dlg.showModal(); showIntro();
    }
    form.elements.storage.forEach(radio => radio.onchange = updateStorageFields);
    $("welcome-sign").onchange = preview;
    $("edit-details").onclick = () => { $("close-profile").click(); open(); showStep(0); };
    $("welcome-back").onclick = () => {
      if(step>0)return showStep(step-1);
      if(entry && window.VitaCloud.getUser())dlg.close();
      else showIntro();
    };
    function skip() {
      rememberGuest();
      if(!state.welcomeSeen){state.welcomeSeen=true;saveState(state)}
      dlg.close();
    }
    $("welcome-skip").onclick = skip;
    const interest=$("tour-interest");
    trailPicker(interest,state.personalProfile?.goal);
    let tip=0;
    function updateTour(){
      const route=trails[interest.value];
      $("tour-step").textContent=(tip+1)+" de 3 · "+route[1]+" · "+route[tip+2];
      $("tour-next").textContent=tip===2?"Repetir guía":"Siguiente consejo";
    }
    interest.onchange=()=>{tip=0;updateTour()};
    $("tour-next").onclick=()=>{tip=(tip+1)%3;updateTour()};
    updateTour();
    dlg.oncancel = e => {e.preventDefault(); skip();};
    $("welcome-next").onclick = () => {
      if (introMode) { showStep(0); return; }
      if (step < steps.length - 1) { showStep(step + 1); return; }
      form.requestSubmit();
    };
    form.onsubmit = e => {
      e.preventDefault();
      const weightKg = $("welcome-weight").valueAsNumber || null, heightCm = $("welcome-height").valueAsNumber || null;
      const sync = !entry && form.elements.storage.value === "email";
      state.personalProfile = {...state.personalProfile,name:$("welcome-name").value.trim(), weightKg, heightCm};
      if(!aim.hidden&&Object.hasOwn(trails,aim.dataset.aim)&&!state.personalProfile.goal){
        state.personalProfile.goal=trails[aim.dataset.aim][0];
      }
      const pet=starter.dataset.pet,c=state.companion;
      if(!starter.hidden&&!state.welcomeSeen&&!c.xp&&["sprout","fox","dragon"].includes(pet)&&pet!==c.species){
        const info=VitaCompanion.getCreatureInfo(pet);
        c.species=pet;c.palette=info.palette;c.name=c.petNames?.[pet]||(pet==="sprout"?"Lumi":info.name);
        c.xp=c.perSpeciesXp?.[pet]||0;
        c.unlockedSpecies=[...new Set([...(c.unlockedSpecies||["sprout","fox","dragon"]),pet])];
      }
      state.companion.sign = $("welcome-sign").value;
      $("body-weight").value = weightKg ?? ""; $("body-height").value = heightCm ?? "";
      if (state.calories.bodyProfile && (weightKg !== state.calories.bodyProfile.weightKg || heightCm !== state.calories.bodyProfile.heightCm)) {
        state.calories.bodyProfile = {...state.calories.bodyProfile,weightKg,heightCm};
        state.calories.bodyPlan = null;
        $("body-plan-result").textContent = "Medidas actualizadas. Vuelve a calcular tu plan.";
      }
      if(!sync)rememberGuest();
      state.welcomeSeen = true; dlg.close(); persistAndRender();
      if(sync && !window.VitaCloud?.getUser()) {
        if(!entry)$("backup-dialog").showModal();
        $("cloud-email").value = $("welcome-email").value.trim();
        window.VitaIdentity.access("login");
        $("cloud-status").textContent="Elige entrar o registrarte y solicita el código. El perfil local no se vinculará automáticamente.";
      }
    };
    if(!window.VitaCloud?.getUser() && (entry ? !returningGuest :
        !state.welcomeSeen && !state.calories.bodyProfile && !state.routineSessions?.length && !location.hash.includes("access_token")))open();
  }

  function bindEvents() {
    Expedition.bind(()=>state);
    window.addEventListener("vq-form",renderCompanion);
    Lumina.bind(()=>state);
    $("stock-kind").onchange=renderStockRows;
    $("stock-clear").addEventListener("click",()=>{$("stock-kind").value="";renderStockRows()});
    const food=view=>()=>{
      switchTab("calories");
      document.querySelector('[data-food-view="'+view+'"]').click();
      if(view==="planner")reveal("food-section-planner");
    };
    const record=mode=>()=>{
      food("recorder")();
      document.querySelector('[data-food-mode="'+mode+'"]').click();
    };
    const training=view=>()=>{switchTab("workouts");showWorkoutView(view)};
    const pet=view=>()=>{switchTab("companion");showPetView(view)};
    const viewReport=id=>()=>{switchTab("dashboard");reveal(id)};
    const profile=()=>$("open-profile").click();
    const habit=()=>{switchTab("habits");$("add-habit-form").closest("article").scrollIntoView()};
    Expedition.directory([
      ["Entrenamiento","Rutinas, sesión y ejercicios",[
        ["Mis rutinas",training("catalog"),"workouts"],
        ["Plan y discos",()=>{training("catalog")();showRoutineHistory(false);reveal("astralis-training")},null,"mesociclo peso barra mancuernas generar fuerza"],
        ["Crear rutina",()=>{training("catalog")();if($("routine-builder-card").classList.contains("hidden"))$("toggle-builder-btn").click();$("routine-builder-card").scrollIntoView()}],
        ["Sesión y cronómetro",training("timer"),null,"temporizador entrenar descanso"],
        ["Lumi Coach y biblioteca de ejercicios",training("coach")],
        ["Buscar por tiempo",viewReport("pick")],
        ["Historial de sesiones",()=>{training("catalog")();$("see-stats").click()}]
      ]],
      ["Nutrición","Comidas, recetas y despensa",[
        ["Balance y nutrientes",food("balance"),"calories"],
        ["Registrar alimento",record("catalog"),null,"catálogo comer desayuno almuerzo cena comida snack"],
        ["Registrar con foto",record("photo")],
        ["Código de barras",record("barcode"),null,"escanear"],
        ["Alimento personalizado",record("custom")],
        ["Diario de comidas",food("diary")],["Recetas",food("recipes"),null,"tandas ingredientes cocinar"],
        ["Despensa",food("pantry"),"direct-stock","inventario caducidad vencimiento nevera ingredientes"],
        ["Añadir desde el catálogo",()=>{food("pantry")();reveal("stock-catalog")},null,"stock"],
        ["Añadir con datos de la etiqueta",()=>{food("pantry")();reveal("stock-manual")},null,"manual granel"],
        ["Lista de compras",()=>{food("pantry")();$("restock").scrollIntoView({block:"start"})},null,"carrito supermercado mercado pendientes"],
        ["Comprar juntos",()=>{food("pantry")();reveal("together")},null,"compartir lista"],
        ["Planificación",food("planner")]
      ]],
      ["Agua y hábitos","Hidratación, metas y recordatorios",[
        ["Registrar agua",()=>switchTab("habits"),"habits","hidratación beber botella vaso"],
        ["Objetivo y recordatorios",()=>{switchTab("habits");const el=document.querySelector(".spring-settings");el.open=true;el.scrollIntoView()}],
        ["Mis hábitos",habit,null,"crear hábito rutina diaria"]
      ]],
      ["Lumi y misiones","Mascota, recompensas y juegos",[
        ["Hablar con Lumi",null,"guide-menu","ayuda guía"],
        ["Primeros pasos",()=>$("walk").click(),null,"recorrido tutorial ayuda empezar"],
        ["Santuario",()=>$("ce-home").click(),null,"árbol de la vida decorar casa evoluciones"],
        ["Diario de aventuras",()=>$("ce-book").click(),null,"historial recuerdos"],
        ["Postales y círculo",()=>{pet("evolution")();reveal("post-office")},null,"visitar otro valle postal regalo familia círculo privado amigos"],
        ...($("lumi-pair")?[["Lumi Together",()=>{pet("evolution")();reveal("lumi-pair")},null,"pareja vincular reto despensa común compartida visitar casa hogar"]]:[]),
        ["Mi mascota y accesorios",pet("evolution"),null,"refugio evolución"],
        ["Misiones y logros",pet("missions"),"companion","recompensas"],
        ["Minijuegos",pet("games")]
      ]],
      ["Mi progreso","Resumen semanal y estadísticas",[
        ["Bienestar y pausas",()=>{profile();reveal("atlas-health")},null,"descanso peso fotos concentración diario energía sueño"],
        ["Mi semana",viewReport("week")],["Estadísticas por periodo",viewReport("history"),null,"gráficos observatorio tendencias datos"],
        ["Rango y actividad",viewReport("rank")],["Mi plan y puntos",viewReport("plan")]
      ]],
      ["Perfil y ajustes","Cuenta, apariencia y datos",[
        ["Mi perfil y cuenta",profile,null,"sincronización correo sesión actualizaciones versión comentarios beta problemas"],
        ["Editar avatar y objetivos",()=>{profile();reveal("edit-personal")},null,"nombre movimiento vibración animaciones"],
        ["Cambiar tema",null,"open-appearance-btn","apariencia colores"],
        ["Tema claro u oscuro",()=>$("theme-toggle").click()],
        ["Activar o silenciar sonidos",()=>$("sound-toggle").click(),"","audio volumen"],
        ["Copias de seguridad",()=>$("backup-btn").click(),null,"exportar importar datos respaldo"]
      ]]
    ]);
    // Rotate before mutating today's counters, even after a suspended WebView.
    function light(){
      const h=new Date().getHours();
      const period=h<5||h>=20?"night":h<8?"dawn":h<17?"day":"sunset";
      document.documentElement.dataset.sky=$("world-time").value||period;
      const title=(h<5||h>=19?"Buenas noches":h<12?"Buenos días":"Buenas tardes");
      const name=state.personalProfile?.name;
      $("salute").textContent=title+(name?", "+name:"");
    }
    $("world-time").addEventListener("change",light);
    window.addEventListener("lumina:light",light);
    light();
    setInterval(()=>{if(!document.hidden)light()},60000);
    function rotateDay(){
      light();
      if(state.lastActiveDate>=window.VitaStore.getTodayKey())return;
      handleDailyRollover(state);
      window.VitaStore.ensureMissionState(state);
      saveState(state);
      renderAll();
    }
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)rotateDay()});
    document.addEventListener("click",event=>{
      if(state.lastActiveDate<window.VitaStore.getTodayKey()){
        event.preventDefault();
        event.stopImmediatePropagation();
        rotateDay();
        showToast("Nuevo día. Repite la acción para registrarla hoy.");
      }
    },true);
    const cap=window.Capacitor;
    if(cap?.getPlatform?.()==="android" && cap.Plugins?.App?.addListener){
      cap.Plugins.App.addListener("backButton",()=>{
        const modal=document.querySelectorAll("dialog[open]");
        if(modal.length){
          const top=document.activeElement?.closest("dialog[open]")||modal[modal.length-1];
          if(top.dispatchEvent(new Event("cancel",{cancelable:true})))top.close();
        }else if(!$("identity-profile").hidden)$("close-profile").click();
        else if(document.querySelector("details.route[open]"))document.querySelector("details.route[open]").open=false;
        else if(!$("tab-dashboard").classList.contains("active"))switchTab("dashboard");
        else cap.Plugins.App.minimizeApp?.();
      });
    }
    const atlas=$("atlas"),quick=$("quick-entry");
    const guide=$("guide"), question=$("ask").querySelector("input");
    const scope=()=>window.VitaStore.localScope();
    const prefKey=()=>"vq.guide."+scope();
    function preferences(){
      try{return JSON.parse(localStorage.getItem(prefKey()))||{}}catch{return {}}
    }
    let conversation=null;
    function remember(topic,filters=conversation){

      const memory=$("guide-memory").checked;
      try{localStorage.setItem(prefKey(),JSON.stringify({tone:$("guide-tone").value,memory,topic:memory?topic:null,training:memory&&filters?.owner===scope()?{minutes:filters.minutes,gear:filters.gear}:memory?preferences().training:null}))}
      catch{showToast("No se pudo guardar la preferencia de Lumi.")}
    }
    $("guide-memory").onchange=$("guide-tone").onchange=()=>{$("resume-topic")?.remove();remember(preferences().topic)};
    const itinerary=$("itinerary");
    function drawItinerary(){
      const owner=scope(),day=VitaStore.getTodayKey();
      const minutes=Number($("it-minutes").value),gear=$("it-gear").value;
      const rest=$("it-rest").checked;
      const list=$("it-list");
      list.replaceChildren();
      function stop(title,detail,action){
        const button=document.createElement("button"),text=document.createElement("span"),hint=document.createElement("small");
        button.type="button";
        text.textContent=title;hint.textContent=detail;
        button.append(text,hint);
        button.onclick=()=>{
          if(owner!==scope()||day!==VitaStore.getTodayKey()){itinerary.close();return}
          if($("guide-memory").checked)remember("entrenar",{owner,minutes,gear});
          itinerary.close();action();
        };
        list.append(button);
      }
      const active=["running","paused"].includes(state.sharedWorkout?.status);
      const upcoming=VitaInsights.stockView(state.calories.pantryItems||[],day,"soon","date")[0];
      const pending=state.habits.filter(h=>!h.done);
      const voice=$("pet-style").value;
      const name=state.companion.name||"Lumi";
      const greeting=rest?"Hoy puedes descansar.":active?"Tu sesión sigue abierta.":state.workoutsCompletedToday?"Ya entrenaste hoy.":"Elige por dónde empezar.";
      $("it-message").textContent=name+" · "+(voice==="explorer"?"¡Ruta trazada! ":voice==="calm"?"Respira un momento. ":"")+greeting;
      const last=VitaInsights.completed(state.routineSessions).sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt))[0];
      const next=state.routines.map(r=>({r,sec:workoutCtrl.getTotalDurationSec(r)}))
        .filter(({r,sec})=>sec>0&&sec<=minutes*60&&["none",gear].includes(r.equipment||"none"))
        .sort((a,b)=>Number(a.r.id===last?.routineId)-Number(b.r.id===last?.routineId)||Number(b.r.equipment===gear)-Number(a.r.equipment===gear)||b.sec-a.sec)[0];
      if(active)stop("Volver a mi sesión","La rutina se mantiene en curso hasta que la pauses o termines.",()=>$("today-workout").click());
      else if(!rest&&!state.workoutsCompletedToday){
        if(next)stop(next.r.name,"≈ "+Math.ceil(next.sec/60)+" min con descansos · "+next.r.level,()=>{
          if(!["running","paused"].includes(state.sharedWorkout?.status))workoutCtrl.selectRoutine(next.r);
          switchTab("workouts");showWorkoutView("timer");
        });
        else stop("Explorar rutinas","Sin coincidencias para ese tiempo y equipo.",()=>$("today-workout").click());
      }
      if(upcoming)stop("Revisar "+upcoming.item.name,upcoming.item.expiry===day?"Vence hoy":"Vence el "+upcoming.item.expiry.split("-").reverse().join("/"),()=>$("direct-stock").click());
      if(pending.length)stop(pending[0].title||"Mis hábitos",pending.length===1?"Un hábito pendiente":pending.length+" hábitos pendientes",()=>$("see-habits").click());
      stop("Mi diario","Revisa las comidas de hoy o añade un registro.",()=>{switchTab("calories");$("food-jump-diary").click()});
      stop("Mi semana","Actividad registrada y grupos musculares",()=>{switchTab("workouts");showWorkoutView("coach");$("week-track").scrollIntoView({block:"center"})});
    }
    $("it-open").onclick=()=>{
      const saved=preferences(),training=saved.memory?saved.training:null;
      $("it-minutes").value=String(training?.minutes||20);
      if($("it-minutes").selectedIndex<0)$("it-minutes").add(new Option(training.minutes+" min",training.minutes,true,true));
      $("it-gear").value=training?.gear||"none";
      if($("it-gear").selectedIndex<0)$("it-gear").value="none";
      $("it-rest").checked=state.atlasPrefs?.restDate===VitaStore.getTodayKey();
      if(guide.open)guide.close();
      drawItinerary();itinerary.showModal();
    };
    itinerary.onchange=e=>{
      if(e.target===$("it-rest")){
        state.atlasPrefs={...state.atlasPrefs,restDate:e.target.checked?VitaStore.getTodayKey():""};
        saveState(state);
      }
      drawItinerary();
    };
    globalThis.addEventListener("vitaquest:profile-selected",()=>itinerary.close());
    function cancelOffer(){
      $("guide-go").hidden=true;
      $("guide-go").onclick=null;
    }
    question.oninput=()=>{clarify.replaceChildren();clarify.onsubmit=null;cancelOffer();$("guide-way").hidden=true};
    function waterOffer(ml,button,output){
      const owner=scope(),day=state.lastActiveDate,profile=state;
      button.hidden=false;
      output.textContent="¿Sumamos "+ml+" ml al agua de hoy? Pasarías de "+state.water.currentMl+" a "+(state.water.currentMl+ml)+" ml.";
      button.textContent="Confirmar "+ml+" ml";
      const previous=state.water.currentMl;
      button.onclick=()=>{
        button.onclick=null;button.hidden=true;
        if(owner!==scope()||state!==profile||day!==VitaStore.getTodayKey()||previous!==state.water.currentMl){
          output.textContent="Cambió el registro. Vuelve a pedírmelo.";return;
        }
        output.textContent=addWater(ml)?"Guardado. Hoy llevas "+state.water.currentMl+" ml.":"No se guardó. Reintenta desde el aviso de almacenamiento.";
      };
    }
    const topics=["cómo voy","despensa","entrenar","hábitos","agua","misiones","comida"];
    // Each waypoint is a real destination. Showing a route never records activity.
    const valley=$("follow").closest(".valley");
    const paths={
      workouts:["M43 63 Q31 65 24 53 T17 36","Arena"],
      calories:["M58 65 Q76 65 79 53 T84 40","Posada"],
      habits:["M47 76 C46 90 28 82 20 94","Manantial"],
      companion:["M54 77 C59 91 70 88 77 106","Torre"]
    };
    const book=$("route-book"),choice=$("route-interest");
    const viewport=$("realm-viewport"),terrain=$("realm-map");
    const stops=[...terrain.querySelectorAll("[data-stop]")];
    let scale=100;
    function centerStop(){
      const stop=stops.find(b=>b.dataset.stop===choice.value);
      if(!book.open||!stop)return;
      viewport.scrollTo({left:stop.offsetLeft-viewport.clientWidth/2,top:stop.offsetTop-viewport.clientHeight/2,behavior:"instant"});
    }
    function setScale(value){
      scale=Math.max(100,Math.min(200,value));
      terrain.style.width=terrain.style.height=scale+"%";
      $("realm-minus").disabled=scale===100;
      $("realm-plus").disabled=scale===200;
      $("realm-scale").textContent=scale+"%";
      centerStop();
    }
    $("realm-plus").onclick=()=>setScale(scale+50);
    $("realm-minus").onclick=()=>setScale(scale-50);
    $("realm-scale").onclick=()=>setScale(100);
    for(const b of stops)b.onclick=()=>{
      choice.value=b.dataset.stop;
      choice.onchange();
    };
    $("realm-nest").onclick=()=>{book.close();$("ce-home").click()};
    $("realm-go").onclick=()=>{
      const dest=choice.value;
      book.close();clearWay();
      valley.querySelector('[data-place="'+dest+'"]').click();
    };
    choice.onchange=()=>{
      const [,name,...steps]=trails[choice.value];
      for(const b of stops)b.setAttribute("aria-pressed",String(b.dataset.stop===choice.value));
      for(const id of ["realm-road","realm-sparks"])$(id).setAttribute("d",paths[choice.value][0]);
      centerStop();
      book.dataset.trail=choice.value;
      $("route-name").textContent=name;
      $("route-guide").replaceChildren(...steps.map(line=>{
        const item=document.createElement("li");item.textContent=line;return item;
      }));
    };
    $("routes").onclick=()=>{
      trailPicker(choice,state.personalProfile?.goal);
      if(paths[valley.dataset.way])choice.value=valley.dataset.way;
      $("realm-nest").querySelector("img").src="icons/lumi-"+encodeURIComponent(state.companion.species||"sprout")+".webp";
      $("realm-tips").open=false;
      choice.onchange();book.showModal();setScale(100);book.scrollTop=0;
    };
    $("trace-route").onclick=()=>{
      book.close();showWay(choice.value,null);
    };
    let recommended=null;
    function clearWay(){
      delete valley.dataset.way;
      $("follow").setAttribute("aria-expanded","false");
      $("follow").innerHTML='<span aria-hidden="true">✧</span> Guíame';
      $("stop-way").hidden=true;
      valley.querySelectorAll(".place").forEach(p=>p.removeAttribute("aria-current"));
      recommended=null;
    }
    function showWay(dest,action=$("guide-go").onclick){
      const [d,name]=paths[dest];
      recommended=action;
      if(guide.open)guide.close();
      switchTab("dashboard");
      valley.dataset.way=dest;
      for(const id of ["way-bed","way-dots"])$(id).setAttribute("d",d);
      for(const p of valley.querySelectorAll(".place")){
        if(p.dataset.place===dest)p.setAttribute("aria-current","location");
        else p.removeAttribute("aria-current");
      }
      $("follow").textContent="Ir "+(dest==="habits"?"al ":"a la ")+name+" →";
      $("follow").setAttribute("aria-expanded","true");
      $("stop-way").hidden=false;
      $("follow").focus({preventScroll:true});
    }
    $("follow").onclick=()=>{
      const dest=valley.dataset.way;
      if(dest){
        valley.querySelector('[data-place="'+dest+'"]').click();
        return;
      }
      $("asc-line").click();
      const today=VitaStore.getTodayKey();
      const active=["running","paused"].includes(state.sharedWorkout?.status);
      const due=state.calories.pantryItems.some(i=>i.qtyG>0&&i.expiry===today);
      const pending=state.habits.some(h=>!h.done);
      advise(active?"entrenar":due?"despensa":pending?"hábitos":"misiones");
    };
    $("stop-way").onclick=()=>{clearWay();$("follow").focus()};
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden)clearWay();
    });
    window.addEventListener("vitaquest:remote-state",clearWay);
    document.addEventListener("keydown",event=>{
      if(event.key==="Escape"&&valley.dataset.way&&!document.querySelector("dialog[open]")&&$("identity-profile").hidden)clearWay();
    });
    const clarify=$("portion-review");
    function askPortions(query,respond){
      const match=query.trim().toLowerCase().match(/^(com[ií]|he comido|desayun[ée]|almorc[ée]|cen[ée]|snack)\s+(.+?)\.?$/);
      if(!match)return false;
      const parts=match[2].split(/(?:\s+y\s+|,\s+)(?=\d|(?:un|una|uno|dos|tres|cuatro|cinco)\s)/);
      const meal=({d:"Desayuné",a:"Almorcé",s:"Snack"})[match[1][0]]||(/^cen/.test(match[1])?"Cené":"");
      const weighed=/^\d+(?:[.,]\d+)?\s*(kg|g|gramos?|kilos?)\s+/;
      if(meal&&parts.every(part=>weighed.test(part)))return false;
      if(parts.length>8)return false;
      const owner=scope(),today=VitaStore.getTodayKey();
      const names=[...new Set(state.calories.pantryItems.filter(x=>x.qtyG>0&&(!x.expiry||x.expiry>=today)).map(x=>x.name))];
      const lines=[];
      const label=document.createElement("label"),select=document.createElement("select");
      label.textContent="Comida";
      for(const [title,value] of [["Elige una comida",""],["Desayuno","Desayuné"],["Almuerzo","Almorcé"],["Cena","Cené"],["Snack","Snack"]])select.add(new Option(title,value));
      select.value=meal;select.required=true;label.append(select);
      clarify.append(label);
      for(const part of parts){
        if(weighed.test(part)){lines.push(()=>part);continue}
        const item=part.match(/^(\d+|un|una|uno|dos|tres|cuatro|cinco)\s+([a-záéíóúüñ ]+)$/);
        if(!item||!names.length){
          clarify.replaceChildren();
          respond("Necesito el producto en la despensa y su peso en gramos. Puedes revisar las cantidades antes de registrar.","Ver despensa","direct-stock");
          return true;
        }
        const row=document.createElement("label"),product=document.createElement("select"),grams=document.createElement("input");
        row.textContent=part+" · peso total comestible (g)";
        product.required=true;product.setAttribute("aria-label","Producto para "+part);
        product.add(new Option("Elige el producto",""));
        for(const name of names)product.add(new Option(name,name));
        const exact=names.find(name=>name.toLowerCase()===item[2]);
        if(exact)product.value=exact;
        Object.assign(grams,{type:"number",min:"0.001",max:"100000",step:"0.001",required:true,inputMode:"decimal",placeholder:"Total en gramos"});
        grams.setAttribute("aria-label","Gramos de "+part);
        row.append(product,grams);clarify.append(row);
        lines.push(()=>grams.value+" g de "+product.value);
      }
      respond("Revisa los ingredientes de «"+query+"». Aún no se ha descontado nada.");
      const review=document.createElement("button");
      review.className="btn btn-secondary";review.textContent="Calcular y revisar";clarify.append(review);
      clarify.onsubmit=e=>{
        e.preventDefault();
        if(owner!==scope()||today!==VitaStore.getTodayKey()){guide.close();return}
        advise(select.value+" "+lines.map(line=>line()).join(" y "));
      };
      return true;
    }
    function advise(query){
      clarify.replaceChildren();clarify.onsubmit=null;
      $("guide-way").hidden=true;
      $("guide-way").onclick=null;
      const last=conversation?.owner===scope()?conversation:null;
      conversation=null;
      const q=query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
      const done=state.habits.filter(h=>h.done).length;
      const pending=state.habits.length-done;
      const water=state.water.currentMl;
      const sessions=state.workoutsCompletedToday||0;
      const active=["running","paused"].includes(state.sharedWorkout?.status);
      const respond=(message,label,id)=>{
        $("advice").textContent=message;
        const dest=({
          "today-workout":"workouts","suggested":"workouts","guide-missions":"companion",
          "direct-stock":"calories","fast-food":"calories","see-energy":"calories",
          "guide-water":"habits","see-habits":"habits"
        })[id];
        if(dest&&id!=="suggested"){
          $("guide-way").hidden=false;
          $("guide-way").textContent="Ver camino · "+paths[dest][1];
          $("guide-way").onclick=()=>{
            showWay(dest);
          };
        }
        const go=$("guide-go");
        go.hidden=!id;
        go.textContent=label||"";
        go.onclick=id?()=>{guide.close(); if(id==="week-link")switchTab("dashboard"); (id==="guide-water"?document.querySelector("[data-tab=habits]"):id==="guide-missions"?document.querySelector("[data-tab=companion]"):$(id)).click()}:null;
      };
      if(/dolor|lesion|mareo|medicam|enferm/.test(q))return respond("No puedo evaluar síntomas. Si algo te preocupa, consulta a un profesional de salud.");
      if(/sincroniz|en la nube|se guardo|mis datos|otro dispositivo|copia de seguridad/.test(q)){
        return respond(window.VitaCloud?.saveSummary?.() || "Este modo guarda los datos en el dispositivo.","Ver mi cuenta","open-profile");
      }
      if(/cuanta agua (me )?falta|cuanto (me )?falta.*agua/.test(q)){
        const goal=state.water.goalMl;
        const amount=goal>water?goal-water:0;
        return respond(goal>0?(amount?"Faltan "+amount+" ml para tu objetivo de hoy.":"Ya alcanzaste tu objetivo de agua."):"Hoy registraste "+water+" ml.","Ver hidratación","guide-water");
      }
      if(/que hago ahora|que sigue|por donde empiezo/.test(q)){
        if(active)return respond(state.sharedWorkout.status==="paused"?"Tu sesión está en pausa. Puedes volver sin activar el cronómetro.":"Tienes una rutina en curso.","Volver a mi sesión","today-workout");
        const today=VitaStore.getTodayKey();
        const due=state.calories.pantryItems.find(x=>x.qtyG>0&&x.expiry===today);
        if(due)return respond(due.name+" vence hoy. Revisa la etiqueta y las opciones de tu despensa.","Ver despensa","direct-stock");
        const habit=state.habits.find(h=>!h.done);
        if(habit?.title)return respond("Puedes empezar por «"+habit.title+"».","Ver mis hábitos","see-habits");
        if(done)return respond("Ya completaste tus hábitos. ¿Vemos tu progreso?","Mi semana","week-link");
      }
      if(/santuario|casa de lumi|decorar/.test(q))return respond("Elige la luz y los objetos de tu refugio.","Visitar","ce-home");
      if(/diario de aventuras|resumen (de hoy|nocturno)|como me fue hoy/.test(q)){
        return respond("Hoy llevas "+done+" hábitos completados, "+sessions+" entrenamientos y "+state.calories.foodLogs.length+" registros de comida. "+(water?water+" ml de agua anotados. ":"")+"Puedes cerrar el día a tu ritmo.","Abrir diario","ce-book");
      }
      const available=q.match(/\b(\d{1,3})\s*min(?:utos?)?\b/);
      if((available||/poco tiempo/.test(q))&&/entren|rutina|ejerc|tengo|dispongo/.test(q)&&!/hice|complete|registre|termine/.test(q)){
        const minutes=available?Number(available[1]):10;
        if(minutes<5)return respond("Puedes elegir una pausa. La ruta más breve necesita cinco minutos.");
        const gear=/sin (equipo|material|pesas)/.test(q)?"none":/barra/.test(q)?"gym":/mancuerna/.test(q)?"weights":/silla/.test(q)?"chair":/colchoneta/.test(q)?"mat":null;
        respond("Preparé una ruta de hasta "+minutes+" minutos. Revisa el equipo y elige si prefieres descansar.","Revisar ruta","it-open");
        $("guide-go").onclick=()=>{
          $("it-open").click();
          const field=$("it-minutes");
          field.value=String(Math.max(...Array.from(field.options,o=>Number(o.value)).filter(n=>n<=minutes)));
          if(gear)$("it-gear").value=gear;
          drawItinerary();
        };
        return;
      }
      if(/plan (de |para )?hoy|mi ruta|organiza mi dia|plan del dia/.test(q))return respond("Adapta la ruta a tu tiempo y equipo o elige un día de descanso.","Ver mi ruta","it-open");
      if(/paisaje|clima|lluvia|invierno|estaciones/.test(q))return respond("Elige cómo se ve tu valle. El clima es decorativo y no necesita tu ubicación.","Elegir paisaje","weather-open");
      if(/\brir\b|repeticiones en reserva/.test(q))return respond("RIR son las repeticiones que crees que aún podrías hacer con buena técnica. Si terminas con 8 y podrías hacer 2 más, anota 2. No necesitas llegar al fallo.","Ver entrenamiento","today-workout");
      if(/record|mejor marca/.test(q)){
        const best=new Map();
        for(const s of VitaInsights.completed(state.routineSessions)){
          for(const log of s.exerciseLogs||[]){
            if(VitaInsights.timed(log.targetReps))continue;
            for(const set of log.sets||[]){
              if(!VitaInsights.loaded(set))continue;
              const old=best.get(log.exerciseName);
              if(!old||set.loadKg>old.loadKg||(set.loadKg===old.loadKg&&set.reps>old.reps))best.set(log.exerciseName,set);
            }
          }
        }
        const lines=[...best].slice(0,4).map(([name,set])=>name+" · "+set.loadKg+" kg × "+set.reps);
        return respond(lines.length?"Mayor carga registrada por ejercicio · "+lines.join(" / "):"Aún no hay marcas con carga. Registra repeticiones y kg al terminar una serie.","Ver entrenamiento","today-workout");
      }
      const day=VitaStore.getTodayKey();
      if(/sincron|pendiente de subir|mi nube|conexion/.test(q)){
        const cloud=window.VitaCloud;
        const message=cloud?.getUser()?[cloud.syncLabel(),$("sync-queue").textContent,$("sync-live").textContent].filter(Boolean).join(" · "):"Este perfil es local. Para compartir registros entre equipos comprueba la cuenta en Perfil.";
        return respond(message,"Revisar mi cuenta","open-profile");
      }
      if(!/receta|cocinar/.test(q)&&/(?:caduca|vence|aprovechar).*(?:semana|pronto|dias)/.test(q)){
        const soon=VitaInsights.stockView(state.calories.pantryItems,day,"soon","date");
        const pick=soon.length&&Expedition.readyRecipes(state.calories.recipes||[],state.calories.pantryItems,day).find(row=>row.expiry&&soon.some(r=>r.item.expiry===row.expiry)&&row.grams>0);
        if(pick){
          respond((soon.length===1?"Vence pronto":"Vencen pronto "+soon.length+" lotes")+" · "+soon.slice(0,3).map(r=>r.item.name).join(", ")+". Tienes ingredientes para preparar «"+pick.recipe.name+"».","Ver receta","direct-stock");
          $("guide-go").onclick=()=>{
            guide.close();switchTab("calories");document.querySelector("[data-food-view=recipes]").click();
            $("recipe-pick").value=pick.recipe.id;$("recipe-pick").dispatchEvent(new Event("change"));
          };
          return;
        }
        return respond(soon.length?"En los próximos siete días vencen "+soon.length+" lotes. "+soon.slice(0,3).map(r=>r.item.name+" · "+r.item.expiry).join(", "):"No hay lotes disponibles con vencimiento registrado en los próximos siete días.","Ver despensa","direct-stock");
      }
      if(askPortions(query,respond))return;
      const plan=Expedition.mealPlan(query,state.calories.pantryItems,day);
      if(plan){
        if(plan.error)return respond(plan.error,"Revisar despensa","direct-stock");
        const {entry,stockUsed}=plan;
        const owner=scope(),profile=state,stock=JSON.stringify(state.calories.pantryItems);
        respond(entry.meal+" · "+plan.detail+". Estimación: "+Math.round(entry.kcal)+" kcal y "+entry.prot.toFixed(1)+" g de proteína. Se descontarán "+entry.portion+" de tu despensa.");
        const go=$("guide-go");
        go.hidden=false;
        go.textContent="Registrar y descontar";
        go.onclick=()=>{
          cancelOffer();
          if(owner!==scope()||profile!==state||day!==VitaStore.getTodayKey()||
            stock!==JSON.stringify(state.calories.pantryItems)){
            $("advice").textContent="Los datos cambiaron. Vuelve a pedirme el registro.";
            return;
          }
          for(const {lot,grams} of stockUsed){
            const item=state.calories.pantryItems.find(x=>x.id===lot);
            item.qtyG=Math.max(0,Number((item.qtyG-grams).toFixed(9)));
          }
          logFoodEntry(entry,stockUsed);
          guide.close();
        };
        return;
      }
      if(/lista de (la )?compras?|que (me )?falta|carrito|supermercado/.test(q)){
        const {shopping}=VitaInsights.inventory(state.calories.pantryItems,day,state.calories.stockMin||500);
        const marks=cartMarks(shopping,day);
        const left=shopping.filter(line=>!marks.has(line));
        respond(left.length?"Te falta comprar "+left.slice(0,4).join(", ")+(left.length>4?" y "+(left.length-4)+" más.":"."):marks.size?"Todo está en el carrito. Recuerda actualizar la despensa.":"No hay faltantes entre los productos registrados.","Ver compras","direct-stock");
        $("guide-go").onclick=()=>{
          guide.close();$("direct-stock").click();
          $("restock").scrollIntoView({block:"start"});
        };
        return;
      }
      if(/mi evolucion|cuanto me falta para subir|mi siguiente nivel/.test(q)){
        const xp=state.companion.xp;
        const {current,next}=getStageInfo(xp);
        return respond(current.name+" · "+xp+" XP. "+(next?"A "+(next.minXp-xp)+" XP de "+next.name+". Puedes avanzar a tu ritmo.":"Llegaste a la última evolución."),"Ver compañero","pet-link");
      }
      const budget=q.match(/\b(\d{1,3})\s*min/);
      const gearHint=/sin (equipo|pesas|material)/.test(q)?"none":/silla/.test(q)?"chair":/mancuernas/.test(q)?"weights":/colchoneta/.test(q)?"mat":/cualquier equipo/.test(q)?"all":null;

      const other=/^(?:y )?(?:otra|otra opcion|otra rutina|la siguiente|algo diferente)[?!. ]*$/.test(q.trim());
      const usual=/como siempre|mi entrenamiento habitual|mis preferencias de entrenamiento/.test(q);
      const prior=usual?(preferences().memory?preferences().training:null):last;
      const follow=!!last&&(/^(?:[¿? ]*y )?(?:con |sin |cualquier equipo)/.test(q)&&gearHint||other);
      if((follow||budget||usual)&&!active&&!/no quiero|no puedo|descansar|\bml\b/.test(q)){
        const minutes=Number(budget?.[1]??prior?.minutes);
        const requested=gearHint||prior?.gear||"all";
        const gear=Object.hasOwn({none:1,chair:1,weights:1,gym:1,mat:1,all:1},requested)?requested:"all";
        if(!Number.isInteger(minutes)||minutes<1||minutes>360)return respond("¿De cuánto tiempo dispones? Prueba con «15 minutos sin equipo».");
        const fit=state.routines.filter(r=>workoutCtrl.getTotalDurationSec(r)<=minutes*60&&(gear==="all"||(r.equipment||"none")===gear));
        const counts=new Map();
        for(const row of VitaInsights.completed(state.routineSessions||[]))counts.set(row.routineId,(counts.get(row.routineId)||0)+1);
        if($("guide-memory").checked)fit.sort((a,b)=>(counts.get(b.id)||0)-(counts.get(a.id)||0));
        const offset=other&&last&&fit.length?(last.offset+1)%fit.length:0;
        conversation={owner:scope(),minutes,gear,offset};
        if(!fit.length)return respond("No encuentro una rutina con esos filtros. Puedes decir «con silla» o «20 minutos».","Ver rutinas","today-workout");
        if($("guide-memory").checked)remember("entrenar");
        const selected=fit[offset];
        const why=$("guide-memory").checked&&counts.has(selected.id)?" Ya la has completado antes.":"";
        respond((other&&fit.length===1?"Solo encontré una opción. ":"")+selected.name+" · "+Math.ceil(workoutCtrl.getTotalDurationSec(selected)/60)+" min." + why+" Puedes pedirme otra o cambiar el equipo.");
        const go=$("guide-go");go.hidden=false;go.textContent="Ver selección";
        go.onclick=()=>{
          guide.close();switchTab("workouts");showWorkoutView("catalog");
          const select=$("routine-filter-time");
          select.querySelector("[data-lumi]")?.remove();
          if(![...select.options].some(o=>o.value===String(minutes))){
            const extra=new Option(minutes+" min",String(minutes));extra.dataset.lumi="";select.add(extra);
          }
          $("find-routine").value=other?selected.name:"";
          $("routine-filter-category").value="all";
          $("routine-filter-min-time").value="0";
          $("routine-filter-equipment").value=gear;
          select.value=String(minutes);filterLibrary();
        };
        return;
      }
      const match=q.trim().match(/^(?:he (?:tomado|bebido)|tome|bebi|registrar?|anota|anadir|anade)\s+(\d+(?:[.,]\d{1,3})?)\s*(ml|mililitros?|l|litros?)(?: de agua)?[.!]?$/);
      if(match){
        const ml=Number(match[1].replace(",","."))*(match[2].startsWith("l")?1000:1);
        if(ml<10||ml>2500||Math.abs(ml-Math.round(ml))>1e-7)return respond("Indica una cantidad entera de 10 a 2500 ml por registro.");
        return waterOffer(Math.round(ml),$("guide-go"),$("advice"));
      }
      const topic=topics.find(t=>q.includes(t.normalize("NFD").replace(/[\u0300-\u036f]/g,"")));
      if(topic&&$("guide-memory").checked)remember(topic);
      if(/cocinar|receta/.test(q)){
        const today=VitaStore.getTodayKey(), recipes=state.calories.recipes||[];
        const ready=Expedition.readyRecipes(recipes,state.calories.pantryItems,today)[0];
        respond(ready?"Tienes ingredientes para una porción de "+ready.recipe.name+"."+(ready.expiry?" Usa un lote que vence el "+ready.expiry+".":""):"No encuentro recetas guardadas con ingredientes suficientes. Puedes crear una en la posada.","Ver recetas","direct-stock");
        $("guide-go").onclick=()=>{guide.close();switchTab("calories");document.querySelector("[data-food-view=recipes]").click();
          if(ready){$("recipe-pick").value=ready.recipe.id;$("recipe-pick").dispatchEvent(new Event("change"))}};
        return;
      }
      if(/vence|caduc|despensa/.test(q)){
        const today=VitaStore.getTodayKey();
        const items=state.calories.pantryItems.filter(i=>i.qtyG>0&&(!i.expiry||i.expiry>=today));
        const first=items.filter(i=>i.expiry).sort((a,b)=>a.expiry.localeCompare(b.expiry))[0];
        const line=first?(first.expiry===today?"La fecha de tu lote de "+first.name+" es hoy. Quedan "+first.qtyG+" g. Revisa la etiqueta.":"Próxima fecha en la despensa · "+first.name+" · "+first.qtyG+" g · "+first.expiry+"."):items.length?"No hay fechas próximas registradas.":"No encuentro existencias vigentes.";
        return respond(line,"Revisar despensa","direct-stock");
      }
      if(/\b(5|10|20|cinco|diez|veinte)\s*min/.test(q)&&!active){
        const duration=q.match(/\b(5|10|20|cinco|diez|veinte)\s*min/)[1];
        const n=({cinco:5,diez:10,veinte:20})[duration]||duration;
        respond("Puedo buscar una rutina de hasta "+n+" minutos.","Buscar rutina","suggested");
        $("guide-go").onclick=()=>{
          guide.close();switchTab("dashboard");
          document.querySelector('input[name="time-budget"][value="'+n+'"]').checked=true;
          if(/sin (?:equipo|pesas)/.test(q))$("time-gear").value="none";
          renderTimePick();reveal("pick");
        };
        return;
      }
      if(/descans|cansad|agotad|pausa|dormir/.test(q))return respond("Podemos dejar la aventura para después. Si quieres, en Misiones puedes registrar una pausa.","Ver misiones","guide-missions");
      if(/despensa|inventario|caduc|compra/.test(q))return respond("Vamos a la despensa de la posada. Allí puedes revisar cantidades y fechas antes de comprar.","Abrir despensa","direct-stock");
      if(/agua|hidrat|bebi/.test(q))return respond("Hoy tienes "+water+" ml de agua registrados. Elige solo lo que hayas tomado.","Agua y hábitos","guide-water");
      if(/comid|aliment|desayun|almuer|cena|snack/.test(q))return respond("Vamos a buscar el alimento. Revisa la porción antes de guardar.","Registrar alimento","fast-food");
      if(/nutri|calor|macro/.test(q))return respond("En la posada puedes consultar el balance estimado según tus registros.","Ver balance","see-energy");
      if(/mision|reto/.test(q))return respond("En la torre puedes ver tus retos y reclamar recompensas.","Ver misiones","guide-missions");
      if(/como voy|resumen|progreso|semana/.test(q))return respond("Hoy llevas "+done+" de "+state.habits.length+" hábitos, "+water+" ml de agua y "+sessions+" sesiones registradas.","Mi semana","week-link");
      if(/entren|rutina|ejercicio/.test(q)||active&&/ahora/.test(q))return respond(active?"Hay una sesión abierta. Puedes revisarla cuando quieras.":sessions?"Ya registraste entrenamiento hoy. También puedes descansar.":"En la arena puedes elegir una rutina según el tiempo que tengas.",active?"Ver sesión":"Ver rutinas","today-workout");
      if(/habit|ahora|empiezo|hola|sigue|ayuda/.test(q)){
        if(pending)return respond("Tienes "+pending+(pending===1?" hábito pendiente.":" hábitos pendientes.")+" ¿Revisamos cuál te apetece hacer?","Ver hábitos","see-habits");
        if(!done)return respond("Podemos empezar por un hábito pequeño y fácil de repetir.","Explorar hábitos","guide-water");
        return respond("Completaste todos tus hábitos de hoy. ¿Vemos cómo ha ido la semana?","Mi semana","week-link");
      }
      respond("Todavía no entiendo esa pregunta. Puedo guiarte por hábitos, agua, comidas, despensa, entrenamiento y misiones.");
    }
    $("spring-guide").onclick=()=>{$("asc-line").click();advise("agua")};
    let affection=0;
    $("guide-avatar").onclick=()=>{
      const pet=$("guide-avatar");
      const messages={
        calm:["Me quedaría aquí un ratito.","Un respiro juntos. Gracias."],
        explorer:["¡Una caricia antes de la aventura!","¿Exploramos el valle juntos?"],
        friend:["¡Me encanta que estés aquí!","Ese mimo me alegró el día."]
      };
      const voice=messages[pet.dataset.character]||messages.friend;
      $("guide-hello").textContent="♥ "+voice[affection++%voice.length];
      pet.dataset.pose=affection%2?"cheer":"hello";
    };
    $("guide-menu").onclick=$("asc-line").onclick=()=>{
      $("guide-avatar").dataset.pose="hello";
      const prefs=preferences(),hour=new Date().getHours();
      $("guide-tone").value=prefs.tone||"warm";
      $("guide-memory").checked=!!prefs.memory;
      const hello=hour<5||hour>=19?"Buenas noches":hour<12?"Buenos días":"Buenas tardes";
      $("guide-hello").textContent=({warm:hello+" · Estoy aquí contigo",short:"Resumen local",quest:"Tu aventura continúa · "+hello})[prefs.tone||"warm"];
      const personality=$("pet-style").value;
      const pet=state.companion;
      const helloLines={
        friend:["¿Vamos paso a paso?","Me alegra verte por aquí.","¿Compartimos un momento?"],
        explorer:["El valle tiene caminos por descubrir.","¿Trazamos una ruta?","Hoy tú eliges el destino."],
        calm:["Vamos sin prisa.","Hagamos una cosa a la vez.","Un respiro también cuenta."]
      };
      if($("guide-tone").value==="warm"){
        const index=(new Date().getDate()+Math.floor(hour/6)+Number(state.workoutsCompletedToday||0))%3;
        $("guide-hello").textContent=hello+(state.personalProfile?.name?", "+state.personalProfile.name:"")+" · "+(helloLines[personality]||helloLines.friend)[index];
      }
      $("guide-name").textContent=(pet.name||"Lumi")+" · Tu guía";
      $("guide-avatar").dataset.character=personality;
      $("resume-topic")?.remove();
      if(prefs.memory&&topics.includes(prefs.topic)){
        const chip=document.createElement("button");chip.id="resume-topic";chip.textContent="Retomar · "+prefs.topic;
        $("prompts").prepend(chip);
      }
      const alert=$("guide-alert");
      const pending=window.VitaCloud?.getUser()&&/pendiente|sin confirmar|falló/i.test($("sync-queue").textContent)&&!$("sync-queue").textContent.startsWith("Sin envíos");
      const upcoming=VitaInsights.stockView(state.calories.pantryItems||[],VitaStore.getTodayKey(),"soon","date");
      alert.hidden=!pending&&(!upcoming.length||upcoming[0].item.expiry===VitaStore.getTodayKey());
      alert.textContent=pending?"Revisar cambios locales →":upcoming.length===1?"Un lote vence pronto →":upcoming.length+" lotes vencen pronto →";
      alert.onclick=()=>advise(pending?"sincronización":"qué vence pronto");
      clearWay();
      guide.showModal();
      advise($("guide-tone").value==="short"?"cómo voy":"qué hago ahora");
    };
    guide.onclose=()=>{if(guide.open)return;clarify.replaceChildren();clarify.onsubmit=null;conversation=null;$("resume-topic")?.remove();question.value="";$("advice").textContent="";$("guide-go").onclick=null};
    $("prompts").onclick=e=>{if(e.target.closest("button"))advise(e.target.textContent)};
    $("ask").onsubmit=e=>{e.preventDefault();advise(question.value);question.value=""};

    $("go-map").onclick=()=>switchTab("dashboard");
    $("sip-undo").onclick=undoLastWater;
    const habits=$("habit-check"),orbitHabits=$("orbit-habits");
    function quickPanel(showHabits){
      habits.hidden=!showHabits;
      habits.open=showHabits;
      quick.querySelector(".quick-water").hidden=showHabits;
      orbitHabits.setAttribute("aria-expanded",String(showHabits));
      orbitHabits.lastChild.textContent=showHabits?"Agua":"Hábitos";
    }
    orbitHabits.onclick=()=>quickPanel(habits.hidden);
    habits.ontoggle=()=>{if(!habits.open&&!habits.hidden){quickPanel(false);orbitHabits.focus()}};
    const grip=quick.querySelector("form");
    let swipe;
    grip.onpointerdown=e=>{
      if(e.target.closest("button")||!e.isPrimary)return;
      swipe=[e.clientX,e.clientY];
      grip.setPointerCapture(e.pointerId);
    };
    grip.onpointerup=e=>{
      if(swipe&&e.isPrimary&&e.clientY-swipe[1]>Math.max(60,Math.abs(e.clientX-swipe[0])))quick.close();
      swipe=null;
    };
    grip.onpointercancel=grip.onlostpointercapture=()=>{swipe=null};
    $("log-now").onclick=()=>{
      const day=state.lastActiveDate;
      handleDailyRollover(state);
      if(day!==state.lastActiveDate)persistAndRender();
      quickPanel(false);
      $("quick-custom").open=false;
      $("quick-ml").reset();
      quick.showModal();quick.scrollTop=0;
    };
    $("quick-ml").onsubmit=event=>{
      event.preventDefault();
      const amount=event.currentTarget.querySelector("input").valueAsNumber;
      quick.close();
      addWater(amount);
    };
    $("quick-training").onclick=()=>$("today-workout").click();
    $("direct-stock").onclick=()=>{
      switchTab("calories");
      document.querySelector('[data-food-view="pantry"]').click();
    };
    for(const dialog of [atlas,quick]){
      dialog.addEventListener("click",event=>{
        if(!event.target.closest(".pin,#orbit-habits,#atlas-related,#reset-search,#pin-order,#recent-places,#walk-hide")&&event.target.closest("button[type=button],button:not([type])")&&!event.target.closest("form"))dialog.close();
      },true);
    }
    document.querySelectorAll("[data-place]").forEach(point=>{
      point.onclick=()=>{
        const destination=point.dataset.place;
        const jump=valley.dataset.way===destination?recommended:null;
        clearWay();
        if(jump){jump();return}
        document.querySelector('[data-tab="'+destination+'"]').click();
        if(destination==="calories")document.querySelector('[data-food-view="balance"]').click();
        $("go-map").focus({preventScroll:true});
      };
    });
    for(const menu of document.querySelectorAll("details.route")){
      function updateRoute(){
        const selected=menu.querySelector('button[aria-pressed="true"], button.active');
        menu.querySelector("summary b").textContent=selected?.textContent.trim()||"Elegir";
      }
      updateRoute();
      new MutationObserver(updateRoute).observe(menu.querySelector(".route-options"),{
        subtree:true,attributes:true,attributeFilter:["class","aria-pressed"]
      });
      menu.addEventListener("click",event=>{
        if(!event.target.closest("button"))return;
        menu.open=false;
        updateRoute();
        if(event.isTrusted)menu.querySelector("summary").focus({preventScroll:true});
      });
    }
    document.addEventListener("keydown",event=>{
      if(event.key!=="Escape"||document.querySelector("dialog[open]")||!$("identity-profile").hidden)return;
      const expanded=document.querySelector("details.route[open]");
      if(expanded)expanded.open=false;
      else if(!$("tab-dashboard").classList.contains("active"))switchTab("dashboard");
    });
    setupWelcome();
    $("timer-haptics-setting").hidden = typeof navigator.vibrate !== "function";
    $("timer-haptics").checked = Boolean(state.workoutVibration);
    $("timer-haptics").onchange = event => { state.workoutVibration = event.target.checked; saveState(state); };
    $("food-jump-add").onclick = () => { document.querySelector('[data-food-view="recorder"]')?.click();
      const search = $("food-search-input");
      if (!search.getClientRects().length) document.querySelector('[data-food-tab="catalog"], [data-food-mode="catalog"]')?.click();
      const section = search.closest(".card");
      section.scrollIntoView({block:"start"});
      if (search.getClientRects().length) search.focus({preventScroll:true});
    };
    $("food-jump-repeat").onclick = () => {
      if(state.calories.favoriteMeals?.length||state.calories.previousMeals?.foods?.length)$("today-meal").click();
      else {record("catalog")();$("my-meals").click()}
    };
    $("food-jump-diary").onclick = () => document.querySelector('[data-food-view="diary"]')?.click();
    document.querySelectorAll("[data-workout-view]").forEach(button => button.onclick = () => showWorkoutView(button.dataset.workoutView));
    $("today-water").onclick = () => { handleDailyRollover(state); addWater(250); };
    $("live-session").onclick=()=>$("today-workout").click();
    $("today-workout").onclick = () => { switchTab("workouts"); if (["paused","running"].includes(state.sharedWorkout?.status)) $("timer-stage").scrollIntoView({block:"center"}); };
    const repeat = $("repeat-meal");
    const repeatType = $("repeat-meal-type");
    const repeatSize = $("repeat-meal-size");
    let yesterdayMeals = [];
    const source = $("repeat-meal-source");
    const favorites = () => state.calories.favoriteMeals || [];
    const phrase=$("phrase-text"),use=$("phrase-use"),note=$("phrase-note"),choices=$("phrase-options");
    function clearPhrase(){
      choices.replaceChildren();use.hidden=true;use.onclick=null;note.textContent="";
    }
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    let listening;
    const dictation=$("meal-dictate");
    function stopSpeech(){
      const old=listening;listening=null;old?.abort();dictation.textContent="Dictar";
    }
    dictation.hidden=!Speech;
    $("voice-help").textContent=Speech?"El dictado del navegador puede enviar audio a su proveedor.":"Usa el micrófono de tu teclado para dictar.";
    dictation.onclick=()=>{
      if(listening){stopSpeech();note.textContent="Dictado cancelado.";return}
      if(phrase.value.trim()&&!confirm("¿Reemplazar el texto con el dictado?"))return;
      clearPhrase();
      try{
        const speech=listening=new Speech();
        speech.lang="es-EC";speech.continuous=false;speech.interimResults=false;
        dictation.textContent="Cancelar dictado";note.textContent="Escuchando…";
        speech.onresult=e=>{
          if(listening!==speech)return;
          const result=e.results[0][0].transcript.trim();
          stopSpeech();
          if(!result||result.length>360){note.textContent="Prueba con una frase más corta.";return}
          phrase.value=result;$("phrase-form").requestSubmit();
        };
        speech.onend=speech.onerror=()=>{
          if(listening!==speech)return;
          stopSpeech();note.textContent="No se pudo dictar. Puedes escribir la comida.";
        };
        speech.start();
      }catch{stopSpeech();note.textContent="Usa el teclado para dictar."}
    };
    for(const event of ["vitaquest:profile-selected","vitaquest:remote-state","pagehide"])window.addEventListener(event,()=>{
      stopSpeech();clearPhrase();phrase.value="";$("meal-habits").replaceChildren();
    });
    const voiceObserver=new IntersectionObserver(entries=>{
      if(listening&&!entries[0].isIntersecting){stopSpeech();clearPhrase()}
    });
    voiceObserver.observe(dictation);
    phrase.oninput=()=>{stopSpeech();clearPhrase()};
    function showHabits(){
      const history=state.dailyHistory.slice(-14),seen=new Map(),box=$("meal-habits");
      box.replaceChildren();
      for(const day of history){
        for(const meal of ["Desayuno","Almuerzo","Cena","Snack"]){
          const foods=(day.foodLogs||[]).filter(x=>x.meal===meal);
          const names=foods.flatMap(x=>x.plateParts?.length?x.plateParts.map(p=>p.food.name):[x.name]).sort();
          if(names.length<2||names.length>12||names.some(name=>!catalogAllowed({name})))continue;
          const key=JSON.stringify([meal,names]),dates=seen.get(key)?.dates||new Set();
          dates.add(day.date);seen.set(key,{meal,foods,names,dates});
        }
      }
      for(const item of [...seen.values()].filter(x=>x.dates.size>=2).sort((a,b)=>b.dates.size-a.dates.size).slice(0,3)){
        const button=document.createElement("button");
        button.type="button";button.className="chip-btn";
        button.textContent=item.meal+" habitual · "+item.names.slice(0,2).join(" + ")+(item.names.length>2?"…":"");
        button.onclick=()=>{
          stopSpeech();phrase.value="";clearPhrase();
          reviewPhrase(VitaInsights.recallMeal("igual que ayer",[],{date:"habit",foods:item.foods},"habit",item.meal));
        };
        box.append(button);
      }
    }
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden&&listening){stopSpeech();clearPhrase()}
    });
    $("meal-phrase").addEventListener("toggle",()=>{
      if($("meal-phrase").open)showHabits();
      else{stopSpeech();$("meal-habits").replaceChildren()}
    });

    window.addEventListener("vitaquest:profile-selected",()=>{phrase.value="";clearPhrase();$("meal-phrase").open=false});
    window.addEventListener("vitaquest:food-preferences",()=>{
      clearPhrase();$("recipe-proposal").replaceChildren();
      if($("meal-phrase").open)showHabits();
    });
    $("phrase-form").onsubmit=e=>{
      e.preventDefault();clearPhrase();
      stopSpeech();handleDailyRollover(state);
      reviewPhrase(VitaInsights.recallMeal(phrase.value,getAllFoods(state).filter(catalogAllowed),state.calories.previousMeals,VitaStore.getYesterdayKey(),$("food-meal-select").value));
    };
    function reviewPhrase(parsed){
      const day=VitaStore.getTodayKey();
      if(parsed.rows?.some(r=>r.selected&&!mealAllowed([r.selected]))){note.textContent="Revisa tus preferencias de alimentos.";return}
      if(parsed.error){note.textContent=parsed.error;return}
      const parts=()=>parsed.rows.map(row=>row.selected);
      function preview(){
        use.hidden=parts().includes(null);
        if(use.hidden){note.textContent="Elige las preparaciones que faltan.";return}
        const result=plateSummary(parts());
        if(result.error){use.hidden=true;note.textContent=result.error;return}
        note.textContent="≈ "+Math.round(result.totals.kcal)+" kcal · "+result.totals.prot.toFixed(1)+" g de proteína. Puedes ajustar los gramos en el plato.";
      }
      for(const row of parsed.rows){
        const label=document.createElement("div");
        const describe=p=>p.food.name+" · "+(p.grams?p.grams+" g":p.qty+" × "+p.food.portion)+" · "+Math.round(p.food.kcal*p.qty)+" kcal";
        label.textContent=row.chunk;
        if(row.options.length===1&&row.selected)label.append(document.createElement("br"),describe(row.selected));
        else{
          const picker=document.createElement("details"),summary=document.createElement("summary");
          summary.textContent=row.selected?describe(row.selected):"Elegir alimento";
          picker.append(summary);
          for(const option of row.options){
            const button=document.createElement("button");
            button.type="button";button.className="btn btn-secondary";button.textContent=describe(option);
            button.onclick=()=>{
              row.selected=option;summary.textContent=describe(option);picker.open=false;summary.focus();preview();
            };
            picker.append(button);
          }
          label.append(picker);
        }
        choices.append(label);
      }
      preview();
      use.onclick=()=>{
        if(day!==VitaStore.getTodayKey()){clearPhrase();note.textContent="Cambió el día. Vuelve a revisar.";return}
        if(use.hidden||!mealAllowed(parts()))return;
        if(draftParts.length&&!confirm("¿Sustituir el plato que estás armando?"))return;
        resetDish();composing=true;draftParts=snapshotParts(parts());
        if(parsed.meal)$("food-meal-select").value=parsed.meal;
        $("food-search-input").value="";phrase.value="";clearPhrase();$("meal-phrase").open=false;
        drawDraft();renderFoodCatalog();$("meal-draft").scrollIntoView({block:"start"});
      };
    };
    const regional=[
      ["Encebollado",{"f12":120,"f62":150,"f43":60,"f44":35,"usda-167747":15,"usda-169997":3}],
      ["Bolón de verde con queso",{"f61":200,"f17":50,"f95":10}],
      ["Hornado con choclo y papa",{"f79":140,"f59":100,"f19":100,"f44":25}],
      ["Ceviche de camarón",{"f80":150,"f43":80,"f44":40,"usda-167747":30,"usda-169997":4}],
      ["Arroz con menestra",{"f6":150,"f66":120,"f44":25,"f95":5}],
      ["Patacones",{"usda-168199":100}],
      ...VitaStore.DEFAULT_FOODS.filter(f=>f.ingredients).map(f=>[f.name,f.ingredients])
    ];
    for(const [title,weights] of regional){
      const button=document.createElement("button");
      button.type="button";button.className="chip-btn";button.textContent=title;
      button.onclick=()=>{
        const parts=Object.entries(weights).map(([id,grams])=>{
          const food=VitaStore.DEFAULT_FOODS.find(f=>f.id===id);
          return {food,grams,qty:grams/VitaInsights.portionWeight(food.portion)};
        });
        if(!mealAllowed(parts))return showToast("La receta incluye alimentos que prefieres evitar.");
        if(draftParts.length&&!confirm("¿Sustituir el plato que estás armando?"))return;
        resetDish();composing=true;draftParts=parts;
        $("draft-title").value=title;$("local-dishes").open=false;
        $("food-search-input").value="";
        drawDraft();renderFoodCatalog();$("meal-draft").scrollIntoView({block:"start"});
      };
      $("ecuador-list").append(button);
    }
    $("dish-stock").onchange=$("save-leftovers").onchange=$("dish-weighed").onchange=$("cooked-weight").oninput=$("served-weight").oninput=$("dish-yield").oninput=$("dish-eaten").oninput=reviewDraft;
    const hour=new Date().getHours();
    $("food-meal-select").value=hour<11?"Desayuno":hour<15?"Almuerzo":hour<18?"Snack":"Cena";
    $("compose-meal").onclick=()=>{
      composing=!composing;
      drawDraft();renderFoodCatalog();
    };
    $("food-meal-select").onchange=()=>{reviewDraft();renderFoodCatalog()};
    $("save-dish").onclick=()=>{
      const entry=dishEntry();
      if(!entry)return;
      const old=favorites();
      const same=old.find(f=>f.name.toLowerCase()===entry.name.toLowerCase());
      if(!same&&old.length>=20){showToast("Tus 20 platos están guardados. Quita uno en Mis platos para hacer espacio.");return}
      if(same&&!confirm("¿Actualizar «"+same.name+"» con estos ingredientes?"))return;
      const {cooked,served}=dishPlan();
      const serves=cooked?1:$("dish-yield").valueAsNumber;
      const favorite={name:entry.name,meal:entry.meal,serves,...(cooked?{cooked,served}:{}),foods:[{...entry,...plateSummary(draftParts).totals,plateParts:snapshotParts(draftParts)}]};
      state.calories.favoriteMeals=[favorite,...old.filter(f=>f!==same)];
      if(persistAndRender()===false){
        state.calories.favoriteMeals=old;renderFoodCatalog();
        showToast("No se pudo guardar el plato.");return;
      }
      $("draft-title").value=entry.name;
      showToast("Guardado en Mis platos. Aún no se agregó al diario.");
    };
    $("log-dish").onclick=()=>{
      const entry=dishEntry();
      if(!entry)return;
      const plan=dishPlan(),{parts,cooked,served,per100}=plan;
      const {used,error}=draftStock(plan);
      if(error)return reviewDraft();
      const old=state.calories.pantryItems;
      const amounts=new Map(used.map(x=>[x.lot,x.grams]));
      state.calories.pantryItems=old.map(x=>amounts.has(x.id)?{...x,qtyG:x.qtyG-amounts.get(x.id)}:x);
      function commitDish(stock,ingredients){
        if(logFoodEntry(entry,stock,ingredients)===false){
          state.calories.pantryItems=old;renderAll();reviewDraft();return;
        }
        resetDish();
      }
      if(cooked>served&&$("save-leftovers").checked){
        const lot={id:"pantry-"+crypto.randomUUID(),name:entry.name.slice(0,60),qtyG:cooked-served,expiry:"",barcode:null,...per100};
        state.calories.pantryItems.unshift(lot);
        entry.portion=served+" g";
        commitDish([{lot:lot.id,grams:served}]);
        return;
      }
      entry.portion=cooked?served+" g de "+cooked+" g":$("dish-eaten").value+" de "+$("dish-yield").value+" porciones";
      commitDish(used,used.length?undefined:parts);
    };
    $("my-meals").onclick=()=>{
      if(!favorites().length){
        composing=true;drawDraft();renderFoodCatalog();
        showToast("Añade ingredientes y pulsa Guardar en Mis platos.");return;
      }
      $("today-meal").click();
    };
    const destination=$("repeat-destination");
    function repeatParts(full=false){
      const serves=source.value==="favorites"?selectedFavorite()?.serves||1:1;
      const fav=source.value==="favorites"&&selectedFavorite();
      const scale=full?1:Number(repeatSize.value)*(fav?.cooked?fav.served/fav.cooked:1/serves);
      return repeatItems().flatMap(entry=>scaleMeal(entry.plateParts?.length?entry.plateParts:[{food:entry,qty:1}],scale));
    }
    $("copy-dish").onclick=()=>$("adjust-dish").onclick(true);
    $("adjust-dish").onclick=(copy=false)=>{
      const saved=source.value==="favorites"?selectedFavorite():null;
      const full=!!saved?.serves;
      const parts=repeatParts(full);
      if(!parts.length||plateSummary(parts).error||!mealAllowed(parts))return;
      if(draftParts.length&&!confirm("¿Sustituir el plato que estás armando?"))return;
      resetDish();
      if(saved?.cooked){
        $("dish-weighed").checked=true;
        $("cooked-weight").value=saved.cooked;
        $("served-weight").value=saved.served*Number(repeatSize.value);
      }
      $("draft-title").value=copy===true?(saved.name.slice(0,50)+" · copia"):saved?.name||"";
      $("dish-yield").value=full?saved.serves:1;
      $("dish-eaten").value=full?Math.min(saved.serves,Number(repeatSize.value)):1;
      $("food-meal-select").value=destination.value;
      repeat.close();record("catalog")();
      composing=true;draftParts=parts;
      $("food-search-input").value="";
      drawDraft();renderFoodCatalog();
      $("meal-draft").scrollIntoView({block:"center"});
    };
    const selectedFavorite = () => favorites()[Number(repeatType.value)];
    function repeatItems() {
      return source.value === "favorites" ? selectedFavorite()?.foods || [] : yesterdayMeals.filter(food => food.meal === repeatType.value);
    }
    function fillMealOptions() {
      const options = source.value === "favorites"
        ? favorites().map((item,i)=>new Option(item.name,String(i)))
        : Array.from(new Set(yesterdayMeals.map(food=>food.meal)), meal=>new Option(meal,meal));
      repeatType.replaceChildren(...options);
      destination.value=source.value==="favorites"?selectedFavorite()?.meal||"Desayuno":repeatType.value;
      $("remove-meal-favorite").hidden = source.value !== "favorites" || !options.length;
      describeMeal();
    }
    source.onchange = fillMealOptions;
    $("remove-meal-favorite").onclick = () => {
      const favorite = selectedFavorite();
      if (!favorite || !window.confirm("¿Quitar «"+favorite.name+"» de favoritas?")) return;
      state.calories.favoriteMeals = favorites().filter(item=>item!==favorite);
      persistAndRender();
      fillMealOptions();
    };
    function describeMeal() {
      const parts=repeatParts(),result=plateSummary(parts);
      const warning=!parts.length?"No hay comidas en esta lista.":!mealAllowed(parts)?"Este plato contiene alimentos que prefieres evitar.":result.error?"Prueba otra porción para respetar las cantidades.":"";
      $("copy-dish").hidden=source.value!=="favorites"||!parts.length;
      $("copy-dish").disabled=$("adjust-dish").disabled=$("repeat-meal-form").querySelector('button[type="submit"]').disabled=!!warning;
      const portions=source.value==="favorites"?selectedFavorite()?.serves:0;
      const weight=source.value==="favorites"&&selectedFavorite()?.served;
      $("repeat-meal-preview").textContent=warning||(weight?"Porción elegida · "+weight*Number(repeatSize.value)+" g de "+selectedFavorite().cooked+" g\n":portions>1?"Receta de "+portions+" porciones · selección actual\n":"")+parts.map(p=>p.food.name+" · "+(p.grams!=null?p.grams+" g":p.qty+" × "+(p.food.portion||"porción"))).join("\n")+"\n≈ "+Math.round(result.totals.kcal)+" kcal";
    }
    $("today-meal").onclick = () => {
      handleDailyRollover(state);
      const archive = state.calories.previousMeals;
      yesterdayMeals = archive?.date === window.VitaStore.getYesterdayKey() && Array.isArray(archive.foods) ? archive.foods : [];
      if (!yesterdayMeals.length && !favorites().length) {
        switchTab("calories");
        showToast("No hay comidas de ayer para repetir. Puedes registrar una en Comida.");
        return;
      }
      source.value = favorites().length ? "favorites" : "yesterday";
      repeatSize.value = "1";
      fillMealOptions();
      repeat.showModal();
    };
    repeatType.onchange = ()=>{
      destination.value=source.value==="favorites"?selectedFavorite().meal:repeatType.value;
      describeMeal();
    };
    repeatSize.onchange = describeMeal;
    $("repeat-meal-close").onclick = () => repeat.close();
    $("repeat-meal-form").onsubmit = event => {
      event.preventDefault();
      handleDailyRollover(state);
      if (source.value === "yesterday" && state.calories.previousMeals?.date !== window.VitaStore.getYesterdayKey()) { repeat.close(); return; }
      const parts=repeatParts(),result=plateSummary(parts);
      if(!parts.length||result.error||!mealAllowed(parts)||!destination.value)return;
      const name=source.value==="favorites"?selectedFavorite().name:parts.map(p=>p.food.name).join(" + ").slice(0,160);
      repeat.close();
      logFoodEntry({name,meal:destination.value,portion:repeatSize.value+" × porción",...result.totals},[],parts);
      switchTab("calories");
    };
    document.querySelectorAll("[data-guide-example]").forEach(btn => btn.onclick = () => {
      $("guide-text").value = btn.dataset.guideExample;
      $("guide-form").requestSubmit();
    });
    const guideButton = $("guide-action");
    const guideText = $("guide-text");
    function clearSuggestion() { guideButton.hidden=true; guideButton.onclick=null; }
    guideText.addEventListener("input",clearSuggestion);
    function showPetView(view) {
      document.querySelectorAll("[data-pet-view]").forEach(button => {
        const selected = button.dataset.petView === view;
        button.setAttribute("aria-pressed", String(selected));
        $("pet-view-" + button.dataset.petView).hidden = !selected;
      });
    }
    document.querySelectorAll("[data-pet-view]").forEach(button => {
      button.onclick = () => showPetView(button.dataset.petView);
    });
    const poses=[
      ["hello","¡Hola! Tócame otra vez para jugar."],
      ["happy","Me alegra estar contigo."],
      ["focus","Una cosa a la vez. ¿Elegimos un hábito?"],
      ["train","Ve a tu ritmo y cuida la técnica."],
      ["cheer","¡Celebremos este momento!"],
      ["rest","Podemos tomarnos una pausa."],
      ["sleep","Zzz… descansar también cuenta."]
    ];
    let pose=0;
    $("main-companion-svg").onclick=event=>{
      const box=event.currentTarget.getBoundingClientRect();
      const y=(event.clientY-box.top)/box.height,x=(event.clientX-box.left)/box.width;
      const [mode,line]=event.detail&&y<.3?["happy","¡Gracias por las caricias!"]:
        event.detail&&y>.65&&x>.66?["cheer","¡Me haces cosquillas!"]:poses[pose++ % poses.length];
      $("main-companion-svg").dataset.pose=mode;
      const voice=$("pet-style").value;
      const lines=voice==="explorer"?{hello:"¿Exploramos el valle?",focus:"Elige una ruta y te acompaño.",cheer:"¡Otro pequeño descubrimiento!",train:"Avancemos a tu ritmo."}:
        voice==="calm"?{hello:"Estoy aquí contigo.",happy:"Qué bien volver a verte.",focus:"Respira. Vamos paso a paso.",rest:"Este rato también es tuyo.",train:"Con suavidad, sin prisas."}:{};
      $("comp-speech-bubble").textContent=state.companion.name+" · "+(lines[mode]||line);
    };
    $("guide-from-pet").onclick = () => {
      switchTab("dashboard");
      $("guide-panel").open = true;
      guideText.focus();
    };
    $("guide-form").onsubmit = event => {
      event.preventDefault();
      clearSuggestion();
      const query=guideText.value.trim().toLowerCase();
      const intent=window.VitaIntent?.classify(query);
      const destinations={
        agua:["habits","water-bottle-label","Abrir hidratación","Aquí puedes registrar cuánto bebiste."],
        comida:["calories","food-search-input","Abrir comidas","Busca el alimento y elige la porción que comiste."],
        progreso:["dashboard","rank-card","Ver mi progreso","Tu rango semanal es "+window.VitaStore.getWeeklyRank(state).rank.name+"."],
        mascota:["companion","comp-name-heading","Ver mi mascota","Puedes ver su evolución, afinidad y colección."],
        retos:["companion","missions-list","Ver mis misiones","Aquí puedes consultar misiones y reclamar las que completaste."],
        rutina:["dashboard","time-heading","Ver rutina sugerida","Te llevo al selector de tiempo y equipo."],
        perfil:["dashboard","open-profile","Abrir mi perfil","Puedes editar tus medidas, apodo y signo o conectar tu correo."]
      };
      const dest=destinations[intent];
      if(!dest) { $("guide-reply").textContent="No entendí bien. Prueba «ver mi racha», «registrar agua» o «buscar una rutina»."; return; }
      const [tab,id,label,reply]=dest;
      const quantity=intent==="agua" && query.match(/^\s*(?:beb[ií]|tom[eé]|registrar|registra|anota|a[nñ]ade)\s+(\d{2,4})\s*ml(?:\s+de\s+agua)?[.!]?$/i);
      const ml=quantity && Number(quantity[1]);
      const logWater=ml>=10 && ml<=2500;
      if(logWater)return waterOffer(ml,guideButton,$("guide-reply"));
      guideButton.textContent=label;
      $("guide-reply").textContent=state.companion.name+" · "+(logWater ? "¿Guardamos "+ml+" ml en tu registro de agua?" : reply);
      guideButton.hidden=false;
      guideButton.onclick=()=>{
        clearSuggestion();
        
        if(intent==="rutina"){
          const minutes=query.match(/\b(5|10|20|cinco|diez|veinte)\s*min/);
          $("pick").open=true;
          if(minutes){const n=({cinco:5,diez:10,veinte:20})[minutes[1]] || minutes[1];document.querySelector('input[name="time-budget"][value="'+n+'"]').checked=true;}
          const gear=/sin (?:equipo|pesas|mancuernas)/.test(query)?"none":/mancuerna|pesas/.test(query)?"weights":/silla/.test(query)?"chair":/colchoneta/.test(query)?"mat":null;
          if(gear) $("time-gear").value=gear;
          renderTimePick();
        }
        switchTab(tab);
        if(intent==="retos") showPetView("missions");
        if(intent==="perfil") $(id).click();
        else {const group=$(id).closest("details.more"); if(group) group.open=true; $(id).scrollIntoView({block:"center"});}
      };
    };
    document.querySelectorAll('input[name="time-budget"], #time-gear').forEach(input=>input.addEventListener("change",renderTimePick));
    $("star-sign").onchange = event => {
      state.companion.sign = event.target.value;
      persistAndRender();
    };
    $("plate-form").oninput = refreshPlate;
    for (const [id,portion] of plateFoods) {
      let oldUnit = Number($("unit-"+id).value);
      $("unit-"+id).onfocus = () => { oldUnit = Number($("unit-"+id).value); };
      $("unit-"+id).onchange = () => {
        const unit = Number($("unit-"+id).value);
        $("qty-"+id).value = Number((Number($("qty-"+id).value)*oldUnit/unit).toFixed(3));
        oldUnit = unit;
        refreshPlate();
      };
    }
    function validPlate() {
      if (!$("plate-form").reportValidity()) return null;
      const p = readPlate();
      if (!p.grams.some(g=>g>0) || !p.grams.every(g=>Number.isFinite(g)&&g>=0&&g<=5000)) {showToast("Revisa las cantidades en gramos.");return null;}
      return p;
    }
    $("plate-form").onsubmit = e => {e.preventDefault(); const p=validPlate(); if(p) logFoodEntry(p);};
    $("plate-save").onclick = () => {
      const p = validPlate(); if(!p) return;
      state.calories.savedPlates = [...(state.calories.savedPlates || []).filter(item=>item.name!==p.name),{name:p.name,grams:p.grams}];
      persistAndRender(); showToast("Porciones guardadas.");
    };
    $("plate-presets").onchange = e => {
      if(e.target.value==="") return;
      const p = state.calories.savedPlates[Number(e.target.value)];
      $("plate-name").value=p.name;
      plateFoods.forEach(([id],i)=>{$("unit-"+id).value="1"; $("qty-"+id).value=p.grams[i];});
      refreshPlate();
    };
    refreshPlate();
    drawKitchen=kitchen();
    $("coach-goal").onchange=e=>{state.coachGoal=e.target.value;persistAndRender()};
    $("coach-library").onclick=e=>{
      const routine=state.routines.find(r=>r.id===e.target.dataset.prepare);
      if(!routine)return;
      if(["running","paused"].includes(state.sharedWorkout?.status))return showToast("Finaliza o reinicia la sesión actual antes de cambiar.");
      workoutCtrl.selectRoutine(routine);
      showWorkoutView("timer");
      $("timer-stage").scrollIntoView({block:"center"});
    };
    document.querySelectorAll("#tab-dashboard details.more, #guide-panel").forEach(section=>{
      section.addEventListener("toggle",()=>{
        if(!section.open || matchMedia("(min-width:1120px)").matches)return;
        document.querySelectorAll("#tab-dashboard details.more[open], #guide-panel[open]").forEach(other=>{
          if(other!==section)other.open=false;
        });
        if(section.getBoundingClientRect().top<24)section.scrollIntoView({block:"start"});
      });
    });
    $("my-avatar").onclick=()=>$("open-profile").click();
    $("fast-food").onclick=()=>{ quick.close();record("catalog")();$("meal-phrase").open=true;phrase.focus();$("meal-phrase").scrollIntoView({block:"start"}); };
    $("see-energy").onclick=()=>{
      switchTab("calories");
      document.querySelector('[data-food-view="balance"]').click();
    };
    $("see-habits").onclick=$("fast-habit").onclick=()=>{
      switchTab("habits");
      const list=$("habits-list");
      (list.querySelector("input:not(:checked)")||list).scrollIntoView({block:"center"});
    };
    $("week-link").onclick=()=>reveal("week");
    $("rank-link").onclick=()=>reveal("rank");
    $("pet-link").onclick=()=>{switchTab("companion");showPetView("evolution")};
    $("suggested").onclick=()=>["running","paused"].includes(state.sharedWorkout?.status)?$("today-workout").click():reveal("pick");
    document.querySelectorAll("[data-tab]:not(#open-profile)").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        switchTab(btn.dataset.tab);
        if(btn.dataset.tab==="companion")showPetView("missions");
        if(event.isTrusted){
          if(btn.dataset.tab==="calories")document.querySelector('[data-food-view=balance]').click();
        }
      });
    });
    document.querySelectorAll("[data-go-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.goTab));
    });

    document.querySelectorAll("[data-history-filter]").forEach(button => button.addEventListener("click", () => {
      petHistoryFilter = button.dataset.historyFilter;
      document.querySelectorAll("[data-history-filter]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      renderPetHistory();
    }));

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-claim-mission]");
      if (!btn) return;
      const id = btn.dataset.claimMission;
      const previous=window.VitaCompanion.ascension(state.companion);
      const res = window.VitaStore.claimMission(state, id);
      if(res.reason==="clock")return showToast("Revisa la fecha del dispositivo antes de reclamar.");
      if (res && res.ok) {
        const claimedMission = window.VitaStore.buildDailyMissions(state).find(m => m.id === id);
        if (claimedMission) recordPetEvent("mission", claimedMission.title, "Misión " + (claimedMission.kind === "weekly" ? "semanal" : "diaria") + " reclamada · +" + res.rewardPoints + " pts", res.rewardXp);
        state.companion.lastMessage = `Mision completada: +${res.rewardXp} XP y +${res.rewardPoints} pts.`;
        state.companion.perSpeciesXp[state.companion.species] = state.companion.xp;
        const now=window.VitaCompanion.ascension(state.companion);
        const earned=now.awards.find((x,i)=>x.earned&&!previous.awards[i].earned);
        if(earned)recordPetEvent("award",earned.title,"Cosmético desbloqueado");
        if(!persistAndRender())return;
        showToast(earned?"✦ Desbloqueaste "+earned.title:`Mision completada: +${res.rewardXp} XP, +${res.rewardPoints} pts`);
        window.VitaAudio.milestone(state,$("asc-trophy"));
      } else if (res && res.reason === "claimed") {
        showToast("Esa mision ya fue reclamada.");
      }
    });
    $("dash-focus-action").addEventListener("click", (event) => {
      const button = event.currentTarget;
      if (button.dataset.addWater) addWater(Number(button.dataset.addWater));
      else if (button.dataset.goTab) {
        switchTab(button.dataset.goTab);
        if (button.dataset.goTab === "workouts" && ["running","paused"].includes(state.sharedWorkout?.status)) $("timer-stage").scrollIntoView({block:"center"});
      }
    });

    window.VitaIdentity.bind(() => state, persistAndRender);

    // Water buttons
    document.querySelectorAll("[data-add-water]").forEach((btn) => {
      btn.addEventListener("click", () => addWater(Number(btn.dataset.addWater)));
    });
    $("alert-drink-250").addEventListener("click", () => addWater(250));
    $("alert-snooze").addEventListener("click", () => {
      hideWaterAlert();
      state.water.nextReminderAt = Date.now() + 10 * 60 * 1000;
      saveState(state);
      showToast("💧 Recordatorio pospuesto 10 minutos.");
    });
    $("water-journal").ontoggle=renderWaterJournal;
    $("water-undo-btn").addEventListener("click", undoLastWater);
    $("custom-water-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("custom-water-input");
      addWater(Number(input.value));
      input.value = "";
    });
    $("water-reminder-enabled").addEventListener("change", (e) => {
      state.water.reminderEnabled = e.target.checked;
      if (state.water.reminderEnabled) resetWaterCountdown();
      persistAndRender();
    });
    $("water-goal-input").addEventListener("change", (e) => {
      const val = Math.max(500, Math.min(6000, Number(e.target.value) || 2000));
      state.water.goalMl = val;
      persistAndRender();
    });
    $("water-interval-select").addEventListener("change", (e) => {
      state.water.intervalMinutes = Number(e.target.value) || 45;
      resetWaterCountdown();
      persistAndRender();
    });
    $("request-notif-btn").addEventListener("click", async () => {
      const notify=message=>{
        if (!$("identity-profile").hidden) $("notification-result").textContent=message;
        else showToast(message);
      };
      if (!("Notification" in window)) {
        notify("Tu navegador no soporta notificaciones del sistema; usaremos avisos en pantalla y sonido.");
        return;
      }
      try {
        const perm = await Notification.requestPermission();
        notify(perm === "granted" ? "🔔 Notificaciones activadas." : "Usaremos avisos visuales y sonido dentro de la app.");
      } catch (_) {
        notify("Usaremos avisos visuales y sonido dentro de la app.");
      }
    });
    $("test-water-alert-btn").addEventListener("click", () => triggerWaterAlert(true));

    // Habits
    $("only-pending").onchange=renderHabits;
    $("new-habit-title").oninput=e=>e.target.setCustomValidity("");
    $("add-habit-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if(addHabit($("new-habit-title").value, $("new-habit-pts").value))$("new-habit-title").value = "";
    });

    // Calories
    $("edit-cal-goal-btn").addEventListener("click", () => {
      for(const k of ["prot","carbs","fat"]) $("goal-"+k).value=state.calories.macroGoals?.[k]||"";
      $("cal-goal-input").value = state.calories.goalKcal;
      $("cal-goal-form").classList.remove("hidden");
    });
    $("cancel-cal-goal-btn").addEventListener("click", () => {
      $("cal-goal-form").classList.add("hidden");
    });
    $("cal-goal-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const goals={};
      for(const k of ["prot","carbs","fat"]) if($("goal-"+k).value) goals[k]=$("goal-"+k).valueAsNumber;
      const kcal=Number($("cal-goal-input").value);
      const energy=4*(goals.prot||Math.round(kcal*.25/4))+4*(goals.carbs||Math.round(kcal*.45/4))+9*(goals.fat||Math.round(kcal*.30/9));
      if(Math.abs(energy-kcal)>kcal*.1 && !confirm("Tus macros equivalen a unas "+energy+" kcal. ¿Guardar aunque difieran de la meta?")) return;
      state.calories.macroGoals=goals;
      state.calories.goalKcal = Math.max(1000, Math.min(6000, Number($("cal-goal-input").value) || 2000));
      $("cal-goal-form").classList.add("hidden");
      showToast("🎯 Meta calórica actualizada.");
      persistAndRender();
    });

    $("body-plan-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const bodyFatValue = $("body-fat-percent").value.trim();
      const profile = {
        age: Number($("body-age").value),
        weightKg: Number($("body-weight").value),
        heightCm: Number($("body-height").value),
        bodyFatPercent: bodyFatValue ? Number(bodyFatValue) : null,
        strengthTraining: $("body-strength-training").checked,
        sexCoefficient: $("body-sex").value,
        activity: $("body-activity").value,
        goal: $("body-goal").value
      };
      const plan = window.VitaCaloriePlanner.estimate(profile);
      const result = $("body-plan-result");
      state.calories.bodyProfile = profile;
      state.calories.bodyPlan = plan.ok ? plan : null;
      if (!plan.ok) {
        result.textContent = plan.error;
        result.classList.add("warning");
        persistAndRender();
        return;
      }
      renderBodyPlanSummary(plan, profile);
      persistAndRender();
    });

    document.querySelectorAll("[data-pet-quest]").forEach((btn) => btn.addEventListener("click", () => {
      if (btn.disabled) return;
      state.companion.dailyQuest = { date: window.VitaStore.getTodayKey(), type: btn.dataset.petQuest, completed: false };
      persistAndRender();
    }));

    document.querySelectorAll("[data-food-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.foodMode;
        if (mode !== "barcode") stopCameraScanner();
        document.querySelectorAll("[data-food-mode]").forEach((b) => b.classList.toggle("active", b === btn));
        $("food-catalog-panel").classList.toggle("hidden", mode !== "catalog");
        $("food-barcode-panel").classList.toggle("hidden", mode !== "barcode");
        $("food-photo-panel").classList.toggle("hidden", mode !== "photo");
        $("custom-food-form").classList.toggle("hidden", mode !== "custom");
        if (mode === "photo"){renderPhotoFoodOptions();recallPlate()}
      });
    });

    $("plate-scale").oninput=updateScale;
    $("scale-diameter").addEventListener("input",()=>{
      photoRequest?.abort();photoRequest=null;
      $("photo-suggestions").replaceChildren();
      if($("photo-analyze").onclick){
        $("photo-analyze").hidden=false;$("photo-analyze").disabled=false;
        $("photo-status").textContent="Vuelve a analizar para aplicar la referencia.";
      }
    });
    $("scale-use").onclick=()=>{
      const result=updateScale();
      if(!result||!foodPhotoUrl)return;
      addMeasured(result.food,result.grams);
      $("scale-food").value=$("scale-area").value=$("scale-height").value="";
      updateScale();
      $("plate-scale").open=false;
    };
    $("food-photo-input").addEventListener("change",async event=>{
      const input=event.target, file=input.files?.[0];
      if (!file) return;
      try {
        const preview=await window.VitaPhotos.sanitize(file);
        if (file!==input.files?.[0]) return;
        $("food-photo-clear").click();
        foodPhotoUrl=URL.createObjectURL(preview);
        $("food-photo-preview").src=foodPhotoUrl;
        $("food-photo-preview-wrap").classList.remove("hidden");
        $("scale-food").length=1;
        for(const food of scaleFoods())$("scale-food").add(new Option(food.name,food.id));
        $("plate-scale").hidden=false;
        const url=foodPhotoUrl;
        const key=memoryKey();
        const [available,vector]=await Promise.all([
          VitaPhotos.supported(),VitaPhotos.describe(preview).catch(()=>null)
        ]);
        if(url===foodPhotoUrl&&vector&&key===memoryKey()){
          reference={key,vector};
          recallPlate();
          updatePlateTotals();
        }
        if(url!==foodPhotoUrl)return;
        if(available){
          $("photo-analyze").hidden=false;
          $("photo-analyze").onclick=()=>analyzePhoto(preview);
        }else $("photo-status").textContent="Sin IA local compatible. Usa la foto como guía y escribe el alimento con su peso.";
      } catch { showToast("Elige JPEG, PNG o WebP de hasta 12 MB y 50 MP."); }
      finally { if (input.files?.[0]===file) input.value=""; }
    });
    $("forget-plates").onclick=()=>{
      if(!confirm("¿Borrar las referencias visuales de este perfil? El diario se conserva."))return;
      try{
        localStorage.removeItem(memoryKey());
        $("remember-plate").checked=false;
        recallPlate();
      }catch{showToast("No se pudieron borrar las referencias.")}
    };
    $("food-photo-clear").addEventListener("click", clearFoodPhoto);
    $("photo-food-search").addEventListener("input", renderPhotoFoodOptions);
    $("photo-plate-save").addEventListener("click", () => {
      if(!photoPlateItems.length)return;
      const {error,totals,stockUsed}=plateSummary();
      if(error)return showToast(error);
      for(const {lot,grams} of stockUsed)state.calories.pantryItems.find(x=>x.id===lot).qtyG-=grams;
      logFoodEntry(plateEntry(photoPlateItems,$("photo-meal-select").value,totals),stockUsed,snapshotParts(photoPlateItems));
      rememberPlate();
      photoPlateItems=[];clearFoodPhoto();renderPhotoPlateDraft();
    });
    $("start-camera-btn").addEventListener("click", startCameraScanner);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)stopCameraScanner()});
    window.addEventListener("pagehide",stopCameraScanner);
    const photo=$("scan-photo");
    $("scan-photo-label").hidden=typeof window.BarcodeDetector!=="function"||!window.createImageBitmap;
    photo.onchange=async()=>{
      const file=photo.files[0];photo.value="";
      if(!file)return;
      stopCameraScanner();
      const token=++lookupRequest,owner=VitaStore.localScope(),request=cameraRequest;
      const valid=()=>token===lookupRequest&&owner===VitaStore.localScope()&&request===cameraRequest;
      let bitmap;
      try{
        if(file.size>12000000)throw Error();
        bitmap=await createImageBitmap(file);
        const codes=await new BarcodeDetector().detect(bitmap);
        if(!valid())return;
        const code=codes.map(x=>x.rawValue).find(x=>/^(?:[0-9]{8}|[0-9]{12,14})$/.test(x)&&hasValidGtinCheckDigit(x));
        if(!code)throw Error();
        $("barcode-manual-input").value=code;
        lookupBarcode(code);
      }catch{if(valid())showToast("No se pudo leer la foto. Escribe el código o usa una foto más cercana.")}
      finally{bitmap?.close()}
    };
    const pauseCamera=new MutationObserver(()=>{if(document.querySelector("dialog[open]")||!$("identity-profile").hidden)stopCameraScanner()});
    document.querySelectorAll("dialog").forEach(node=>pauseCamera.observe(node,{attributes:true,attributeFilter:["open"]}));
    pauseCamera.observe($("identity-profile"),{attributes:true,attributeFilter:["hidden"]});
    $("stop-camera-btn").addEventListener("click", stopCameraScanner);
    $("barcode-manual-form").addEventListener("submit", (e) => {
      e.preventDefault();
      lookupBarcode($("barcode-manual-input").value);
    });
    document.querySelectorAll(".sample-barcode").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("barcode-manual-input").value = btn.dataset.code;
        lookupBarcode(btn.dataset.code);
      });
    });
    $("bc-grams").addEventListener("input", updateBarcodePreview);
    $("pantry-open-scanner").addEventListener("click",()=>{document.querySelector('[data-food-view="recorder"]')?.click();document.querySelector('[data-food-mode="barcode"]')?.click();$("food-section-recorder").scrollIntoView({block:"start"});$("start-camera-btn").focus({preventScroll:true});});
    $("pantry-photo-input").addEventListener("change",async event=>{
      const input=event.target, file=input.files?.[0];
      if (!file) return;
      try {
        const preview=await window.VitaPhotos.sanitize(file);
        if (file!==input.files?.[0]) return;
        $("pantry-photo-clear").click();
        pantryPhotoUrl=URL.createObjectURL(preview);
        $("pantry-photo-preview").src=pantryPhotoUrl;
        $("pantry-photo-preview-wrap").classList.remove("hidden");
      } catch { showToast("Elige JPEG, PNG o WebP de hasta 12 MB y 50 MP."); }
      finally { if (input.files?.[0]===file) input.value=""; }
    });
    $("pantry-photo-clear").addEventListener("click",()=>{if(pantryPhotoUrl)URL.revokeObjectURL(pantryPhotoUrl);pantryPhotoUrl=null;$("pantry-photo-input").value="";$("pantry-photo-preview").removeAttribute("src");$("pantry-photo-preview-wrap").classList.add("hidden");});
    $("pantry-catalog-search").addEventListener("input",renderPantryCatalogResults);
    $("pantry-selected-add").addEventListener("click",()=>{if(!selectedPantryFood||!addPantryProduct(selectedPantryFood,$("pantry-selected-qty").value))return;selectedPantryFood=null;$("pantry-selected-label").textContent="Selecciona un alimento del catálogo para agregarlo.";$("pantry-selected-add").disabled=true;});
    $("stock-min").onchange=()=>{
      if(!$("stock-min").checkValidity() || !$("stock-min").value){
        $("stock-min").value=state.calories.stockMin||500;
        $("copy-result").textContent="Se mantiene la reserva anterior. Usa de 1 a 100 000 g enteros.";
        return;
      }
      state.calories.stockMin=+$("stock-min").value;
      persistAndRender();
    };
    $("buy-again").onsubmit=event=>{
      event.preventDefault();
      const source=state.calories.pantryItems.find(item=>item.id===$("buy-item").value);
      if(!source)return showToast("Elige un lote disponible.");
      if(addPantryProduct({...source,expiry:$("buy-date").value},$("buy-g").valueAsNumber)){
        $("buy-again").reset();
        $("stock-clear").click();
      }
    };
    const weight=$("pantry-qty"),unit=$("pantry-unit");
    let priorUnit=Number(unit.value);
    function configureWeight(){
      const factor=Number(unit.value);
      weight.min=String(1/factor);
      weight.max=String(100000/factor);
      weight.step=factor===1?"0.001":"0.000001";
      priorUnit=factor;
    }
    configureWeight();
    unit.onchange=()=>{
      const grams=weight.valueAsNumber*priorUnit;
      configureWeight();
      if(Number.isFinite(grams))weight.value=String(Number((grams/priorUnit).toFixed(6)));
    };
    $("pantry-form").addEventListener("submit",event=>{event.preventDefault();const grams=Number((weight.valueAsNumber*Number(unit.value)).toFixed(3));if(grams<1||grams>100000)return showToast("Indica entre 1 y 100000 g.");if(!addPantryProduct({expiry:$("pantry-expiry").value,name:$("pantry-name").value,kcal100:$("pantry-kcal").value,prot100:$("pantry-prot").value,carbs100:$("pantry-carbs").value,fat100:$("pantry-fat").value},grams))return;event.target.reset();configureWeight();weight.value="500";});
    $("pantry-plan-btn").addEventListener("click",createPantryPlan);
    $("bc-pantry-btn").addEventListener("click",()=>{if(scannedProduct)addPantryProduct(scannedProduct,$("pantry-scan-qty").value);});
    document.querySelectorAll("[data-food-view]").forEach(button=>button.addEventListener("click",()=>{if(button.dataset.foodView!=="recorder")stopCameraScanner();if(button.dataset.foodView==="recipes")drawKitchen();if(button.dataset.foodView==="diary")suggestFromPantry();document.querySelectorAll("[data-food-view]").forEach(item=>{item.classList.toggle("active",item===button);item.setAttribute("aria-pressed",String(item===button))});document.querySelectorAll(".food-view-panel").forEach(panel=>panel.classList.toggle("hidden",panel.id!=="food-section-"+button.dataset.foodView));}));
    $("bc-add-btn").addEventListener("click", () => {
      if (!scannedProduct) return;
      if (!Number.isFinite(scannedProduct.kcal100)) { showToast("Faltan las calorías del producto. Revisa la etiqueta o ingrésalas en Personalizado."); return; }
      const grams = Math.max(1, Number($("bc-grams").value) || 100);
      const factor = grams / 100;
      const entry = {
        name: scannedProduct.name,
        portion: `${grams}g`,
        kcal: scannedProduct.kcal100 * factor,
        prot: scannedProduct.prot100 * factor,
        carbs: scannedProduct.carbs100 * factor,
        fat: scannedProduct.fat100 * factor
      };
      logFoodEntry({ ...entry, meal: $("bc-meal").value });
      $("barcode-result-card").classList.add("hidden");
      scannedProduct = null;
    });

    $("food-search-input").addEventListener("input", renderFoodCatalog);
    $("custom-food-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("cf-name").value.trim();
      const kcal = Number($("cf-kcal").value) || 0;
      if (!name || kcal <= 0) return;

      const food = {
        id: `cf-${Date.now()}`,
        name,
        portion: $("cf-portion").value.trim() || "1 porción",
        kcal,
        prot: Number($("cf-prot").value) || 0,
        carbs: Number($("cf-carbs").value) || 0,
        fat: Number($("cf-fat").value) || 0
      };

      if ($("cf-save-catalog").checked) {
        state.customFoods.unshift(food);
      }

      logFoodEntry({ ...food, meal: $("cf-meal").value });
      e.target.reset();
      $("cf-portion").value = "1 porción";
      $("cf-save-catalog").checked = true;
    });

    // Workout player
    $("workout-start-btn").addEventListener("click", () => workoutCtrl.start());
    $("workout-pause-btn").addEventListener("click", () => workoutCtrl.pause());
    const seconds=$("rest-seconds");
    $("apply-rest").onclick=()=>{
      if($("rest-tools").hidden||!seconds.reportValidity())return;
      workoutCtrl.setRest(seconds.valueAsNumber);
      $("custom-rest").open=false;
      $("custom-rest").querySelector("summary").focus({preventScroll:true});
    };
    seconds.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("apply-rest").click()}};
    for(const b of $("rest-presets").querySelectorAll("button[data-seconds]")){
      b.onclick=()=>workoutCtrl.setRest(Number(b.dataset.seconds));
    }
    $("less-rest").onclick=()=>workoutCtrl.adjustRest(-15);
    $("more-rest").onclick=()=>workoutCtrl.adjustRest(15);
    $("live-set").oninput=()=>{$("live-reference").textContent=""};
    $("workout-skip-btn").addEventListener("click",()=>{
      if($("live-set").hidden)return workoutCtrl.skip();
      const fields=Array.from($("live-set").querySelectorAll("input"));
      for(const field of fields)if(!field.reportValidity())return;
      const [reps,loadKg,rir]=fields.map(f=>f.value===""?null:f.valueAsNumber);
      if(reps===null&&(loadKg!==null||rir!==null)){
        $("live-reference").textContent="Indica "+$("live-unit").textContent.toLowerCase()+" o deja los tres campos vacíos.";
        fields[0].focus();return;
      }
      workoutCtrl.skip({reps,loadKg,rir});
    });
    $("workout-reset-btn").addEventListener("click", () => workoutCtrl.reset());

    // Routine Builder
    $("toggle-builder-btn").addEventListener("click", () => {
      $("routine-builder-card").classList.toggle("hidden");
    });
    $("close-builder-btn").addEventListener("click", () => {
      $("routine-builder-card").classList.add("hidden");
    });
    $("rb-equipment").onchange=()=>document.querySelectorAll(".swap-gear").forEach(s=>s.refreshChoices());
    $("rb-mode").onchange=()=>{
      const sets=$("rb-mode").value==="sets";
      const rest=$("rb-rest");
      rest.min=sets?"30":"5";
      if(sets&&Number(rest.value)<30)rest.value=90;
      document.querySelectorAll("#rb-exercises-list .builder-ex-row").forEach(builderMode);
    };
    $("rb-add-ex-btn").addEventListener("click", () => addBuilderExerciseRow("", 30));
    $("find-routine").oninput=filterLibrary;
    $("reset-library").onclick=()=>{
      $("find-routine").value="";
      for(const key of ["time","min-time","equipment","category"])$("routine-filter-"+key).selectedIndex=0;
      filterLibrary();
      $("find-routine").focus();
    };
    $("stock-query").oninput=renderStockRows;
    $("stock-view").onchange=$("stock-order").onchange=renderStockRows;
    $("stock-clear").onclick=()=>{
      $("stock-query").value="";
      $("stock-view").value="all";
      $("stock-order").value="original";
      renderStockRows();
      $("stock-query").focus();
    };
    $("copy-shopping").onclick=async()=>{
      const text=$("shopping").textContent;
      try{
        await navigator.clipboard.writeText(text);
        $("copy-result").textContent="Lista copiada.";
      }catch{
        const range=document.createRange();
        $("shopping").hidden=false;
        range.selectNodeContents($("shopping"));
        const selection=window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        $("copy-result").textContent="Copia el texto seleccionado con el menú del dispositivo.";
      }
    };
    $("see-stats").onclick=()=>{ showRoutineHistory(true); $("session-feed").parentElement.open=true; $("to-library").focus(); $("to-library").scrollIntoView({block:"start"}); };
    $("to-library").onclick=()=>{showRoutineHistory(false);$("see-stats").focus();$("catalog-library").scrollIntoView({block:"start"})};
    $("filters-open").onclick=()=>{
      const panel=$("routine-options");
      panel.hidden=!panel.hidden;
      $("filters-open").setAttribute("aria-expanded",String(!panel.hidden));
    };
    ["routine-filter-time", "routine-filter-min-time", "routine-filter-equipment", "routine-filter-category"].forEach((id) => {
      const filter = $(id);
      if (filter) filter.addEventListener("change", filterLibrary);
    });
    $("routine-builder-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if(["running","paused"].includes(state.sharedWorkout?.status))return showToast("Finaliza la sesión antes de crear otra rutina.");
      const sets=$("rb-mode").value==="sets";
      const name = $("rb-name").value.trim();
      const restSec = Math.max(5, Number($("rb-rest").value) || 15);
      const exercises = [];

      document.querySelectorAll("#rb-exercises-list .builder-ex-row").forEach((row) => {
        const inputs = row.querySelectorAll("input");
        const exName = inputs[0].value.trim();
        const exSec = Math.max(5, Number(inputs[1].value) || 30);
        if (exName) {
          if(sets){
            const kind=row.querySelector(".atlas-set-kind")?.value||"normal";
            const cues={warm:"Calentamiento · Usa carga ligera.",drop:"Descendente · Reduce la carga entre series.",pair:"Superserie · Alterna con el siguiente ejercicio."};
            const rest=row.querySelector(".rb-recovery");
            const override=kind!=="pair"&&rest.value!==""?{restSec:rest.valueAsNumber}:{};
            exercises.push({name:exName,kind,...override,sets:Number(inputs[2].value),reps:inputs[3].value.trim()||"ritmo libre",cue:cues[kind]||"Mantén el control en cada repetición."});
          }
          else exercises.push({ name: exName, seconds: exSec, cue: "Mantén ritmo firme y buena postura." });
        }
      });

      if (!name || exercises.length === 0) return;

      if(sets&&exercises.some((ex,i)=>ex.kind==="pair"&&(exercises[i+1]?.kind!=="normal"||exercises[i+1]?.sets!==ex.sets)))return showToast("Para una superserie, coloca después un ejercicio normal con igual número de series.");
      const totalSec = workoutCtrl.getTotalDurationSec({format:sets?"sets":"time",exercises,restSec});
      const pointsReward = Math.max(20, Math.round(totalSec / 6));

      const newRoutine = {
        id: `r-custom-${Date.now()}`,
        name,
        level: $("rb-level").value,
        equipment: $("rb-equipment").value,
        isCustom: true,
        ...(sets?{format:"sets"}:{}),
        restSec,
        kcalPerMin: 8,
        pointsReward,
        exercises
      };
      state.routines.push(newRoutine);
      workoutCtrl.selectRoutine(newRoutine);
      $("routine-builder-card").classList.add("hidden");
      e.target.reset();
      $("rb-rest").min="5";
      $("rb-exercises-list").innerHTML = "";
      addBuilderExerciseRow("Sentadillas", 30);
      addBuilderExerciseRow("Plancha", 30);
      showToast(`🛠️ Rutina "${name}" creada (+${pointsReward} pts).`);
      persistAndRender();
    });

    // Companion Transfer & Customization
    function handleTransfer(amount) {
      const checkedAttr = document.querySelector('input[name="train-attr"]:checked');
      const attr = checkedAttr ? checkedAttr.value : "vitality";
      const res = transferPoints(state, amount, attr);
      if (!res.ok) {
        showToast(res.reason);
        return;
      }
      state.companion.perSpeciesXp[state.companion.species] = state.companion.xp;
      const arena = $("companion-arena");
      arena.classList.remove("celebrating");
      void arena.offsetWidth;
      if (res.evolved && !state.reduceMotion) arena.classList.add("celebrating");
      setTimeout(() => arena.classList.remove("celebrating"), 1800);

      if (res.evolved) {
        window.VitaAudio.victory(state.soundEnabled);
        showToast(`🎉 ¡${state.companion.name} evolucionó a Nivel ${res.newLevel}: ${res.stageName}!`);
      } else {
        window.VitaAudio.go(state.soundEnabled);
        showToast(`✨ Transferiste +${res.transferred} pts a ${state.companion.name}.`);
      }
      persistAndRender();
    }

    document.querySelectorAll(".transfer-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleTransfer(btn.dataset.transfer));
    });

    $("dash-transfer-btn").addEventListener("click", () => {
      if (state.pointsBank <= 0) {
        switchTab("companion");
        showToast("Completa hábitos, agua o rutinas para ganar puntos.");
        return;
      }
      handleTransfer("all");
    });

    $("rename-comp-btn").addEventListener("click", () => {
      const species = state.companion.species || "sprout";
      const nextName = prompt("Nombre para tu criatura activa:", state.companion.name);
      if (nextName && nextName.trim()) {
        state.companion.name = nextName.trim().slice(0, 24);
        state.companion.petNames = state.companion.petNames || {};
        state.companion.petNames[species] = state.companion.name;
        persistAndRender();
      }
    });

    document.querySelectorAll("#companion-palettes .swatch").forEach((sw) => {
      sw.addEventListener("click", () => {
        state.companion.palette = sw.dataset.palette;
        persistAndRender();
      });
    });

    document.querySelectorAll("#species-selector .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const species = btn.dataset.species;
        const creature = window.VitaCompanion.getCreatureInfo(species);
        state.companion.unlockedSpecies = state.companion.unlockedSpecies || ["sprout", "fox", "dragon"];
        if (!state.companion.unlockedSpecies.includes(species)) {
          if ((state.pointsBank || 0) < creature.cost) {
            showToast(`Necesitas ${creature.cost} puntos para desbloquear ${creature.name}.`);
            return;
          }
          state.pointsBank -= creature.cost;
          state.companion.unlockedSpecies.push(species);
          state.companion.palette = creature.palette;
          showToast(`${creature.name} se unió a tu colección.`);
        }
        state.companion.species = species;
        state.companion.perSpeciesXp = state.companion.perSpeciesXp || {};
        state.companion.xp = Math.max(0, Number(state.companion.perSpeciesXp[species]) || 0);
        state.companion.petNames = state.companion.petNames || {};
        state.companion.name = state.companion.petNames[species] || (species === "sprout" ? "Lumi" : creature.name);
        state.companion.lastMessage = `${creature.name} se une a tu aventura con afinidad ${starProfile()?.[0] || creature.element}.`;
        window.VitaAudio.tick(state.soundEnabled);
        persistAndRender();
      });
    });

    $("pet-comp-btn").addEventListener("click", () => {
      state.companion.affection = (state.companion.affection || 0) + 1;
      const lines = [
        "¡Eso se siente genial! 💖",
        "¡Gracias por cuidarme tanto! 😊",
        "¡Vamos a cumplir todas las metas de hoy!",
        "¡Eres el mejor entrenador!"
      ];
      state.companion.lastMessage = lines[state.companion.affection % lines.length];
      spawnFloatingHearts("💖");
      window.VitaAudio.waterChime(state.soundEnabled);
      persistAndRender();
    });

    $("dance-comp-btn").addEventListener("click", () => {
      const arena = $("companion-arena");
      arena.classList.remove("dancing");
      void arena.offsetWidth;
      arena.classList.add("dancing");
      setTimeout(() => arena.classList.remove("dancing"), 1850);
      spawnFloatingHearts("🎵");
      state.companion.lastMessage = "¡A moverse con ritmo! 🕺✨";
      window.VitaAudio.go(state.soundEnabled);
      persistAndRender();
    });

    const memoryKeys = $("memory-keys");
    const elements = Array.from(memoryKeys.children, button => button.textContent);
    let sequence = [];
    let revealTimer;
    $("memory-start").onclick = () => {
      clearTimeout(revealTimer);
      memoryKeys.hidden = true;
      sequence = Array.from({length: 3}, () => elements[Math.floor(Math.random() * elements.length)]);
      $("memory-status").textContent = sequence.join(" · ");
      revealTimer = setTimeout(() => {
        $("memory-status").textContent = "Tu turno. Elige los tres en orden.";
        memoryKeys.hidden = false;
      }, 3500);
    };
    memoryKeys.onclick = event => {
      if (!event.target.matches("button") || !sequence.length) return;
      if (sequence.shift() !== event.target.textContent) {
        sequence = [];
        memoryKeys.hidden = true;
        $("memory-status").textContent = "Ese elemento iba en otra posición. Puedes volver a jugar.";
      } else if (!sequence.length) {
        memoryKeys.hidden = true;
        handleDailyRollover(state);
        const earned = state.companion.minigamePointsToday || 0;
        const bonus = Math.max(0, Math.min(3, 15 - earned));
        state.companion.minigamePointsToday = earned + bonus;
        earnPoints(bonus, "Juego de memoria");
        completeCompanionQuest("game");
        $("memory-status").textContent = bonus ? "¡Secuencia completa! +" + bonus + " puntos." : "¡Secuencia completa! Bono diario alcanzado.";
        persistAndRender();
      } else $("memory-status").textContent = "Bien. Faltan " + sequence.length + ".";
    };
    $("start-minigame-btn").addEventListener("click", () => {
      $("companion-arena").scrollIntoView({block:"center"});
      startMinigame();
    });

    window.addEventListener("vitaquest:save-error", ({detail}) => {
      if(detail?.state!==state)return;
      const warning=detail.stale
        ?"Otra pestaña cambió este perfil. Exporta tus cambios sin guardar antes de recargar."
        :"Hay cambios sin guardar. Libera espacio y vuelve a guardar antes de salir.";
      $("save-warning").firstChild.textContent=warning+" ";
      $("retry-save").hidden=!detail.retry;
      $("retry-save").onclick=()=>{
        try{
          if(detail.state===state && detail.retry())return;
        }catch{}
        showToast("No se pudo guardar. Exporta una copia antes de salir.");
      };
      $("save-warning").hidden=false;
      showToast(detail.stale?warning:"No se pudo guardar. Libera espacio y exporta tu progreso.");
    });
    window.addEventListener("vitaquest:state-saved", e=>{
      if(e.detail?.state===state)$("save-warning").hidden=true;
    });

    // Backup dialog
    const dialog = $("backup-dialog");
    $("backup-btn").addEventListener("click", () => dialog.showModal());
    $("close-backup-dialog").addEventListener("click", () => dialog.close());
    const saveCopy=$("export-data-btn"), shareCopy=$("share-backup-btn");
    const report=text=>{ $("backup-result").textContent=text; };
    if (window.VitaBackupTransport.android()) {
      saveCopy.textContent="Guardar JSON en…";
      shareCopy.hidden=false;
    }
    function refreshRecovery() {
      const select=$("recovery-list");
      select.replaceChildren();
      try {
        for(const key of window.VitaCloud.recoveryKeys()) {
          const date=new Date(key.slice(-24));
          select.add(new Option(date.toLocaleString(),key));
        }
      } catch { report("No se pudieron consultar copias anteriores."); }
      $("recovery-panel").hidden=!select.length;
    }
    window.addEventListener("vitaquest:recovery",refreshRecovery);
    refreshRecovery();
    $("recovery-export").onclick=()=>{
      try { void exportCopy(false,window.VitaCloud.recoveryData($("recovery-list").value)); }
      catch { report("La copia anterior no está disponible en esta cuenta."); }
    };
    async function exportCopy(share,source=state) {
      if (saveCopy.disabled) return;
      saveCopy.disabled=shareCopy.disabled=true;
      report("Preparando copia privada…");
      try { report(await window.VitaBackupTransport.send(source,share)); }
      catch(error) {
        const canceled=error.code==="CANCELED" || /cancel/i.test(error.message);
        report(canceled ? "Acción cancelada." : "No se pudo confirmar la copia. Revisa espacio y ubicación. Conserva los datos originales.");
      } finally { saveCopy.disabled=shareCopy.disabled=false; }
    }
    saveCopy.onclick=()=>exportCopy(false);
    shareCopy.onclick=()=>exportCopy(true);
    try { if(sessionStorage.getItem("vq-restored")==="yes"){
      sessionStorage.removeItem("vq-restored");
      showToast("Respaldo restaurado en este perfil.");
    } } catch {}
    // Guest transfers stay on this origin. Never use account snapshots as a fallback.
    const historyKey="vq-before-import:guest";
    const guest=()=>!window.VitaCloud?.getUser() && window.VitaStore.guestSnapshot()!==undefined;
    const units=(rows,label)=>(rows?.length??0)+" "+label+(rows?.length===1?"":"s");
    const describeCopy=s=>[s.water?.currentMl==null?"—":s.water.currentMl+" ml",
      units(s.calories?.foodLogs,"comida"),units(s.calories?.pantryItems,"lote")].join(" · ");
    function showHistory(){
      const box=$("guest-history");
      box.hidden=true;
      $("guest-history-info").textContent="";
      try{
        if(!guest())return;
        const raw=localStorage.getItem(historyKey);
        if(!raw)return;
        box.hidden=false;
        $("guest-undo").disabled=true;
        const saved=VitaBackup.parse(raw);
        $("guest-history-info").textContent=new Date(JSON.parse(raw).exportedAt).toLocaleString("es",{dateStyle:"medium",timeStyle:"short"})+"\n"+describeCopy(saved);
        $("guest-undo").disabled=false;
      }catch{ $("guest-history-info").textContent="No se pudo leer la copia anterior."; }
    }
    window.addEventListener("vitaquest:cloud-session",showHistory);
    new MutationObserver(showHistory).observe(dialog,{attributes:true,attributeFilter:["open"]});
    showHistory();
    function replaceGuest(data,before,previous){
      if(!guest() || VitaStore.guestChanged() || before!==VitaStore.guestSnapshot() || previous!==localStorage.getItem(historyKey))
        return report("El perfil cambió. Revisa la copia de nuevo.");
      if(!$("save-warning").hidden)return report("Hay cambios sin guardar. Guárdalos antes de importar.");
      data.leaderboard={optIn:false,alias:data.leaderboard?.alias||""};
      if(before!==null){
        try{
          VitaBackup.prepare(before);
          const copy=JSON.stringify({format:"vitaquest-backup",schemaVersion:1,exportedAt:new Date().toISOString(),data:JSON.parse(before)});
          VitaBackup.prepare(copy);
          localStorage.setItem(historyKey,copy);
        }catch{return report("No se pudo proteger el perfil actual. Revisa el espacio disponible y exporta tu progreso. No se importó nada.");}
      }
      if(!saveState(data,{remote:true})){
        if(before!==null){
          if(previous===null)localStorage.removeItem(historyKey);
          else localStorage.setItem(historyKey,previous);
        }
        showHistory();
        return report("No se restauró la copia. Falló el almacenamiento local. Conserva el original.");
      }
      try { sessionStorage.setItem("vq-restored","yes"); } catch {}
      location.reload();
    }
    $("guest-undo").onclick=()=>{
      try{
        if(!guest())return;
        const before=VitaStore.guestSnapshot(),raw=localStorage.getItem(historyKey);
        const data=VitaBackup.prepare(raw);
        if(confirm("¿Volver a la copia anterior?\n"+describeCopy(data)+"\nTu perfil actual quedará como copia anterior."))replaceGuest(data,before,raw);
      }catch{report("No se pudo restaurar la copia local.");}
    };
    $("guest-forget").onclick=()=>{
      try{
        if(!guest())return;
        const raw=localStorage.getItem(historyKey);
        if(confirm("¿Eliminar la copia anterior guardada en este dispositivo? Se conserva el perfil actual.") &&
           guest() && localStorage.getItem(historyKey)===raw){
          localStorage.removeItem(historyKey);
          showHistory();
          report("Copia anterior eliminada.");
        }
      }catch{report("No se pudo eliminar la copia anterior.");}
    };
    let review=0;
    dialog.addEventListener("close",()=>{review++;});
    $("import-data-input").addEventListener("change", async (e) => {
      const file=e.target.files[0];
      if (!file) return;
      const request=++review;
      report("Revisando la copia sin guardar cambios…");
      try {
        const before=window.VitaStore.guestSnapshot();
        const previous=before===undefined?null:localStorage.getItem(historyKey);
        const {data,summary}=await window.VitaBackup.inspect(file);
        if(request!==review || !dialog.open) return;
        report("Solo lectura. "+summary);
        if(before===undefined || window.VitaCloud?.getUser())
          return report(summary+" Solo lectura en una cuenta. Cierra sesión para restaurar en el perfil invitado.");
        const counts=s=>[s.habits?.length,s.routines?.length,s.routineSessions?.length,s.calories?.pantryItems?.length].map(v=>v??0).join(" / ");
        const comparison="Hábitos / rutinas / sesiones / lotes\nAquí · "+counts(state)+"\nCopia · "+counts(data)+"\n";
        const protection=before===null?"":previous?"La copia anterior se sustituirá por tu perfil actual.":"Se guardará una copia anterior en este dispositivo.";
        if(!confirm(comparison+"Aquí · "+describeCopy(state)+"\nCopia · "+describeCopy(data)+"\n"+summary+
          " ¿Reemplazar el progreso del invitado? "+protection+" Cancelar conserva todo."))return;
        replaceGuest(data,before,previous);
      } catch(error) {
        if(request===review) report("No se restauró la copia. "+window.VitaBackup.explain(error));
      } finally { if(e.target.files[0]===file) e.target.value=""; }
    });
    $("reset-data-btn").addEventListener("click", () => {
      if (confirm("¿Seguro que quieres borrar todo tu progreso y reiniciar?")) {
        state = createDefaultState();
        workoutCtrl.selectRoutine(state.routines[0], { silent: true });
        persistAndRender();
        dialog.close();
        showToast("🔄 Aplicación reiniciada.");
      }
    });
  }

  // ---------------- BOOT ----------------
  function installChoiceSheet(){
    const viewport=window.visualViewport, root=document.documentElement;
    if(viewport){
      let frame;
      const measure=()=>{
        frame=0;
        const compact=Math.abs(viewport.scale-1)<.02 && innerHeight-viewport.height>80;
        root.toggleAttribute("data-keyboard",compact);
        if(compact){
          root.style.setProperty("--vq-visible",viewport.height+"px");
          root.style.setProperty("--vq-top",viewport.offsetTop+"px");
        }
      };
      const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure)};
      viewport.addEventListener("resize",schedule);
      viewport.addEventListener("scroll",schedule);
      measure();
    }
    const sheet=document.createElement("dialog");
    sheet.id="choice-sheet";
    sheet.setAttribute("aria-labelledby","choice-sheet-title");
    sheet.innerHTML='<header><strong id="choice-sheet-title"></strong><button type="button" aria-label="Cerrar">×</button></header><input type="search" placeholder="Buscar…" aria-label="Filtrar opciones"><div class="choice-grid"></div><p hidden>Sin coincidencias</p>';
    document.body.append(sheet);
    const grid=sheet.querySelector("div"),search=sheet.querySelector("input");
    const fold=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
    const hues={marfil:"#ffe3c3",miel:"#da9f67",cobre:"#b06a4b",ebano:"#653c31",amanecer:"#ffa690",dia:"#79cfee",noche:"#62559e",oro:"#ffc661",luna:"#a1bff4",jade:"#68c9ab",cobalto:"#547ce6",lavanda:"#b893ff",terracota:"#db785a",sakura:"#ffb7ce",kitty:"#ff87ac",emerald:"#6bc6a6",ocean:"#78c5ed",nebula:"#a495ff"};
    sheet.querySelector("button").onclick=()=>sheet.close();
    search.oninput=()=>{
      grid.scrollTop=0;
      const q=fold(search.value);
      for(const b of grid.children)b.hidden=!fold(b.textContent).includes(q);
      sheet.querySelector("p").hidden=!!grid.querySelector("button:not([hidden])");
    };
    function show(s){
      if(sheet.open||!s.isConnected)return;
      const label=s.labels?.[0]?.cloneNode(true);
      label?.querySelectorAll("select,input,button,small").forEach(n=>n.remove());
      $("choice-sheet-title").textContent=s.getAttribute("aria-label")||label?.textContent.trim()||"Elige una opción";
      grid.replaceChildren();search.value="";search.hidden=s.options.length<9;
      sheet.querySelector("p").hidden=true;
      for(const option of s.options){
        if(option.hidden)continue;
        const b=document.createElement("button"),sample=document.createElement("span");
        b.type="button";b.disabled=option.matches(":disabled");
        b.setAttribute("aria-pressed",String(option.selected));
        sample.setAttribute("aria-hidden","true");
        const color=hues[fold(option.label).split(" ")[0]];
        if(color)sample.style.setProperty("--sample",color);
        if(s.id==="preference-landscape"||s.id==="world-time")sample.className="choice-land";
        sample.textContent=option.selected?"✓":color?"":"◇";
        if(s.id==="preference-cover"||s.id==="preference-world"){
          sample.className="realm-sample";
          if(s.id==="preference-cover")sample.dataset.cover=option.value;
          else sample.dataset.palette=option.value;
        }
        if(s.previewOption){sample.className="choice-portrait";sample.innerHTML=s.previewOption(option.index)}
        b.append(sample,option.parentElement.tagName==="OPTGROUP"?option.parentElement.label+" · "+option.label:option.label);
        b.onclick=()=>{
          if(!s.isConnected||!s.contains(option)||s.matches(":disabled")||option.matches(":disabled"))return sheet.close();
          sheet.close();s.focus({preventScroll:true});
          if(option.selected)return;
          option.selected=true;
          for(const event of ["input","change"])s.dispatchEvent(new Event(event,{bubbles:true}));
        };
        grid.append(b);
      }
      sheet.showModal();
      if(search.hidden)grid.querySelector('[aria-pressed=true]:enabled')?.focus();
      else sheet.querySelector("header button").focus();
    }
    const eligible=s=>s instanceof HTMLSelectElement&&!s.multiple&&s.size<=1&&s.options.length&&!s.matches(":disabled");
    document.addEventListener("mousedown",e=>{
      if(e.button===0&&eligible(e.target))e.preventDefault();
    },true);
    document.addEventListener("click",e=>{
      if(eligible(e.target)){e.preventDefault();show(e.target)}
    },true);
    document.addEventListener("keydown",e=>{
      if(!e.repeat&&eligible(e.target)&&(["Enter"," "].includes(e.key)||e.altKey&&e.key==="ArrowDown")){
        e.preventDefault();show(e.target);
      }
    },true);
  }
  function init() {
    installChoiceSheet();
    for(const [id,openLabel,closedLabel] of [["all-levels","Ver menos","Ver etapas"],["more-events","Ver menos","Ver más"]]){
      const toggle=$(id);
      toggle.onclick=()=>{
        const expanded=toggle.getAttribute("aria-expanded")!=="true";
        toggle.setAttribute("aria-expanded",String(expanded));
        toggle.textContent=expanded?openLabel:closedLabel;
        $(toggle.getAttribute("aria-controls")).classList.toggle("expanded",expanded);
        if(!expanded)toggle.scrollIntoView({block:"nearest"});
      };
    }
    state = loadState();
    if (state.calories.bodyProfile) {
      const p = state.calories.bodyProfile;
      $("body-age").value = p.age; $("body-weight").value = p.weightKg; $("body-height").value = p.heightCm;
      $("body-fat-percent").value = p.bodyFatPercent ?? "";
      $("body-strength-training").checked = Boolean(p.strengthTraining);
      $("body-sex").value = p.sexCoefficient; $("body-activity").value = p.activity; $("body-goal").value = p.goal;
      const plan = window.VitaCaloriePlanner.estimate(p);
      if (plan.ok) {
        state.calories.bodyPlan = plan;
        renderBodyPlanSummary(plan, p);
      } else {
        state.calories.bodyPlan = null;
        $("body-plan-result").textContent = plan.error;
      }
    }
    if (!state.calories.bodyProfile && state.personalProfile) {
      $("body-weight").value = state.personalProfile.weightKg ?? "";
      $("body-height").value = state.personalProfile.heightCm ?? "";
    }
    bindEvents();
    window.vqAtlas=window.mountAtlas({read:()=>state,save:persistAndRender,logFoodEntry,getAllFoods,switchTab,showToast,addBuilderExerciseRow});
    window.addEventListener("vitaquest:remote-state", () => {
      $("save-warning").hidden=true;
      $("retry-save").onclick=null;
      $("coach-find").value="";
      state = loadState();
      if (state.sharedWorkout?.routineId) {
        const remoteRoutine = state.routines.find((routine) => routine.id === state.sharedWorkout.routineId);
        if (remoteRoutine) workoutCtrl.syncSession(state.sharedWorkout, remoteRoutine);
      }
      renderAll();
    });
    window.addEventListener("vitaquest:ranking-preference",e=>{state.leaderboard=e.detail;});
    window.addEventListener("vitaquest:cloud-session", renderAll);
    function refreshConnection(){
      renderSyncHints();
      $("connection").textContent=window.VitaCloud?.syncLabel?.() || "En este dispositivo";
    }
    window.addEventListener("vitaquest:realtime-status",refreshConnection);
    window.addEventListener("online",()=>{
      refreshConnection();
      window.VitaLeaderboard?.refresh(state);
    });
    window.addEventListener("offline",refreshConnection);
    addBuilderExerciseRow("Sentadillas", 30);
    addBuilderExerciseRow("Plancha abdominal", 30);
    const routineToRestore = state.routines.find((routine) => routine.id === state.sharedWorkout?.routineId) || state.routines[0];
    if (routineToRestore) {
      if (state.sharedWorkout?.routineId === routineToRestore.id) workoutCtrl.syncSession(state.sharedWorkout, routineToRestore);
      else workoutCtrl.selectRoutine(routineToRestore, { silent: true });
    }
    renderAll();
    setInterval(updateWaterCountdownTick, 1000);
    if(matchMedia("(min-width: 1120px)").matches)$("week").open=true;
    document.querySelector(".app-shell").hidden=false;
    $("launch")?.remove();
    window.dispatchEvent(new Event("vitaquest:rendered"));
  }

  window.addEventListener("vitaquest:profile-selected", init, {once:true});
})();



