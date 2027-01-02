(function (global) {
  "use strict";

  const legacyKey = "vitaquest_qa_state_v1";
  let storageKey = global.document ? legacyKey + ":guest" : legacyKey;
  // A background tab must not overwrite a newer import on the same origin.
  let guestBase;
  function guestChanged(){
    return storageKey===legacyKey+":guest" && guestBase!==undefined && localStorage.getItem(storageKey)!==guestBase;
  }
  function selectAccount(id) {
    storageKey = legacyKey + (id ? ":user:" + encodeURIComponent(id) : ":guest");
  }

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getYesterdayKey() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getIsoWeekKey(dateLike) {
    let d;
    if (typeof dateLike === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateLike)) {
      const [y, m, day] = dateLike.split("-").map(Number);
      d = new Date(y, m - 1, day);
    } else {
      d = new Date(dateLike || Date.now());
    }
    d.setHours(0, 0, 0, 0);
    const day = (d.getDay() + 6) % 7; // Mon=0
    d.setDate(d.getDate() - day + 3); // Thursday
    const firstThu = new Date(d.getFullYear(), 0, 4);
    const week = 1 + Math.round(((d - firstThu) / 86400000 - 3 + ((firstThu.getDay() + 6) % 7)) / 7);
    return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  function getWeeklySummary(state, weekKey) {
    const key = weekKey || getIsoWeekKey(new Date());
    const entries = (state.dailyHistory || []).filter((x) => getIsoWeekKey(x.date) === key);
    const today = getTodayKey();
    const includeToday = getIsoWeekKey(today) === key && !entries.some((x) => x.date === today);
    // Older snapshots predate `hadActivity`; derive it from the fields they already stored.
    let activeDays = entries.filter((x) => x.hadActivity ?? (
      (Number(x.waterMl) || 0) > 0 ||
      (Number(x.habitsDone) || 0) > 0 ||
      (Number(x.workouts) || 0) > 0 ||
      (Number(x.caloriesKcal) || 0) > 0 || (x.foodLogs?.length||0)>0
    )).length;
    let workouts = entries.reduce((s, x) => s + (Number(x.workouts) || 0), 0);
    let waterDays = entries.filter((x) => (Number(x.waterMl) || 0) >= (Number(x.waterGoalMl) || Number(state.water?.goalMl) || 2000) * 0.8).length;
    let habitDays = entries.filter((x) => (Number(x.habitsDone) || 0) > 0).length;
    if (includeToday) {
      const waterMl = Number(state.water?.currentMl) || 0;
      const habitsDone = (state.habits || []).filter((h) => h.done).length;
      const workoutsToday = Number(state.workoutsCompletedToday) || 0;
      const hadActivity = waterMl > 0 || habitsDone > 0 || workoutsToday > 0 || (state.calories?.foodLogs?.length||0)>0;
      if (hadActivity) activeDays += 1;
      if (habitsDone > 0) habitDays += 1;
      if (waterMl >= (Number(state.water?.goalMl) || 2000) * 0.8) waterDays += 1;
      workouts += workoutsToday;
    }
    return { weekKey: key, activeDays, workouts, waterDays, habitDays, entriesCount: entries.length + (includeToday ? 1 : 0) };
  }

  function getRankForScore(score) {
    // Score = consistencia semanal (días activos + rutinas). No mide peso ni salud clínica.
    const tiers = [
      { id: "hierro", name: "Hierro", min: 0, color: "#8d8d8d" },
      { id: "bronce", name: "Bronce", min: 2, color: "#b07a52" },
      { id: "plata", name: "Plata", min: 4, color: "#b9c3cf" },
      { id: "oro", name: "Oro", min: 7, color: "#e2b24d" },
      { id: "platino", name: "Platino", min: 10, color: "#5fd0c7" },
      { id: "esmeralda", name: "Esmeralda", min: 13, color: "#4bc47a" },
      { id: "diamante", name: "Diamante", min: 16, color: "#7ab8ff" },
      { id: "challenger", name: "Retador", min: 20, color: "#ff8f6b" }
    ];
    let current = tiers[0];
    for (const t of tiers) { if (score >= t.min) current = t; }
    const idx = tiers.findIndex((t) => t.id === current.id);
    const next = tiers[idx + 1] || null;
    const span = next ? (next.min - current.min) : 1;
    const progressPct = next ? Math.min(100, Math.max(0, Math.round(((score - current.min) / span) * 100))) : 100;
    return { ...current, next, progressPct, score };
  }

  function getWeeklyRank(state) {
    const weekKey = getIsoWeekKey(new Date());
    const summary = getWeeklySummary(state, weekKey);
    const score = summary.activeDays * 2 + summary.workouts; // simple, transparente
    const rank = getRankForScore(score);
    return { weekKey, summary, score, rank };
  }

  function buildDailyMissions(state) {
    const lvl = (window.VitaCompanion && window.VitaCompanion.getStageInfo)
      ? window.VitaCompanion.getStageInfo(state.companion?.xp || 0).current.level : 1;
    const waterGoal = Math.max(1000, Number(state.water?.goalMl) || 2000);
    const missions = [
      { id: "water", kind: "daily", title: "Hidratación", desc: `Registra ${Math.round(waterGoal * 0.6)} ml de agua`, target: Math.round(waterGoal * 0.6), rewardXp: 15, rewardPoints: 10, stat: "vitality" },
      { id: "pause", kind: "daily", title: "Pausa consciente", desc: "Registra una pausa de descanso con tu compañero", target: 1, rewardXp: 8, rewardPoints: 4, stat: "vitality" },
      { id: "habits2", kind: "daily", title: "2 hábitos", desc: "Completa 2 hábitos hoy", target: 2, rewardXp: 15, rewardPoints: 10, stat: "discipline" },
      { id: "workout", kind: "daily", title: "Moverse", desc: "Completa 1 rutina (o 10 min activos)", target: 1, rewardXp: 20, rewardPoints: 15, stat: "strength", minLevel: 1 }
    ];
    const weekly = [
      { id: "week_active4", kind: "weekly", title: "Constancia semanal", desc: "Actívate 4 días esta semana", target: 4, rewardXp: 40, rewardPoints: 30, stat: "discipline" },
      { id: "week_balance", kind: "weekly", title: "Ritmo propio", desc: "Registra hábitos en tres días, sin exigir entrenamientos", target: 3, rewardXp: 25, rewardPoints: 15, stat: "discipline" },
      { id: "week_strength2", kind: "weekly", title: "Fuerza semanal", desc: "Completa 2 rutinas esta semana", target: 2, rewardXp: 50, rewardPoints: 35, stat: "strength", minLevel: 2 }
    ];
    return missions.concat(weekly).filter((m) => !m.minLevel || lvl >= m.minLevel);
  }

  function getMissionProgress(state, mission, weeklySummary) {
    const waterMl = Number(state.water?.currentMl) || 0;
    const habitsDone = (state.habits || []).filter((h) => h.done).length;
    const workoutsToday = Number(state.workoutsCompletedToday) || 0;
    const minsToday = Number(state.workoutMinutesToday) || 0;
    const ws = weeklySummary || getWeeklyRank(state).summary;
    switch (mission.id) {
      case "pause": return state.companion.pauseDate===getTodayKey()?1:0;
      case "week_balance": return Math.min(ws.habitDays,mission.target);
      case "water": return Math.min(waterMl, mission.target);
      case "habits2": return Math.min(habitsDone, mission.target);
      case "workout": return (workoutsToday >= 1 || minsToday >= 10) ? 1 : 0;
      case "week_active4": return Math.min(ws.activeDays, mission.target);
      case "week_strength2": return Math.min(ws.workouts, mission.target);
      default: return 0;
    }
  }

  function ensureMissionState(state) {
    if (!state.companion) state.companion = {};
    const today = getTodayKey();
    const weekKey = getIsoWeekKey(new Date());
    if (!state.companion.missions || typeof state.companion.missions !== "object") {
      state.companion.missions = { dailyDate: "", weeklyKey: "", claimed: {} };
    }
    const m = state.companion.missions;
    if (!m.claimed || typeof m.claimed !== "object") m.claimed = {};
    // A backward clock must never reopen yesterday's rewards.
    if (m.dailyDate > today) return m;
    if (m.dailyDate !== today) {
      // keep weekly claims, reset daily claims
      Object.keys(m.claimed).forEach((k) => { if (k.startsWith("daily:")) delete m.claimed[k]; });
      m.dailyDate = today;
    }
    if (m.weeklyKey !== weekKey) {
      Object.keys(m.claimed).forEach((k) => { if (k.startsWith("weekly:")) delete m.claimed[k]; });
      m.weeklyKey = weekKey;
    }
    return m;
  }

  const DEFAULT_FOODS = [
    { id: "f1", name: "Huevo cocido o revuelto", portion: "1 unidad (50g)", kcal: 78, prot: 6.3, carbs: 0.6, fat: 5.3 },
    { id: "f2", name: "Avena en hojuelas", portion: "50g", kcal: 190, prot: 6.5, carbs: 33, fat: 3.5 },
    { id: "f3", name: "Plátano / Banano", portion: "1 mediano (120g)", kcal: 105, prot: 1.3, carbs: 27, fat: 0.4 },
    { id: "f4", name: "Manzana", portion: "1 mediana (180g)", kcal: 95, prot: 0.5, carbs: 25, fat: 0.3 },
    { id: "f5", name: "Pechuga de pollo a la plancha", portion: "150g", kcal: 248, prot: 46, carbs: 0, fat: 5.4 },
    { id: "f6", name: "Arroz blanco cocido", portion: "1 taza (150g)", kcal: 195, prot: 4, carbs: 42, fat: 0.4 },
    { id: "f7", name: "Arroz integral cocido", portion: "1 taza (150g)", kcal: 170, prot: 3.9, carbs: 35, fat: 1.4 },
    { id: "f8", name: "Aguacate / Palta", portion: "1/2 unidad (75g)", kcal: 120, prot: 1.5, carbs: 6, fat: 11 },
    { id: "f9", name: "Pan integral", portion: "1 rebanada (30g)", kcal: 75, prot: 3, carbs: 13, fat: 1.1 },
    { id: "f10", name: "Leche descremada", portion: "1 taza (240ml)", kcal: 85, prot: 8.3, carbs: 12, fat: 0.2 },
    { id: "f11", name: "Yogur natural sin azúcar", portion: "150g", kcal: 95, prot: 8.5, carbs: 7, fat: 3.5 },
    { id: "f12", name: "Atún al natural (en agua)", portion: "1 lata escurrida (120g)", kcal: 130, prot: 28, carbs: 0, fat: 1.2 },
    { id: "f13", name: "Salmón a la plancha", portion: "150g", kcal: 310, prot: 33, carbs: 0, fat: 19 },
    { id: "f14", name: "Pasta cocida", portion: "1 taza (140g)", kcal: 220, prot: 8, carbs: 43, fat: 1.3 },
    { id: "f15", name: "Ensalada verde mixta", portion: "1 plato (150g)", kcal: 35, prot: 2, carbs: 6, fat: 0.4 },
    { id: "f16", name: "Frijoles / Lentejas cocidas", portion: "1 taza (170g)", kcal: 225, prot: 15, carbs: 40, fat: 0.9 },
    { id: "f17", name: "Queso fresco / Panelas", portion: "50g", kcal: 110, prot: 9, carbs: 1.5, fat: 7.5 },
    { id: "f18", name: "Almendras", portion: "1 puñado (28g)", kcal: 164, prot: 6, carbs: 6, fat: 14 },
    { id: "f19", name: "Papa / Patata cocida", portion: "1 mediana (150g)", kcal: 130, prot: 3, carbs: 30, fat: 0.2 },
    { id: "f20", name: "Carne magra de res", portion: "150g", kcal: 270, prot: 39, carbs: 0, fat: 12 },
    { id: "f21", name: "Tortilla de maíz", portion: "1 unidad (30g)", kcal: 65, prot: 1.7, carbs: 13.5, fat: 0.8 },
    { id: "f22", name: "Café negro sin azúcar", portion: "1 taza (240ml)", kcal: 5, prot: 0.3, carbs: 0, fat: 0 },
    { id: "f23", name: "Aceite de oliva", portion: "1 cucharada (14g)", kcal: 119, prot: 0, carbs: 0, fat: 13.5 },
    { id: "f24", name: "Batido de proteína", portion: "1 scoop (30g)", kcal: 120, prot: 24, carbs: 3, fat: 1.5 },
    { id: "f25", name: "Fresas / Frutillas", portion: "1 taza (150g)", kcal: 48, prot: 1, carbs: 11.5, fat: 0.5 },
    { id: "f26", name: "Mantequilla de maní", portion: "1 cucharada (16g)", kcal: 94, prot: 4, carbs: 3.2, fat: 8 },
    { id: "f27", name: "Mango", portion: "100 g", kcal: 60, prot: 0.8, carbs: 15, fat: 0.4 },
    { id: "f28", name: "Papaya", portion: "100 g", kcal: 43, prot: 0.5, carbs: 10.8, fat: 0.3 },
    { id: "f29", name: "Piña", portion: "100 g", kcal: 50, prot: 0.5, carbs: 13.1, fat: 0.1 },
    { id: "f30", name: "Sandía", portion: "100 g", kcal: 30, prot: 0.6, carbs: 7.6, fat: 0.2 },
    { id: "f31", name: "Melón", portion: "100 g", kcal: 34, prot: 0.8, carbs: 8.2, fat: 0.2 },
    { id: "f32", name: "Guayaba", portion: "100 g", kcal: 68, prot: 2.6, carbs: 14.3, fat: 1 },
    { id: "f33", name: "Maracuyá, pulpa", portion: "100 g", kcal: 97, prot: 2.2, carbs: 23.4, fat: 0.7 },
    { id: "f34", name: "Naranja", portion: "100 g", kcal: 47, prot: 0.9, carbs: 11.8, fat: 0.1 },
    { id: "f35", name: "Mandarina", portion: "100 g", kcal: 53, prot: 0.8, carbs: 13.3, fat: 0.3 },
    { id: "f36", name: "Uvas", portion: "100 g", kcal: 69, prot: 0.7, carbs: 18.1, fat: 0.2 },
    { id: "f37", name: "Pera", portion: "100 g", kcal: 57, prot: 0.4, carbs: 15.2, fat: 0.1 },
    { id: "f38", name: "Durazno / Melocotón", portion: "100 g", kcal: 39, prot: 0.9, carbs: 9.5, fat: 0.3 },
    { id: "f39", name: "Kiwi", portion: "100 g", kcal: 61, prot: 1.1, carbs: 14.7, fat: 0.5 },
    { id: "f40", name: "Arándanos", portion: "100 g", kcal: 57, prot: 0.7, carbs: 14.5, fat: 0.3 },
    { id: "f41", name: "Moras", portion: "100 g", kcal: 43, prot: 1.4, carbs: 9.6, fat: 0.5 },
    { id: "f42", name: "Coco fresco", portion: "100 g", kcal: 354, prot: 3.3, carbs: 15.2, fat: 33.5 },
    { id: "f43", name: "Tomate", portion: "100 g", kcal: 18, prot: 0.9, carbs: 3.9, fat: 0.2 },
    { id: "f44", name: "Cebolla", portion: "100 g", kcal: 40, prot: 1.1, carbs: 9.3, fat: 0.1 },
    { id: "f45", name: "Pepino", portion: "100 g", kcal: 15, prot: 0.7, carbs: 3.6, fat: 0.1 },
    { id: "f46", name: "Zanahoria cruda", portion: "100 g", kcal: 41, prot: 0.9, carbs: 9.6, fat: 0.2 },
    { id: "f47", name: "Lechuga romana", portion: "100 g", kcal: 17, prot: 1.2, carbs: 3.3, fat: 0.3 },
    { id: "f48", name: "Espinaca cruda", portion: "100 g", kcal: 23, prot: 2.9, carbs: 3.6, fat: 0.4 },
    { id: "f49", name: "Brócoli cocido", portion: "100 g", kcal: 35, prot: 2.4, carbs: 7.2, fat: 0.4 },
    { id: "f50", name: "Coliflor cocida", portion: "100 g", kcal: 23, prot: 1.8, carbs: 4.1, fat: 0.5 },
    { id: "f51", name: "Repollo / Col cruda", portion: "100 g", kcal: 25, prot: 1.3, carbs: 5.8, fat: 0.1 },
    { id: "f52", name: "Pimiento rojo", portion: "100 g", kcal: 31, prot: 1, carbs: 6, fat: 0.3 },
    { id: "f53", name: "Calabacín", portion: "100 g", kcal: 17, prot: 1.2, carbs: 3.1, fat: 0.3 },
    { id: "f54", name: "Champiñones crudos", portion: "100 g", kcal: 22, prot: 3.1, carbs: 3.3, fat: 0.3 },
    { id: "f55", name: "Remolacha cocida", portion: "100 g", kcal: 44, prot: 1.7, carbs: 10, fat: 0.2 },
    { id: "f56", name: "Zapallo / Calabaza cocida", portion: "100 g", kcal: 20, prot: 0.7, carbs: 4.9, fat: 0.1 },
    { id: "f57", name: "Ajo crudo", portion: "100 g", kcal: 149, prot: 6.4, carbs: 33.1, fat: 0.5 },
    { id: "f58", name: "Apio", portion: "100 g", kcal: 14, prot: 0.7, carbs: 3, fat: 0.2 },
    { id: "f59", name: "Choclo / Maíz dulce cocido", portion: "100 g", kcal: 96, prot: 3.4, carbs: 21, fat: 1.5 },
    { id: "f60", name: "Camote / Batata hervida", portion: "100 g", kcal: 76, prot: 1.4, carbs: 17.7, fat: 0.1 },
    { id: "f61", name: "Plátano verde hervido", portion: "100 g", kcal: 116, prot: 0.8, carbs: 31.2, fat: 0.2 },
    { id: "f62", name: "Yuca hervida", portion: "100 g", kcal: 112, prot: 0.4, carbs: 27.8, fat: 0.3 },
    { id: "f63", name: "Quinua / Quinoa cocida", portion: "100 g", kcal: 120, prot: 4.4, carbs: 21.3, fat: 1.9 },
    { id: "f64", name: "Garbanzos cocidos", portion: "100 g", kcal: 164, prot: 8.9, carbs: 27.4, fat: 2.6 },
    { id: "f65", name: "Frijoles negros / Frejoles cocidos", portion: "100 g", kcal: 132, prot: 8.9, carbs: 23.7, fat: 0.5 },
    { id: "f66", name: "Lentejas cocidas", portion: "100 g", kcal: 116, prot: 9, carbs: 20.1, fat: 0.4 },
    { id: "f67", name: "Arvejas / Guisantes cocidos", portion: "100 g", kcal: 84, prot: 5.4, carbs: 15.6, fat: 0.2 },
    { id: "f68", name: "Habas cocidas", portion: "100 g", kcal: 110, prot: 7.6, carbs: 19.7, fat: 0.4 },
    { id: "f69", name: "Tofu firme", portion: "100 g", kcal: 144, prot: 17.3, carbs: 2.8, fat: 8.7 },
    { id: "f70", name: "Pan blanco", portion: "100 g", kcal: 266, prot: 8.9, carbs: 49.4, fat: 3.3 },
    { id: "f71", name: "Pan pita", portion: "100 g", kcal: 275, prot: 9.1, carbs: 55.7, fat: 1.2 },
    { id: "f72", name: "Tortilla de trigo", portion: "100 g", kcal: 312, prot: 8.3, carbs: 52, fat: 8.3 },
    { id: "f73", name: "Harina de trigo", portion: "100 g", kcal: 364, prot: 10.3, carbs: 76.3, fat: 1 },
    { id: "f74", name: "Arroz blanco crudo", portion: "100 g", kcal: 365, prot: 7.1, carbs: 80, fat: 0.7 },
    { id: "f75", name: "Pasta seca", portion: "100 g", kcal: 371, prot: 13, carbs: 74.7, fat: 1.5 },
    { id: "f76", name: "Cuscús cocido", portion: "100 g", kcal: 112, prot: 3.8, carbs: 23.2, fat: 0.2 },
    { id: "f77", name: "Muslo de pollo asado sin piel", portion: "100 g", kcal: 179, prot: 24.8, carbs: 0, fat: 8.2 },
    { id: "f78", name: "Pechuga de pavo asada", portion: "100 g", kcal: 147, prot: 30.1, carbs: 0, fat: 2.1 },
    { id: "f79", name: "Lomo de cerdo asado", portion: "100 g", kcal: 196, prot: 29, carbs: 0, fat: 8 },
    { id: "f80", name: "Camarón cocido", portion: "100 g", kcal: 99, prot: 24, carbs: 0.2, fat: 0.3 },
    { id: "f81", name: "Tilapia cocida", portion: "100 g", kcal: 128, prot: 26.2, carbs: 0, fat: 2.7 },
    { id: "f82", name: "Sardinas en aceite escurridas", portion: "100 g", kcal: 208, prot: 24.6, carbs: 0, fat: 11.5 },
    { id: "f83", name: "Atún en aceite escurrido", portion: "100 g", kcal: 198, prot: 29.1, carbs: 0, fat: 8.2 },
    { id: "f84", name: "Clara de huevo cruda", portion: "100 g", kcal: 52, prot: 10.9, carbs: 0.7, fat: 0.2 },
    { id: "f85", name: "Leche entera", portion: "100 g", kcal: 61, prot: 3.2, carbs: 4.8, fat: 3.3 },
    { id: "f86", name: "Yogur griego natural sin grasa", portion: "100 g", kcal: 59, prot: 10.2, carbs: 3.6, fat: 0.4 },
    { id: "f87", name: "Queso mozzarella", portion: "100 g", kcal: 300, prot: 22.2, carbs: 2.2, fat: 22.4 },
    { id: "f88", name: "Queso parmesano", portion: "100 g", kcal: 431, prot: 38, carbs: 4.1, fat: 29 },
    { id: "f89", name: "Queso cheddar", portion: "100 g", kcal: 403, prot: 24.9, carbs: 1.3, fat: 33.1 },
    { id: "f90", name: "Maní / Cacahuate tostado", portion: "100 g", kcal: 587, prot: 24.4, carbs: 21.3, fat: 49.7 },
    { id: "f91", name: "Nueces", portion: "100 g", kcal: 654, prot: 15.2, carbs: 13.7, fat: 65.2 },
    { id: "f92", name: "Semillas de chía", portion: "100 g", kcal: 486, prot: 16.5, carbs: 42.1, fat: 30.7 },
    { id: "f93", name: "Linaza", portion: "100 g", kcal: 534, prot: 18.3, carbs: 28.9, fat: 42.2 },
    { id: "f94", name: "Semillas de girasol", portion: "100 g", kcal: 584, prot: 20.8, carbs: 20, fat: 51.5 },
    { id: "f95", name: "Aceite de girasol", portion: "100 g", kcal: 884, prot: 0, carbs: 0, fat: 100 },
    { id: "f96", name: "Mantequilla sin sal", portion: "100 g", kcal: 717, prot: 0.9, carbs: 0.1, fat: 81.1 },
    { id: "f97", name: "Azúcar blanca", portion: "100 g", kcal: 387, prot: 0, carbs: 100, fat: 0 },
    { id: "f98", name: "Miel de abeja", portion: "100 g", kcal: 304, prot: 0.3, carbs: 82.4, fat: 0 },
    { id: "f99", name: "Chocolate negro 70–85 %", portion: "100 g", kcal: 598, prot: 7.8, carbs: 45.9, fat: 42.6 },
    { id: "f100", name: "Mayonesa clásica", portion: "100 g", kcal: 680, prot: 1, carbs: 0.6, fat: 75 }
  ];

  // USDA START · generated by nutrition/import.py
  [
    [168199, "Plátano verde frito", 309.0, 1.5, 49.17, 11.81, {"Taza": 118.0}],
    [168200, "Plátano maduro frito", 236.0, 1.42, 40.77, 7.51, {"Taza": 169.0}],
    [168871, "Mijo cocido", 119.0, 3.51, 23.67, 1.0, {"Taza": 174.0}],
    [168874, "Quinua / Quinoa cruda", 368.0, 14.12, 64.16, 6.07, {"Taza": 170.0}],
    [169697, "Harina integral de maíz amarillo", 362.0, 8.12, 76.89, 3.59, {"Taza": 122.0}],
    [169702, "Mijo crudo", 378.0, 11.02, 72.85, 4.22, {"Taza": 200.0}],
    [169703, "Arroz integral crudo", 367.0, 7.54, 76.25, 3.2, {"Taza": 185.0}],
    [169750, "Harina integral de maíz blanco", 362.0, 8.12, 76.89, 3.59, {"Taza": 122.0}],
    [170284, "Cebada perlada cruda", 352.0, 9.91, 77.72, 1.16, {"Taza": 200.0}],
    [170285, "Cebada perlada cocida", 123.0, 2.26, 28.22, 0.44, {"Taza": 157.0}],
    [170287, "Trigo bulgur cocido", 83.0, 3.08, 18.58, 0.24, {"Taza": 182.0, "Cucharada": 8.4}],
    [170685, "Trigo sarraceno tostado seco", 346.0, 11.73, 74.95, 2.71, {"Taza": 164.0}],
    [170686, "Trigo sarraceno tostado cocido", 92.0, 3.38, 19.94, 0.62, {"Taza": 168.0}],
    [170688, "Trigo bulgur seco", 342.0, 12.29, 75.87, 1.33, {"Taza": 140.0}],
    [171078, "Pechuga de pollo frita sin piel", 187.0, 33.44, 0.51, 4.71, {}],
    [171477, "Pechuga de pollo asada sin piel", 165.0, 31.02, 0.0, 3.57, {}],
    [171478, "Pechuga de pollo guisada sin piel", 151.0, 28.98, 0.0, 3.03, {}],
    [171956, "Bacalao del Atlántico asado", 105.0, 22.83, 0.0, 0.86, {}],
    [171989, "Lubina de agua dulce asada", 146.0, 24.18, 0.0, 4.73, {}],
    [171990, "Bacalao del Pacífico asado", 85.0, 18.73, 0.0, 0.5, {}],
    [171992, "Dorado / Mahi mahi asado", 109.0, 23.72, 0.0, 0.9, {}],
    [171994, "Caballa del Pacífico asada", 201.0, 25.73, 0.0, 10.12, {}],
    [171998, "Salmón salvaje del Atlántico asado", 182.0, 25.44, 0.0, 8.13, {}],
    [173679, "Perca asada", 117.0, 24.86, 0.0, 1.18, {}],
    [173681, "Abadejo de Alaska asado", 111.0, 23.48, 0.0, 1.18, {}],
    [173692, "Salmón rojo asado", 156.0, 26.48, 0.0, 5.57, {}],
    [173699, "Pargo asado", 128.0, 26.3, 0.0, 1.72, {}],
    [173704, "Pez espada asado", 172.0, 23.45, 0.0, 7.93, {}],
    [173707, "Atún rojo asado", 184.0, 29.91, 0.0, 6.28, {}],
    [173714, "Bagre salvaje asado", 105.0, 18.47, 0.0, 2.85, {}],
    [173718, "Trucha arcoíris de cultivo asada", 168.0, 23.8, 0.0, 7.38, {}],
    [174185, "Carpa asada", 162.0, 22.86, 0.0, 7.17, {}],
    [174197, "Lenguado asado", 86.0, 15.24, 0.0, 2.37, {}],
    [174198, "Eglefino asado", 90.0, 19.99, 0.0, 0.55, {}],
    [174201, "Fletán asado", 111.0, 22.54, 0.0, 1.61, {}],
    [175120, "Caballa del Atlántico asada", 262.0, 23.85, 0.0, 17.81, {}],
    [175155, "Trucha arcoíris salvaje asada", 150.0, 22.92, 0.0, 5.82, {}],
    [175166, "Bagre de cultivo asado", 144.0, 18.44, 0.0, 7.19, {}],
    [175168, "Salmón del Atlántico de cultivo asado", 206.0, 22.1, 0.0, 12.35, {}],
    [168893, "Harina de trigo integral", 340.0, 13.21, 71.97, 2.5, {"Taza": 120.0}],
    [169593, "Cacao en polvo sin azúcar", 228.0, 19.6, 57.9, 13.7, {"Taza": 86.0, "Cucharada": 5.4}],
    [170158, "Almendras tostadas sin sal", 598.0, 20.96, 21.01, 52.54, {}],
    [170851, "Ricota de leche entera", 150.0, 7.54, 7.27, 10.18, {"Taza": 246.0}],
    [170886, "Yogur natural bajo en grasa", 63.0, 5.25, 7.04, 1.55, {}],
    [170887, "Yogur natural descremado", 56.0, 5.73, 7.68, 0.18, {}],
    [171248, "Ricota parcialmente descremada", 138.0, 11.39, 5.14, 7.91, {"Taza": 246.0}],
    [172185, "Tortilla de huevo", 154.0, 10.57, 0.64, 11.66, {"Cucharada": 15.0, "Unidad grande": 61.0}],
    [172186, "Huevo escalfado", 143.0, 12.51, 0.71, 9.47, {"Unidad grande": 50.0}],
    [172187, "Huevo revuelto", 149.0, 9.99, 1.61, 10.98, {"Unidad grande": 61.0, "Cucharada": 13.7, "Taza": 220.0}],
    [172689, "Pan integral tostado", 306.0, 16.27, 51.16, 4.07, {"Rebanada": 25.0}],
    [173410, "Mantequilla con sal", 717.0, 0.85, 0.06, 81.11, {"Cucharada": 14.2, "Taza": 227.0}],
    [173423, "Huevo frito", 196.0, 13.61, 0.83, 14.84, {"Unidad grande": 46.0}],
    [173424, "Huevo duro", 155.0, 12.58, 1.12, 10.61, {"Taza picada": 136.0, "Cucharada": 8.5, "Unidad grande": 50.0}],
    [168124, "Queso suizo bajo en sodio", 374.0, 28.4, 3.4, 27.4, {"Rebanada": 28.0, "Taza rallada": 108.0, "Taza en cubos": 132.0}],
    [168141, "Queso suizo bajo en grasa", 179.0, 28.4, 3.4, 5.1, {"Taza rallada": 108.0, "Taza en cubos": 132.0}],
    [168910, "Pasta integral cocida", 149.0, 5.99, 30.07, 1.71, {}],
    [169079, "Queso crema bajo en grasa", 208.0, 7.85, 6.73, 16.67, {"Cucharada": 15.0, "Taza": 240.0}],
    [170150, "Semillas de sésamo / Ajonjolí", 573.0, 17.73, 23.45, 49.67, {"Taza": 144.0, "Cucharada": 9.0}],
    [170182, "Nueces pecanas", 691.0, 9.17, 13.86, 71.97, {"Taza picada": 109.0}],
    [170183, "Pecanas tostadas sin sal", 710.0, 9.5, 13.55, 74.27, {}],
    [170186, "Nuez negra seca", 619.0, 24.06, 9.58, 59.33, {"Taza picada": 125.0, "Cucharada": 7.8}],
    [170272, "Chocolate negro 60–69 %", 579.0, 6.12, 52.42, 38.31, {}],
    [170569, "Nueces de Brasil", 659.0, 14.32, 11.74, 67.1, {}],
    [170850, "Queso provolone", 351.0, 25.58, 2.14, 26.62, {"Taza en cubos": 132.0}],
    [170897, "Queso suizo sin grasa", 127.0, 28.4, 3.4, 0.0, {}],
    [170923, "Semillas de comino", 375.0, 17.81, 44.24, 22.27, {"Cucharadita entera": 2.1, "Cucharada entera": 6.0}],
    [170926, "Jengibre molido", 335.0, 8.98, 71.62, 4.24, {"Cucharadita": 1.8, "Cucharada": 5.2}],
    [170930, "Perejil seco", 292.0, 26.63, 50.64, 5.48, {"Cucharadita": 0.5, "Cucharada": 1.6}],
    [171320, "Canela molida", 247.0, 3.99, 80.59, 1.24, {"Cucharadita": 2.6, "Cucharada": 7.8}],
    [171321, "Clavo de olor molido", 274.0, 5.97, 65.53, 13.0, {"Cucharadita": 2.1, "Cucharada": 6.5}],
    [171325, "Ajo en polvo", 331.0, 16.55, 72.73, 0.73, {"Cucharadita": 3.1, "Cucharada": 9.7}],
    [171326, "Nuez moscada molida", 525.0, 5.84, 49.29, 36.31, {"Cucharadita": 2.2, "Cucharada": 7.0}],
    [171327, "Cebolla en polvo", 341.0, 10.41, 79.12, 1.04, {"Cucharadita": 2.4, "Cucharada": 6.9}],
    [171328, "Orégano seco", 265.0, 9.0, 68.92, 4.28, {}],
    [171411, "Aceite de soja", 884.0, 0.0, 0.0, 100.0, {"Cucharada": 13.6, "Taza": 218.0, "Cucharadita": 4.5}],
    [171412, "Aceite de coco", 892.0, 0.0, 0.0, 99.06, {"Cucharada": 13.6, "Taza": 218.0, "Cucharadita": 4.5}],
    [172175, "Queso azul", 353.0, 21.4, 2.34, 28.74, {}],
    [172177, "Queso brie", 334.0, 20.75, 0.45, 27.68, {"Taza en rodajas": 144.0}],
    [172178, "Queso camembert", 300.0, 19.8, 0.46, 24.26, {"Taza": 246.0}],
    [172182, "Queso cottage 2 %", 81.0, 10.45, 4.76, 2.27, {}],
    [172197, "Queso de cabra duro", 452.0, 30.52, 2.17, 35.59, {}],
    [172207, "Queso crema sin grasa", 105.0, 15.69, 7.66, 1.0, {"Cucharada": 18.0}],
    [172215, "Provolone reducido en grasa", 274.0, 24.7, 3.5, 17.6, {"Taza en cubos": 132.0, "Taza rallada": 113.0}],
    [172231, "Cúrcuma molida", 312.0, 9.68, 67.14, 3.25, {"Cucharadita": 3.0, "Cucharada": 9.4}],
    [172336, "Aceite de canola", 884.0, 0.0, 0.0, 100.0, {"Cucharada": 14.0, "Taza": 218.0, "Cucharadita": 4.5}],
    [172684, "Pan de centeno", 259.0, 8.5, 48.3, 3.3, {}],
    [173418, "Queso crema", 350.0, 6.15, 5.52, 34.44, {"Cucharada": 14.5, "Taza": 232.0}],
    [173419, "Queso edam", 357.0, 24.99, 1.43, 28.57, {}],
    [173420, "Queso feta", 265.0, 14.21, 3.88, 21.49, {}],
    [173433, "Queso de cabra semiblando", 364.0, 21.58, 0.12, 29.84, {}],
    [170379, "Brócoli · crudo", 34.0, 2.82, 6.64, 0.37, {}],
    [169986, "Coliflor · crudo", 25.0, 1.92, 4.97, 0.28, {}],
    [171686, "Acerola · crudo", 32.0, 0.4, 7.69, 0.3, {"Taza": 98.0}],
    [168385, "Hojas de amaranto · crudo", 23.0, 2.46, 4.02, 0.33, {"Taza": 28.0}],
    [169202, "Hojas de amaranto · hervido", 21.0, 2.11, 4.11, 0.18, {"Taza": 132.0}],
    [171697, "Albaricoque · crudo", 48.0, 1.4, 11.12, 0.39, {"Taza en rodajas": 165.0}],
    [168386, "Alcachofa · hervido", 53.0, 2.89, 11.95, 0.34, {}],
    [169205, "Alcachofa · crudo", 47.0, 3.27, 10.51, 0.15, {}],
    [169387, "Rúcula · crudo", 25.0, 2.58, 3.65, 0.66, {}],
    [168389, "Espárragos · crudo", 20.0, 2.2, 3.88, 0.12, {"Taza": 134.0}],
    [169210, "Brotes de bambú · crudo", 27.0, 2.6, 5.2, 0.3, {}],
    [169211, "Brotes de bambú · hervido", 12.0, 1.53, 1.92, 0.22, {}],
    [173727, "Frijoles azuki · seco", 329.0, 19.87, 62.9, 0.53, {"Taza": 197.0}],
    [173728, "Frijoles azuki · hervido", 128.0, 7.52, 24.77, 0.1, {"Taza": 230.0}],
    [175186, "Frijoles tortuga · seco", 339.0, 21.25, 63.25, 0.9, {"Taza": 184.0}],
    [175187, "Frijoles tortuga · hervido", 130.0, 8.18, 24.35, 0.35, {"Taza": 185.0}],
    [173736, "Frijoles borlotti · hervido", 136.0, 9.34, 24.46, 0.46, {"Taza": 177.0}],
    [175189, "Frijoles borlotti · seco", 335.0, 23.03, 60.05, 1.23, {"Taza": 195.0}],
    [175191, "Frijoles blancos norteños · hervido", 118.0, 8.33, 21.09, 0.45, {"Taza": 177.0}],
    [173744, "Frijoles rojos · seco", 337.0, 22.53, 61.29, 1.06, {"Taza": 184.0, "Cucharada": 12.2}],
    [175194, "Frijoles rojos · hervido", 127.0, 8.67, 22.8, 0.5, {"Taza": 177.0, "Cucharada": 11.0}],
    [173745, "Frijoles blancos pequeños · seco", 337.0, 22.33, 60.75, 1.5, {"Taza": 208.0}],
    [173746, "Frijoles blancos pequeños · hervido", 140.0, 8.23, 26.05, 0.62, {"Taza": 182.0}],
    [173748, "Frijoles rosados · seco", 343.0, 20.96, 64.19, 1.13, {"Taza": 210.0}],
    [175198, "Frijoles rosados · hervido", 149.0, 9.06, 27.91, 0.49, {"Taza": 169.0}],
    [175200, "Frijoles pintos · hervido", 143.0, 9.01, 26.22, 0.65, {"Taza": 171.0, "Cucharada": 10.6}],
    [169141, "Judías verdes / Vainitas · hervido", 35.0, 1.89, 7.88, 0.28, {"Taza": 125.0}],
    [169961, "Judías verdes / Vainitas · crudo", 31.0, 1.83, 6.97, 0.22, {}],
    [169320, "Vainitas amarillas · crudo", 31.0, 1.82, 7.13, 0.12, {}],
    [169322, "Vainitas amarillas · hervido", 35.0, 1.89, 7.88, 0.28, {"Taza": 125.0}],
    [175202, "Frijoles blancos · seco", 333.0, 23.36, 60.27, 0.85, {"Taza": 202.0, "Cucharada": 12.6}],
    [175203, "Frijoles blancos · hervido", 139.0, 9.73, 25.09, 0.35, {"Taza": 179.0, "Cucharada": 11.2}],
    [173751, "Frijoles amarillos · seco", 345.0, 22.0, 60.7, 2.6, {"Taza": 196.0}],
    [173752, "Frijoles amarillos · hervido", 144.0, 9.16, 25.28, 1.08, {"Taza": 177.0}],
    [170375, "Hojas de remolacha · crudo", 22.0, 2.2, 4.33, 0.13, {"Taza": 38.0}],
    [170376, "Hojas de remolacha · hervido", 27.0, 2.57, 5.46, 0.2, {}],
    [169145, "Remolacha · crudo", 43.0, 1.61, 9.56, 0.17, {"Taza": 136.0}],
    [171714, "Fruta del pan · crudo", 103.0, 1.07, 27.12, 0.23, {"Taza": 220.0}],
    [170377, "Habas tiernas · crudo", 72.0, 5.6, 11.7, 0.6, {"Taza": 109.0}],
    [170378, "Habas tiernas · hervido", 62.0, 4.8, 10.1, 0.5, {}],
    [170381, "Grelos · crudo", 22.0, 3.17, 2.85, 0.49, {}],
    [169404, "Brócoli chino · crudo", 26.0, 1.2, 4.67, 0.76, {}],
    [169971, "Coles de Bruselas · hervido", 36.0, 2.55, 7.1, 0.5, {}],
    [170383, "Coles de Bruselas · crudo", 43.0, 3.38, 8.95, 0.3, {"Taza": 88.0}],
    [169974, "Raíz de bardana · crudo", 72.0, 1.53, 17.34, 0.15, {}],
    [170384, "Raíz de bardana · hervido", 88.0, 2.09, 21.15, 0.14, {}],
    [169976, "Repollo · hervido", 23.0, 1.27, 5.51, 0.06, {}],
    [170390, "Pak choi · crudo", 13.0, 1.5, 2.18, 0.2, {"Taza rallada": 70.0}],
    [170391, "Pak choi · hervido", 12.0, 1.56, 1.78, 0.16, {"Taza rallada": 170.0}],
    [169979, "Col china · crudo", 16.0, 1.2, 3.23, 0.2, {"Taza rallada": 76.0}],
    [169980, "Col china · hervido", 14.0, 1.5, 2.41, 0.17, {"Taza rallada": 119.0}],
    [169977, "Col morada · crudo", 31.0, 1.43, 7.37, 0.16, {"Taza picada": 89.0, "Taza rallada": 70.0}],
    [169978, "Col morada · hervido", 29.0, 1.51, 6.94, 0.09, {}],
    [170388, "Col rizada de Saboya · crudo", 27.0, 2.0, 6.1, 0.1, {"Taza rallada": 70.0}],
    [170389, "Col rizada de Saboya · hervido", 24.0, 1.8, 5.41, 0.09, {"Taza rallada": 145.0}],
    [171715, "Carambola · crudo", 31.0, 1.04, 6.73, 0.33, {"Taza en rodajas": 108.0}],
    [169981, "Cardo · crudo", 17.0, 0.7, 4.07, 0.1, {"Taza rallada": 178.0}],
    [169982, "Cardo · hervido", 22.0, 0.76, 5.33, 0.11, {}],
    [170394, "Zanahoria · hervido", 35.0, 0.76, 8.22, 0.18, {"Cucharada": 9.7}],
    [169985, "Yuca · crudo", 160.0, 1.36, 38.06, 0.28, {"Taza": 206.0}],
    [169389, "Coliflor verde · crudo", 31.0, 2.95, 6.09, 0.3, {"Taza": 64.0}],
    [169987, "Apionabo · hervido", 27.0, 0.96, 5.9, 0.19, {}],
    [170400, "Apionabo · crudo", 42.0, 1.5, 9.2, 0.3, {"Taza": 156.0}],
    [169989, "Apio · hervido", 18.0, 0.83, 4.0, 0.16, {"Taza en cubos": 150.0}],
    [169991, "Acelga · crudo", 19.0, 1.8, 3.74, 0.2, {"Taza": 36.0}],
    [170401, "Acelga · hervido", 20.0, 1.88, 4.13, 0.08, {"Taza picada": 175.0}],
    [170402, "Chayote · crudo", 19.0, 0.82, 4.51, 0.13, {}],
    [170403, "Chayote · hervido", 24.0, 0.62, 5.09, 0.48, {}],
    [173953, "Chirimoya · crudo", 75.0, 1.57, 17.71, 0.68, {}],
    [173954, "Guinda · crudo", 50.0, 1.0, 12.18, 0.3, {}],
    [171719, "Cereza · crudo", 63.0, 1.06, 16.01, 0.2, {}],
    [169992, "Achicoria · crudo", 23.0, 1.7, 4.7, 0.3, {"Taza picada": 29.0}],
    [169993, "Raíz de achicoria · crudo", 72.0, 1.4, 17.51, 0.2, {}],
    [169994, "Cebollín · crudo", 30.0, 3.27, 4.35, 0.73, {}],
    [168195, "Clementina · crudo", 47.0, 0.85, 12.02, 0.15, {}],
    [170406, "Berza · crudo", 32.0, 3.02, 5.42, 0.61, {"Taza picada": 36.0}],
    [170407, "Berza · hervido", 33.0, 2.71, 5.65, 0.72, {"Taza picada": 190.0}],
    [169997, "Cilantro · crudo", 23.0, 2.13, 3.67, 0.52, {}],
    [168538, "Choclo blanco · crudo", 86.0, 3.22, 19.02, 1.18, {}],
    [168539, "Choclo blanco · hervido", 97.0, 3.34, 21.71, 1.41, {}],
    [169998, "Choclo amarillo · crudo", 86.0, 3.27, 18.7, 1.35, {"Taza": 145.0}],
    [173758, "Frijol de ojo negro · seco", 336.0, 23.52, 60.03, 1.26, {"Taza": 167.0, "Cucharada": 10.5}],
    [173759, "Frijol de ojo negro · hervido", 116.0, 7.73, 20.76, 0.53, {"Taza": 171.0}],
    [171722, "Arándanos rojos · crudo", 46.0, 0.46, 11.97, 0.13, {"Taza picada": 110.0}],
    [168407, "Berro de jardín · crudo", 32.0, 2.6, 5.5, 0.7, {"Taza": 50.0}],
    [168408, "Berro de jardín · hervido", 23.0, 1.9, 3.8, 0.6, {"Taza": 135.0}],
    [169225, "Pepino pelado · crudo", 10.0, 0.59, 2.16, 0.16, {"Taza en rodajas": 119.0, "Unidad mediana": 201.0, "Rebanada": 7.0}],
    [173963, "Grosella negra · crudo", 63.0, 1.4, 15.38, 0.41, {"Taza": 112.0}],
    [173964, "Grosella roja o blanca · crudo", 56.0, 1.4, 13.8, 0.2, {"Taza": 112.0}],
    [171725, "Anona · crudo", 101.0, 1.7, 25.2, 0.6, {}],
    [169226, "Hojas de diente de león · crudo", 45.0, 2.7, 9.2, 0.7, {"Taza picada": 55.0}],
    [169227, "Hojas de diente de león · hervido", 33.0, 2.0, 6.4, 0.6, {"Taza picada": 105.0}],
    [169228, "Berenjena · crudo", 25.0, 0.98, 5.88, 0.18, {}],
    [169229, "Berenjena · hervido", 35.0, 0.83, 8.73, 0.23, {}],
    [168412, "Endivia · crudo", 17.0, 1.25, 3.35, 0.2, {}],
    [169398, "Paico · crudo", 32.0, 0.33, 7.44, 0.52, {"Cucharada": 0.8}],
    [168176, "Feijoa · crudo", 61.0, 0.71, 15.21, 0.42, {}],
    [169385, "Hinojo · crudo", 31.0, 1.24, 7.3, 0.2, {"Taza en rodajas": 87.0}],
    [173021, "Higos · crudo", 74.0, 0.75, 19.18, 0.3, {}],
    [169231, "Jengibre · crudo", 80.0, 1.82, 17.77, 0.75, {"Cucharadita": 2.0}],
    [173030, "Grosella espinosa · crudo", 44.0, 0.88, 10.18, 0.58, {"Taza": 150.0}],
    [168575, "Hojas de parra · crudo", 93.0, 5.6, 17.31, 2.12, {"Taza": 14.0}],
    [167774, "Zumo de toronja rosa · crudo", 39.0, 0.5, 9.2, 0.1, {"Taza": 247.0}],
    [173039, "Zumo de toronja blanca · crudo", 39.0, 0.5, 9.2, 0.1, {"Taza": 247.0}],
    [174682, "Uvas americanas · crudo", 67.0, 0.63, 17.15, 0.35, {"Taza": 92.0}],
    [173043, "Uvilla / Aguaymanto · crudo", 53.0, 1.9, 11.2, 0.7, {"Taza": 140.0}],
    [173045, "Guayaba fresa · crudo", 69.0, 0.58, 17.36, 0.6, {"Taza": 244.0}],
    [167714, "Palmitos · crudo", 115.0, 2.7, 25.61, 0.2, {}],
    [174687, "Yaca · crudo", 95.0, 1.72, 23.25, 0.64, {"Taza en rodajas": 165.0}],
    [169236, "Tupinambo · crudo", 73.0, 2.0, 17.44, 0.01, {}],
    [168421, "Col kale · crudo", 35.0, 2.92, 4.42, 1.49, {"Taza": 21.0}],
    [169238, "Col kale · hervido", 36.0, 2.94, 5.3, 1.21, {"Taza": 118.0}],
    [168211, "Kiwi amarillo · crudo", 63.0, 1.02, 15.79, 0.28, {}],
    [168424, "Colirrábano · crudo", 27.0, 1.7, 6.2, 0.1, {"Taza": 135.0, "Rebanada": 16.0}],
    [168425, "Colirrábano · hervido", 29.0, 1.8, 6.69, 0.11, {}],
    [168154, "Naranja china · crudo", 71.0, 1.88, 15.9, 0.86, {}],
    [168426, "Puerro · hervido", 31.0, 0.81, 7.62, 0.2, {}],
    [169246, "Puerro · crudo", 61.0, 1.5, 14.15, 0.3, {"Taza": 89.0, "Rebanada": 6.0}],
    [168573, "Hierba luisa · crudo", 99.0, 1.82, 25.31, 0.49, {"Taza": 67.0, "Cucharada": 4.8}],
    [167747, "Zumo de limón · crudo", 22.0, 0.35, 6.9, 0.24, {"Taza": 244.0}],
    [167749, "Cáscara de limón · crudo", 47.0, 1.5, 16.0, 0.3, {"Cucharada": 6.0, "Cucharadita": 2.0}],
    [174284, "Lentejas rojas · crudo", 358.0, 23.91, 63.1, 2.17, {"Taza": 192.0}],
    [168429, "Lechuga mantequilla · crudo", 13.0, 1.35, 2.23, 0.22, {}],
    [169249, "Lechuga verde · crudo", 15.0, 1.36, 2.87, 0.15, {}],
    [169248, "Lechuga iceberg · crudo", 14.0, 0.9, 2.97, 0.14, {}],
    [168431, "Lechuga roja · crudo", 13.0, 1.33, 2.26, 0.22, {}],
    [168396, "Pallares tiernos · crudo", 113.0, 6.84, 20.17, 0.86, {"Taza": 156.0}],
    [169135, "Pallares tiernos · hervido", 123.0, 6.81, 23.64, 0.32, {"Taza": 170.0}],
    [174252, "Pallares · seco", 338.0, 21.46, 63.38, 0.69, {"Taza": 178.0, "Cucharada": 11.1}],
    [174253, "Pallares · hervido", 115.0, 7.8, 20.88, 0.38, {"Taza": 188.0, "Cucharada": 11.7}],
    [168156, "Zumo de lima · crudo", 25.0, 0.42, 8.42, 0.07, {"Taza": 242.0}],
    [168155, "Lima · crudo", 30.0, 0.7, 10.54, 0.2, {}],
    [169086, "Lichi · crudo", 66.0, 0.83, 16.53, 0.44, {"Taza": 190.0}],
    [169089, "Longán · crudo", 60.0, 1.31, 15.14, 0.1, {}],
    [169908, "Níspero · crudo", 47.0, 0.43, 12.14, 0.2, {"Unidad grande": 20.0, "Unidad mediana": 16.0, "Unidad pequeña": 13.6}],
    [168430, "Raíz de loto · hervido", 66.0, 1.58, 16.02, 0.07, {}],
    [169250, "Raíz de loto · crudo", 74.0, 2.6, 17.23, 0.1, {}],
    [172423, "Chocho / Altramuz · seco", 371.0, 36.17, 40.37, 9.74, {"Taza": 180.0}],
    [172424, "Chocho / Altramuz · hervido", 119.0, 15.57, 9.88, 2.92, {"Taza": 166.0}],
    [169909, "Mamey · crudo", 51.0, 0.5, 12.5, 0.5, {}],
    [169911, "Melón verde · crudo", 36.0, 0.54, 9.09, 0.14, {}],
    [169093, "Melón casaba · crudo", 28.0, 1.11, 6.58, 0.1, {}],
    [169913, "Moras de árbol · crudo", 43.0, 1.44, 9.8, 0.39, {"Taza": 140.0}],
    [174256, "Frijoles mungo · seco", 347.0, 23.86, 62.62, 1.15, {"Taza": 207.0, "Cucharada": 13.0}],
    [174257, "Frijoles mungo · hervido", 105.0, 7.02, 19.15, 0.38, {"Taza": 202.0}],
    [168434, "Champiñón cremini · crudo", 22.0, 2.5, 4.3, 0.1, {}],
    [168422, "Rebozuelo · crudo", 32.0, 1.49, 6.86, 0.53, {"Taza": 54.0}],
    [169382, "Setas enoki · crudo", 37.0, 2.66, 7.81, 0.29, {"Unidad grande": 5.0, "Unidad mediana": 3.0}],
    [169403, "Setas maitake · crudo", 31.0, 1.94, 6.97, 0.19, {}],
    [168580, "Setas de ostra · crudo", 33.0, 3.31, 6.09, 0.41, {"Unidad grande": 148.0, "Unidad pequeña": 15.0}],
    [169255, "Portobello · crudo", 22.0, 2.11, 3.87, 0.35, {}],
    [169242, "Setas shiitake · crudo", 34.0, 2.24, 6.79, 0.49, {}],
    [169252, "Champiñón blanco · hervido", 28.0, 2.17, 5.29, 0.47, {"Cucharada": 9.8}],
    [169256, "Hojas de mostaza · crudo", 27.0, 2.86, 4.67, 0.42, {"Taza picada": 56.0}],
    [169257, "Hojas de mostaza · hervido", 26.0, 2.56, 4.51, 0.47, {"Taza picada": 140.0}],
    [169914, "Nectarina · crudo", 44.0, 1.06, 10.55, 0.32, {}],
    [168571, "Nopal · crudo", 16.0, 1.32, 3.33, 0.09, {"Taza en rodajas": 86.0}],
    [170162, "Marañón / Anacardo · crudo", 553.0, 18.22, 30.19, 43.85, {}],
    [170164, "Castaña china · crudo", 224.0, 4.2, 49.07, 1.11, {}],
    [170178, "Macadamia · crudo", 718.0, 7.91, 13.82, 75.77, {}],
    [170184, "Pistacho · crudo", 560.0, 20.16, 27.17, 45.32, {"Taza": 123.0}],
    [169260, "Okra · crudo", 33.0, 1.93, 7.45, 0.19, {"Taza": 100.0}],
    [169261, "Okra · hervido", 22.0, 1.87, 4.51, 0.21, {}],
    [170001, "Cebolla · hervido", 44.0, 1.36, 10.15, 0.19, {"Taza": 210.0, "Unidad grande": 128.0, "Unidad mediana": 94.0, "Unidad pequeña": 60.0}],
    [170005, "Cebolla larga · crudo", 32.0, 1.83, 7.34, 0.19, {"Taza picada": 100.0, "Unidad grande": 25.0}],
    [170008, "Cebolla dulce · crudo", 32.0, 0.8, 7.55, 0.08, {}],
    [169103, "Cáscara de naranja · crudo", 97.0, 1.5, 25.0, 0.2, {"Cucharada": 6.0, "Cucharadita": 2.0}],
    [170009, "Chirivía · hervido", 71.0, 1.32, 17.01, 0.3, {}],
    [170417, "Chirivía · crudo", 75.0, 1.2, 17.99, 0.3, {}],
    [169110, "Zumo de maracuyá · crudo", 60.0, 0.67, 14.45, 0.18, {"Taza": 247.0}],
    [172430, "Maní / Cacahuate · crudo", 567.0, 25.8, 16.13, 49.24, {"Taza": 146.0}],
    [168177, "Pera asiática · crudo", 42.0, 0.5, 10.65, 0.23, {}],
    [170419, "Arvejas verdes · crudo", 81.0, 5.42, 14.45, 0.4, {"Taza": 145.0}],
    [170497, "Ají verde · crudo", 40.0, 2.0, 9.46, 0.2, {}],
    [170106, "Ají rojo · crudo", 40.0, 1.87, 8.81, 0.44, {}],
    [168576, "Jalapeño · crudo", 29.0, 0.91, 6.5, 0.37, {"Taza en rodajas": 90.0}],
    [169395, "Chile serrano · crudo", 32.0, 1.74, 6.7, 0.44, {"Taza picada": 105.0}],
    [170427, "Pimiento verde · crudo", 20.0, 0.86, 4.64, 0.17, {"Taza picada": 149.0, "Taza en rodajas": 92.0, "Cucharada": 9.3, "Unidad pequeña": 74.0}],
    [170428, "Pimiento verde · hervido", 28.0, 0.92, 6.7, 0.2, {}],
    [170110, "Pimiento rojo · hervido", 28.0, 0.92, 6.7, 0.2, {"Cucharada": 11.6}],
    [169383, "Pimiento amarillo · crudo", 27.0, 1.0, 6.32, 0.21, {}],
    [169941, "Caqui · crudo", 70.0, 0.58, 18.59, 0.19, {}],
    [172436, "Gandul · seco", 343.0, 21.7, 62.78, 1.49, {"Taza": 205.0}],
    [172437, "Gandul · hervido", 121.0, 6.76, 23.25, 0.38, {"Taza": 168.0}],
    [168215, "Plátano verde · crudo", 152.0, 1.25, 36.66, 0.07, {}],
    [169130, "Plátano maduro · crudo", 122.0, 1.3, 31.89, 0.35, {"Taza en rodajas": 148.0}],
    [169949, "Ciruelas · crudo", 46.0, 0.7, 11.42, 0.28, {"Taza en rodajas": 165.0}],
    [169134, "Granada · crudo", 83.0, 1.67, 18.7, 1.17, {}],
    [170026, "Papa con piel · crudo", 77.0, 2.05, 17.49, 0.09, {}],
    [170029, "Papa roja con piel · crudo", 70.0, 1.89, 15.9, 0.14, {}],
    [167750, "Tuna de cactus · crudo", 41.0, 0.73, 9.57, 0.51, {"Taza": 149.0}],
    [167754, "Pomelo · crudo", 38.0, 0.76, 9.62, 0.04, {}],
    [168448, "Calabaza · crudo", 26.0, 1.0, 6.5, 0.1, {}],
    [169270, "Flor de calabaza · crudo", 15.0, 1.03, 3.28, 0.07, {"Taza": 33.0}],
    [169271, "Flor de calabaza · hervido", 15.0, 1.09, 3.3, 0.08, {"Taza": 134.0}],
    [168163, "Membrillo · crudo", 57.0, 0.4, 15.3, 0.1, {}],
    [168564, "Achicoria roja · crudo", 23.0, 1.43, 4.48, 0.25, {"Taza rallada": 40.0}],
    [168451, "Rábano daikon · crudo", 18.0, 0.6, 4.1, 0.1, {}],
    [168452, "Rábano daikon · hervido", 17.0, 0.67, 3.43, 0.24, {"Taza en rodajas": 147.0}],
    [167755, "Frambuesas · crudo", 52.0, 1.2, 11.94, 0.65, {"Taza": 123.0}],
    [167758, "Ruibarbo · crudo", 21.0, 0.9, 4.54, 0.2, {"Taza en cubos": 122.0}],
    [168454, "Colinabo · crudo", 37.0, 1.08, 8.62, 0.16, {"Unidad grande": 772.0, "Unidad mediana": 386.0, "Unidad pequeña": 192.0}],
    [168455, "Colinabo · hervido", 30.0, 0.93, 6.84, 0.18, {}],
    [167760, "Zapote · crudo", 124.0, 1.45, 32.1, 0.46, {}],
    [168457, "Alga kelp · crudo", 43.0, 1.68, 9.57, 0.56, {}],
    [168458, "Alga nori · crudo", 35.0, 5.81, 5.11, 0.28, {}],
    [170496, "Alga wakame · crudo", 45.0, 3.03, 9.14, 0.64, {}],
    [170499, "Chalota · crudo", 72.0, 2.5, 16.8, 0.1, {}],
    [167761, "Guanábana · crudo", 66.0, 1.0, 16.84, 0.3, {}],
    [174273, "Harina de soja · crudo", 434.0, 37.81, 31.92, 20.65, {"Cucharada": 5.2}],
    [169282, "Edamame · crudo", 147.0, 12.95, 11.05, 6.8, {"Taza": 256.0}],
    [169283, "Edamame · hervido", 141.0, 12.35, 11.05, 6.4, {"Taza": 180.0}],
    [174270, "Soja en grano · seco", 446.0, 36.49, 30.16, 19.94, {"Taza": 186.0}],
    [168463, "Espinaca · hervido", 23.0, 2.97, 3.75, 0.26, {"Taza": 180.0}],
    [169291, "Calabacín con piel · crudo", 17.0, 1.21, 3.11, 0.32, {"Taza picada": 124.0, "Taza en rodajas": 113.0, "Unidad grande": 323.0, "Unidad mediana": 196.0, "Rebanada": 9.9, "Unidad pequeña": 118.0}],
    [169292, "Calabacín con piel · hervido", 15.0, 1.14, 2.69, 0.36, {"Taza en rodajas": 180.0}],
    [169295, "Zapallo anco · crudo", 45.0, 1.0, 11.69, 0.1, {}],
    [169298, "Calabaza espagueti · crudo", 31.0, 0.64, 6.91, 0.57, {}],
    [167763, "Tamarindo · crudo", 239.0, 2.8, 62.5, 0.6, {}],
    [169925, "Zumo de mandarina · crudo", 43.0, 0.5, 10.1, 0.2, {"Taza": 247.0}],
    [169308, "Malanga · crudo", 112.0, 1.5, 26.46, 0.2, {"Taza en rodajas": 104.0}],
    [168566, "Tomatillo · crudo", 32.0, 0.96, 5.84, 1.02, {"Unidad mediana": 34.0}],
    [170456, "Tomate verde · crudo", 23.0, 1.2, 5.1, 0.2, {"Taza": 180.0, "Unidad grande": 182.0, "Unidad mediana": 123.0, "Unidad pequeña": 91.0}],
    [170502, "Tomate naranja · crudo", 16.0, 1.16, 3.18, 0.19, {"Taza picada": 158.0}],
    [170096, "Tomate amarillo · crudo", 15.0, 0.98, 2.98, 0.26, {"Taza picada": 139.0}],
    [170058, "Nabo · hervido", 22.0, 0.71, 5.06, 0.08, {}],
    [170465, "Nabo · crudo", 28.0, 0.9, 6.43, 0.1, {"Unidad grande": 183.0, "Unidad mediana": 122.0, "Rebanada": 15.0, "Unidad pequeña": 61.0}],
    [170068, "Berro · crudo", 11.0, 2.3, 1.29, 0.1, {"Taza picada": 34.0}],
    [170071, "Ñame · crudo", 118.0, 1.53, 27.88, 0.17, {}],
    [170073, "Jícama · crudo", 38.0, 0.72, 8.82, 0.09, {"Taza": 130.0, "Unidad grande": 1200.0, "Unidad mediana": 659.0, "Rebanada": 6.0, "Unidad pequeña": 365.0}],
    [170074, "Jícama · hervido", 38.0, 0.72, 8.82, 0.09, {}],
    [171077, "Pechuga de pollo cruda sin piel", 120.0, 22.5, 0.0, 2.62, {}]
  ].forEach(([fdc,name,kcal,prot,carbs,fat,measures])=>{
    DEFAULT_FOODS.push({id:"usda-"+fdc,fdc,name,portion:"100 g",kcal,prot,carbs,fat,measures});
  });
  // USDA END
  // Preparaciones de referencia. Sumar pesos ya cocinados, sin extrapolar a marcas.
  const regionalFoods=[
    ["Chochos con maní tostado",{"usda-172424":120,f90:15,f43:40,f44:20}],
    ["Choclo con queso",{f59:150,f17:40}],
    ["Yuca con queso",{f62:130,f17:35}],
    ["Tigrillo con huevo y queso",{f61:150,f1:50,f17:30,f95:5}],
    ["Maduro frito con queso",{"usda-168200":100,f17:25}],
    ["Arroz con camarón",{f6:140,f80:100,f52:30,f44:20,f95:5}],
    ["Ensalada de chochos",{"usda-172424":100,f43:50,f44:20,f8:40}],
    ["Habitas con queso",{f68:125,f17:30}],
    ["Arroz con huevo",{f6:150,f1:50}],
    ["Arroz con fréjol",{f6:130,f65:100,f44:15}],
    ["Verde con maní",{f61:150,f90:25}],
    ["Ensalada de quinua",{f63:130,f43:50,f45:50,f8:30}]
  ];
  for(const [i,[name,ingredients]] of regionalFoods.entries()){
    const totals={kcal:0,prot:0,carbs:0,fat:0};
    let grams=0;
    for(const [id,g] of Object.entries(ingredients)){
      const food=DEFAULT_FOODS.find(x=>x.id===id);
      const base=Number(food.portion.match(/([\d.]+)\s*g\b/)[1]);
      for(const k in totals)totals[k]+=g*food[k]/base;
      grams+=g;
    }
    for(const k in totals)totals[k]=Number(totals[k].toFixed(2));
    DEFAULT_FOODS.push({id:"ec-"+i,name,portion:"1 porción ("+grams+" g)",ingredients,...totals});
  }

  const DEFAULT_HABITS = [
    { id: "h1", title: "Dormir al menos 7 horas", points: 15, done: false },
    { id: "h2", title: "Caminar o moverse 15 minutos", points: 15, done: false },
    { id: "h3", title: "Comer al menos 2 porciones de fruta o verdura", points: 10, done: false },
    { id: "h4", title: "Pausa consciente / respiración 5 min", points: 10, done: false }
  ];

  const DEFAULT_ROUTINES = [
    {
      "id": "r-silla",
      "name": "Fuerza con silla",
      "category": "strength",
      "equipment": "chair",
      "focus": "Piernas y pantorrillas",
      "sourceUrl": "https://www.nhs.uk/live-well/exercise/strength-exercises/",
      "evidence": "El NHS incluye sentarse y levantarse, minisentadillas y elevaciones de talones en su guía de fuerza.",
      "modification": "Usa una silla firme sin ruedas y acorta el recorrido si lo necesitas.",
      "level": "Principiante",
      "restSec": 15,
      "kcalPerMin": 3,
      "pointsReward": 25,
      "exercises": [
        {
          "name": "Sentarse y levantarse",
          "seconds": 35,
          "cue": "Inclina ligeramente el tronco y apoya los pies."
        },
        {
          "name": "Elevar talones",
          "seconds": 30,
          "cue": "Sujétate al respaldo y baja despacio."
        },
        {
          "name": "Minisentadilla con apoyo",
          "seconds": 30,
          "cue": "Dobla un poco las rodillas sin levantar los talones."
        }
      ]
    },
    {
      "id": "r-balance",
      "name": "Equilibrio junto a la pared",
      "category": "balance",
      "equipment": "none",
      "focus": "Control y estabilidad",
      "sourceUrl": "https://doi.org/10.1002/14651858.CD012424.pub2",
      "evidence": "Una revisión Cochrane encontró menos caídas con programas de equilibrio y ejercicio funcional en adultos mayores que viven en la comunidad. Esta secuencia breve es un ejemplo de práctica.",
      "modification": "Mantén una mano en un apoyo estable. Puedes sostener ambos pies en el suelo.",
      "level": "Principiante",
      "restSec": 15,
      "kcalPerMin": 3,
      "pointsReward": 25,
      "exercises": [
        {
          "name": "Pasos laterales",
          "seconds": 35,
          "cue": "Da pasos cortos junto a una pared."
        },
        {
          "name": "Caminar talón a punta",
          "seconds": 30,
          "cue": "Mira al frente y toca la pared si necesitas apoyo."
        },
        {
          "name": "Alternar apoyo",
          "seconds": 30,
          "cue": "Levanta apenas un pie unos segundos y cambia de lado."
        }
      ]
    },
    {
      "id": "r-walk",
      "name": "Caminata por intervalos suaves",
      "category": "resistance",
      "equipment": "none",
      "focus": "Ritmo aeróbico",
      "sourceUrl": "https://www.who.int/publications/i/item/9789240015128",
      "evidence": "La OMS recomienda acumular actividad aeróbica durante la semana. Estos intervalos son una forma de empezar.",
      "modification": "Hazlo en terreno llano o marcha en el sitio.",
      "level": "Principiante",
      "restSec": 15,
      "kcalPerMin": 4,
      "pointsReward": 25,
      "exercises": [
        {
          "name": "Caminata cómoda",
          "seconds": 60,
          "cue": "Encuentra un paso natural."
        },
        {
          "name": "Paso vivo",
          "seconds": 90,
          "cue": "Mantén un ritmo que te permita conversar."
        },
        {
          "name": "Vuelta a la calma",
          "seconds": 60,
          "cue": "Acorta el paso y reduce el ritmo."
        }
      ]
    },
    {
      "id": "r-stretch",
      "name": "Soltar piernas después de caminar",
      "category": "flexibility",
      "equipment": "none",
      "focus": "Flexibilidad de piernas",
      "sourceUrl": "https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/flexibility-exercise-stretching",
      "evidence": "La American Heart Association aconseja estirar con los músculos calientes y sin rebotes.",
      "modification": "Busca tensión suave y reduce el recorrido si molesta.",
      "level": "Principiante",
      "restSec": 15,
      "kcalPerMin": 3,
      "pointsReward": 25,
      "exercises": [
        {
          "name": "Pantorrilla izquierda",
          "seconds": 25,
          "cue": "Apoya las manos en una pared y lleva el talón izquierdo atrás."
        },
        {
          "name": "Pantorrilla derecha",
          "seconds": 25,
          "cue": "Cambia de lado y conserva el talón apoyado."
        },
        {
          "name": "Muslo posterior izquierdo",
          "seconds": 25,
          "cue": "Adelanta el talón izquierdo e inclínate desde la cadera."
        },
        {
          "name": "Muslo posterior derecho",
          "seconds": 25,
          "cue": "Repite con el talón derecho y la espalda larga."
        }
      ]
    },
    {
      id: "r-cardio",
      category: "resistance",
      equipment: "none",
      focus: "Aeróbico · intervalos cortos",
      evidence: "Una opción breve para empezar a sumar movimiento; acumula actividad durante la semana y usa marcha en el sitio si quieres evitar saltos.",
      modification: "Bajo impacto: marcha rápida en el sitio en vez de jumping jacks y rodillas altas.",
      sourceUrl: "https://www.who.int/publications/i/item/9789240015128",
      name: "Cardio Exprés",
      level: "Principiante",
      restSec: 15,
      kcalPerMin: 8,
      pointsReward: 35,
      exercises: [
        { name: "Jumping Jacks (Saltos de tijera)", seconds: 35, cue: "Mantén un ritmo fluido y aterriza suave." },
        { name: "Rodillas arriba (Skipping)", seconds: 30, cue: "Sube las rodillas a la altura de la cadera." },
        { name: "Sentadillas con peso corporal", seconds: 35, cue: "Espalda recta, baja como si te sentaras." },
        { name: "Escaladores (Mountain Climbers)", seconds: 30, cue: "Abdomen firme, alterna rodillas al pecho." }
      ]
    },
    {
      id: "r-strength",
      category: "strength",
      equipment: "chair",
      focus: "Fuerza · cuerpo completo",
      evidence: "Ejemplo de fuerza para varios grupos musculares. La OMS recomienda fortalecer los grupos principales al menos 2 días por semana en adultos.",
      modification: "Empieza con flexiones en pared o rodillas y zancadas cortas; detente si aparece dolor.",
      sourceUrl: "https://www.who.int/publications/i/item/9789240015128",
      name: "Fuerza en Casa",
      level: "Intermedio",
      restSec: 20,
      kcalPerMin: 7,
      pointsReward: 50,
      exercises: [
        { name: "Flexiones (Push-ups o en rodillas)", seconds: 35, cue: "Codos a 45°, cuerpo alineado." },
        { name: "Zancadas alternas (Lunges)", seconds: 40, cue: "Paso firme hacia adelante, rodilla trasera hacia el suelo." },
        { name: "Plancha abdominal (Plank)", seconds: 40, cue: "Contrae abdomen y glúteos sin hundir la lumbar." },
        { name: "Puente de glúteo", seconds: 40, cue: "Eleva la cadera y aprieta arriba 1 segundo." },
        { name: "Fondos en silla o suelo", seconds: 35, cue: "Baja controlado trabajando tríceps." }
      ]
    },
    {
      id: "r-hiit",
      category: "resistance",
      equipment: "none",
      focus: "Aeróbico vigoroso · avanzado",
      evidence: "El esfuerzo intenso requiere una progresión acorde a tu condición. Esta secuencia breve no sustituye una meta semanal de actividad.",
      modification: "Escala los saltos a pasos y reduce el ritmo; elige otra rutina si estás empezando.",
      sourceUrl: "https://www.who.int/publications/i/item/9789240015128",
      name: "HIIT Quema-Energía",
      level: "Intenso",
      restSec: 15,
      kcalPerMin: 11,
      pointsReward: 65,
      exercises: [
        { name: "Burpees sin salto o completos", seconds: 30, cue: "Ritmo constante, respira al subir." },
        { name: "Sentadilla con salto", seconds: 30, cue: "Amortigua la caída flexionando rodillas." },
        { name: "Plancha tocando hombros", seconds: 35, cue: "Evita balancear la cadera." },
        { name: "Skaters laterales", seconds: 35, cue: "Salta de lado a lado con equilibrio." },
        { name: "Sprint en el sitio", seconds: 30, cue: "¡Máxima velocidad en este último bloque!" }
      ]
    },
    {
      id: "r-mobility",
      category: "flexibility",
      equipment: "none",
      focus: "Movilidad · suave",
      evidence: "Pausa suave para moverte con control. No se cuenta automáticamente como entrenamiento aeróbico ni como tratamiento médico.",
      modification: "Muévete dentro de un rango cómodo y evita rebotes o dolor.",
      sourceUrl: "https://www.who.int/publications/i/item/9789240015128",
      name: "Movilidad y Postura",
      level: "Suave",
      restSec: 10,
      kcalPerMin: 4,
      pointsReward: 25,
      exercises: [
        { name: "Movilidad de cuello y hombros", seconds: 40, cue: "Círculos lentos y profundos." },
        { name: "Estiramiento Gato-Vaca", seconds: 45, cue: "Inhala arqueando, exhala redondeando espalda." },
        { name: "Apertura de cadera (Zancada baja)", seconds: 45, cue: "Mantén la respiración profunda." },
        { name: "Postura del niño (Descanso activo)", seconds: 45, cue: "Relaja brazos y espalda baja." }
      ]
    },
    {
      id: "r-calisthenics",
      category: "calisthenics",
      equipment: "chair",
      focus: "Calistenia · fuerza progresiva",
      evidence: "Ejemplo de movimientos con peso corporal. Ajusta la variante y el rango a tu nivel; la evidencia de un programa de calistenia depende de la población y la progresión.",
      modification: "Empieza con flexiones en pared y sentadillas a una silla; termina cada serie si pierdes control.",
      sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/41408545/",
      name: "Base de Calistenia",
      level: "Principiante",
      restSec: 30,
      kcalPerMin: 5,
      pointsReward: 40,
      exercises: [
        { name: "Sentadilla a silla", seconds: 40, cue: "Toca la silla suavemente y vuelve a subir." },
        { name: "Flexión inclinada", seconds: 35, cue: "Manos en una pared o mesa firme, cuerpo alineado." },
        { name: "Puente de glúteo", seconds: 40, cue: "Sube sin arquear la espalda." },
        { name: "Bird-dog", seconds: 35, cue: "Extiende brazo y pierna contraria con control." }
      ]
    },
    {
      id: "r-flexibility",
      category: "flexibility",
      equipment: "mat",
      focus: "Flexibilidad · rango cómodo",
      evidence: "Los estiramientos estáticos pueden mejorar flexibilidad; mantén tensión cómoda, sin dolor ni rebotes. No se presentan como prevención universal de lesiones.",
      modification: "Reduce el rango o sal de la posición si sientes dolor, hormigueo o mareo.",
      sourceUrl: "https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/flexibility-exercise-stretching",
      name: "Flexibilidad Suave",
      level: "Suave",
      restSec: 10,
      kcalPerMin: 2,
      pointsReward: 25,
      exercises: [
        { name: "Estiramiento de pantorrilla", seconds: 25, cue: "Talón apoyado, tensión cómoda." },
        { name: "Isquiotibiales sentado", seconds: 25, cue: "Inclina desde la cadera sin forzar." },
        { name: "Flexor de cadera", seconds: 25, cue: "Mantén el tronco erguido y respira." },
        { name: "Apertura de pecho", seconds: 25, cue: "Hombros relajados, sin rebotes." }
      ]
    },
    {
      "id": "ppl-ul-push",
      "name": "PPL × UL · Empuje",
      "program": "PPL × UL · día 1/5",
      "schedule": "Lun Empuje · Mar Tracción · Mié Piernas · Jue descanso · Vie Torso · Sáb Tren inferior · Dom descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Pecho · hombros · tríceps",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Press de piso con mancuernas",
          "reps": "6–10",
          "cue": "Baja controlado; antebrazos verticales.",
          "sets": 4
        },
        {
          "name": "Flexiones inclinadas o en suelo",
          "reps": "8–15",
          "cue": "Cuerpo alineado.",
          "sets": 3
        },
        {
          "name": "Press de hombro sentado",
          "reps": "8–12",
          "cue": "No arquees la espalda.",
          "sets": 3
        },
        {
          "name": "Elevación lateral",
          "reps": "12–20",
          "cue": "Rango cómodo.",
          "sets": 3
        },
        {
          "name": "Extensión de tríceps sobre cabeza",
          "reps": "10–15",
          "cue": "Codos estables.",
          "sets": 3
        }
      ]
    },
    {
      "id": "ppl-ul-pull",
      "name": "PPL × UL · Tracción",
      "program": "PPL × UL · día 2/5",
      "schedule": "Lun Empuje · Mar Tracción · Mié Piernas · Jue descanso · Vie Torso · Sáb Tren inferior · Dom descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Espalda · deltoides posterior · bíceps",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Remo a una mano",
          "reps": "8–12 por lado",
          "cue": "Codo hacia la cadera.",
          "sets": 4
        },
        {
          "name": "Remo inclinado con mancuernas",
          "reps": "8–12",
          "cue": "Espalda larga.",
          "sets": 3
        },
        {
          "name": "Pájaros con mancuernas",
          "reps": "12–20",
          "cue": "Sin impulso.",
          "sets": 3
        },
        {
          "name": "Curl de bíceps",
          "reps": "8–15",
          "cue": "Controla el descenso.",
          "sets": 3
        },
        {
          "name": "Curl martillo",
          "reps": "10–15",
          "cue": "Muñecas neutras.",
          "sets": 2
        }
      ]
    },
    {
      "id": "ppl-ul-legs",
      "name": "PPL × UL · Piernas",
      "program": "PPL × UL · día 3/5",
      "schedule": "Lun Empuje · Mar Tracción · Mié Piernas · Jue descanso · Vie Torso · Sáb Tren inferior · Dom descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Cuádriceps · glúteos · femorales",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla goblet",
          "reps": "6–10",
          "cue": "Mancuerna al pecho; rango cómodo.",
          "sets": 4
        },
        {
          "name": "Peso muerto rumano",
          "reps": "8–12",
          "cue": "Cadera atrás; espalda neutra.",
          "sets": 4
        },
        {
          "name": "Sentadilla dividida",
          "reps": "8–12 por lado",
          "cue": "Usa apoyo si lo necesitas.",
          "sets": 3
        },
        {
          "name": "Elevación de pantorrillas",
          "reps": "10–20",
          "cue": "Pausa arriba y abajo.",
          "sets": 3
        }
      ]
    },
    {
      "id": "ppl-ul-upper",
      "name": "PPL × UL · Torso",
      "program": "PPL × UL · día 4/5",
      "schedule": "Lun Empuje · Mar Tracción · Mié Piernas · Jue descanso · Vie Torso · Sáb Tren inferior · Dom descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Segundo estímulo de torso",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Press de piso con mancuernas",
          "reps": "8–12",
          "cue": "Recorrido controlado.",
          "sets": 3
        },
        {
          "name": "Remo a una mano",
          "reps": "8–12 por lado",
          "cue": "No gires el tronco.",
          "sets": 3
        },
        {
          "name": "Press de hombro sentado",
          "reps": "8–12",
          "cue": "Controla el recorrido.",
          "sets": 3
        },
        {
          "name": "Flexiones inclinadas",
          "reps": "8–15",
          "cue": "Ajusta la inclinación.",
          "sets": 2
        },
        {
          "name": "Elevación lateral",
          "reps": "12–20",
          "cue": "Sin balanceo.",
          "sets": 2
        }
      ]
    },
    {
      "id": "ppl-ul-lower",
      "name": "PPL × UL · Tren inferior",
      "program": "PPL × UL · día 5/5",
      "schedule": "Lun Empuje · Mar Tracción · Mié Piernas · Jue descanso · Vie Torso · Sáb Tren inferior · Dom descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Segundo estímulo de piernas",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla goblet",
          "reps": "8–12",
          "cue": "Peso cerca del cuerpo.",
          "sets": 3
        },
        {
          "name": "Peso muerto rumano",
          "reps": "8–12",
          "cue": "Cadera atrás.",
          "sets": 3
        },
        {
          "name": "Puente de glúteo con mancuerna",
          "reps": "10–15",
          "cue": "Pausa arriba.",
          "sets": 3
        },
        {
          "name": "Sentadilla dividida",
          "reps": "8–12 por lado",
          "cue": "Usa apoyo si hace falta.",
          "sets": 2
        },
        {
          "name": "Elevación de pantorrillas",
          "reps": "12–20",
          "cue": "Sin rebote.",
          "sets": 3
        }
      ]
    },
    {
      "id": "ul2-upper-a",
      "name": "Upper/Lower F2 · Upper A",
      "program": "Upper/Lower F2 · torso 1/2",
      "schedule": "Lun Upper A · Mar Lower A · Mié descanso · Jue Upper B · Vie Lower B · fin de semana recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Torso · base",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Press de piso con mancuernas",
          "reps": "6–10",
          "cue": "Escápulas estables.",
          "sets": 4
        },
        {
          "name": "Remo a una mano",
          "reps": "8–12 por lado",
          "cue": "Codo a la cadera.",
          "sets": 4
        },
        {
          "name": "Press de hombro sentado",
          "reps": "8–12",
          "cue": "Controla recorrido.",
          "sets": 3
        },
        {
          "name": "Pájaros con mancuernas",
          "reps": "12–20",
          "cue": "Cuello relajado.",
          "sets": 3
        },
        {
          "name": "Curl de bíceps",
          "reps": "10–15",
          "cue": "Sin impulso.",
          "sets": 2
        }
      ]
    },
    {
      "id": "ul2-lower-a",
      "name": "Upper/Lower F2 · Lower A",
      "program": "Upper/Lower F2 · piernas 1/2",
      "schedule": "Lun Upper A · Mar Lower A · Mié descanso · Jue Upper B · Vie Lower B · fin de semana recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Piernas · sentadilla",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla goblet",
          "reps": "6–10",
          "cue": "Apoya todo el pie.",
          "sets": 4
        },
        {
          "name": "Peso muerto rumano",
          "reps": "8–12",
          "cue": "Mancuernas junto a las piernas.",
          "sets": 4
        },
        {
          "name": "Sentadilla dividida",
          "reps": "8–12 por lado",
          "cue": "Estable y cómodo.",
          "sets": 3
        },
        {
          "name": "Puente de glúteo",
          "reps": "10–15",
          "cue": "Pausa arriba.",
          "sets": 3
        },
        {
          "name": "Pantorrilla de pie",
          "reps": "12–20",
          "cue": "Apóyate en una pared.",
          "sets": 3
        }
      ]
    },
    {
      "id": "ul2-upper-b",
      "name": "Upper/Lower F2 · Upper B",
      "program": "Upper/Lower F2 · torso 2/2",
      "schedule": "Lun Upper A · Mar Lower A · Mié descanso · Jue Upper B · Vie Lower B · fin de semana recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Segundo estímulo de torso",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Flexión o press de piso",
          "reps": "8–12",
          "cue": "Variante controlable.",
          "sets": 3
        },
        {
          "name": "Remo inclinado con mancuernas",
          "reps": "8–12",
          "cue": "Espalda larga.",
          "sets": 4
        },
        {
          "name": "Press Arnold ligero",
          "reps": "8–12",
          "cue": "Sin forzar hombro.",
          "sets": 3
        },
        {
          "name": "Elevación lateral",
          "reps": "12–20",
          "cue": "Controla la bajada.",
          "sets": 2
        },
        {
          "name": "Curl martillo",
          "reps": "10–15",
          "cue": "Muñeca neutra.",
          "sets": 2
        },
        {
          "name": "Extensión de tríceps",
          "reps": "10–15",
          "cue": "Sin arquear.",
          "sets": 2
        }
      ]
    },
    {
      "id": "ul2-lower-b",
      "name": "Upper/Lower F2 · Lower B",
      "program": "Upper/Lower F2 · piernas 2/2",
      "schedule": "Lun Upper A · Mar Lower A · Mié descanso · Jue Upper B · Vie Lower B · fin de semana recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Piernas · unilateral y cadera",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla dividida",
          "reps": "8–12 por lado",
          "cue": "Apoyo estable.",
          "sets": 3
        },
        {
          "name": "Peso muerto rumano",
          "reps": "8–12",
          "cue": "Cadera guía.",
          "sets": 3
        },
        {
          "name": "Sentadilla goblet",
          "reps": "8–12",
          "cue": "Rango cómodo.",
          "sets": 3
        },
        {
          "name": "Puente de glúteo con mancuerna",
          "reps": "10–15",
          "cue": "Aprieta arriba.",
          "sets": 3
        },
        {
          "name": "Pantorrilla de pie",
          "reps": "12–20",
          "cue": "Pausa arriba.",
          "sets": 3
        }
      ]
    },
    {
      "id": "strength-a",
      "name": "Fuerza · Cuerpo completo A",
      "program": "Alterna A/B · 2–3 días/semana",
      "schedule": "Alterna A/B; deja un día de recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Movimientos principales",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 80,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla goblet",
          "reps": "5–8",
          "cue": "Carga desafiante con técnica.",
          "sets": 4
        },
        {
          "name": "Press de piso con mancuernas",
          "reps": "5–8",
          "cue": "Baja controlado.",
          "sets": 4
        },
        {
          "name": "Remo a una mano",
          "reps": "6–10 por lado",
          "cue": "Tronco estable.",
          "sets": 4
        },
        {
          "name": "Peso muerto rumano",
          "reps": "6–8",
          "cue": "Bisagra de cadera.",
          "sets": 3
        },
        {
          "name": "Caminata del granjero",
          "reps": "30–45 s",
          "cue": "Camina erguido.",
          "sets": 3
        }
      ]
    },
    {
      "id": "strength-b",
      "name": "Fuerza · Cuerpo completo B",
      "program": "Alterna A/B · 2–3 días/semana",
      "schedule": "Alterna A/B; deja un día de recuperación.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Fuerza unilateral y torso",
      "level": "Intermedio",
      "restSec": 120,
      "transitionRestSec": 120,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 80,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026 · 137 revisiones",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Meta-análisis de proximidad al fallo",
          "url": "https://pubmed.ncbi.nlm.nih.gov/38970765/"
        }
      ],
      "exercises": [
        {
          "name": "Sentadilla dividida con mancuernas",
          "reps": "5–8 por lado",
          "cue": "Empieza con poco peso.",
          "sets": 3
        },
        {
          "name": "Press de hombro sentado",
          "reps": "5–8",
          "cue": "No arquees la espalda.",
          "sets": 4
        },
        {
          "name": "Remo inclinado con mancuernas",
          "reps": "5–8",
          "cue": "Codos atrás.",
          "sets": 4
        },
        {
          "name": "Puente de glúteo con mancuerna",
          "reps": "6–10",
          "cue": "Costillas abajo.",
          "sets": 3
        },
        {
          "name": "Flexión de brazos",
          "reps": "6–12",
          "cue": "Inclinada si la necesitas.",
          "sets": 3
        }
      ]
    },
    {
      "id": "calisthenics-strength",
      "name": "Calistenia · Fuerza progresiva",
      "program": "Calistenia · series y repeticiones",
      "schedule": "2–3 días semanales; alterna con descanso.",
      "category": "strength",
      "equipment": "weights",
      "format": "sets",
      "focus": "Empuje · piernas · core",
      "level": "Intermedio",
      "restSec": 90,
      "transitionRestSec": 90,
      "workSec": 60,
      "kcalPerMin": 5,
      "pointsReward": 75,
      "evidence": "El resumen ACSM de 137 revisiones concluye que el entrenamiento progresivo mejora fuerza y tamaño muscular; el volumen semanal puede favorecer la hipertrofia. Plantilla general, no plan individual.",
      "modification": "Elige carga que permita 2–3 repeticiones más al terminar. Baja peso si pierdes técnica o aparece dolor.",
      "progression": "Al completar el tope del rango en todas las series con técnica estable, sube un poco la carga. Mantén 2–3 repeticiones en reserva.",
      "sources": [
        {
          "label": "ACSM 2026",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        },
        {
          "label": "Ensayo de flexiones progresivas",
          "url": "https://pubmed.ncbi.nlm.nih.gov/29466268/"
        }
      ],
      "exercises": [
        {
          "name": "Flexión, variante adecuada",
          "reps": "6–12",
          "cue": "Pared, inclinada, suelo o progresión.",
          "sets": 4
        },
        {
          "name": "Flexión pike",
          "reps": "6–10",
          "cue": "Reduce rango si molesta hombro.",
          "sets": 3
        },
        {
          "name": "Sentadilla dividida",
          "reps": "8–12 por lado",
          "cue": "Controla la bajada.",
          "sets": 3
        },
        {
          "name": "Remo con mochila estable",
          "reps": "8–15 por lado",
          "cue": "Revisa cierre y costuras.",
          "sets": 4
        },
        {
          "name": "Hollow hold",
          "reps": "20–40 s",
          "cue": "Detente antes de arquear.",
          "sets": 3
        }
      ],
      "equipmentLabel": "Peso corporal + mochila opcional"
    },
    {
      "id": "calisthenics-circuit",
      "name": "Calistenia · Circuito avanzado",
      "program": "Circuito · 4 rondas",
      "category": "calisthenics",
      "equipment": "weights",
      "format": "circuit",
      "focus": "Fuerza y acondicionamiento",
      "level": "Avanzado",
      "rounds": 4,
      "restSec": 25,
      "roundRestSec": 90,
      "pointsReward": 80,
      "kcalPerMin": 6,
      "evidence": "Ensayo pequeño de flexiones progresivas en hombres jóvenes; no evaluó este circuito completo. Plantilla de práctica, no garantía de resultados.",
      "modification": "Empieza con 2–3 rondas y variantes fáciles. No improvises anclajes; usa mochila cerrada para remar si es estable.",
      "progression": "Sube primero repeticiones de calidad; después elige una variante más difícil o añade carga ligera.",
      "sources": [
        {
          "label": "Ensayo de flexiones progresivas",
          "url": "https://pubmed.ncbi.nlm.nih.gov/29466268/"
        },
        {
          "label": "ACSM 2026",
          "url": "https://pubmed.ncbi.nlm.nih.gov/41843416/"
        }
      ],
      "exercises": [
        {
          "name": "Flexiones",
          "seconds": 40,
          "reps": "8–15",
          "cue": "Cuerpo alineado."
        },
        {
          "name": "Remo con mochila estable",
          "seconds": 40,
          "reps": "10–15 por lado",
          "cue": "Carga moderada y tronco firme."
        },
        {
          "name": "Sentadilla con tempo",
          "seconds": 40,
          "reps": "10–15",
          "cue": "Baja controlado."
        },
        {
          "name": "Flexiones pike",
          "seconds": 35,
          "reps": "6–12",
          "cue": "Hombros activos."
        },
        {
          "name": "Hollow hold",
          "seconds": 30,
          "reps": "20–30 s",
          "cue": "Detente antes de arquear."
        }
      ],
      "equipmentLabel": "Peso corporal + mochila opcional"
    }
  ];

  function createDefaultState() {
    return {
      version: 1,
      lastActiveDate: getTodayKey(),
      streakDays: 1,
      dailyHistory: [],
      theme: "dark",
      styleProfile: "neutral",
      soundEnabled: true,
      pointsBank: 20, // Puntos iniciales de bienvenida para probar transferencia
      water: {
        goalMl: 2000,
        currentMl: 0,
        history: [],
        reminderEnabled: true,
        intervalMinutes: 45,
        nextReminderAt: Date.now() + 45 * 60 * 1000,
        rewardedTodayCount: 0
      },
      habits: JSON.parse(JSON.stringify(DEFAULT_HABITS)),
      calories: {
        goalKcal: 2000,
        burnedToday: 0,
        foodLogs: [],
        pantryItems: [],
        pantryPlan: [],
        foodPointsTodayCount: 0,
        bodyProfile: null,
        bodyPlan: null
      },
      customFoods: [],
      routines: JSON.parse(JSON.stringify(DEFAULT_ROUTINES)),
      routineSessions: [],
      sharedWorkout: null,
      completedWorkoutSessionIds: [],
      workoutsCompletedToday: 0,
      workoutMinutesToday: 0,
      leaderboard: { optIn: false, alias: "" },
      companion: {
        name: "Lumi",
        palette: "emerald",
        species: "sprout",
        unlockedSpecies: ["sprout", "fox", "dragon"],
        petNames: { sprout: "Lumi" },
        accessory: "none",
        unlockedAccessories: ["none", "glasses", "cap", "bow"],
        affection: 0,
        minigamePointsToday: 0,
        dailyQuest: { date: "", type: "", completed: false },
        xp: 0,
        stats: {
          vitality: 1,
          strength: 1,
          discipline: 1
        },
        missions: { dailyDate: "", weeklyKey: "", claimed: {} },
        lastMessage: "Hola! Completa hábitos, bebe agua o entrena para darme puntos."
      }
    };
  }

  function loadState() {
    let state;
    try {
      const raw = localStorage.getItem(storageKey);
      if(storageKey===legacyKey+":guest" && guestBase===undefined)guestBase=raw;
      state = raw ? JSON.parse(raw) : createDefaultState();
    } catch (_) {
      state = createDefaultState();
    }

    const previousDate = state.lastActiveDate;
    const normalized = normalizeState(state);
    if (normalized.lastActiveDate !== previousDate) saveState(normalized);
    return normalized;
  }

  function normalizeState(state) {
    const def = createDefaultState();
    // Ensure required top-level objects exist
    state.water = Object.assign({}, def.water, state.water || {});
    state.calories = Object.assign({}, def.calories, state.calories || {});
    if (state.sharedWorkout === undefined) state.sharedWorkout = null;
    if (!Array.isArray(state.completedWorkoutSessionIds)) state.completedWorkoutSessionIds = [];
    state.leaderboard = Object.assign({}, def.leaderboard, state.leaderboard || {});
    state.companion = Object.assign({}, def.companion, state.companion || {});
    state.companion.stats = Object.assign({}, def.companion.stats, state.companion.stats || {});
    if (!Array.isArray(state.companion.unlockedSpecies)) state.companion.unlockedSpecies = def.companion.unlockedSpecies.slice();
    state.companion.unlockedSpecies = Array.from(new Set(state.companion.unlockedSpecies.filter((id) => ["sprout", "fox", "dragon", "axolotl", "bunny", "kitten", "panda", "wolf", "sakura"].includes(id))));
    if (["sprout", "fox", "dragon", "axolotl", "bunny", "kitten", "panda", "wolf", "sakura"].includes(state.companion.species) && !state.companion.unlockedSpecies.includes(state.companion.species)) state.companion.unlockedSpecies.push(state.companion.species);
    state.companion.petNames = state.companion.petNames && typeof state.companion.petNames === "object"
      ? Object.assign({}, def.companion.petNames, state.companion.petNames)
      : { ...def.companion.petNames, [state.companion.species || "sprout"]: state.companion.name || "Lumi" };
    const activeSpecies = state.companion.species || "sprout";
    const validSpecies = ["sprout", "fox", "dragon", "axolotl", "bunny", "kitten", "panda", "wolf", "sakura"];
    const legacyXp = Math.max(0, Number(state.companion.xp) || 0);
    const hasPerSpeciesXp = state.companion.perSpeciesXp && typeof state.companion.perSpeciesXp === "object";
    const perSpeciesXp = { [activeSpecies]: legacyXp, ...(hasPerSpeciesXp ? state.companion.perSpeciesXp : {}) };
    for (const species of validSpecies) {
      const value = Number(perSpeciesXp[species]);
      perSpeciesXp[species] = Number.isFinite(value) ? Math.max(0, value) : 0;
    }
    if(validSpecies.includes(activeSpecies)&&Number.isFinite(legacyXp)){
      perSpeciesXp[activeSpecies]=Math.max(perSpeciesXp[activeSpecies],legacyXp);
    }
    state.companion.perSpeciesXp = perSpeciesXp;
    state.companion.xp = perSpeciesXp[activeSpecies] || 0;
    if (!state.companion.missions || typeof state.companion.missions !== "object") state.companion.missions = { dailyDate: "", weeklyKey: "", claimed: {} };
    if (!state.companion.missions.claimed || typeof state.companion.missions.claimed !== "object") state.companion.missions.claimed = {};
    if (!Array.isArray(state.dailyHistory)) state.dailyHistory = [];
    if (!Array.isArray(state.habits)) state.habits = def.habits;
    if (!Array.isArray(state.customFoods)) state.customFoods = [];
    if (!Array.isArray(state.routineSessions)) state.routineSessions = [];
    if (!Array.isArray(state.routines) || state.routines.length === 0) state.routines = def.routines;
    const defaultRoutines = new Map(def.routines.map((routine) => [routine.id, routine]));
    const savedRoutines = state.routines.map((routine) => ({
      ...routine,
      category: routine.category || defaultRoutines.get(routine.id)?.category || "strength",
      equipment: routine.equipment || defaultRoutines.get(routine.id)?.equipment || "none"
    }));
    const savedRoutineIds = new Set(savedRoutines.map((routine) => routine.id));
    state.routines = savedRoutines.concat(def.routines.filter((routine) => !savedRoutineIds.has(routine.id)));


    handleDailyRollover(state);
    ensureMissionState(state);

    return state;
  }

  function handleDailyRollover(state) {
    const today = getTodayKey();
    if (state.lastActiveDate >= today) return;

    if (state.lastActiveDate) {
      const snapshot = {
        date: state.lastActiveDate,
        foodLogs: state.calories.foodLogs.slice(),
        waterEntries: state.water.history.slice(),
        completedHabits: state.habits.filter(h=>h.done).map(h=>h.id),
        waterMl: Number(state.water.currentMl) || 0,
        waterGoalMl: Number(state.water.goalMl) || 2000,
        habitsDone: state.habits.filter((habit) => habit.done).length,
        habitsTotal: state.habits.length,
        workouts: Number(state.workoutsCompletedToday) || 0,
        workoutMinutes: Number(state.workoutMinutesToday) || 0,
        caloriesKcal: state.calories.foodLogs.reduce((total, food) => total + (Number(food.kcal) || 0), 0)
      };
      state.dailyHistory = (state.dailyHistory || []).filter((day) => day.date !== snapshot.date);
      state.dailyHistory.push(snapshot);
      state.dailyHistory.sort((a, b) => a.date.localeCompare(b.date));

    }

    const yesterday = getYesterdayKey();
    const hadActivity =
      state.water.currentMl > 0 ||
      state.calories.foodLogs.length > 0 ||
      state.workoutsCompletedToday > 0 ||
      state.habits.some((h) => h.done);

    if (state.lastActiveDate === yesterday && hadActivity) {
      state.streakDays = (state.streakDays || 1) + 1;
    } else if (state.lastActiveDate !== today) {
      state.streakDays = 1;
    }

    const snapshotDate = state.lastActiveDate;
    state.lastActiveDate = today;
    state.water.currentMl = 0;
    state.water.history = [];
    state.water.rewardedTodayCount = 0;
    state.water.nextReminderAt = Date.now() + state.water.intervalMinutes * 60 * 1000;

    state.calories.burnedToday = 0;
    state.calories.previousMeals = yesterday === snapshotDate
      ? {date:yesterday, foods:state.calories.foodLogs.slice()} : null;
    state.calories.foodLogs = [];
    state.calories.foodPointsTodayCount = 0;

    state.workoutsCompletedToday = 0;
    state.workoutMinutesToday = 0;
    state.companion.minigamePointsToday = 0;
    state.habits.forEach((h) => {
      h.done = false;
    });
  }

  function saveState(state, options = {}) {
    try {
      if(guestChanged()){
        global.dispatchEvent(new CustomEvent("vitaquest:save-error",{detail:{state,stale:true}}));
        return false;
      }
      const raw=JSON.stringify(state);
      const previousRaw=!options.remote&&global.VitaPilot?.mode==="nexus"?localStorage.getItem(storageKey):null;
      localStorage.setItem(storageKey,raw);
      if(storageKey===legacyKey+":guest")guestBase=raw;
      if (!options.remote) global.dispatchEvent(new CustomEvent("vitaquest:state-saved", { detail: { state,previousRaw } }));
      return true;
    } catch (err) {
      console.error("No se pudo guardar el estado:", err);
      const key=storageKey;
      let retry=null;
      try {
        const previous=localStorage.getItem(key);
        if(!options.remote)retry=()=>key===storageKey && localStorage.getItem(key)===previous && saveState(state);
      } catch { /* Storage unavailable. Export only. */ }
      global.dispatchEvent(new CustomEvent("vitaquest:save-error",{detail:{state,retry}}));
      return false;
    }
  }

  function getAllFoods(state) {
    return [...state.customFoods, ...DEFAULT_FOODS];
  }

  function claimMission(state, missionId) {
    const day=getTodayKey();
    if(state.lastActiveDate>day || state.companion.missions?.dailyDate>day)return {ok:false,reason:"clock"};
    handleDailyRollover(state);
    ensureMissionState(state);
    const weekly = getWeeklyRank(state);
    const missions = buildDailyMissions(state);
    const mission = missions.find((m) => m.id === missionId);
    if (!mission) return { ok: false, reason: "not_found" };
    const claimKey = `${mission.kind}:${mission.id}`;
    if (state.companion.missions.claimed[claimKey]) return { ok: false, reason: "claimed" };
    const progress = getMissionProgress(state, mission, weekly.summary);
    if (progress < mission.target) return { ok: false, reason: "locked", progress };
    state.companion.missions.claimed[claimKey] = getTodayKey();
    state.companion.badges ||= {};
    if (["pause","week_balance"].includes(missionId)) state.companion.badges[missionId] ||= getTodayKey();
    state.companion.xp = (Number(state.companion.xp) || 0) + (Number(mission.rewardXp) || 0);
    const pet=state.companion;
    pet.perSpeciesXp ||= {};
    pet.perSpeciesXp[pet.species||"sprout"]=pet.xp;
    pet.missionDays ||= {};
    pet.missionDays[day]=true;
    state.pointsBank = (Number(state.pointsBank) || 0) + (Number(mission.rewardPoints) || 0);
    if (mission.stat && state.companion.stats && state.companion.stats[mission.stat] !== undefined) {
      state.companion.stats[mission.stat] += 1;
    }
    return { ok: true, rewardXp: mission.rewardXp || 0, rewardPoints: mission.rewardPoints || 0, stat: mission.stat || null };
  }

  global.VitaStore = {
    selectAccount,
    accountSnapshot(id){
      if(!id || storageKey!==legacyKey+":user:"+encodeURIComponent(id)) throw Error("Cambio de cuenta");
      return localStorage.getItem(storageKey);
    },
    localScope:()=>storageKey,
    guestChanged,
    guestSnapshot:()=>storageKey===legacyKey+":guest" ? localStorage.getItem(storageKey) : undefined,
    hasSnapshot: () => localStorage.getItem(storageKey) !== null,
    DEFAULT_FOODS,
    DEFAULT_ROUTINES,
    createDefaultState,
    loadState,
    normalizeState,
    saveState,
    handleDailyRollover,
    getAllFoods,
    getTodayKey,
    getYesterdayKey,
    getIsoWeekKey,
    getWeeklySummary,
    getWeeklyRank,
    buildDailyMissions,
    getMissionProgress,
    ensureMissionState,
    claimMission
  };
})(window);



