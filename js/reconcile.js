(function(global) {
  "use strict";
  const record = x => x && typeof x === "object" && !Array.isArray(x);
  const equal = (a,b) => a === b || (record(a) && record(b)
    ? Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k=>Object.hasOwn(b,k) && equal(a[k],b[k]))
    : Array.isArray(a) && Array.isArray(b) && a.length===b.length && a.every((x,i)=>equal(x,b[i])));

  // For append-only changes use the union of event IDs, never sum snapshots.
  // Mixed spends, undos, day changes or missing evidence keep normal conflicts.
  function counters(base,local,remote) {
    const values=new Map();
    if (!base?.lastActiveDate || ![local,remote].every(s=>s?.lastActiveDate===base.lastActiveDate)) return values;
    const states=[base,local,remote];
    const rewards=[0,0,0];
    function append(rows,key,fields,limit,award) {
      if (!rows.every(Array.isArray)) return;
      const previous=rows[0];
      const ids=new Set(previous.map(key));
      const changes=rows.map(list=>list.filter(x=>!ids.has(key(x))));
      if(!changes[1].length && !changes[2].length) return;
      if(rows.some(list=>{
        const byId=new Map(list.map(x=>[key(x),x]));
        return !previous.every(x=>equal(x,byId.get(key(x))));
      })) return;
      const union=new Map();
      for(const x of changes.flat()){
        const id=key(x);
        if(!id || (union.has(id)&&!equal(union.get(id),x))) return;
        union.set(id,x);
      }
      const all=[...union.values()];
      const pending=[];
      for(const [path,read,increment] of fields) {
        const start=read(base);
        if(!Number.isFinite(start)) return;
        const next=added=>start+increment(added);
        if(!states.every((s,i)=>read(s)===next(changes[i]))) return;
        pending.push([path,next(all)]);
      }
      for(const [path,value] of pending) values.set(path,value);
      const delta=added=>award(added.slice(0,limit));
      rewards[0]+=delta(all);
      rewards[1]+=delta(changes[1]);
      rewards[2]+=delta(changes[2]);
    }
    const sum=k=>list=>list.reduce((n,x)=>n+x[k],0);
    const waterLimit=Math.max(0,8-base.water?.rewardedTodayCount);
    append(states.map(x=>x.water?.history),x=>x.id,[
      ['state.water.currentMl',x=>x.water.currentMl,sum('ml')],
      ['state.water.rewardedTodayCount',x=>x.water.rewardedTodayCount,x=>Math.min(x.length,waterLimit)]
    ],waterLimit,x=>x.length*5);
    if(values.has("state.water.currentMl") && states.every(s=>Number.isFinite(s.water.nextReminderAt)))
      values.set("state.water.nextReminderAt",Math.max(local.water.nextReminderAt,remote.water.nextReminderAt));
    const foodLimit=Math.max(0,6-base.calories?.foodPointsTodayCount);
    append(states.map(x=>x.calories?.foodLogs),x=>x.id,[
      ['state.calories.foodPointsTodayCount',x=>x.calories.foodPointsTodayCount,x=>Math.min(x.length,foodLimit)]
    ],foodLimit,x=>x.length*5);
    append(states.map(x=>x.routineSessions),x=>x.workoutSessionId||x.id,[
      ['state.workoutsCompletedToday',x=>x.workoutsCompletedToday,x=>x.length],
      ['state.workoutMinutesToday',x=>x.workoutMinutesToday,sum('minutes')],
      ['state.calories.burnedToday',x=>x.calories?.burnedToday,sum('burnedKcal')]
    ],Infinity,sum('points'));
    const species=base.companion?.species;
    if(species && states.every(s=>s.companion?.species===species)) {
      for(const [path,read] of [
        ['state.pointsBank',s=>s.pointsBank],
        ['state.companion.xp',s=>s.companion.xp],
        ['state.companion.perSpeciesXp.'+species,s=>s.companion.perSpeciesXp?.[species]]
      ]) {
        if(Number.isFinite(read(base)) && Number.isFinite(rewards[0]) &&
           [1,2].every(i=>read(states[i])-read(base)===rewards[i])) values.set(path,read(base)+rewards[0]);
      }
    }
    return values;
  }

  // Equal balances can represent two different meals. Only combine quantities
  // when each change is explained by a unique log relative to the common base.
  function reconcileStock(base,local,remote) {
    const states=[base,local,remote];
    const lots=states.map(s=>s?.calories?.pantryItems);
    if(!lots.every(Array.isArray))return;
    const [original,left,right]=lots.map(rows=>new Map(rows.map(x=>[x.id,x])));
    const moved=(a,b)=>b && (b.qtyG!==a.qtyG || !equal(a.restocks,b.restocks));
    const logs=states.map(s=>s.calories.foodLogs);
    const touched=[null,new Set(),new Set()];
    const previous=new Map((logs[0]||[]).map(x=>[x.id,x]));
    const seen=new Map(), totals=[new Map(),new Map(),new Map()];
    let valid=logs.every(Array.isArray)&&previous.size===logs[0].length;
    if(valid)for(const i of [1,2]){
      const rows=new Map(logs[i].map(x=>[x.id,x]));
      if(rows.size!==logs[i].length||logs[0].some(x=>!rows.has(x.id)))valid=false;
      for(const [id,row] of rows){
        const old=previous.get(id);
        if(equal(old,row))continue;
        if(!id||(seen.has(id)&&!equal(seen.get(id),row)))valid=false;
        // Legacy edits have no ingredient breakdown to justify a refund.
        if(old&&(!Array.isArray(old.plateParts)||!Array.isArray(row.plateParts)))valid=false;
        for(const [entry,sign] of [[old,-1],[row,1]]){
          if(entry?.stockUsed===undefined)continue;
          if(!Array.isArray(entry.stockUsed)){valid=false;continue}
          const used=new Set();
          for(const use of entry.stockUsed){
            if(!use?.lot||used.has(use.lot)||!Number.isFinite(use.grams)||use.grams<=0){valid=false;continue}
            used.add(use.lot);
            touched[i].add(use.lot);
            for(const n of seen.has(id)?[i]:[i,0]){
              const map=totals[n];
              map.set(use.lot,(map.get(use.lot)||0)+sign*use.grams);
            }
          }
        }
        seen.set(id,row);
      }
    }
    // A refund and a debit can cancel on one device even though both logs changed.
    const shared=[...original.values()].filter(x=>
      (moved(x,left.get(x.id))||touched[1].has(x.id))&&
      (moved(x,right.get(x.id))||touched[2].has(x.id)));
    if(!shared.length)return;
    if(!valid||!base.lastActiveDate||!states.every(s=>s.lastActiveDate===base.lastActiveDate))return false;
    const balances=new Map();
    for(const {id,qtyG,restocks=[]} of shared){
      // Relative to the last agreed snapshot, require evidence for every gram.
      const prior=new Map(restocks.map(x=>[x.id,x]));
      const credits=new Map();
      let added=0;
      for(const [i,map] of [[1,left],[2,right]]){
        const item=map.get(id);
        if(!Number.isFinite(item?.qtyG)||item.qtyG<0)return false;
        const rows=item.restocks||[];
        const ledger=new Map(rows.map(x=>[x.id,x]));
        if(rows.length!==ledger.size || restocks.some(x=>!equal(ledger.get(x.id),x)))return false;
        let bought=0;
        for(const row of rows){
          if(prior.has(row.id))continue;
          if(!row.id || !Number.isFinite(row.grams) || row.grams<=0)return false;
          if(credits.has(row.id)){
            if(!equal(credits.get(row.id),row))return false;
          }else{
            credits.set(row.id,row);
            added+=row.grams;
          }
          bought+=row.grams;
        }
        const used=totals[i].get(id)||0;
        if((!used&&!bought&&!touched[i].has(id)) || Math.abs(qtyG+bought-used-item.qtyG)>1e-7)return false;
      }
      const rest=qtyG+added-(totals[0].get(id)||0);
      if(!Number.isFinite(rest)||rest < -1e-7 || rest>100000+1e-7 || prior.size+credits.size>128)return false;
      const patch={qtyG:Math.max(0,rest)};
      if(credits.size)patch.restocks=restocks.concat([...credits.values()].sort((a,b)=>a.id.localeCompare(b.id)));
      balances.set(id,patch);
    }
    return balances;
  }

  // A missing ID is a deletion only relative to the last common revision.
  // Never add counters from two snapshots or guess the winner of edit/delete.
  function reconcile(base,local,remote,resolve) {
    const conflicts=[];
    const derived=counters(base,local,remote);
    // Never resolve a total independently from the entries that produced it.
    // A delayed edit from yesterday cannot safely be added to today's ledger.
    const pause=kind=>({state:local,conflicts:['state.water.history'],ledgerConflict:kind,needsWrite:false});
    if(base?.lastActiveDate && local?.lastActiveDate && remote?.lastActiveDate &&
       !equal(base,local) && !equal(base,remote) && !equal(local,remote)){
      if(local.lastActiveDate!==remote.lastActiveDate)return pause("day");
      const history=[base,local,remote].map(s=>s.water?.history);
      if(history.every(Array.isArray) && !derived.has("state.water.currentMl") &&
         !equal(history[0],history[1]) && !equal(history[0],history[2]) && !equal(history[1],history[2]))
        return pause("water");
    }
    // Never combine ingredient quantities from one correction with the other
    // device's nutrition or stock totals, including edit versus delete.
    const foodRows=[base,local,remote].map(s=>s?.calories?.foodLogs);
    if(foodRows.every(Array.isArray)){
      const [before,left,right]=foodRows.map(rows=>new Map(rows.map(x=>[x.id,x])));
      for(const [id,old] of before){
        if(!old.plateParts)continue;
        const a=left.get(id),b=right.get(id);
        if(!equal(old,a)&&!equal(old,b)&&!equal(a,b))
          return {state:local,conflicts:["state.calories.foodLogs"],ledgerConflict:"plate",needsWrite:false};
      }
    }
    function merge(a,b,c,path) {
      // Older snapshots have no Atlas collections. Merge first independent writes by id or day.
      if(a===undefined){
        if(["state.outings","state.receipts"].includes(path) && [b,c].every(Array.isArray))a=[];
        if(["state.wellnessDays","state.keepsakes","state.atlasPrefs","state.favouriteFoods"].includes(path) && [b,c].every(record))a={};
      }
      if(derived.has(path)) return derived.get(path);
      if (![...derived.keys()].some(k=>k.startsWith(path+"."))) {
        if (equal(b,c) || equal(a,c)) return b;
        if (equal(a,b)) return c;
      }
      if ([a,b,c].every(record)) {
        const entries=[];
        for(const key of new Set([...Object.keys(a),...Object.keys(b),...Object.keys(c)])) {
          const read = x=>Object.hasOwn(x,key)?x[key]:undefined;
          const value=merge(read(a),read(b),read(c),path+'.'+key);
          if(value!==undefined) entries.push([key,value]);
        }
        return Object.fromEntries(entries);
      }
      if ([a,b,c].every(Array.isArray)) {
        const field=path.endsWith('.dailyHistory')?'date':'id';
        const id=x=>path==='state.water.history' && !x?.id ? 'legacy-'+x?.at :
          path==='state.routineSessions' && x?.workoutSessionId ? x.workoutSessionId : path.endsWith('.completedWorkoutSessionIds')?x:x?.[field];
        const maps=[a,b,c].map(rows=>new Map(rows.map(row=>[id(row),row])));
        if(maps.every((m,i)=>m.size===[a,b,c][i].length && [...m.keys()].every(k=>typeof k==='string' && k))) {
          const out=[];
          for(const k of new Set([...maps[1].keys(),...maps[2].keys()])) {
            const row=merge(...maps.map(m=>m.get(k)),path+'['+k+']');
            if(row!==undefined) out.push(row);
          }
          return out;
        }
      }
      if (resolve) return resolve(path,b,c);
      conflicts.push(path);
      return b;
    }
    const balances=reconcileStock(base,local,remote);
    if(balances===false)return {state:local,conflicts:['state.calories.pantryItems'],stockConflict:true,needsWrite:false};
    function adjusted(s){
      if(!balances)return s;
      const pantryItems=s.calories.pantryItems.map(x=>balances.has(x.id)?{...x,...balances.get(x.id)}:x);
      return {...s,calories:{...s.calories,pantryItems}};
    }
    const state=merge(base,adjusted(local),adjusted(remote),'state');
    if(derived.has("state.water.rewardedTodayCount") && state!==local && state!==remote &&
        state.water!==local.water && state.water!==remote.water) {
      state.water.history=[...state.water.history].sort((a,b)=>a.at-b.at || String(a.id).localeCompare(String(b.id)))
        .map((x,i)=>({...x,rewarded:i<state.water.rewardedTodayCount}));

    }
    return {state,conflicts,needsWrite:!equal(state,remote)};
  }
  global.VitaMerge={reconcile};
})(window);
