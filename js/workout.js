(function (global) {
  "use strict";

  let audioCtx = null;

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, durationSec, type, volume, delaySec) {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    const startAt = ctx.currentTime + (delaySec || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume || 0.14, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  }

  const VitaAudio = {
    milestone({soundEnabled,haptic,reduceMotion},target) {
      if(document.hidden)return "";
      const result=[];
      if(soundEnabled){
        try{
          if(ensureAudioContext()){
            playTone(740,.14,"sine",.065,0);
            playTone(988,.23,"sine",.06,.09);
            result.push("Sonido");
          }else result.push("Audio no disponible");
        }catch{result.push("Audio no disponible")}
      }
      if(haptic===true){
        let accepted=false;
        try{accepted=global.navigator.vibrate?.(25)}catch{}
        result.push(accepted?"Vibración":"Vibración no disponible");
      }
      const root=document.documentElement;
      if(!reduceMotion&&!root.classList.contains("still-world")&&root.dataset.quality!=="eco"&&
         !global.matchMedia("(prefers-reduced-motion: reduce)").matches&&target?.getClientRects().length&&target.animate){
        target.animate([{scale:"1"},{scale:"1.12",filter:"drop-shadow(0 0 8px var(--primary))"},{scale:"1"}],{duration:480,easing:"ease-out"});
        result.push("Animación");
      }
      return result.join(" · ")||"Solo aviso visual";
    },
    tick(enabled) {
      if (!enabled) return;
      playTone(660, 0.09, "sine", 0.1, 0);
    },
    go(enabled) {
      if (!enabled) return;
      playTone(880, 0.18, "triangle", 0.16, 0);
      playTone(1174, 0.22, "triangle", 0.16, 0.12);
    },
    rest(enabled) {
      if (!enabled) return;
      playTone(523, 0.18, "sine", 0.14, 0);
      playTone(392, 0.22, "sine", 0.12, 0.14);
    },
    waterChime(enabled) {
      if (!enabled) return;
      playTone(587, 0.16, "sine", 0.13, 0);
      playTone(880, 0.28, "sine", 0.14, 0.16);
    },
    victory(enabled) {
      if (!enabled) return;
      playTone(523, 0.14, "triangle", 0.15, 0);
      playTone(659, 0.14, "triangle", 0.15, 0.12);
      playTone(784, 0.14, "triangle", 0.15, 0.24);
      playTone(1046, 0.35, "triangle", 0.18, 0.36);
    }
  };

  function buildTimeline(routine) {
    const timeline = [];
    const exercises = routine.exercises || [];
    const restValue=(v,fallback)=>v===0||v==="0"?0:Number(v)||fallback;
    const restSec = Math.max(0,restValue(routine.restSec,15));
    if (routine.format === "sets") {
      exercises.forEach((ex, exerciseIndex) => {
        const sets = Math.min(10, Math.max(1, Number(ex.sets) || Number(routine.rounds) || 3));
        for (let setNumber = 1; setNumber <= sets; setNumber += 1) {
          timeline.push({ type:"work", exerciseIndex, setNumber, setCount:sets, title:ex.name, cue:"Serie " + setNumber + "/" + sets + " · " + (ex.reps || "repeticiones controladas") + ". " + (ex.cue || "Mantén técnica estable."), seconds:Math.max(30, Math.min(180, Number(ex.workSec) || Number(routine.workSec) || 75)) });
          const hasNext = setNumber < sets || exerciseIndex < exercises.length - 1;
          if (hasNext) {
            const rest=restValue(ex.restSec,setNumber===sets?restValue(routine.transitionRestSec,restSec):restSec);
            if(rest<=0)continue;
            timeline.push({ type:"rest", exerciseIndex, setNumber, setCount:sets, title:setNumber === sets ? "Cambio de ejercicio" : "Descanso entre series", cue:"Descansa el tiempo indicado. Pulsa Siguiente si ya estás listo; no aceleres la próxima serie.", seconds:Math.max(30, Math.min(300, rest)) });
          }
        }
      });
      if(exercises.some(e=>e.kind==="pair")){
        const paired=[];
        for(let i=0;i<exercises.length;i++){
          const group=timeline.filter(x=>x.exerciseIndex===i);
          if(exercises[i].kind==="pair"&&exercises[i+1]?.kind==="normal"&&exercises[i].sets===exercises[i+1].sets){
            const next=timeline.filter(x=>x.exerciseIndex===i+1);
            for(const step of group.filter(x=>x.type==="work")){
              paired.push(step,...next.filter(x=>x.setNumber===step.setNumber));
            }
            i++;
          }else paired.push(...group);
        }
        return paired;
      }
      return timeline;
    }
    if (routine.format === "circuit") {
      const rounds = Math.min(10, Math.max(1, Number(routine.rounds) || 3));
      for (let roundNumber = 1; roundNumber <= rounds; roundNumber += 1) {
        exercises.forEach((ex, exerciseIndex) => {
          timeline.push({ type:"work", exerciseIndex, roundNumber, roundCount:rounds, title:ex.name, cue:"Ronda " + roundNumber + "/" + rounds + " · " + (ex.reps || "ritmo controlado") + ". " + (ex.cue || "Mantén técnica sólida."), seconds:Math.max(10, Math.min(180, Number(ex.seconds) || 40)) });
          const hasNext = exerciseIndex < exercises.length - 1 || roundNumber < rounds;
          if (hasNext) {
            const isRoundEnd = exerciseIndex === exercises.length - 1;
            const rest=restValue(isRoundEnd?routine.roundRestSec:ex.restSec,restSec);
            if(rest<=0)return;
            timeline.push({ type:"rest", exerciseIndex, roundNumber, roundCount:rounds, title:isRoundEnd ? "Descanso entre rondas" : "Descanso de estación", cue:isRoundEnd ? "Recupera antes de iniciar la siguiente ronda." : "Respira y prepárate para la próxima estación.", seconds:Math.max(10, Math.min(300, rest)) });
          }
        });
      }
      return timeline;
    }
    exercises.forEach((ex, idx) => {
      timeline.push({ type:"work", exerciseIndex:idx, title:ex.name, cue:ex.cue || "Mantén buena técnica y respiración constante.", seconds:Math.max(5, Number(ex.seconds) || 30) });
      if (idx < exercises.length - 1 && restSec > 0) timeline.push({ type:"rest", exerciseIndex:idx, title:"Descanso activo", cue:"Inhala profundo, hidrátate y prepárate para el siguiente ejercicio.", seconds:restSec });
    });
    return timeline;
  }
  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function createWorkoutController(callbacks) {
    let selectedRoutine = null;
    let timeline = [];
    let duration=0;
    let timerId = null;
    let elapsedSec = 0;
    let anchorAt = null;
    let status = "idle";
    let sessionId = null;
    let leaderId = null;
    let restoredOwner=false;
    const isLeader=()=>Boolean(leaderId && (leaderId===callbacks.clientInstanceId || restoredOwner));
    let lastStepIndex = -1;

    function stopInterval() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function getTotalDurationSec(routine) {
      return buildTimeline(routine).reduce((acc, s) => acc + s.seconds, 0);
    }

    // In sets, elapsedSec is the timeline cursor. Only explicit actions move it.
    let phaseSec=0, notified=false, ringSeconds=null;
    const gym=()=>selectedRoutine?.format==="sets";
    const drift=()=>status==="running" && anchorAt ? Math.max(0,(Date.now()-anchorAt)/1000):0;
    function adjustRest(delta,replace=false){
      const p=positionAt(elapsedSec);
      if(!gym() || status!=="running" || timeline[p.stepIndex]?.type!=="rest" || !Number.isFinite(delta))return;
      const left=Math.max(0,p.remainingSec-phaseSec-drift());
      const adjusted=Math.max(0,Math.min(600,replace?delta:left+delta));
      ringSeconds=Math.ceil(adjusted);
      phaseSec=p.remainingSec-adjusted;
      anchorAt=Date.now();
      emitRender();
      announceSessionChange();
    }
    function currentElapsed() {
      if(gym())return elapsedSec;
      return status === "running" && anchorAt
        ? elapsedSec + Math.max(0, (Date.now() - anchorAt) / 1000)
        : elapsedSec;
    }

    function positionAt(elapsed) {
      let cursor = 0;
      for (let i = 0; i < timeline.length; i += 1) {
        const end = cursor + timeline[i].seconds;
        if (elapsed < end || i === timeline.length - 1) {
          return { stepIndex: i, remainingSec: Math.max(0, end - elapsed), stepTotalSec: timeline[i].seconds };
        }
        cursor = end;
      }
      return { stepIndex: 0, remainingSec: 0, stepTotalSec: 1 };
    }

    let entries={};
    function exerciseLogs(){
      if(!gym()||!Object.keys(entries).length)return [];
      return selectedRoutine.exercises.map((ex,index)=>{
        const sets=timeline.filter(s=>s.type==="work"&&s.exerciseIndex===index).map(s=>{
          const item=entries[index+"-"+s.setNumber];
          const valid=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max?v:null;
          return {reps:valid(item?.reps,9999),loadKg:valid(item?.loadKg,1000),rir:valid(item?.rir,10)};
        });
        return {exerciseKey:index+":"+ex.name,exerciseName:ex.name,targetReps:ex.reps||null,techniqueOk:false,sets};
      }).filter(log=>log.sets.some(s=>s.reps>0));
    }
    function snapshot() {
      return {
        routineId: selectedRoutine ? selectedRoutine.id : null,
        status,
        ...(gym()?{phaseSec,entries:{...entries}}:{}),
        elapsedSec: Math.min(duration,elapsedSec),
        anchorAt: status === "running" ? anchorAt : null,
        sessionId,
        leaderId,
        updatedAt: Date.now()
      };
    }

    function announceSessionChange() {
      if (typeof callbacks.onSessionChange === "function") callbacks.onSessionChange(snapshot());
    }

    function selectRoutine(routine, options = {}) {
      stopInterval();
      selectedRoutine = routine;
      timeline = buildTimeline(routine);
      duration=timeline.reduce((total,step)=>total+step.seconds,0);
      entries={}; phaseSec=0; ringSeconds=null; notified=false; elapsedSec = 0;
      anchorAt = null;
      status = "idle";
      sessionId = null;
      leaderId = null;
      restoredOwner=false;
      lastStepIndex = -1;
      emitRender();
      if (!options.silent) announceSessionChange();
    }

    function emitRender() {
      const totalSec = duration;
      const elapsed = currentElapsed();
      if (status === "running" && totalSec > 0 && elapsed >= totalSec) {
        finishRoutine();
        return;
      }
      const position = positionAt(elapsed);
      const { stepIndex, stepTotalSec } = position;
      const recovery=gym() && timeline[stepIndex]?.type==="rest";
      const remainingSec=recovery?Math.ceil(Math.max(0,position.remainingSec-phaseSec-drift())):position.remainingSec;
      if(recovery && ringSeconds===null)ringSeconds=Math.ceil(Math.max(0,position.remainingSec-phaseSec));
      const ready=recovery && remainingSec===0;
      // A restored timer can already have announced this exact deadline.
      if(ready && !notified && status==="running" && isLeader() &&
         callbacks.claimRestAlert?.(sessionId,stepIndex,Math.round(anchorAt+(position.remainingSec-phaseSec)*1000))!==false){
        VitaAudio.go(callbacks.isSoundEnabled());
        callbacks.onExerciseChange?.();
      }
      notified=ready;
      if (lastStepIndex !== -1 && stepIndex !== lastStepIndex) {
        const step = timeline[stepIndex];
        if (step?.type === "work") {
          VitaAudio.go(callbacks.isSoundEnabled());
          if (status === "running") callbacks.onExerciseChange?.();
        }
        else if (step) VitaAudio.rest(callbacks.isSoundEnabled());
      }
      lastStepIndex = stepIndex;
      const current = timeline[stepIndex] || null;
      let nextWork = null;
      for (let i = stepIndex + 1; i < timeline.length; i++) {
        if (timeline[i].type === "work") {
          nextWork = timeline[i];
          break;
        }
      }
      callbacks.onRender({
        routine: selectedRoutine,
        timeline,
        stepIndex,
        current,
        previousSet:gym()&&current?.setNumber>1?entries[current.exerciseIndex+"-"+(current.setNumber-1)]:null,
        lastSet:recovery?entries[current.exerciseIndex+"-"+current.setNumber]:null,
        restEndsAt:recovery && status==="running" && !ready ?
          (anchorAt||Date.now())+(position.remainingSec-phaseSec)*1000:null,
        restRir:gym()&&current?.type==="rest"?entries[current.exerciseIndex+"-"+current.setNumber]?.rir:null,
        nextWork,
        remainingSec,
        ready, stepTotalSec:recovery?Math.max(1,remainingSec,ringSeconds):stepTotalSec,
        totalRemainingSec: Math.max(0, totalSec - elapsed),
        status,
        elapsedSec: elapsed,
        sessionId,
        isSessionLeader: isLeader()
      });
    }

    function finishRoutine() {
      stopInterval();
      status = "done";
      elapsedSec = timeline.reduce((sum, item) => sum + item.seconds, 0);
      anchorAt = null;
      const totalSec = timeline.reduce((sum, item) => sum + item.seconds, 0);
      const mins = Math.max(1, Math.round(totalSec / 60));
      const burned = Math.max(10, Math.round((totalSec / 60) * (selectedRoutine.kcalPerMin || 7)));
      const points = selectedRoutine.pointsReward || 30;
      VitaAudio.victory(callbacks.isSoundEnabled());
      if (!leaderId || isLeader()) {
        callbacks.onComplete({ routine: selectedRoutine, minutes: mins, burnedKcal: burned, points, sessionId, exerciseLogs:exerciseLogs() });
        announceSessionChange();
      }
      emitRender();
    }

    function start() {
      if (!selectedRoutine || timeline.length === 0) return;
      if (status === "done") {
        entries={}; phaseSec=0; ringSeconds=null; notified=false; elapsedSec = 0;
        sessionId = null;
      }
      if (status === "running") return;
      if (status === "idle" || !sessionId) {
        sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        leaderId = callbacks.clientInstanceId;
        VitaAudio.go(callbacks.isSoundEnabled());
      }
      status = "running";
      anchorAt = Date.now();
      stopInterval();
      timerId = setInterval(() => {
        const position = positionAt(currentElapsed());
        if(gym() && timeline[position.stepIndex]?.type==="work")return;
        if (!gym() && position.remainingSec > 0 && position.remainingSec <= 3) {
          VitaAudio.tick(callbacks.isSoundEnabled());
        }
        emitRender();
      }, 1000);
      emitRender();
      announceSessionChange();
    }

    function pause() {
      if (status !== "running") return;
      if(gym())phaseSec+=drift();
      elapsedSec = currentElapsed();
      if(duration>0 && elapsedSec>=duration)return finishRoutine();
      anchorAt = null;
      stopInterval();
      status = "paused";
      emitRender();
      announceSessionChange();
    }

    function correctSet(id,index,entry) {
      if(!gym() || status!=="running" || !isLeader() || sessionId!==id ||
         positionAt(currentElapsed()).stepIndex!==index || timeline[index]?.type!=="rest")return false;
      const {reps,loadKg,rir}=entry||{};
      if(!Number.isInteger(reps)||reps<1||reps>9999||
         (loadKg!==null&&(!Number.isFinite(loadKg)||loadKg<0||loadKg>1000||Math.round(loadKg*100)/100!==loadKg))||
         (rir!==null&&(!Number.isInteger(rir)||rir<0||rir>10)))return false;
      const step=timeline[index];
      entries[step.exerciseIndex+"-"+step.setNumber]={reps,loadKg,rir};
      emitRender();
      announceSessionChange();
      return true;
    }

    function skip(entry) {
      if (!selectedRoutine || status === "done") return;
      const position = positionAt(currentElapsed());
      const endOfStep = timeline.slice(0, position.stepIndex + 1).reduce((sum, step) => sum + step.seconds, 0);
      if(gym() && status!=="running")return;
      phaseSec=0; ringSeconds=null;
      const step=timeline[position.stepIndex];
      if(gym()&&isLeader()&&step?.type==="work"&&entry?.reps>0){
        entries[step.exerciseIndex+"-"+step.setNumber]=entry;
      }
      elapsedSec = endOfStep;
      anchorAt = status === "running" ? Date.now() : null;
      lastStepIndex = -1;
      emitRender();
      if (status !== "done") announceSessionChange();
    }

    function reset() {
      if (!selectedRoutine) return;
      stopInterval();
      entries={}; phaseSec=0; ringSeconds=null; notified=false; elapsedSec = 0;
      anchorAt = null;
      status = "idle";
      sessionId = null;
      leaderId=null;
      restoredOwner=false;
      lastStepIndex = -1;
      emitRender();
      announceSessionChange();
    }

    function syncSession(remote, routine) {
      if (!remote || !routine || remote.routineId !== routine.id) return;
      const currentKey = `${sessionId || ""}:${status}:${Math.floor(currentElapsed())}:${leaderId || ""}`;
      const incomingElapsed = Number(remote.elapsedSec) || 0;
      const nextKey = `${remote.sessionId || ""}:${remote.status}:${Math.floor(incomingElapsed + (remote.status === "running" && remote.anchorAt ? (Date.now() - remote.anchorAt) / 1000 : 0))}:${remote.leaderId || ""}`;
      const phase=Number.isFinite(remote.phaseSec)?remote.phaseSec:0;
      if(selectedRoutine?.id===routine.id && (gym()
        ? sessionId===remote.sessionId && leaderId===remote.leaderId && status===remote.status && anchorAt===remote.anchorAt && elapsedSec===incomingElapsed && phaseSec===phase && JSON.stringify(entries)===JSON.stringify(remote.entries||{})
        : currentKey===nextKey))return;
      entries={...remote.entries};
      phaseSec=phase;ringSeconds=null;
      stopInterval();
      selectedRoutine = routine;
      timeline = buildTimeline(routine);
      duration=timeline.reduce((total,step)=>total+step.seconds,0);
      status = ["running", "paused", "done", "idle"].includes(remote.status) ? remote.status : "idle";
      elapsedSec = incomingElapsed;
      anchorAt = status === "running" ? Number(remote.anchorAt) || Date.now() : null;
      sessionId = remote.sessionId || null;
      leaderId = remote.leaderId || null;
      restoredOwner=Boolean(callbacks.ownsTimer?.(sessionId,leaderId));
      lastStepIndex = -1;
      if (status === "running") timerId = setInterval(emitRender, 1000);
      emitRender();
    }

    return {
      selectRoutine,
      start,
      pause,
      skip, correctSet, adjustRest, setRest:seconds=>adjustRest(seconds,true),
      reset,
      syncSession,
      getTotalDurationSec,
      getSelectedRoutineId: () => (selectedRoutine ? selectedRoutine.id : null)
    };
  }

  global.VitaAudio = VitaAudio;
  global.VitaWorkout = {
    createWorkoutController,
    formatMMSS,
    buildTimeline
  };
})(window);
