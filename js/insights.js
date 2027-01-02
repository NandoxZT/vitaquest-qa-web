(function(global){
  "use strict";
  const groups = [
    [/sentadilla|zancada|prensa de pierna/i,"Cuádriceps"],
    [/peso muerto|curl femoral/i,"Cadena posterior"],
    [/hip thrust|puente de glúteo/i,"Glúteos"],
    [/flexiones pike/i,"Hombros"],
    [/press (de )?(banca|pecho|piso)|flexiones/i,"Pecho"],
    [/dominada|remo|jalón/i,"Espalda"],
    [/press arnold|pájaros con mancuernas/i,"Hombros"],
    [/extensión de tríceps/i,"Tríceps"],
    [/elevación de pantorrillas|pantorrilla de pie/i,"Pantorrillas"],
    [/press militar|press de hombro|elevaci(ón lateral|ones laterales)/i,"Hombros"],
    [/curl (de bíceps|martillo)/i,"Bíceps"]
  ];
  function completed(sessions,now=new Date()){
    const seen=new Set();
    return sessions.filter(s=>{
      if(!s?.completedAt || !(new Date(s.completedAt)<=now) || (s.id && seen.has(s.id)))return false;
      seen.add(s.id);
      return true;
    });
  }
  const timed=value=>/\d\s*(?:s|seg(?:undos?)?|min(?:utos?)?)\b/i.test(value||"");
  const loaded=x=>Number.isInteger(x.reps)&&x.reps>0&&x.reps<=9999&&Number.isFinite(x.loadKg)&&x.loadKg>0&&x.loadKg<=1000;
  function training(sessions,now=new Date()) {
    const monday=new Date(now);
    monday.setHours(0,0,0,0);
    monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
    const weeks=Array.from({length:6},(_,i)=>{
      const start=new Date(monday);
      start.setDate(start.getDate()-7*(5-i));
      return {start,sessions:0,load:0};
    });
    const history=new Map(), volume=new Map();
    for(const session of completed(sessions,now).sort((a,b)=>Date.parse(a.completedAt)-Date.parse(b.completedAt))) {
      const date=new Date(session.completedAt);
      let week;
      for(const w of weeks)if(date>=w.start)week=w;
      if(week)week.sessions++;
      for(const log of session.exerciseLogs||[]) {
        if (!log.exerciseName || timed(log.targetReps)) continue;
        const name=String(log.exerciseName).trim();
        const group=muscle(name);
        const sets=(log.sets||[]).filter(loaded);
        if(!sets.length) continue;
        if(week){
          const load=sets.reduce((n,x)=>n+x.reps*x.loadKg,0);
          week.load+=load;
          if(date>=monday) volume.set(group,(volume.get(group)||0)+load);
        }
        const top=sets.reduce((a,b)=>a.loadKg>b.loadKg || (a.loadKg===b.loadKg && a.reps>=b.reps)?a:b);
        const estimate=top.reps<=10 && top.rir===0 ? Math.round(top.loadKg*36/(37-top.reps)*10)/10 : null;
        const reserves=sets.map(x=>x.rir).filter(Number.isFinite);
        const rir=reserves.length===sets.length&&reserves.every(x=>Number.isInteger(x)&&x>=0&&x<=10)?Math.min(...reserves):null;
        if(!history.has(name)) history.set(name,[]);
        history.get(name).push({...top,date,estimate,rir,ok:log.techniqueOk===true});
      }
    }
    return {history,volume,weeks};
  }
  function advice(rows) {
    const [a,b,c]=rows.slice(-3).reverse();
    if (!a) return "Registra una serie con carga.";
    if (a.rir===0 || (b && c && a.loadKg===b.loadKg && b.loadKg===c.loadKg && a.reps<b.reps && b.reps<c.reps))
      return "Prioriza recuperación. Si persiste la fatiga, considera una sesión más ligera.";
    if (!b || a.rir===null || !a.ok) return "Registra técnica y reserva antes de progresar.";
    if (c && [b,c].every(x=>x.loadKg===a.loadKg && x.reps===a.reps && x.rir===a.rir))
      return "Tres marcas iguales. Revisa descanso y técnica antes de cambiar el plan.";
    if (Number.isFinite(a.rir) && Number.isFinite(b.rir) && a.rir>=2 && b.rir>=2 && b.ok && a.loadKg===b.loadKg && a.reps>=b.reps)
      return "Si la técnica sigue estable, prueba una repetición más con la misma carga dentro de tu rango.";
    return "Mantén la carga y compara sesiones equivalentes.";
  }
  function timeline(rows,today,span,key){
    const byDate=new Map(rows.map(r=>[r.date,key==="caloriesKcal"&&r[key]===0&&r.foodLogs?.length===0?null:r[key]]));
    return Array.from({length:span},(_,i)=>{
      const date=new Date(Date.parse(today)-(span-i)*86400000).toISOString().slice(0,10);
      const value=byDate.get(date);
      return {date,value:Number.isFinite(value)&&value>=0?value:null};
    });
  }
  function compare(days,today,span) {
    const anchor=Date.parse(today);
    return [0,1].map(i=>{
      const rows=days.filter(row=>{
        const age=(anchor-Date.parse(row.date))/86400000;
        return age>i*span && age<=(i+1)*span;
      });
      const sum=k=>rows.reduce((n,r)=>n+(Number(r[k])||0),0);
      const logged=rows.filter(r=>r.caloriesKcal>0);
      return [rows.length,sum('workouts'),sum('habitsDone'),logged.length?Math.round(logged.reduce((n,r)=>n+Number(r.caloriesKcal),0)/logged.length):null];
    });
  }
  const muscle=name=>groups.find(([pattern])=>pattern.test(name))?.[1]||"Sin clasificar";
  const equipment={none:"Sin equipo",mat:"Esterilla",chair:"Silla",weights:"Pesas",gym:"Gimnasio",dumbbells:"Mancuernas"};
  function library(routines){
    const result=new Map();
    for(const routine of routines){
      for(const ex of routine.exercises||[]){
        const name=String(ex.name||"").trim();
        if(!name)continue;
        const gear=routine.equipmentLabel||equipment[routine.equipment]||routine.equipment||"Sin especificar";
        const key=name.toLowerCase()+"|"+gear;
        if(!result.has(key))result.set(key,{name,group:muscle(name),gear,routine:routine.id,title:routine.name,cue:ex.cue});
      }
    }
    return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));
  }
  function progression(rows){
    const latest=rows.at(-1);
    if(!latest)return "";
    const prior=rows.slice(0,-1).reverse().find(x=>x.loadKg===latest.loadKg);
    if(!prior)return "Primera referencia con "+latest.loadKg+" kg.";
    const delta=latest.reps-prior.reps;
    const change=delta===0?"Mismas repeticiones":(delta>0?"+":"")+delta+" rep"+(Math.abs(delta)===1?"":"s");
    return change+" con "+latest.loadKg+" kg respecto al "+prior.date.toLocaleDateString("es")+".";
  }
  function restTarget(name,rir){
    const compound=/sentadilla|prensa|dominada|remo|peso muerto|press|zancada|hip thrust/i.test(name);
    return (compound?120:60)+(rir<=1?60:rir===2?30:0);
  }
  // Only compare adjacent, loaded sets of the same exercise. A cue never changes the timer.
  function setAdvice(exercise,current,previous,planned,sameExercise){
    const validRir=value=>Number.isInteger(value)&&value>=0&&value<=10;
    if(!validRir(current?.rir))return null;
    const duration=Math.max(restTarget(exercise?.name,current.rir),Math.min(300,Number(planned)||0));
    const base={duration,tip:current.rir<=1?"Serie exigente. Descansa hasta recuperar la técnica.":"Retoma cuando puedas mantener la técnica."};
    const valid=set=>validRir(set?.rir)&&Number.isInteger(set.reps)&&set.reps>0&&Number.isFinite(set.loadKg)&&set.loadKg>0;
    if(!sameExercise||timed(exercise?.reps)||!valid(previous)||!valid(current)||previous.loadKg!==current.loadKg)return base;
    const lost=previous.reps-current.reps;
    const reserveDrop=previous.rir-current.rir;
    if(lost>=2&&lost>=previous.reps*.2&&reserveDrop>=0)
      return {duration:duration+30,tip:lost+" reps menos con la misma carga. Descansa más y baja el peso si pierdes técnica."};
    if(lost===0&&reserveDrop>=2&&current.rir<=1)
      return {duration:duration+30,tip:"Mismas reps con menos reserva. Descansa más antes de repetir."};
    if(current.rir===0)return {...base,tip:"Sin reserva. Evita subir la carga en la próxima serie."};
    if(lost<=0&&Math.min(previous.rir,current.rir)>=2)
      return {...base,tip:"Dos series con margen. Mantén "+current.loadKg.toLocaleString("es")+" kg si conservas la técnica."};
    return base;
  }
  function alternatives(routines,name,gear){
    const target=muscle(name);
    return library(routines.filter(r=>r.equipment===gear||r.equipment==="none"))
      .filter(x=>x.name!==name&&(target==="Sin clasificar"||x.group===target));
  }
  function prescription(rows,goal,energy="normal"){
    const last=rows.at(-1);
    const record=rows.reduce((best,x)=>!best||x.loadKg>best.loadKg||x.loadKg===best.loadKg&&x.reps>best.reps?x:best,null);
    const rpe=last && Number.isInteger(last.rir)&&last.rir>=0&&last.rir<=4?10-last.rir:null;
    const focus={strength:"Compara cargas con el mismo recorrido y repeticiones.",size:"Prioriza repeticiones controladas antes de subir la carga.",endurance:"Mantén la técnica al alargar la serie."};
    const falling=rows.length>=3&&rows.slice(-3).every(x=>x.loadKg===last.loadKg)&&rows.at(-3).reps>rows.at(-2).reps&&rows.at(-2).reps>last.reps;
    const note=falling?"Dos descensos con la misma carga. Considera una semana más ligera si notas fatiga.":advice(rows);
    let guidance=note+" "+focus[goal];
    if(energy==="pain")guidance="Detén el ejercicio que causa dolor. Si persiste, consulta a un profesional de salud.";
    else if(energy==="tired")guidance=last?.rir===0||falling?
      "Hoy conviene descansar. Tu registro anterior también muestra un esfuerzo alto o una bajada de rendimiento.":
      "Puedes descansar o hacer una sesión más corta. Deja repeticiones en reserva y evita subir la carga.";
    else if(energy==="fresh" && last && last.rir!=null && last.rir<=1)
      guidance="Aunque tengas energía, tu última sesión dejó poca reserva. Mantén la carga y cuida la técnica.";
    const consistent=rows.length>=2&&rows.slice(-2).every(x=>x.ok&&x.rir>=2&&x.loadKg===last.loadKg&&x.loadKg>0);
    if(consistent&&!falling&&last.reps>=rows.at(-2).reps&&["normal","fresh"].includes(energy))
      guidance="Si ya alcanzaste el máximo de tu rango en todas las series, prueba el menor incremento disponible. Si no, intenta una repetición más con "+last.loadKg+" kg dentro de tu rango.";
    return {record,rpe,note:guidance};
  }
  let energyScope;
  function coach(state,history,volume,weeks){
    const $=id=>document.getElementById(id), pick=$("coach-lift"),goal=$("coach-goal");
    function options(el,values,all){
      const before=el.value;
      el.replaceChildren(...(all?[new Option(all,"")]:[]),...values.map(v=>new Option(v,v)));
      if(values.includes(before))el.value=before;
    }
    goal.value=state.coachGoal||"strength";
    options(pick,[...history.keys()]);
    pick.hidden=!history.size;
    const energy=$("coach-energy");
    const key=JSON.stringify([global.VitaStore.localScope(),global.VitaStore.getTodayKey()]);
    if(energyScope!==key){energyScope=key;energy.value="normal"}
    const sets=$("coach-sets"),toggle=$("coach-start-light");
    const periodKey="vq.light."+global.VitaStore.localScope();
    const today=global.VitaStore.getTodayKey();
    let plan;
    try{plan=JSON.parse(localStorage.getItem(periodKey))}catch{}
    const active=()=>plan?.start<=today && plan?.end>=today && Number.isInteger(plan.sets)&&plan.sets>=1&&plan.sets<=20;
    if(active())sets.value=String(plan.sets);
    toggle.onclick=()=>{
      if(periodKey!=="vq.light."+global.VitaStore.localScope()||today!==global.VitaStore.getTodayKey())return;
      try{
        if(active()){localStorage.removeItem(periodKey);plan=null}
        else{
          if(!sets.reportValidity()||!sets.value)return;
          const next={start:today,end:global.Expedition.dayOffset(today,6),sets:sets.valueAsNumber};
          localStorage.setItem(periodKey,JSON.stringify(next));plan=next;
        }
        sets.oninput();pick.onchange();
      }catch{$("coach-light").textContent="No se pudo guardar el plan en este dispositivo."}
    };
    sets.oninput=()=>{
      const n=sets.valueAsNumber;
      const strip=$("light-days");
      strip.hidden=!active();
      if(active()){
        strip.replaceChildren(...Array.from({length:7},(_,i)=>{
          const date=global.Expedition.dayOffset(plan.start,i);
          const d=new Date(date+"T12:00");
          const day=document.createElement("span");
          day.textContent=d.toLocaleDateString("es",{weekday:"short"}).slice(0,2);
          const number=document.createElement("b");
          number.textContent=d.getDate();
          day.append(number);
          if(date===today)day.setAttribute("aria-current","date");
          return day;
        }));
      }
      sets.disabled=active()===true;
      toggle.textContent=active()?"Terminar semana ligera":"Empezar hoy en este dispositivo";
      $("coach-light").textContent=sets.validity.valid&&n>0?
        (active()?"Día "+(1+(Date.parse(today)-Date.parse(plan.start))/86400000)+" de 7":"Durante 7 días")+" · "+Math.max(1,Math.floor(n*2/3))+" de "+n+" series por ejercicio, con carga cómoda y sin llegar al fallo. Revisa tu recuperación antes de retomar.":
        "Elige de 1 a 20 series.";
    };
    sets.oninput();
    energy.onchange=()=>pick.onchange();
    pick.onchange=()=>{
      $("coach-easy").hidden=energy.value==="pain";
      const rows=history.get(pick.value)||[];
      const {record,note,rpe}=prescription(rows,goal.value,energy.value);
      $("coach-record").textContent=record?"Récord de carga · "+record.loadKg+" kg × "+record.reps:"Aún no hay series con carga";
      $("coach-advice").textContent=active()&&["normal","fresh"].includes(energy.value)?
        "Semana ligera hasta el "+new Date(plan.end+"T12:00").toLocaleDateString("es",{day:"numeric",month:"long"})+" · "+Math.max(1,Math.floor(plan.sets*2/3))+" series por ejercicio. Evita subir la carga.":note;
      const track=$("coach-track");
      track.hidden=!rows.length;
      track.querySelector("p").textContent=progression(rows);
      const last=rows.at(-1);
      const prior=last?.loadKg>0&&rows.slice(0,-1).reverse().find(x=>x.loadKg===last.loadKg&&x.date<last.date);
      const same=$("coach-same");
      same.hidden=!prior;
      same.textContent=prior?"Con "+last.loadKg+" kg · "+prior.reps+" → "+last.reps+" repeticiones":"";
      const recent=rows.slice(-6).reverse();
      const peak=Math.max(1,...recent.map(x=>x.loadKg));
      const info=$("load-info");
      info.textContent="Carga en kg · toca una barra";
      $("coach-load-bars").replaceChildren(...recent.slice().reverse().map(x=>{
        const b=document.createElement("button"),bar=document.createElement("i");
        b.type="button";
        const date=x.date.toLocaleDateString("es",{day:"numeric",month:"short"});
        const label=date+" · "+x.loadKg+" kg × "+x.reps;
        b.setAttribute("aria-label",label);
        bar.style.height=(4+52*x.loadKg/peak)+"px";
        b.append(bar,x.loadKg+" kg");
        b.onclick=()=>{
          info.textContent=label;
          for(const other of b.parentElement.children)other.setAttribute("aria-pressed",String(other===b));
        };
        return b;
      }));
      const max=Math.max(1,...recent.map(x=>x.reps));
      track.querySelector("ol").replaceChildren(...recent.map(x=>{
        const li=document.createElement("li");
        li.textContent=x.date.toLocaleDateString("es",{day:"numeric",month:"short"})+" · "+x.loadKg+" kg × "+x.reps+(x.rir==null?"":" · RIR "+x.rir);
        li.style.setProperty("--reps",100*x.reps/max+"%");
        return li;
      }));
      $("coach-reason").textContent=rows.length?"Última sesión · "+rows.at(-1).loadKg+" kg × "+rows.at(-1).reps+(rpe!==null?" · RPE ≈ "+rpe+"/10":" · sin RPE estimable"):"Al terminar una rutina, guarda las repeticiones, kg y RIR para comparar sesiones.";
    };
    pick.onchange();
    const host=$("coach-volume");
    const total=[...volume.values()].reduce((a,b)=>a+b,0);
    host.replaceChildren();
    if(!total)host.textContent="Esta semana aún no hay series con carga externa.";
    for(const [key,n] of [...volume].sort((a,b)=>b[1]-a[1])){
      const item=document.createElement("details"),title=document.createElement("summary"),bar=document.createElement("progress");
      title.textContent=key+" · "+Math.round(n)+" kg·rep";
      bar.max=total;bar.value=n;bar.setAttribute("aria-label",key);
      item.append(title,bar,document.createTextNode(" "+Math.round(100*n/total)+" % del volumen registrado"));
      host.append(item);
    }
    const panel=$("coach-weeks"),metric=$("coach-metric"),bars=$("coach-bars"),output=$("coach-detail");
    panel.hidden=!weeks.some(w=>w.sessions);
    metric.onchange=()=>{
      const peak=Math.max(1,...weeks.map(w=>w[metric.value]));
      bars.replaceChildren(...weeks.map(({start,sessions,load},i)=>{
        const button=document.createElement("button");
        const amount=metric.value==="load"?load:sessions;
        const label=start.toLocaleDateString("es-EC",{day:"2-digit",month:"2-digit"});
        const summary=(i===5?"Semana en curso":"Desde "+label)+" · "+(sessions?sessions+(sessions===1?" sesión · ":" sesiones · ")+Math.round(load)+" kg·rep":"sin sesiones registradas");
        button.type="button";
        button.setAttribute("aria-label",summary);
        button.textContent=label;
        button.style.setProperty("--bar",(amount?Math.max(3,88*amount/peak):0)+"px");
        button.onclick=()=>{
          output.textContent=summary;
          for(const b of bars.children)b.setAttribute("aria-pressed",String(button===b));
        };
        return button;
      }));
      bars.lastChild.click();
      bars.scrollLeft=bars.scrollWidth;
    };
    metric.onchange();
    const entries=library(state.routines);
    const group=$("coach-muscle"),gear=$("coach-gear"),search=$("coach-find");
    options(group,[...new Set(entries.map(x=>x.group))],"Todos los grupos");
    options(gear,[...new Set(entries.map(x=>x.gear))],"Cualquier equipo");
    const clean=v=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
    function show(){
      const list=$("coach-library");
      list.replaceChildren();
      const matches=entries.filter(x=>(!group.value||group.value===x.group)&&(!gear.value||gear.value===x.gear)&&clean(x.name).includes(clean(search.value)));
      $("coach-count").textContent=matches.length?matches.length+" ejercicios · equipo de la rutina":"Prueba otro grupo o equipo.";
      for(const x of matches){
        const row=document.createElement("details"),heading=document.createElement("summary"),button=document.createElement("button");
        heading.innerHTML=global.Expedition.exercise(x.name);
        const title=document.createElement("span"),meta=document.createElement("small");
        title.textContent=x.name;
        meta.textContent=x.gear;
        title.append(meta);heading.append(title);
        button.type="button";button.className="btn btn-secondary";button.dataset.prepare=x.routine;
        button.textContent="Preparar · "+x.title;
        row.append(heading,document.createTextNode(x.group+" · "+x.gear+" · "+(x.cue||"Usa un recorrido cómodo.")),button);
        if(global.Expedition.guide(x)){
          const preview=document.createElement("button");
          preview.className="btn btn-secondary";preview.type="button";
          preview.textContent="▷ Ver técnica";
          preview.onclick=()=>global.Expedition.showGuide(x);
          row.insertBefore(preview,button);
        }
        list.append(row);
      }
    }
    search.oninput=group.onchange=gear.onchange=show;
    show();
  }
  function weekTrack(state){
    const byId=id=>document.getElementById(id);
    const track=byId("week-track"),grid=byId("week-days"),detail=byId("training-day-detail");
    const date=new Date();date.setHours(0,0,0,0);
    const start=new Date(date);start.setDate(start.getDate()-6);
    const sessions=completed(state.routineSessions).filter(s=>Date.parse(s.completedAt)>=+start);
    const selected=track.dataset.day||date.toDateString();
    grid.replaceChildren();
    const groups=new Map();
    for(const s of sessions)for(const log of s.exerciseLogs||[]){
      if(!log.sets?.some(set=>set.reps>0))continue;
      const label=muscle(log.exerciseName);
      if(label!=="Sin clasificar")groups.set(label,Math.max(groups.get(label)||0,Date.parse(s.completedAt)));
    }
    byId("week-muscles").textContent=groups.size?"Última serie registrada · "+Array.from(groups,([label,when])=>label+" hace "+Math.floor((Date.now()-when)/3600000)+" h").join(" · "):"Registra series para consultar las zonas trabajadas.";
    for(let i=0;i<7;i++){
      const d=new Date(start);d.setDate(start.getDate()+i);
      const day=d.toDateString(),rows=sessions.filter(s=>new Date(s.completedAt).toDateString()===day);
      const button=document.createElement("button"),n=document.createElement("b");
      button.type="button";n.textContent=d.getDate();
      button.append(d.toLocaleDateString("es",{weekday:"short"}).slice(0,2),n);
      button.dataset.logged=String(rows.length>0);
      button.setAttribute("aria-label",d.toLocaleDateString("es",{dateStyle:"long"})+" · "+rows.length+" sesiones registradas");
      button.onclick=()=>{
        track.dataset.day=day;
        for(const el of grid.children)el.setAttribute("aria-pressed",String(el===button));
        detail.textContent=rows.length?rows.map(s=>s.routineName||"Entrenamiento").join(" · "):"Sin sesiones registradas para ese día.";
      };
      button.setAttribute("aria-pressed","false");
      grid.append(button);
      if(day===selected)button.click();
    }
    if(!grid.querySelector('[aria-pressed=true]'))grid.lastChild.click();
  }
  function draw(state) {
    const byId=id=>document.getElementById(id);
    const {history,volume,weeks}=training(state.routineSessions);
    if(!byId("trainer").hidden)weekTrack(state);
    if(!byId("trainer").hidden)coach(state,history,volume,weeks);
    const pick=byId("trend-exercise"), selected=pick.value;
    pick.replaceChildren(...Array.from(history.keys(),name=>new Option(name,name)));
    if(history.has(selected)) pick.value=selected;
    pick.hidden=!history.size;
    byId("muscle-load").textContent=[...volume].map(([k,v])=>k+" · "+Math.round(v)+" kg·rep").join(" / ")||"Aún no hay volumen con carga esta semana.";
    pick.onchange=()=>{
      const rows=history.get(pick.value)||[], tail=rows.slice(-8);
      byId("trend-advice").textContent=advice(rows);
      const bars=byId("load-bars"), label=byId("set-detail");
      label.textContent="";
      const max=Math.max(...tail.map(x=>x.loadKg));
      bars.replaceChildren(...tail.map(x=>{
        const btn=document.createElement("button");
        btn.type="button";
        btn.style.setProperty("--height",100*x.loadKg/max+"%");
        btn.textContent=x.loadKg;
        const info=x.date.toLocaleDateString("es")+" · "+x.loadKg+" kg × "+x.reps+" · RIR "+(x.rir??"—")+
          (x.estimate?" · 1RM estimado "+x.estimate+" kg":"");
        btn.setAttribute("aria-label",info);
        btn.onclick=()=>{label.textContent=info; for(const el of bars.children) el.setAttribute("aria-pressed",String(el===btn));};
        return btn;
      }));
      bars.lastChild?.click();
    };
    pick.onchange();
    const range=byId("history-range");
    const metric=byId("trajectory"),chart=byId("trajectory-chart"),detail=byId("trajectory-detail");
    byId("trend-link").onclick=()=>{byId("history").open=true;byId("history-range").focus()};
    metric.onchange=range.onchange=()=>{
      const span=+range.value;
      const series=timeline(state.dailyHistory,state.lastActiveDate,span*2,metric.value);
      const days=series.slice(span);
      const unit={waterMl:" ml",workoutMinutes:" min",habitsDone:" hábitos",caloriesKcal:" kcal"}[metric.value];
      const summarize=points=>{
        const vals=points.filter(p=>p.value!==null);
        return {count:vals.length,avg:vals.length?vals.reduce((sum,p)=>sum+p.value,0)/vals.length:null};
      };
      const current=summarize(days),previous=summarize(series.slice(0,span));
      const fmt=n=>n===null?"sin datos":n.toLocaleString("es-EC",{maximumFractionDigits:1})+unit;
      const delta=current.avg!==null&&previous.avg!==null?current.avg-previous.avg:null;
      byId("mean-change").textContent="Media diaria · "+fmt(current.avg)+" ("+current.count+"/"+span+" días). Antes · "+fmt(previous.avg)+" ("+previous.count+"/"+span+")."+
        (delta===null?"":" Cambio · "+(delta>0?"+":"")+fmt(delta)+".");
      const peak=Math.max(1,...days.map(d=>d.value));
      chart.replaceChildren(...days.map(({date,value})=>{
        const button=document.createElement("button");
        button.type="button";

        const text=date.split("-").reverse().join("/")+" · "+(value===null?"Sin registro":value.toLocaleString("es-EC")+unit);
        button.setAttribute("aria-label",text);button.title=text;
        button.style.setProperty("--bar",value===null?"0px":Math.max(3,88*value/peak)+"px");
        button.textContent=date.slice(-2);
        button.onclick=()=>{
          detail.textContent=text;
          for(const b of chart.children)b.setAttribute("aria-pressed",String(button===b));
        };
        return button;
      }));
      chart.lastChild.click();
      chart.scrollLeft=chart.scrollWidth;
      if(!days.some(d=>d.value!==null))detail.textContent="Cuando cierres tu primer día con registros, podrás explorar cada fecha.";
      const [a,b]=compare(state.dailyHistory,state.lastActiveDate,+range.value);
      const table=byId("periods");
      table.replaceChildren();
      ["Días registrados","Entrenamientos","Hábitos hechos","kcal/día con registro"].forEach((title,i)=>{
        const line=document.createElement("div");
        for(const value of [title,a[0]?a[i]??"—":"—",b[0]?b[i]??"—":"—"]) {
          const cell=document.createElement("span");
          cell.textContent=value;
          line.append(cell);
        }
        table.append(line);
      });
    };
    range.onchange();
  }
  // Calendar dates, independent of DST and of the device's UTC offset.
  function stockView(items,today,view,order){
    const end=new Date(today+"T00:00:00Z");
    end.setUTCDate(end.getUTCDate()+7);
    const last=end.toISOString().slice(0,10);
    const rows=items.map((item,index)=>{
      const date=item.expiry;
      const kind=item.qtyG<=0?"empty":!date?"usable":date<today?"expired":date<=last?"soon":"usable";
      return {item,index,kind};
    }).filter(r=>view==="all" || r.kind===view || (view==="usable" && r.kind==="soon"));
    if(order==="name")rows.sort((a,b)=>a.item.name.localeCompare(b.item.name,"es"));
    if(order==="date")rows.sort((a,b)=>(a.item.expiry||"9999").localeCompare(b.item.expiry||"9999"));
    if(order==="qty")rows.sort((a,b)=>a.item.qtyG-b.item.qtyG);
    return rows;
  }
  function inventory(items,today,target) {
    const totals=new Map();
    const lots=[];
    for (const item of items) {
      const key=item.name.trim().toLowerCase();
      const usable=!item.expiry || item.expiry>=today;
      totals.set(key,(totals.get(key)||0)+(usable?Number(item.qtyG):0));
      if (usable) lots.push({...item});
    }
    lots.sort((a,b)=>(a.expiry||"9999").localeCompare(b.expiry||"9999"));
    const plan=[];
    for(let i=0;i<7;i++) {
      const date=new Date(today+"T00:00:00Z");
      date.setUTCDate(date.getUTCDate()+i);
      const day=date.toISOString().slice(0,10);
      const chosen=lots.filter(x=>x.qtyG>=100 && (!x.expiry || x.expiry>=day)).slice(0,2);
      if(!chosen.length) break;
      chosen.forEach(x=>x.qtyG-=100);
      plan.push({day,items:chosen.map(x=>x.name+" (100 g)"),kcal:Math.round(chosen.reduce((n,x)=>n+x.kcal100,0))});
    }
    const shopping=[...totals].filter(([,qty])=>qty<target).map(([name,qty])=>name+" · "+Math.ceil(target-qty)+" g");
    return {shopping,plan};
  }
  const nutrients=["kcal","prot","carbs","fat"];
  function dailyTargets(calories){
    const goal=Math.max(1000,calories.goalKcal||2000),custom=calories.macroGoals||{};
    return {kcal:goal+(calories.burnedToday||0),prot:custom.prot||Math.round(goal*.25/4),
      carbs:custom.carbs||Math.round(goal*.45/4),fat:custom.fat||Math.round(goal*.30/9)};
  }
  // Compare one serving with the remaining goals. Equal scores keep expiry order.
  function balancedRecipes(ready,targets,totals){
    const keys=["prot","carbs","fat"];
    const remaining=Math.max(0,targets.kcal-totals.kcal);
    const gaps=Object.fromEntries(keys.map(k=>[k,Math.max(0,targets[k]-totals[k])]));

    const rows=ready.map(row=>{
      const portion=serving(row.recipe);
      const coverage=keys.reduce((sum,k)=>sum+Math.min(portion[k],gaps[k])/targets[k],0);
      const fits=portion.kcal<=remaining;
      return {...row,portion,coverage,fits};
    });
    const active=remaining>0&&rows.some(r=>r.fits&&r.coverage>0);
    if(active)rows.sort((a,b)=>Number(b.fits)-Number(a.fits)||(a.fits?b.coverage-a.coverage:0));
    return {active,rows};
  }
  // Multiple logs on the same date count as one day. Keep the latest portion.
  function usualFoods(history,logs,today){
    const days=new Map(),items=[];
    for(const day of [{date:today,foodLogs:logs},...history.slice(-14).reverse()]){
      if(!day.date||day.date>today||!Array.isArray(day.foodLogs))continue;
      for(const item of day.foodLogs.slice().reverse()){
        if(!item||typeof item.name!=="string"||!nutrients.every(k=>Number.isFinite(item[k])))continue;
        if(!days.has(item.name)){days.set(item.name,new Set());items.push(item)}
        days.get(item.name).add(day.date);
      }
    }
    const count=item=>days.get(item.name)?.size||0;
    return {items:items.sort((a,b)=>count(b)-count(a)),count};
  }
  function serving(recipe){
    return Object.fromEntries(nutrients.map(k=>[k,recipe.items.reduce((sum,item)=>sum+item[k+"100"]*item.grams/100,0)/recipe.serves]));
  }
  // Earliest expiry first. Work on copies so planning never consumes stock.
  // Whole servings available today, pooling repeated ingredients and separate lots.
  function capacity(recipe,stock,today){
    const available=new Map(),needed=new Map();
    for(const lot of stock){
      if(lot.expiry && lot.expiry<today || !(lot.qtyG>0))continue;
      const key=lot.name.trim().toLowerCase();
      available.set(key,(available.get(key)||0)+Number(lot.qtyG));
    }
    for(const item of recipe.items){
      const key=item.name.trim().toLowerCase();
      needed.set(key,(needed.get(key)||0)+item.grams/recipe.serves);
    }
    let count=Infinity;
    const missing=[];
    for(const [key,grams] of needed){
      const qty=available.get(key)||0;
      count=Math.min(count,Math.floor((qty+1e-7)/grams));
      if(grams-qty>1e-7)missing.push(key+" · "+Math.ceil(grams-qty-1e-7)+" g");
    }
    return {count:Number.isFinite(count)?count:0,missing};
  }
  function allocation(entries,recipes,stock,today){
    const lots=stock.map(x=>({...x})).sort((a,b)=>(a.expiry||"9999").localeCompare(b.expiry||"9999"));
    const need=new Map();
    for(const day of entries.filter(x=>x.date>=today).sort((a,b)=>a.date.localeCompare(b.date))){
      const recipe=recipes.find(x=>x.id===day.recipeId);
      if(!recipe)continue;
      for(const item of recipe.items){
        const name=item.name.trim().toLowerCase();
        let left=item.grams*day.qty/recipe.serves;
        for(const lot of lots){
          if((lot.expiry&&lot.expiry<day.date)||lot.name.trim().toLowerCase()!==name)continue;
          const used=Math.min(Math.max(0,Number(lot.qtyG)||0),left);
          lot.qtyG-=used;left-=used;
          if(left<=0)break;
        }
        if(left>1e-7)need.set(name,(need.get(name)||0)+left);
      }
    }
    return {lots,missing:[...need].map(([name,g])=>name+" · "+Math.ceil(g-1e-7)+" g")};
  }
  function supplies(...args){
    return allocation(...args).missing;
  }
  const aliases=new Map([
    ["banana","banano"],["guineo","banano"],["frijol","frijoles"],["frejol","frijoles"],["frejoles","frijoles"],
    ["porotos","frijoles"],["judias","frijoles"],["palta","aguacate"],["mani","cacahuate"],
    ["patata","papa"],["millo","maiz"],["jugo","zumo"],["yogurt","yogur"],["quinoa","quinua"],
    ["chancho","cerdo"],["puerco","cerdo"],["gamba","camaron"],["fideos","pasta"],["ananas","pina"]
  ]);
  function nearWord(a,b){
    if(a.length<4||Math.abs(a.length-b.length)>1)return false;
    if(a.length>b.length)return nearWord(b,a);
    let i=0;
    while(i<a.length&&a[i]===b[i])i++;
    if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
    return a.slice(i+1)===b.slice(i+1)||
      (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2));
  }
  function regularForMeal(history,logs,today,meal,foods){
    const candidates=new Set(foods.map(f=>f.name));
    const select=rows=>rows.filter(f=>f.meal===meal&&candidates.has(f.name));
    const recent=history.slice(-14).map(d=>({date:d.date,foodLogs:select(d.foodLogs||[])}));
    const freq=usualFoods(recent,select(logs),today);
    return freq.items.filter(f=>freq.count(f)>1).slice(0,4).map(f=>f.name);
  }
  function nutritionWeek(history,logs,today,goal){
    const days=new Map(history.map(d=>[d.date,d.foodLogs]));
    days.set(today,logs);
    function span(start){
      const totals={kcal:0,prot:0,carbs:0,fat:0};
      let daysLogged=0,onTarget=0;
      for(let i=start;i<start+7;i++){
        const date=new Date(Date.parse(today+"T00:00:00Z")-i*86400000).toISOString().slice(0,10);
        const items=days.get(date);
        if(!items?.length)continue;
        daysLogged++;
        const kcal=items.reduce((sum,f)=>sum+(Number(f.kcal)||0),0);
        if(goal>0&&Math.abs(kcal-goal)<=goal*.1)onTarget++;
        for(const item of items)for(const key of Object.keys(totals))totals[key]+=Number(item[key])||0;
      }
      return {daysLogged,onTarget,...Object.fromEntries(Object.entries(totals).map(([k,n])=>[k,daysLogged?Math.round(n/daysLogged):null]))};
    }
    return [span(0),span(7)];
  }
  function catalogSearch(text){
    const clean=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
    const query=clean(text);
    const prefix=query.match(/^(\d+(?:[.,]\d+)?)\s*(?:g|gramos?)\s+(?:de\s+)?(.+)$/)
    const suffix=query.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:g|gramos?)$/);
    const amount=prefix||(suffix&&[null,suffix[2],suffix[1]]);
    const grams=amount?Number(amount[1].replace(",",".")):null;
    const terms=(amount?amount[2]:query).split(/\s+/);
    function match(food,fuzzy=false){
      const name=clean(food.name);
      return terms.every(term=>name.includes(term)||aliases.has(term)&&name.includes(aliases.get(term))||
        fuzzy&&name.split(/[^a-z]+/).some(word=>nearWord(term,word)));
    }
    return {grams,matches:food=>match(food),similar:food=>match(food,true)};
  }
  function portionWeight(portion){
    const label=String(portion).trim();
    const nested=label.match(/^[^()]*\(([^()]+)\)$/);
    const match=(nested?nested[1].trim():label).match(/^(\d+(?:[.,]\d+)?)\s*g$/i);
    const weight=match&&Number(match[1].replace(",","."));
    return weight>0&&Number.isFinite(weight)?weight:null;
  }
  // Pure parser. A proposal is never a diary entry.
  function mealFromText(text,foods){
    const clean=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
    const numbers={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,medio:.5,media:.5};
    const defaults={cafe:"f22",huevo:"f1",arroz:"f6","arroz blanco":"f6","arroz integral":"f7",pollo:"f5","pechuga de pollo":"f5",aguacate:"f8",palta:"f8",banano:"f3",guineo:"f3",manzana:"f4",avena:"f2",leche:"f10",papa:"f19",lentejas:"f66","aceite de oliva":"f23"};
    const tokens=s=>clean(s).replace(/\b(huevos|bananos|manzanas|aguacates|paltas|papas|guineos|pechugas|tomates|naranjas|peras)\b/g,w=>w.slice(0,-1));
    let phrase=clean(text).replace(/\.$/,"").replace(/(\d),(?=\d)/g,"$1.").replace(/½/g,"1/2").replace(/¼/g,"1/4").replace(/¾/g,"3/4");
    if(!phrase||phrase.length>360||/\b(no|sin|excepto|menos|nunca|ni|ayer|manana|quizas|o)\b/.test(phrase))
      return {error:"Escribe solo lo que comiste hoy, con su cantidad."};
    const prefix=phrase.match(/^(he comido|comi|desayune|almorce|cene|desayuno|almuerzo|cena|snack)\b[: ]*/);
    const meal=prefix&&({desayune:"Desayuno",desayuno:"Desayuno",almorce:"Almuerzo",almuerzo:"Almuerzo",cene:"Cena",cena:"Cena",snack:"Snack"})[prefix[1]];
    if(prefix)phrase=phrase.slice(prefix[0].length);
    const chunks=phrase.split(/\s*(?:[,;+]|\s+y\s+)\s*/);
    if(chunks.length>12)return {error:"Revisa hasta 12 ingredientes a la vez."};
    const rows=[];
    for(const chunk of chunks){
      const match=chunk.match(/^(\d+\/\d+|\d+(?:\.\d+)?|[a-z]+)(?:\s*(kg|kilos?|g|gramos?|tazas?|cucharadas?|cucharaditas?|rebanadas?|unidades?|porciones?|porcion))?\s+(?:de\s+)?(.+)$/);
      if(!match)return {error:"Indica cantidad y alimento en «"+chunk+"»."};
      const [a,b]=match[1].split("/");
      const amount=Object.hasOwn(numbers,a)?numbers[a]:Number(a)/Number(b??1);
      if(!Number.isFinite(amount)||amount<=0)return {error:"Revisa la cantidad de «"+chunk+"»."};
      const key=tokens(match[3]);
      const unit=(match[2]||"").replace(/s$/,"").replace(/^unidade$/,"unidad").replace(/^porcione$/,"porcion");
      const preferred=Object.hasOwn(defaults,key)?defaults[key]:null;
      const candidates=foods.filter(f=>f.id===preferred||tokens(f.name).split(/\s*\/\s*/).includes(key)||
        key.split(/\s+/).every(word=>tokens(f.name).split(/[^a-z0-9]+/).includes(word)));
      const options=[];
      for(const food of candidates){
        const base=portionWeight(food.portion);
        let grams,qty=amount;
        if(["kg","kilo","g","gramo"].includes(unit))grams=amount*(unit.startsWith("k")?1000:1);
        else if(unit!=="porcion"){
          const portion=clean(food.portion||"");
          const serving=unit||"unidad";
          if(key==="cafe"&&food.id==="f22"&&!unit)qty=amount;
          else if(/^1\/2 unidad/.test(portion)&&serving==="unidad")qty*=2;
          else if(!portion.startsWith("1 "+serving+" ")&&!(serving==="unidad"&&/^1 (mediano|mediana|grande) /.test(portion))){
            const mapped=Object.entries(food.measures||{}).find(([label])=>clean(label)===serving);
            if(!mapped)continue;
            grams=mapped[1]*amount;
          }
        }
        if(grams!==undefined){
          if(!base)continue;
          grams=Number(grams.toFixed(1));qty=grams/base;
        }else if(base)grams=Number((base*qty).toFixed(1));
        if(qty>20||qty<=0||(grams!=null?(grams<1||grams>5000):!Number.isInteger(qty*4)))continue;
        options.push({food,qty,...(grams!=null?{grams}:{})});
      }
      if(!options.length)return {error:"Revisa «"+chunk+"». Prueba con gramos o busca el alimento en el catálogo."};
      const exact=options.filter(p=>tokens(p.food.name)===key);
      const selected=options.find(p=>p.food.id===preferred)||(exact.length===1?exact[0]:!preferred&&options.length===1?options[0]:null);
      rows.push({chunk,options,selected});
    }
    return {meal,rows};
  }
  function plateFocus(targets,logged,plate){
    const names={prot:"proteína",carbs:"carbohidratos",fat:"grasas"};
    const macros=Object.keys(names).map(key=>({
      key,ratio:(logged[key]+plate[key])/targets[key]
    }));
    if(!macros.every(x=>Number.isFinite(x.ratio)&&x.ratio>=0))return "";
    const {key,ratio}=macros.sort((a,b)=>a.ratio-b.ratio)[0];
    if(ratio>=1)return "Con este plato alcanzarías tus tres metas de macronutrientes.";
    const percent=Math.floor(ratio*100);
    const suggestion=targets.kcal>logged.kcal+plate.kcal&&ratio<0.8?
      " Si buscas equilibrar el día, prioriza "+names[key]+" en tu próxima comida.":"";
    return "Con este plato llegarías al "+percent+" % de tu meta de "+names[key]+"."+suggestion;
  }
  function loadEquipment(minimum,interval,list){
    const valid=n=>Number.isFinite(n)&&n>0&&n<=1000&&Math.round(n*100)/100===n;
    if(list.trim()){
      if(minimum||interval)return false;
      const weights=list.trim().split(/[;\s]+/).map(x=>/^\d+(?:[.,]\d{1,2})?$/.test(x)?Number(x.replace(",",".")):NaN);
      return weights.every(valid)?{weights:[...new Set(weights)].sort((a,b)=>a-b)}:false;
    }
    if(!minimum&&!interval)return null;
    return valid(+interval)&&(!minimum||valid(+minimum))?{minimum:+minimum||+interval,interval:+interval}:false;
  }
  function lighterLoad(ex,last,gear=null){
    if(!ex||timed(ex.reps)||last?.rir!==0||!(last.reps>0)||
       !Number.isFinite(last.loadKg)||last.loadKg<=0||last.loadKg>1000)return null;
    const target=last.loadKg*95;
    if(gear){
      const max=Math.round(last.loadKg*100)-1;
      if(gear.weights){
        let best=null;
        for(const w of gear.weights){
          const n=Math.round(w*100);
          if(n<=max&&(best===null||Math.abs(n-target)<Math.abs(best-target)))best=n;
        }
        return best===null?null:best/100;
      }
      const first=Math.round(gear.minimum*100),step=Math.round(gear.interval*100);
      if(first>max)return null;
      const index=Math.min(Math.floor((max-first)/step),Math.max(0,Math.ceil((target-first)/step-.5)));
      return (first+index*step)/100;
    }
    const kg=Math.round(target)/100;
    return kg>0&&kg<last.loadKg?kg:null;
  }
  function recallMeal(text,foods,archive,yesterday,meal){
    const s=text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/[.!]+$/,"");
    const match=s.match(/^(?:(desayune|desayuno|almorce|almuerzo|cene|cena|snack)[: ]+)?(?:lo mismo que ayer|igual que ayer|como ayer)(?:[, ]+(?:(?:pero )?hoy )?(?:anadi|agregue|mas|con|y) (.+))?$/);
    if(!match)return mealFromText(text,foods);
    const target=({desayune:"Desayuno",desayuno:"Desayuno",almorce:"Almuerzo",almuerzo:"Almuerzo",cene:"Cena",cena:"Cena",snack:"Snack"})[match[1]]||meal;
    const logs=archive?.date===yesterday?archive.foods.filter(f=>f.meal===target):[];
    if(!logs.length)return {error:"No hay registro de "+target.toLowerCase()+" de ayer."};
    const result=match[2]?mealFromText(match[2],foods):{rows:[]};
    if(result.error)return result;
    const previous=logs.flatMap(f=>f.plateParts?.length?f.plateParts:[{food:f,qty:1}]);
    if(previous.length+result.rows.length>12)return {error:"Usa Mis platos para revisar esta comida por separado."};
    return {meal:target,rows:[...previous.map(({food,qty,grams})=>{
      const selected={food,qty,...(grams!=null?{grams}:{})};
      return {chunk:target+" de ayer",selected,options:[selected]};
    }),...result.rows]};
  }
  function weekIdeas(days,calories,recipes){
    const targets=dailyTargets({...calories,burnedToday:0}),menu=calories.menu||[];
    const result=[],uses=new Map();
    for(const date of days){
      if(menu.some(x=>x.date===date))continue;
      const ranked=recipes.map(recipe=>{
        const v=serving(recipe);
        const score=Math.abs(v.kcal/targets.kcal-.33)+Math.abs(v.prot/targets.prot-.33)*.5+(uses.get(recipe.id)||0)*.12;
        return {date,recipeId:recipe.id,qty:1,score,name:recipe.name,kcal:Math.round(v.kcal)};
      }).filter(r=>r.kcal>0&&r.kcal<=targets.kcal).sort((a,b)=>a.score-b.score);
      if(!ranked.length)break;
      const pick=ranked[0];
      result.push(pick);uses.set(pick.recipeId,(uses.get(pick.recipeId)||0)+1);
    }
    return result;
  }
  function weekAdvice(week,c,allowed=()=>true){
    if(week.daysLogged<3)return "Registra al menos tres días para poder comparar tus promedios.";
    const t=dailyTargets({...c,burnedToday:0});
    const [k,name,idea]=[["prot","proteína","huevo o legumbres"],["carbs","carbohidratos","avena o arroz"],["fat","grasas","aguacate o frutos secos"]]
      .sort(([a],[b])=>week[a]/t[a]-week[b]/t[b])[0];
    const suggestion=idea.split(" o ").filter(allowed).join(" o ");
    if(week[k]<t[k]*.85)return "Si anotaste todas las comidas, revisa tu aporte de "+name+" ("+week[k]+" de "+t[k]+" g/día)."+(suggestion?" Puedes incluir "+suggestion+" si encaja en tu dieta.":"");
    return "Tus promedios cubren al menos el 85 % de cada meta de macronutrientes. Revisa las porciones y la variedad de tus platos.";
  }
  function starterRecipes(foods){
    return foods.filter(f=>f.ingredients).map(f=>({
      id:"starter-"+f.id,name:f.name,serves:1,
      items:Object.entries(f.ingredients).map(([id,grams])=>{
        const base=foods.find(x=>x.id===id),weight=portionWeight(base.portion);
        const item={name:base.name,grams};
        for(const k of nutrients)item[k+"100"]=base[k]*100/weight;
        return item;
      })
    }));
  }
  global.VitaInsights={starterRecipes,recallMeal,weekIdeas,weekAdvice,mealFromText,regularForMeal,nutritionWeek,loadEquipment,plateFocus,lighterLoad,catalogSearch,portionWeight,dailyTargets,balancedRecipes,usualFoods,restTarget,setAdvice,alternatives,progression,capacity,stockView,completed,timed,loaded,timeline,allocation,supplies,serving,training,advice,compare,draw,inventory,library,prescription};
})(window);
