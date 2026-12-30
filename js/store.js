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
    { id: "f26", name: "Mantequilla de maní", portion: "1 cucharada (16g)", kcal: 94, prot: 4, carbs: 3.2, fat: 8 }
  ];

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



