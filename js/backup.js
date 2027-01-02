(function (global) {
  "use strict";
  // Only expose messages authored here. Parser errors can contain private file content.
  class BackupError extends Error {}
  function explain(error) {
    if (error instanceof BackupError) return error.message;
    if (error instanceof SyntaxError) return "El JSON está incompleto o el archivo tiene otro formato.";
    return "No se pudo preparar el perfil. Conserva el original.";
  }
  const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
  const ARRAY_PATHS = [
    "habits", "water.history", "dailyHistory", "routines", "routineSessions", "completedWorkoutSessionIds",
    "customFoods", "calories.foodLogs", "calories.pantryItems", "calories.pantryPlan"
  ];
  const ID_PATHS = ["routines", "routineSessions", "customFoods", "calories.foodLogs", "calories.pantryItems"];

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }
  function getPath(value, path) {
    return path.split(".").reduce((node, key) => node?.[key], value);
  }
  function validDay(day) {
    return typeof day==="string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
  }
  function range(value,max,integer=false) {
    if(value!=null && (!Number.isFinite(value)||value<0||value>max||(integer&&!Number.isInteger(value))))
      throw new BackupError("Valor fuera de rango");
  }
  function validateState(state) {
    if (!isRecord(state) || !isRecord(state.companion) || !isRecord(state.water)) {
      throw new BackupError("El respaldo no contiene el estado requerido.");
    }
    for(const key of ["wellnessDays","keepsakes","atlasPrefs","favouriteFoods"])
      if(state[key]!=null&&!isRecord(state[key]))throw new BackupError("Registro de actividad inválido");
    for(const [date,row] of Object.entries(state.wellnessDays||{})){
      if(!validDay(date)||!isRecord(row)||!["","good","quiet","low","rest"].includes(row.mood||""))throw new BackupError("Bienestar inválido");
      for(const [key,max] of Object.entries({weight:600,waist:350,steps:200000,sleep:24,energy:5}))range(row[key],max,key==="steps"||key==="energy");
    }
    for(const [date,item] of Object.entries(state.keepsakes||{})){
      if(!validDay(date)||typeof item!=="string"||item.length>64)throw new BackupError("Cofre inválido");
    }
    for(const [key,value] of Object.entries(state.atlasPrefs||{})){
      if(key.startsWith("spot_")? !Array.isArray(value)||value.length!==2||!value.every(n=>Number.isFinite(n)&&n>=0&&n<=100) :
          typeof value!=="string"||value.length>200)throw new BackupError("Preferencia inválida");
    }
    for(const food of Object.values(state.favouriteFoods||{})){
      if(!isRecord(food)||typeof food.name!=="string"||typeof food.portion!=="string"||
         !["kcal","prot","carbs","fat"].every(k=>Number.isFinite(food[k])&&food[k]>=0))throw new BackupError("Favorito inválido");
    }
    for(const key of ["outings","receipts"]){
      const rows=state[key]??[];
      if(!Array.isArray(rows)||rows.some(x=>!isRecord(x)||!validDay(x.day)||typeof x.id!=="string")||
        new Set(rows.map(x=>x.id)).size!==rows.length)throw new BackupError("Registro inválido");
      for(const row of rows){
        if(key==="outings"){
          if(!["walk","run"].includes(row.kind)||!(row.km>0)||!(row.seconds>0))throw new BackupError("Distancia inválida");
          range(row.km,500);range(row.seconds,Number.MAX_SAFE_INTEGER,true);
        }else{
          if(!(row.cents>0))throw new BackupError("Importe inválido");
          range(row.cents,100000000,true);
        }
      }
    }
    if(state.coachGoal!=null && !["strength","size","endurance"].includes(state.coachGoal)) throw new BackupError("Objetivo de entrenamiento inválido");
    if (state.visualTheme != null && !["shadow","pink","royal","zen","cyber","pure","cherry","sakura","stellar","forest","gold","ocean","cottage","tokyo"].includes(state.visualTheme))
      throw new BackupError("Tema desconocido");
    if (state.reduceMotion != null && typeof state.reduceMotion !== "boolean") throw new BackupError("Movimiento inválido");
    if (state.personalProfile != null) {
      if (!isRecord(state.personalProfile)) throw new BackupError("Perfil inválido");
      for (const key of ["name","goal","avatar"]) {
        const value=state.personalProfile[key];
        if(value!=null && (typeof value!=="string" || value.length>160)) throw new BackupError("Perfil inválido");
      }
    }
    if (state.calories !== undefined && !isRecord(state.calories)) throw new BackupError("Nutrición inválida.");
    for (const path of ARRAY_PATHS) {
      const value = getPath(state, path);
      if (value !== undefined && !Array.isArray(value)) throw new BackupError("Lista inválida: " + path);
    }
    if (state.version !== undefined && state.version !== 1) throw new BackupError("Versión de datos desconocida");
    for (const path of ARRAY_PATHS) {
      const rows = getPath(state,path) || [];
      if (path === "completedWorkoutSessionIds") {
        if (new Set(rows).size !== rows.length || rows.some(x => typeof x !== "string")) throw new BackupError("Sesiones inválidas");
      } else if (!rows.every(isRecord)) throw new BackupError("Registro inválido");
    }
    for (const row of [...(state.customFoods || []), ...(state.calories?.foodLogs || [])]) {
      for (const key of ["kcal","prot","carbs","fat"]) {
        if (row[key] != null && (!Number.isFinite(row[key]) || row[key]<0)) throw new BackupError("Nutrientes inválidos");
      }
    }
    if(state.lastActiveDate!==undefined && !validDay(state.lastActiveDate)) throw new BackupError("Día de actividad inválido");
    const dates=new Set();
    for(const row of state.dailyHistory||[]) {
      if(!validDay(row.date)||dates.has(row.date)) throw new BackupError("Historial diario inválido");
      dates.add(row.date);
      for(const field of ["waterMl","waterGoalMl","habitsDone","habitsTotal","workouts","workoutMinutes","caloriesKcal"])range(row[field],Number.MAX_SAFE_INTEGER);
      if(row.foodLogs!=null&&(!Array.isArray(row.foodLogs)||!row.foodLogs.every(isRecord)))throw new BackupError("Diario histórico inválido");
      for(const food of row.foodLogs||[])for(const field of ["kcal","prot","carbs","fat"])range(food[field],Number.MAX_SAFE_INTEGER);
    }
    for (const entry of state.water.history||[]) range(entry.ml,2500);
    for (const n of [state.water.currentMl,state.companion.xp,state.pointsBank]) range(n,Number.MAX_SAFE_INTEGER);
    range(state.calories?.stockMin,100000,true);
    const {recipes=[],menu=[]}=state.calories||{};
    if(!Array.isArray(recipes)||!Array.isArray(menu))throw new BackupError("Menú inválido");
    const ids=new Set(),slots=new Set(),plans=new Set();
    for(const r of recipes){
      if(!r||typeof r.id!=="string"||!r.id||ids.has(r.id)||typeof r.name!=="string"||!r.name.trim()||r.name.length>64||
        !Number.isInteger(r.serves)||r.serves<1||r.serves>30||!Array.isArray(r.items)||!r.items.length||r.items.length>30)
        throw new BackupError("Receta inválida");
      ids.add(r.id);
      for(const x of r.items)if(!x||typeof x.name!=="string"||!x.name.trim()||x.name.length>160||!Number.isInteger(x.grams)||x.grams<1||x.grams>10000||
        ![x.kcal100,x.prot100,x.carbs100,x.fat100].every((v,i)=>Number.isFinite(v)&&v>=0&&v<=(i?100:1000)))
          throw new BackupError("Ingrediente inválido");
    }
    for(const row of menu){
      if(!row||typeof row.id!=="string"||!row.id||plans.has(row.id)||!ids.has(row.recipeId)||!validDay(row.date)||slots.has(row.date+row.recipeId)||
         !Number.isInteger(row.qty)||row.qty<1||row.qty>30)throw new BackupError("Plan de recetas inválido");
      plans.add(row.id);slots.add(row.date+row.recipeId);
    }
    const goals=state.calories?.macroGoals;
    if (goals!=null && (!isRecord(goals) || Object.values(goals).some(x=>!Number.isFinite(x)||x<=0||x>1500))) throw new BackupError("Objetivos inválidos");
    const datesClaimed=state.companion.missionDays;
    if(datesClaimed!=null&&(!isRecord(datesClaimed)||Object.entries(datesClaimed).some(([key,value])=>!validDay(key)||value!==true)))throw new BackupError("Colección inválida");
    if(state.companion.gift!=null&&!["","orbit","wings","nova"].includes(state.companion.gift))throw new BackupError("Cosmético inválido");
    if(state.haptic!=null&&typeof state.haptic!=="boolean")throw new BackupError("Vibración inválida");
    if (state.companion.badges!=null && !isRecord(state.companion.badges)) throw new BackupError("Insignias inválidas");
    range(goals?.fat,665);
    for(const {stockUsed,plateParts} of state.calories?.foodLogs||[]){
      if(plateParts!==undefined){
        const used=new Map();
        if(!Array.isArray(plateParts)||!plateParts.length)throw new BackupError("Plato sin ingredientes");
        for(const part of plateParts){
          if(!isRecord(part)||!isRecord(part.food)||typeof part.food.name!=="string"||
             !["kcal","prot","carbs","fat"].every(k=>Number.isFinite(part.food[k])&&part.food[k]>=0)||
             !Number.isFinite(part.qty)||part.qty<=0||part.qty>20||
             (part.grams!==undefined?(!Number.isFinite(part.grams)||part.grams<1||part.grams>5000||part.pantryId!==undefined):
              !Number.isInteger(part.qty*4)))throw new BackupError("Ingrediente del plato inválido");
          if(part.pantryId!==undefined){
            if(typeof part.pantryId!=="string"||!part.pantryId)throw new BackupError("Lote del plato inválido");
            used.set(part.pantryId,(used.get(part.pantryId)||0)+100*part.qty);
          }
        }
        if(used.size!==(stockUsed?.length??0)||stockUsed&&(!Array.isArray(stockUsed)||stockUsed.some(x=>used.get(x?.lot)!==x?.grams)))
          throw new BackupError("El consumo no coincide con el plato");
      }
      if(stockUsed===undefined)continue;
      if(!Array.isArray(stockUsed) || !stockUsed.length ||
        stockUsed.some(x=>!isRecord(x)||typeof x.lot!=="string"||!x.lot.trim()||!Number.isFinite(x.grams)||x.grams<=0) ||
        new Set(stockUsed.map(x=>x.lot)).size!==stockUsed.length) throw new BackupError("Consumo de despensa inválido");
    }
    for (const item of state.calories?.pantryItems||[]) {
      if(item.restocks!==undefined && (!Array.isArray(item.restocks) || item.restocks.length>128 ||
        item.restocks.some(x=>!isRecord(x)||typeof x.id!=="string"||!x.id.trim()||
          !Number.isFinite(x.grams)||x.grams<=0||x.grams>100000) ||
        new Set(item.restocks.map(x=>x.id)).size!==item.restocks.length))
        throw new BackupError("Reposiciones de despensa inválidas");
      if(item.expiry && !validDay(item.expiry)) throw new BackupError("Caducidad inválida");
      for(const key of ["qtyG","kcal100","prot100","carbs100","fat100"])
        if(item[key]!=null && (!Number.isFinite(item[key])||item[key]<0)) throw new BackupError("Lote inválido");
    }
    for (const day of state.calories?.pantryPlan || []) if (!Array.isArray(day.items)) throw new BackupError("Plan inválido");
    for (const session of state.routineSessions || []) {
      if (session.exerciseLogs != null && (!Array.isArray(session.exerciseLogs) ||
        session.exerciseLogs.some(log=>!Array.isArray(log?.sets) || !log.sets.every(isRecord)))) throw new BackupError("Series inválidas");
      for(const log of session.exerciseLogs||[]) for(const set of log.sets) {
        range(set.reps,9999,true);
        range(set.rir,10,true);
        range(set.loadKg,1000);
      }
    }
    for (const path of ID_PATHS) {
      const rows = getPath(state, path) || [];
      const ids = rows.map((row) => row?.id).filter((id) => id !== undefined && id !== null);
      if (new Set(ids).size !== ids.length) throw new BackupError("Hay identificadores duplicados en " + path);
    }
    for (const r of state.routines || []) {
      if (r.exercises !== undefined && (!Array.isArray(r.exercises) || !r.exercises.every(isRecord))) throw new BackupError("Ejercicios inválidos");
      for (const n of [r.rounds,...(r.exercises || []).map(e=>e.sets)]) {
        if (n != null && (!Number.isInteger(n) || n<1 || n>100)) throw new BackupError("Cantidad de series inválida");
      }
    }
    return JSON.parse(JSON.stringify(state));
  }
  function serialize(state, exportedAt = new Date().toISOString()) {
    const data = validateState(state);
    return JSON.stringify({ format: "vitaquest-backup", schemaVersion: 1, exportedAt, data }, null, 2);
  }
  function parse(text) {
    if (typeof text !== "string" || new Blob([text]).size > MAX_BACKUP_BYTES) throw new BackupError("El respaldo supera el tamaño permitido.");
    if (text.startsWith("PK\x03\x04")) throw new BackupError("Archivo ZIP. Selecciona el respaldo de progreso .json. Rescate-Lumi.zip contiene la firma.");
    const parsed = JSON.parse(text.replace(/^\uFEFF/, ""), (key,value)=>{
      if (["__proto__","constructor","prototype"].includes(key)) throw new BackupError("Clave no permitida");
      return value;
    });
    if (!isRecord(parsed)) throw new BackupError("Formato de respaldo inválido.");
    if (parsed.format === "vitaquest-backup") {
      if (parsed.schemaVersion !== 1) throw new BackupError("Versión de respaldo no compatible.");
      if (!Number.isFinite(Date.parse(parsed.exportedAt))) throw new BackupError("Fecha de exportación inválida.");
      return validateState(parsed.data);
    }
    if (parsed.schemaVersion !== undefined || parsed.format !== undefined) throw new BackupError("Formato de respaldo no compatible.");
    return validateState(parsed); // Importación de backups Beta 1.0 sin envoltura.
  }
  function prepare(text) {
    const data = parse(text);
    if (!data.calories || !Array.isArray(data.habits) || !data.lastActiveDate ||
        data.routines?.some(r=>!r.exercises?.length || typeof r.name !== "string")) throw new BackupError("Copia incompleta");
    if (data.calories.pantryItems?.some(x=>typeof x.name!=="string" || !Number.isFinite(x.qtyG))) throw new BackupError("Despensa incompleta");
    return global.VitaStore.normalizeState({...global.VitaStore.createDefaultState(), ...data});
  }
  async function inspect(file) {
    if (!file) throw new BackupError("Elige una copia JSON.");
    if (file.size > MAX_BACKUP_BYTES) throw new BackupError("El máximo es 50 MiB.");
    // Android providers can report zero before the stream is read.
    let raw, firstEmpty=false;
    try {
      raw=await file.text();
      firstEmpty=raw==="";
    } catch { /* Try the second reader before diagnosing an access failure. */ }
    if (!raw && typeof FileReader==="function") {
      try {
        raw=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=reader.onabort=reject;
          reader.readAsText(file,"UTF-8");
        });
      } catch { raw=undefined; }
    }
    if (firstEmpty && raw==="" && file.size===0)
      throw new BackupError("Android entregó 0 bytes. Puede estar vacío o no estar disponible. Comprueba el tamaño en Archivos → Detalles y elige una copia local.");
    if (!raw) throw new BackupError("No se pudo leer el contenido. Copia el JSON a Descargas y vuelve a elegirlo.");
    const data=prepare(raw);
    const encoded=JSON.stringify(data);
    const bytes=encoded.length*(/[^\x00-\xff]/.test(encoded)?2:1);
    const summary=data.routineSessions.length+" sesiones, "+data.routines.length+" rutinas, "+
      data.dailyHistory.length+" días, "+(data.calories.pantryItems||[]).length+" lotes y "+
      data.companion.xp+" XP. Perfil estimado "+(bytes/1048576).toFixed(2)+" MiB.";
    return {data,summary};
  }
  global.VitaBackup = { inspect, explain, prepare, serialize, parse, MAX_BACKUP_BYTES };
})(window);
