(function(global){
  "use strict";
  const $=id=>document.getElementById(id);
  const palettes={
    shadow:["Bosque lunar","#130d40","#967be4","#32245a","#ecddff"],
    royal:["Alcázar del sol","#341e32","#f6b35e","#633024","#fff1b4"],
    zen:["Lago de jade","#29706f","#e8f4c8","#205551","#c7e592"],
    pink:["Jardín de sakura","#ad6c99","#ffe3c1","#99547a","#ffd7ee"],
    pure:["Cumbres de cristal","#538eca","#f6fbff","#4d72ac","#fff"],
    cyber:["Ciudad orbital","#090f31","#0060bd","#101b47","#60f7ff"]
  };
  function scenery(id,sample){
    const host=sample||$("vista");
    if(!host||host.dataset.world===id)return;
    host.dataset.world=id;
    const [label,top,haze,rock,light]=palettes[id]||palettes.shadow;
    if(!sample&&Object.hasOwn(palettes,id))$("valley-title").textContent=label;
    const motifs={
      pink:'<path fill="#ffb4df" stroke="#fff0f9" d="M20 21Q-1-5 4 17Q5 23 14 23Q6 37 20 26Q35 37 26 23Q43 21 35 7Q28 6 20 21Z"/><path stroke="#752958" d="M20 18v10m0-10-4-5m4 5 4-5"/>',
      zen:'<path fill="#c1ecab" d="M3 25Q19 23 35 7Q34 30 3 25Z"/><path stroke="#467263" fill="none" d="M2 28Q21 24 31 12"/>',
      royal:'<path fill="#ffdb85" d="M20 0l4 15 13 5-13 3-4 17-4-17-13-3 13-5Z"/><circle cx="20" cy="20" r="10" fill="none" stroke="#fff2aa"/>',
      pure:'<path d="M1 20Q14 15 20 24Q23 12 38 12Q22 19 21 29Q15 21 1 20Z" fill="#384957"/>',
      cyber:'<g stroke="#96ffff" fill="none" stroke-width="2"><ellipse cx="20" cy="21" rx="18" ry="5"/><path d="M7 21L14 13H26L33 21"/><circle cx="20" cy="21" r="2"/></g>',
      shadow:'<path fill="#fbeb9a" d="M20 4l4 13 9 3-9 4-4 12-4-12-9-4 9-3Z"/><circle cx="20" cy="20" r="17" fill="#fffbbb" opacity=".16"/>'
    };
    if(!sample)$("world-sign").innerHTML='<svg viewBox="0 0 40 40">'+(motifs[id]||motifs.shadow)+'</svg>';
    const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
    const ridge='<path d="M0 62L33 38 56 51 112 19 152 51 176 36 221 64 250 35 278 47 330 22 400 59V145H0Z" fill="'+rock+'" opacity=".6"/>';
    const snow='<path fill="#fff" opacity=".79" d="M74 41l38-22 31 25-27-12-4 5-9-6zm205 6 51-25 37 19-33-9-7 5-8-4z"/>';
    const city=repeat(22,i=>{
      const y=13+(i*47%59);
      return '<g transform="translate('+i*19+' '+y+')"><path d="M0 120V3L6 0H17V120Z" fill="'+rock+'"/><path d="M4 8V40M10 10V17M14 5V26" stroke="'+light+'" stroke-width="1.3" opacity=".76"/></g>';
    });
    const castle=repeat(7,i=>{
      const y=12+Math.abs(i-3)*10+(i%2?0:9);
      return '<g transform="translate('+(128+i*22)+' '+y+')"><path fill="'+rock+'" d="M0 103V17H23V103M-3 18L11-5 26 18Z"/><path fill="'+light+'" d="M6 23h3v9H6zm8 0h3v9h-3zm-3-29v-7l14 3Z"/></g>';
    });
    const trees=repeat(32,i=>'<path fill="'+rock+'" opacity=".87" transform="translate('+(i*13)+' '+(60+i*13%23)+')" d="M0 0l-6 15h3l-9 14h6l-9 15H14L6 29h5L3 15h3Z"/>');
    const sakura=repeat(84,i=>'<circle cx="'+(i*41%121)+'" cy="'+(i*19%39+i*41%121*.23)+'" r="'+(4+i%9)+'" fill="'+["#da7fa8","#ffe2f4","#f697be","#ffb8ca"][i%4]+'"/>');
    const bamboo=repeat(6,i=>'<path d="M'+i*12+' 125l12-140m-8 80q2-25 23-30-15 6-23 30" fill="'+rock+'" stroke="'+rock+'" stroke-width="4"/>');
    const landmark={
      zen:'<path d="M216 34q27 10 50 0l-6 7h-4v37h-5V50h-20v28h-5V41h-5zm15 7v5h20v-5Z" fill-rule="evenodd"/><path d="M0 80Q81 61 179 79T400 74V135H0Z" opacity=".6"/>',
      pink:'<path d="M100 85Q200 10 300 85v9Q200 29 100 94Z"/><path d="M110 76v-12M140 58V46M170 47V35M200 43V31M230 47V35M260 58V46M290 76V64M110 64Q200 0 290 64" fill="none" stroke="currentColor" stroke-width="3"/>',
      shadow:'<path d="M256 83V46l14-24 14 24v37Z"/><path fill="#ffe9a4" d="M267 59V49q3-6 6 0v10Z"/><path fill="#ffe9a4" opacity=".25" d="M270 52L173 30v24Z"/>'
    };
    const edge=id==="pink"?sakura:id==="zen"?bamboo:"";
    const stars=repeat(27,i=>'<circle cx="'+(i*131%400)+'" cy="'+((i*i*7+13*i+9)%51)+'" r="'+(i%3*.45+.45)+'"/>');
    host.innerHTML='<svg viewBox="0 0 400 135" preserveAspectRatio="none" aria-hidden="true">'+
      '<defs><linearGradient id="horizon" x2="0" y2="1"><stop stop-color="'+top+'"/><stop offset=".67" stop-color="'+haze+'"/></linearGradient></defs>'+
      '<path fill="url(#horizon)" d="M0 0H400V135H0Z"/><g fill="'+light+'">'+stars+
      '<circle cx="201" cy="32" r="31" opacity=".16"/><circle cx="201" cy="32" r="22" opacity=".22"/><circle cx="201" cy="32" r="15"/></g>'+
      (id==="cyber"?city:ridge+(id==="royal"?castle:id==="pure"?snow:trees))+
      '<g fill="'+rock+'" color="'+rock+'">'+(landmark[id]||"")+'</g>'+
      '<g class="bough">'+edge+'<g transform="translate(400 0) scale(-1 1)">'+edge+'</g></g></svg>';
  }
  const foods=[
    [/avena|arroz|trigo|harina|pasta|pan|cereal|quinoa/i,"Cereales","#e4ae52","M20 35V9m0 9Q8 16 12 9q7 0 8 9m0 6q1-9 9-10 1 9-9 10m0 5Q9 28 10 19q9 1 10 10m0-17Q15 6 20 2q6 5 0 10"],
    [/leche|queso|yogur|kéfir/i,"Lácteos","#80b9ec","M10 34V14l5-8h12l4 8v20Zm0-20h21m-7 0v20M15 6h12M13 21h7v6h-7Z"],
    [/pollo|pescado|carne|huevo|atun|atún|tofu|lenteja|frijol/i,"Proteínas","#ec9378","M20 5C12 5 7 22 9 28s18 10 22 0S27 5 20 5ZM24 24a4 4 0 1 1-8 0 4 4 0 1 1 8 0"],
    [/tomate|pera|manzana|banana|fruta|zanahoria|papa|uva|aguacate|espinaca|cebolla|limón|naranja|plátano/i,"Frutas y verduras","#79c58e","M20 14C4 5 4 34 16 34l4-1 4 1C36 34 36 5 20 14ZM20 14Q19 5 29 5q-1 8-9 9l-4-9"],
    [/.*/,"Otros","#b39ae6","M10 9h20V5H10Zm1 0q2 4-1 8v16q10 3 20 0V17q-3-4-1-8M11 18h18M11 28h18"]
  ];
  const category=name=>foods.find(([re])=>re.test(name));
  function illustrate(node,name){
    const [,label,color,path]=category(name);
    const art=document.createElement("span");
    art.className="food-art";art.title=label+" · estimado por nombre";
    art.innerHTML='<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="'+color+'" opacity=".24"/><path d="'+path+'" fill="'+color+'" stroke="#433943" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    node.prepend(art);
  }
  function muscles(){
    const targets=[
      ["Pecho","M32 38Q42 32 49 38V50L33 48ZM51 38Q59 33 68 38L67 48 51 50Z"],
      ["Hombros","M34 30L22 35 19 47 31 42ZM66 30L78 35 81 47 69 42Z"],
      ["Tríceps","M120 49L130 45 125 65 115 66ZM182 49L172 45 177 65 187 66Z"],
      ["Pantorrillas","M134 131Q142 126 146 131L144 151H138ZM168 131Q160 126 156 131L158 151H164Z"],
      ["Bíceps","M19 49L29 45 24 65 14 66ZM81 49L71 45 76 65 86 66Z"],
      ["Cuádriceps","M30 86L48 90 43 126 33 126ZM70 86L52 90 57 126 67 126Z"],
      ["Espalda","M137 37L151 43 165 37 162 62 151 71 140 62Z"],
      ["Glúteos","M133 78Q150 72 169 78L170 91Q159 99 151 92 142 99 132 91Z"],
      ["Cadena posterior","M134 97L149 98 145 127 136 125ZM168 97L153 98 157 127 166 125Z"]
    ];
    const outline='<circle cx="50" cy="15" r="11"/><path d="M43 25L22 33 13 65 7 89 13 91 30 53 34 69 28 86 32 128 36 164H45L44 128 50 101 56 128 55 164H64L68 128 72 86 66 69 70 53 87 91 93 89 87 65 78 33 57 25Z"/>';
    const svg=$("body-map"),select=$("coach-muscle");
    svg.innerHTML='<g fill="currentColor" opacity=".22">'+outline+'<g transform="translate(101)">'+outline+'</g></g>'+targets.map(([name,path])=>'<path data-muscle="'+name+'" d="'+path+'"><title>'+name+'</title></path>').join("");
    function reflect(){
      for(const el of svg.querySelectorAll("path[data-muscle]")){
        const group=el.dataset.muscle;
        el.classList.toggle("chosen",group===select.value);
        el.classList.toggle("available",[...select.options].some(o=>o.value===group));
      }
      $("body-label").textContent=select.value||"Elige una zona o usa el selector.";
    }
    svg.onclick=e=>{
      const group=e.target.dataset.muscle;
      if(!group)return;
      if(![...select.options].some(o=>o.value===group)){
        $("body-label").textContent=group+" · Sin ejercicios clasificados.";return;
      }
      select.value=select.value===group?"":group;
      select.dispatchEvent(new Event("change"));
    };
    select.addEventListener("change",reflect);
    $("muscle-fold").ontoggle=reflect;
    new MutationObserver(reflect).observe(select,{childList:true});
  }
  function profile(s){
    const host=$("level-tree"),level=VitaCompanion.getStageInfo(s.companion.xp).current.level;
    host.replaceChildren();
    for(const stage of VitaCompanion.STAGES){
      const li=document.createElement("li");
      li.textContent=stage.name+" · "+stage.minXp+" XP";
      if(stage.level<=level)li.className="earned";
      if(stage.level===level){li.setAttribute("aria-current","step");li.append(" · Ahora")}
      host.append(li);
    }
    const now=new Date(), origin=new Date(now.getFullYear(),now.getMonth(),1);
    const sessions=VitaInsights.completed(s.routineSessions||[]);
    const cursor=new Date(origin);
    function draw(){
      const month=cursor.getMonth(),year=cursor.getFullYear(),days=new Map();
      for(const entry of sessions){
        const d=new Date(entry.completedAt);
        if(d.getMonth()!==month||d.getFullYear()!==year)continue;
        const rows=days.get(d.getDate())||[];
        rows.push(entry.routineName||"Sesión completada");
        days.set(d.getDate(),rows);
      }
      $("month-next").disabled=+cursor>=+origin;
      $("month-back").disabled=year<=1900;
      $("month-title").textContent=cursor.toLocaleDateString("es",{month:"long",year:"numeric"});
      const summary=$("month-days"),detail=$("day-sessions");
      const records=new Map((s.dailyHistory||[]).map(row=>[row.date,row]));
      const key=d=>[year,String(month+1).padStart(2,"0"),String(d).padStart(2,"0")].join("-");
      if(+cursor===+origin)records.set(key(now.getDate()),{
        waterMl:s.water.currentMl,habitsDone:s.habits.filter(h=>h.done).length,habitsTotal:s.habits.length,workouts:s.workoutsCompletedToday
      });
      let selected=null;
      const sessionCount=[...days.values()].reduce((n,list)=>n+list.length,0);
      for(let d=1;d<=new Date(year,month+1,0).getDate();d++){
        const row=records.get(key(d));
        if(!row)continue;
        const items=days.get(d)||[];
        if(!items.length&&row.workouts>0)items.push(row.workouts+" ses.");
        if(row.waterMl>0)items.push(row.waterMl+" ml de agua");
        if(row.habitsDone>0)items.push(row.habitsDone+" de "+row.habitsTotal+" hábitos");
        if(items.length)days.set(d,items);
      }
      $("month-score").textContent=(days.size===1?"1 día":days.size+" días")+" con actividad"+(sessionCount?" · "+sessionCount+(sessionCount===1?" sesión":" sesiones"):"");
      $("month-today").hidden=+cursor===+origin;
      detail.textContent=days.size?"Toca un día marcado":"Sin registros este mes";
      summary.replaceChildren();
      for(let d=1;d<=new Date(year,month+1,0).getDate();d++){
        const rows=days.get(d),cell=document.createElement(rows?"button":"span");
        if(d===1)cell.style.gridColumnStart=(cursor.getDay()+6)%7+1;
        cell.textContent=d;
        if(rows){
          cell.className="earned";
          cell.type="button";
          cell.setAttribute("aria-label",d+" · "+rows.join(" · "));
          cell.setAttribute("aria-pressed","false");
          selected=cell;
          cell.onclick=()=>{
            summary.querySelectorAll("button").forEach(btn=>btn.setAttribute("aria-pressed",String(btn===cell)));
            detail.textContent=d+" · "+rows.join(" · ");
          };
        }
        if(+cursor===+origin&&d===now.getDate())cell.setAttribute("aria-current","date");
        summary.append(cell);
      }
      selected?.click();
    }
    $("month-today").onclick=()=>{cursor.setTime(+origin);draw();$("month-back").focus()};
    $("month-back").onclick=()=>{cursor.setMonth(cursor.getMonth()-1);draw()};
    $("month-next").onclick=()=>{cursor.setMonth(cursor.getMonth()+1);draw()};
    draw();
  }
  const lookKey=()=>"lumina-portrait:"+VitaStore.localScope();
  const options=["skin","hair","cut","coat","gear"];
  function portrait([skin,hair,cut,coat,gear]){
    const face=["#ffddbd","#d99764","#a56144","#683a31"][skin];
    const locks=["#281c32","#814532","#f5cb75","#c8b5f3","#398677"][hair];
    const cloth=["#744adc","#187661","#a53966","#295fba","#673819"][coat];
    const style=[
      "M25 60Q10 19 55 14Q98 5 105 61L90 56L78 34Q63 54 34 52L31 64Z",
      "M22 76Q6 47 28 21L20 16L42 19L53 5L55 16Q90 2 100 32L108 25L102 56L91 63L84 44L82 51L67 32Q60 48 49 52L50 40L34 54L30 68Z",
      "M20 90Q-1 20 48 15Q91-3 107 40L110 92L95 84L91 50Q58 44 50 27Q47 44 31 54L33 83Z"
    ][cut];
    const ornament=[
      "",
      '<path d="M31 33L25 10L46 24L63 4L79 24L100 10L94 33Q63 27 31 33Z" fill="#ffcb5e" stroke="#733d40" stroke-width="2"/><path fill="#ab477c" d="M63 12l6 8-6 7-6-7Z"/>',
      '<g fill="none" stroke="#ffe59c" stroke-width="3"><circle cx="47" cy="65" r="13"/><circle cx="79" cy="65" r="13"/><path d="M60 63h6M34 62l-8-4m66 4 8-4"/></g>',
      '<g fill="#ffcfe2" stroke="#c33e76"><circle cx="93" cy="32" r="6"/><circle cx="99" cy="38" r="6"/><circle cx="88" cy="40" r="6"/><circle cx="94" cy="38" r="4" fill="#ffc74f"/></g>'
    ][gear];
    return `<svg viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="63" fill="#232044"/><circle cx="64" cy="64" r="56" stroke="#f8da94" fill="${cloth}" stroke-dasharray="3 5"/><path d="M20 108Q26 85 63 85T108 108Q65 147 20 108" fill="${locks}"/><path d="M20 107Q42 82 65 95Q86 82 108 107Q70 144 20 107" fill="${cloth}"/><g fill="${face}"><ellipse cx="64" cy="59" rx="37" ry="39"/><circle cx="30" cy="67" r="8"/><circle cx="97" cy="67" r="8"/></g><path fill="${locks}" d="${style}"/><path d="M39 55q7-4 14-1m19 0q7-4 14 1" stroke="#482938" stroke-width="3" stroke-linecap="round" fill="none"/>${[47,79].map(x=>`<ellipse cx="${x}" cy="65" rx="5" ry="7" fill="#261d34"/><circle cx="${x-1}" cy="62" r="2" fill="white"/><ellipse cx="${x}" cy="76" rx="7" ry="3" fill="#ef5370" opacity=".4"/>`).join("")}<path d="M56 81Q63 88 71 81" fill="none" stroke="#602a37" stroke-width="2.7" stroke-linecap="round"/><path d="M28 100l35 12 37-12" fill="none" stroke="#ffe392" stroke-width="3"/><path d="M63 102l8 9-8 10-8-10Z" fill="#ffdd83"/>${ornament}</svg>`;
  }
  function avatar(){
    const enabled=$("hero-enable");
    if(!enabled)return;
    const values=options.map(k=>$("hero-"+k).selectedIndex);
    const svg=portrait(values);
    $("hero-preview").innerHTML=svg;
    for(const id of ["my-avatar","profile-face"]){
      const node=$(id);
      node.classList.toggle("wearing",enabled.checked);
      if(enabled.checked)node.innerHTML=svg;
      else if(node.querySelector("svg"))node.textContent=$("identity-avatar").value||VitaStore.loadState().personalProfile?.avatar||"🌱";
    }
  }
  function wardrobe(){
    const enable=$("hero-enable");
    const fields=options.map(k=>$("hero-"+k));
    for(const field of fields)field.previewOption=index=>portrait(fields.map(s=>s===field?index:s.selectedIndex));
    const load=()=>{
      let saved;
      try{saved=JSON.parse(localStorage.getItem(lookKey()))}catch{}
      enable.checked=saved?.active===true;
      fields.forEach((field,i)=>{
        const v=saved?.values?.[i];
        field.selectedIndex=Number.isInteger(v)&&v>=0&&v<field.options.length?v:0;
      });
      avatar();
    };
    $("wardrobe").addEventListener("change",()=>{
      avatar();
      try{localStorage.setItem(lookKey(),JSON.stringify({active:enable.checked,values:fields.map(x=>x.selectedIndex)}))}
      catch{$("hero-note").textContent="Solo disponible durante esta sesión."}
    });
    load();
    global.addEventListener("vitaquest:profile-selected",load);
  }
  function tour(read){
    const pages=[
      ["Tu mapa","Toca un lugar del valle para entrar. En Menú puedes buscar una función y fijarla como favorita.","Ver destinos","explore"],
      ["Tu despensa","Añade alimentos y revisa los lotes que vencen pronto. Registrar una compra y consumirla son acciones distintas.","Abrir despensa","direct-stock"],
      ["A tu ritmo","En fuerza tú terminas cada serie y el reloj mide el descanso. En los circuitos el reloj marca los cambios.","Ver rutinas","today-workout"],
      ["Un registro rápido","Con Registrar puedes anotar agua, comida o un hábito. Abrir el menú no cambia tu progreso.","Ver opciones","log-now"],
      ["El hogar de Lumi","En Santuario puedes decorar el refugio y explorar las siete evoluciones. El árbol crece con la experiencia de tu mascota.","Ir al santuario","ce-home"]
    ];
    const dialog=$("walkthrough");
    let i=0;
    function draw(){
      const [title,hint,label]=pages[i];
      $("walk-progress").max=pages.length;
      $("walk-progress").value=i+1;
      $("walk-scene").dataset.stop=String(i);
      $("walk-title").textContent=title;
      $("walk-step").textContent=(i+1)+" de "+pages.length;
      $("walk-hint").textContent=hint;
      $("walk-open").textContent=label;
      $("walk-back").disabled=i===0;
      $("walk-next").textContent=i===pages.length-1?"Terminar":"Siguiente";
    }
    const invite=$("walk-invite"),key=()=>"vq.walk.v2."+global.VitaStore.localScope();
    function restore(){
      try{invite.hidden=localStorage.getItem(key())==="seen"}catch{invite.hidden=false}
    }
    function dismiss(){
      invite.hidden=true;
      try{localStorage.setItem(key(),"seen")}catch{}
    }
    restore();
    global.addEventListener("vitaquest:profile-selected",()=>{dialog.close();restore()});
    $("walk-hide").onclick=()=>{dismiss();$("find-place").focus()};
    $("walk-start").onclick=$("walk").onclick=()=>{
      dismiss();
      $("guide").close();$("atlas").close();
      const c=read().companion;
      $("walk-lumi").innerHTML=global.VitaCompanion.renderSvg(c.xp,c.palette,"walk",{species:c.species,accessory:c.accessory});
      i=0;draw();dialog.showModal();dialog.scrollTop=0;
    };
    $("walk-open").onclick=()=>{dialog.close();$(pages[i][3]).click()};
    $("walk-back").onclick=()=>{if(i>0)i--;draw()};
    $("walk-next").onclick=()=>{if(i===pages.length-1)return dialog.close();i++;draw()};
  }
  function orbit(stage){
    const host=$("pet-orbit");
    if(host.dataset.stage===String(stage))return;
    host.dataset.stage=stage;
    const rays=Array.from({length:stage},(_,i)=>{
      const angle=(i-(stage-1)/2)*24;
      return '<path transform="rotate('+angle+' 60 60)" d="M60 3l2 7 5 2-5 2-2 7-2-7-5-2 5-2Z"/>';
    }).join("");
    host.innerHTML='<svg viewBox="0 0 120 120" fill="#fff0aa">'+
      (stage>=3?'<path d="M16 63A44 44 0 0 1 104 63" fill="none" stroke="#ffe592" stroke-dasharray="2 4"/>':'')+
      (stage>=5?'<path d="M19 67Q0 55 1 35L27 51M101 67Q120 55 119 35L93 51" opacity=".7"/>':'')+
      rays+'</svg>';
  }
  // Decorations belong to the destination, not the selected skin.
  function roomDetails(){
    const details={
      workouts:'<path fill="#ffcc74" d="M0 0Q9-9 5-16Q16-10 13 0Q20-4 20-10Q27 3 13 11Q5 14 0 0"/><path fill="#fff8c4" d="M7 5Q14-4 12-7Q20 2 13 9Z"/>',
      calories:'<path d="M0 10Q-7 5 0-2T2-14M9 11Q4 6 10 0T12-9M17 10Q14 4 20 0" fill="none" stroke="#fff6db" stroke-width="2" stroke-linecap="round"/>',
      habits:'<g stroke="#aefff8" fill="#64dcec55"><circle r="4"/><circle cx="9" cy="-12" r="2"/><circle cx="-8" cy="-19" r="3"/></g>',
      companion:'<path d="M0-10L3-2 10 0 3 2 0 10-3 2-10 0-3-2ZM13-19L15-14 20-12 15-10 13-5 11-10 6-12 11-14Z" fill="#ffe29a"/>'
    };
    for(const [room,art] of Object.entries(details)){
      const hall=$("tab-"+room).querySelector(".hall-art");
      if(!hall)continue;
      const g=document.createElementNS("http://www.w3.org/2000/svg","g");
      g.setAttribute("class","room-detail");
      g.innerHTML=art;
      hall.append(g);
    }
  }
  function valleyWeather(root,valley){
    const key=()=>"ecos-weather:"+VitaStore.localScope();
    const pick=$("weather-choice"),dialog=$("weather-room"),toggle=$("weather-open");
    const names={bloom:"Floración",sun:"Verano",amber:"Otoño",snow:"Invierno",rain:"Lluvia",clear:"Despejado"};
    const icons={bloom:"✿",sun:"☀",amber:"❧",snow:"❄",rain:"☂",clear:"◇"};
    const layer=document.createElement("div");
    layer.className="season-art";
    layer.setAttribute("aria-hidden","true");
    valley.insertBefore(layer,$("world-sign"));
    function paint(){
      const now=new Date(),season=["snow","bloom","sun","amber"][Math.floor(((now.getMonth()+1)%12)/3)];
      const forecast=[season,"clear",now.getHours()<6?"clear":season,season==="snow"?"snow":"rain",season,"clear"];
      const phase=pick.value==="live"?forecast[(now.getDate()+Math.floor(now.getHours()/2))%6]:pick.value||season;
      root.dataset.weather=phase;
      toggle.textContent=icons[phase];
      toggle.setAttribute("aria-label","Paisaje · "+names[phase]);
      $("weather-status").textContent=names[phase]+(pick.value==="live"?" · cambia cada dos horas":pick.value?" · elegido por ti":" · calendario del valle");
      layer.replaceChildren();
      if(phase==="clear")return;
      const colors={bloom:["#82405d","#ff95bb","#ffe3da"],sun:["#285944","#8ccc63","#fff8a2"],amber:["#913b36","#f88b39","#ffdb67"],snow:["#426596","#addefe","#fff"],rain:["#21495a","#468b8c","#b4e8df"]}[phase];
      // Fixed positions keep the canopy stable when a profile redraws.
      let branches="";
      for(let i=0;i<36;i++){
        const x=(i*37)%86,y=8+((i*23)%33)+x*.55;
        branches+=`<g transform="translate(${x} ${y}) rotate(${i*67})"><ellipse rx="11" ry="5" fill="${colors[i%2]}"/><path d="M-9 0Q1-8 11 0Q1 0-9 0" fill="${colors[2]}" opacity=".68"/></g>`;
      }
      const edge=`<path d="M-4 12Q23 39 90 72M8 26L37 70M43 53L68 41" fill="none" stroke="#412f47" stroke-width="5"/>${branches}`;
      layer.innerHTML=`<svg viewBox="0 0 360 110" preserveAspectRatio="none"><g>${edge}</g><g transform="translate(360 4) scale(-.87 .89)">${edge}</g></svg>`;
      for(let i=0;i<(phase==="rain"?30:15);i++){
        const dot=document.createElement("i");
        dot.style.cssText=`left:${(i*37+4)%100}%;top:${(i*29+13)%78}%;background:${colors[2]};animation-delay:-${i*.73}s;--tilt:${i%2?18:-17}px`;
        layer.append(dot);
      }
    }
    const garden=$("garden-choice");
    garden.onchange=()=>{
      $("living-garden").classList.toggle("concealed",!garden.checked);
      try{localStorage.setItem(key()+":garden",garden.checked?"on":"off")}
      catch{$("weather-status").textContent+=" · solo esta sesión"}
    };
    function restore(){
      try{garden.checked=localStorage.getItem(key()+":garden")!=="off"}catch{garden.checked=true}
      $("living-garden").classList.toggle("concealed",!garden.checked);
      try{pick.value=localStorage.getItem(key())||""}catch{pick.value=""}
      if(pick.selectedIndex<0)pick.value="";
      paint();
    }
    restore();
    toggle.onclick=()=>dialog.showModal();
    $("arc-climate").onclick=()=>dialog.showModal();
    let slot=Math.floor(Date.now()/60000);
    setInterval(()=>{
      const next=Math.floor(Date.now()/60000);
      if(next!==slot&&!document.hidden&&pick.value==="live"&&new Date().getMinutes()===0)paint();
      slot=next;
    },30000);
    pick.onchange=()=>{
      paint();
      try{localStorage.setItem(key(),pick.value)}catch{$("weather-status").textContent+=" · solo esta sesión"}
    };
    global.addEventListener("vitaquest:profile-selected",restore);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(!pick.value||pick.value==="live"))paint()});
  }
  function bind(read){
    tour(read);
    wardrobe();
    muscles();
    for(const [,name] of foods)$("stock-kind").add(new Option(name,name));
    $("stock-shelf").onclick=()=>{
      const use=$("pantry-list").classList.toggle("shelves");
      $("stock-shelf").setAttribute("aria-pressed",String(use));
      $("stock-shelf").textContent=use?"Ver lista":"Ver estantería";
    };
    const root=document.documentElement, valley=document.querySelector(".valley");
    const reduce=matchMedia("(prefers-reduced-motion: reduce)");
    valleyWeather(root,valley);
    roomDetails();
    const energy=$("eco-mode"),key=()=>"lumina-eco:"+VitaStore.localScope();
    function update(){
      root.classList.toggle("still-world",energy.checked||document.hidden||reduce.matches||root.dataset.motion==="reduced"||!!navigator.connection?.saveData);
      if(root.classList.contains("still-world"))$("vista").style.transform="";
    }
    const quiet=$("quiet-valley"), paths=$("valley-paths"), pref=()=>"lumina-quiet:"+VitaStore.localScope();
    const places=[...valley.querySelectorAll(".place")];
    for(const place of places){
      const button=document.createElement("button");
      button.type="button";
      button.textContent=place.textContent;
      button.onclick=()=>place.click();
      paths.append(button);
    }
    function layout(){
      root.classList.toggle("quiet-valley",quiet.checked);
      paths.hidden=!quiet.checked;
    }
    quiet.onchange=()=>{
      layout();
      try{localStorage.setItem(pref(),quiet.checked?"1":"0")}catch{$("eco-result").textContent="Solo para esta sesión."}
    };
    const style=$("pet-style"),styleKey=()=>"lumina-character:"+VitaStore.localScope();
    style.onchange=()=>{try{localStorage.setItem(styleKey(),style.value)}catch{$("eco-result").textContent="Solo para esta sesión."}};
    const time=$("world-time"),clockKey=()=>"lumina-sky:"+VitaStore.localScope();
    time.onchange=()=>{try{localStorage.setItem(clockKey(),time.value)}catch{$("eco-result").textContent="Solo para esta sesión."}};
    function load(){
      try{style.value=localStorage.getItem(styleKey())||"friend"}catch{style.value="friend"}
      if(style.selectedIndex<0)style.value="friend";
      try{time.value=localStorage.getItem(clockKey())||""}catch{time.value=""}
      if(time.selectedIndex<0)time.value="";
      global.dispatchEvent(new CustomEvent("lumina:light"));
      try{quiet.checked=localStorage.getItem(pref())==="1"}catch{quiet.checked=false}
      layout();
      try{energy.checked=localStorage.getItem(key())==="1"}catch{energy.checked=false}
      update();
    }
    energy.onchange=()=>{
      update();
      try{localStorage.setItem(key(),energy.checked?"1":"0")}catch{$("eco-result").textContent="Solo para esta sesión."}
    };
    load();
    global.addEventListener("vitaquest:profile-selected",load);
    document.addEventListener("visibilitychange",update);
    reduce.addEventListener?.("change",update);
    const sync=()=>{scenery(root.dataset.skin||"shadow");update()};
    new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:["data-skin","data-motion"]});
    sync();
    let visible=true,frame=0;
    if(global.IntersectionObserver)new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      valley.classList.toggle("offscreen",!visible);
    }).observe(valley);
    global.addEventListener("scroll",()=>{
      if(frame||!visible||root.classList.contains("still-world"))return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const offset=Math.max(0,-valley.getBoundingClientRect().top);
        valley.style.setProperty("--depth",Math.min(14,offset*.09)+"px");
      });
    },{passive:true});
    valley.addEventListener("pointermove",e=>{
      if(e.pointerType!=="mouse"||root.classList.contains("still-world"))return;
      const rect=valley.getBoundingClientRect();
      $("vista").style.transform="translateX("+((e.clientX-rect.left)/rect.width-.5)*12+"px)";
    });
    valley.addEventListener("pointerleave",()=>{$("vista").style.transform=""});
    document.addEventListener("keydown",e=>{
      if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
         e.target.closest("input,select,textarea,[contenteditable]")||document.querySelector("dialog[open]")||!$("identity-profile").hidden)return;
      const target=e.key==="/"?"travel":e.key==="?"?"asc-line":null;
      if(!target)return;
      e.preventDefault();$(target).click();$(target==="travel"?"find-place":"ask").querySelector?.("input")?.focus();
      if(target==="travel")$("find-place").focus();
    });
  }
  global.Lumina={scenery,orbit,avatar,bind,profile,illustrate,category};
})(window);
