(function(global){
  "use strict";
  const normalize=text=>text.toLowerCase().normalize("NFC").replace(/\s+/g," ").trim();
  const dayOffset=(today,n)=>{
    const d=new Date(today+"T12:00:00Z");
    d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
  };
  // Only explicit, weighed portions. Never guess the mass of a unit or the density of a liquid.
  function mealPlan(text,stock,today){
    const match=normalize(text).match(/^(desayun[éeo]|almorc[ée]|almuerzo|cen[éea]|snack)\s*:?\s+(.+?)\.?$/u);
    if(!match)return null;
    const meal=({d:"Desayuno",a:"Almuerzo",c:"Cena",s:"Snack"})[match[1][0]];
    const parts=match[2].split(/\s+y\s+(?=\d)|,\s+(?=\d)/u);
    if(parts.length>8)return {error:"Puedo revisar hasta ocho ingredientes por registro."};
    const lots=stock.filter(x=>x.qtyG>0&&(!x.expiry||x.expiry>=today))
      .map(x=>({...x})).sort((a,b)=>(a.expiry||"9999").localeCompare(b.expiry||"9999"));
    const entry={meal,kcal:0,prot:0,carbs:0,fat:0};
    const names=[],debits=new Map();
    let total=0;
    for(const part of parts){
      const m=part.match(/^(\d{1,6}(?:[.,]\d{1,3})?)\s*(kg|g|gramos?|kilos?)\s+(?:de )?(.+)$/);
      if(!m)return {error:"Necesito el peso y el nombre de cada producto de tu despensa. Por ejemplo, «Desayuné 60 g de avena y 120 g de yogur»."};
      const amount=Number(m[1].replace(",","."))*(m[2][0]==="k"?1000:1);
      if(amount<0.001 || amount>100000)return {error:"Revisa las cantidades y sus unidades."};
      total+=amount;
      let left=amount;
      for(const lot of lots){
        if(normalize(lot.name)!==m[3]||lot.qtyG<=0)continue;
        const used=Math.min(lot.qtyG,left);
        for(const k of ["kcal","prot","carbs","fat"]){
          const n=lot[k+"100"];
          if(!Number.isFinite(n)||n<0)return {error:"Revisa los nutrientes de "+lot.name+" antes de registrar."};
          entry[k]+=n*used/100;
        }
        debits.set(lot.id,(debits.get(lot.id)||0)+used);
        left-=used;
        lot.qtyG-=used;
        if(left<1e-7)break;
      }
      if(left>=1e-7)return {error:"Faltan "+Number(left.toFixed(3))+" g de "+m[3]+" entre los lotes disponibles. Comprueba el nombre y la fecha."};
      names.push(Number(amount.toFixed(3))+" g de "+m[3]);
    }
    entry.name=names.join(" + ").slice(0,160);
    entry.portion=Number(total.toFixed(3))+" g";
    return {entry,detail:names.join(" + "),stockUsed:[...debits].map(([lot,grams])=>({lot,grams}))};
  }
  function readyRecipes(recipes,stock,today){
    const qty=new Map(stock.map(x=>[x.id,x.qtyG]));
    const cutoff=dayOffset(today,3);
    const results=[];
    for(const recipe of recipes){
      const {lots,missing}=global.VitaInsights.allocation([{date:today,recipeId:recipe.id,qty:1}],[recipe],stock,today);
      if(missing.length||!recipe.items.length)continue;
      const urgent=lots.filter(l=>l.expiry&&l.expiry<=cutoff&&l.qtyG<qty.get(l.id));
      results.push({recipe,lotIds:lots.filter(l=>l.qtyG<qty.get(l.id)).map(l=>l.id),expiry:urgent[0]?.expiry||"",grams:urgent.reduce((sum,l)=>sum+qty.get(l.id)-l.qtyG,0)});
    }
    return results.sort((a,b)=>(a.expiry||"9999").localeCompare(b.expiry||"9999")||b.grams-a.grams);
  }
  // Transport is plain grocery lines only. Reject the whole input on unexpected content.
  function groceries(text){
    if(typeof text!=="string"||text.length>12000)return null;
    const items=new Map();
    for(const line of text.trim().split(/\r?\n/)){
      const m=line.match(/^([\p{L}\p{M}\d .,'()%-]{1,90}) · ([1-9]\d{0,5}) g$/u);
      if(!m||!m[1].trim())return null;
      const name=normalize(m[1]);
      items.set(name,Math.max(items.get(name)||0,Number(m[2])));
      if(items.size>100)return null;
    }
    return [...items].map(([name,n])=>name+" · "+n+" g");
  }
  function together(){
    const input=by("guest-list"),preview=by("list-review"),list=by("market-check");
    let owner;
    function clear(){
      owner=key();input.value="";list.replaceChildren();preview.textContent="";
      by("list-use").hidden=true;
    }
    by("review-goods").onclick=()=>{
      const local=by("copy-shopping").disabled?"":by("shopping").textContent;
      const goods=groceries([local,input.value.trim()].filter(Boolean).join("\n"));
      preview.textContent=goods?goods.join("\n"):"Usa líneas como «avena · 200 g». Máximo 100 productos.";
      by("list-use").hidden=!goods;
      by("list-use").onclick=()=>{
        if(owner!==key()||!goods)return;
        clear();
        for(const line of goods){
          const label=document.createElement("label"),check=document.createElement("input");
          check.type="checkbox";label.append(check,line);list.append(label);
        }
      };
    };
    input.oninput=()=>{preview.textContent="";by("list-use").hidden=true};
    by("clear-goods").onclick=clear;
    clear();
    return ()=>{if(owner!==key())clear()};
  }
  let refresh;
  const by=id=>document.getElementById(id);
  const scenes=["Claro","Luna de cristal","Cumbres","Aurora"];
  const thresholds=[0,1,3,7];
  const key=()=>"vq:scene:"+global.VitaStore.localScope();
  let updateMap;
  function draw(state){
    updateMap?.();
    refresh?.();
    let tint=0;
    try{
      const pref=JSON.parse(localStorage.getItem("vq.sanctuary."+global.VitaStore.localScope()+".rewards"));
      if([1,2,3].includes(pref?.tint)&&pref.earned?.[pref.tint-1])tint=pref.tint;
    }catch{}
    document.documentElement.dataset.vqTheme=tint;
    const {days}=global.VitaCompanion.ascension(state.companion);
    const unlocked=thresholds.filter(n=>days>=n).length;
    const scene=by("exp-scene");
    scene.replaceChildren(...scenes.map((name,i)=>{
      const option=new Option(name+(i>=unlocked?" · "+thresholds[i]+" días de misión":""),String(i));
      option.disabled=i>=unlocked;
      return option;
    }));
    let choice=0;
    try{choice=Number(localStorage.getItem(key()))}catch{}
    scene.selectedIndex=Number.isInteger(choice)&&choice>=0&&choice<unlocked?choice:0;
    by("companion-arena").dataset.land=scene.value;
    by("exp-status").textContent=unlocked===4?"Cuatro escenarios disponibles":
      scenes[unlocked]+" · "+days+"/"+thresholds[unlocked]+" días de misión, sin racha";
  }
  function directory(groups){
    const modal=by("atlas"),nav=modal.querySelector("nav"),search=by("find-place");
    const fold=s=>normalize(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"");
    const symbols=["M3 9v6m3-9v12m12-12v12m3-9v6M6 12h12","M4 3v5q0 4 4 4t4-4V3M8 3v18M20 3q-5 3-4 11h4zm0 11v7","M12 2Q5 11 5 15a7 7 0 0 0 14 0Q19 11 12 2Z","M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z","M4 20V12m8 8V4m8 16V8","M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21a8 7 0 0 1 16 0"];
    // Shortcuts call the same view functions as the directory. No activity is recorded.
    const shortcuts=by("shortcuts"),hint=by("pin-hint"),actions=new Map();
    const prefs=()=>"vq:shortcuts:1:"+global.VitaStore.localScope();
    let owner,pinned=[];
    // Previous builds persisted the visible label as shortcut identifier.
    const currentLabel=x=>x==="Visitar otro valle"?"Postales y círculo":x;
    function paint(){
      const order=by("pin-order");
      order.replaceChildren();
      order.hidden=pinned.length<2;
      pinned.forEach((label,i)=>{
        const btn=document.createElement("button");
        btn.type="button";
        btn.textContent=(i?"↑ ":"1 · ")+label;
        btn.disabled=!i;
        btn.setAttribute("aria-label",i?"Subir "+label:"Primero "+label);
        btn.onclick=()=>{
          if(owner!==prefs())return reloadPins();
          const next=pinned.slice();
          next.splice(i-1,0,...next.splice(i,1));
          try{localStorage.setItem(owner,JSON.stringify(next))}
          catch{hint.textContent="No se pudo guardar el orden.";return}
          pinned=next;paint();
          hint.textContent="Orden guardado · "+pinned.join(", ");
          order.children[Math.max(1,i-1)].focus();
        };
        order.append(btn);
      });
      shortcuts.replaceChildren();
      shortcuts.hidden=!pinned.length;
      for(const label of pinned){
        const btn=document.createElement("button");
        btn.type="button";
        btn.textContent=label;
        btn.onclick=()=>{if(owner===prefs())actions.get(label).run()};
        shortcuts.append(btn);
      }
      for(const [label,{star}] of actions){
        const on=pinned.includes(label);
        star.textContent=on?"★":"☆";
        star.setAttribute("aria-pressed",String(on));
      }
      hint.textContent=pinned.length?"En este dispositivo · "+pinned.length+" de 3. Toca ★ para quitar.":"☆ Guarda hasta 3 accesos en Inicio en este dispositivo.";
    }
    function reloadPins(){
      owner=prefs();
      let saved;
      try{saved=JSON.parse(localStorage.getItem(owner))}catch{}
      pinned=Array.isArray(saved)?[...new Set(saved.map(currentLabel).filter(x=>actions.has(x)))].slice(0,3):[];
      paint();
    }
    function addPin(label,run,button){
      const star=document.createElement("button");
      star.type="button";star.className="pin";
      star.setAttribute("aria-label","Favorito · "+label);
      actions.set(label,{star,run});
      star.onclick=()=>{
        if(owner!==prefs())return reloadPins();
        const next=pinned.includes(label)?pinned.filter(x=>x!==label):[...pinned,label];
        if(next.length>3){hint.textContent="Ya hay 3 favoritos. Quita uno con ★ para hacer espacio.";return}
        try{localStorage.setItem(owner,JSON.stringify(next))}
        catch{hint.textContent="No se pudo guardar en este dispositivo.";return}
        pinned=next;paint();
      };
      const row=document.createElement("div");
      row.className="pin-row";row.append(button,star);
      return row;
    }
    const recent=by("recent-places"),recKey=()=>prefs()+":recent",destinations=new Map();
    function recall(){
      try{
        const items=JSON.parse(localStorage.getItem(recKey())||"[]");
        if(Array.isArray(items))return items.map(currentLabel).filter(x=>destinations.has(x)).slice(0,3);
      }catch{}
      return [];
    }
    function showRecent(){
      const labels=recall();
      recent.hidden=!labels.length||!!search.value.trim();
      recent.replaceChildren();
      if(recent.hidden)return;
      const add=(text,action)=>{
        const btn=document.createElement("button");btn.type="button";btn.textContent=text;
        btn.onclick=action;recent.append(btn);
      };
      recent.append("Recientes");
      for(const label of labels)add(label,()=>destinations.get(label).click());
      add("Borrar",()=>{try{localStorage.removeItem(recKey())}catch{}showRecent()});
    }
    const sections=groups.map(([title,subtitle,items],i)=>{
      const group=document.createElement("details"),summary=document.createElement("summary");
      group.className="directory-group";
      summary.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+symbols[i]+'"/></svg><span><b>'+title+'</b><small>'+subtitle+'</small></span>';
      group.append(summary);
      const rows=items.map(([label,run,id,tags=""])=>{
        const existing=id&&(by(id)||nav.querySelector('[data-tab="'+id+'"]'));
        const btn=existing||document.createElement("button");
        btn.type="button";
        const badge=btn.querySelector("#topbar-style-label");
        btn.textContent=label;
        if(badge)btn.append(badge);
        btn.setAttribute("aria-label",label);
        if(!existing)btn.onclick=run;
        btn.classList.add("ely-action");
        if(title==="Perfil y ajustes"){
          const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");
          icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("aria-hidden","true");
          const glyph=[
            "M4 21a8 8 0 0116 0M8 7a4 4 0 108 0a4 4 0 10-8 0",
            "M4 16L17 3l4 4L8 20l-5 1Z M14 6l4 4",
            "M12 3a9 9 0 100 18c5 0-2-6 4-6s7-12-4-12ZM7 11h1M11 7h1M16 9h1",
            "M12 3a9 9 0 109 11A9 9 0 0112 3Z",
            "M3 9h4l6-5v16l-6-5H3ZM17 8q4 4 0 8M20 5q6 7 0 14",
            "M6 17a5 5 0 010-10a7 7 0 0113 2a4 4 0 01-1 8M12 12v10m-4-4 4 4 4-4"
          ][items.findIndex(row=>row[0]===label)];
          icon.innerHTML='<path d="'+glyph+'"/>';btn.prepend(icon);
        }
        const canPin=run&&i<5;
        if(canPin){
          destinations.set(label,btn);
          btn.addEventListener("click",()=>{
            if(owner!==prefs())return;
            try{localStorage.setItem(recKey(),JSON.stringify([label,...recall().filter(x=>x!==label)].slice(0,3)))}catch{}
          },true);
        }
        group.append(canPin?addPin(label,run,btn):btn);
        return [btn,fold(title+" "+label+" "+tags)];
      });
      const clusters={
        "Entrenamiento":[["Mi entrenamiento",0,4],["Explorar ejercicios",4,6],["Progreso",6,7]],
        "Lumi y misiones":[["Conocer a Lumi",0,2],["Mi valle",2,4],["Conectar",4,rows.length-3],["Colección y retos",rows.length-3,rows.length]],
        "Perfil y ajustes":[["Mi cuenta",0,1],["Personalización",1,5],["Datos",5,rows.length]]
      };
      for(const [name,start,end] of clusters[title]||[]){
        const section=document.createElement("div");
        section.className="atlas-cluster";
        const caption=document.createElement("strong");caption.textContent=name;
        section.append(caption);
        for(const [button] of rows.slice(start,end))section.append(button.closest(".pin-row")||button);
        if(section.children.length>1)group.append(section);
      }
      if(title==="Nutrición"){
        for(const [label,start,end] of [["Registro",0,6],["Cocina y planificación",6,7],["Despensa y compras",7,12]]){
          const part=document.createElement("details");
          const head=document.createElement("summary");
          head.textContent=label;
          part.append(head);
          const subset=rows.slice(start,end);
          if(start===6)subset.push(rows[12]);
          for(const [button] of subset)part.append(button.closest(".pin-row")||button);
          part.ontoggle=()=>{
            if(part.open&&!search.value.trim())for(const sibling of group.querySelectorAll("details"))if(sibling!==part)sibling.open=false;
          };
          group.append(part);
        }
      }
      nav.append(group);
      summary.addEventListener("click",event=>{
        if(search.value.trim())return;
        event.preventDefault();
        selectSection(group.open?null:group);
        summary.focus({preventScroll:true});
      });
      return {group,rows};
    });
    const home=nav.querySelector('[data-tab="dashboard"]');
    const related=document.createElement("div");
    related.id="atlas-related";related.hidden=true;
    nav.before(related);
    nav.after(by("pin-order"));
    function selectSection(active){
      modal.classList.toggle("inside",!!active);
      home.hidden=!!active;
      related.hidden=!active;related.replaceChildren();
      if(active){
        const index=sections.findIndex(s=>s.group===active);
        for(const i of [[1,4],[2,0],[1,4],[4,5],[3,0],[3,2]][index]){
          const next=document.createElement("button");
          next.type="button";next.textContent=groups[i][0]+" ›";
          next.onclick=()=>{selectSection(sections[i].group);sections[i].group.querySelector("summary").focus({preventScroll:true})};
          related.append(next);
        }
      }
      for(const {group} of sections){
        group.hidden=!!active&&group!==active;
        group.open=group===active;
      }
      if(active)active.after(related);
      else nav.before(related);
      modal.scrollTop=0;
    }
    modal.addEventListener("cancel",event=>{
      const open=nav.querySelector("details[open] summary");
      if(!open&&!search.value)return;
      event.preventDefault();
      if(search.value){search.value="";filter();search.focus()}
      else{selectSection(null);open.focus()}
    });
    function filter(){
      related.hidden=true;
      modal.classList.remove("inside");
      modal.classList.toggle("finding",!!search.value.trim());
      showRecent();
      const query=fold(search.value);
      by("walk-invite").classList.toggle("searching",!!query);
      const terms=query.split(" ");
      const exact=query&&sections.some(s=>s.rows.some(([button])=>fold(button.getAttribute("aria-label"))===query));
      let count=0;
      for(const {group,rows} of sections){
        let matches=0;
        for(const [button,index] of rows){
          button.hidden=exact?fold(button.getAttribute("aria-label"))!==query:!terms.every(t=>index.includes(t));
          if(button.parentElement.classList.contains("pin-row"))button.parentElement.hidden=button.hidden;
          if(!button.hidden)matches++;
        }
        for(const part of group.querySelectorAll("details")){
          part.hidden=!part.querySelector("button[aria-label]:not(.pin):not([hidden])");
          part.open=!!query&&!part.hidden;
        }
        count+=matches;
        group.hidden=!matches;
        group.open=!!search.value.trim()&&matches>0;
      }
      home.hidden=!!search.value.trim();
      by("no-place").hidden=!!count;
      by("directory-count").textContent=query&&count?(count===1?"1 función":count+" funciones"):"";
    }
    const previous=refresh;
    refresh=()=>{previous?.();if(owner!==prefs())reloadPins()};
    reloadPins();
    search.oninput=()=>{filter();paint()};
    // Follow visual DOM order, excluding folded groups and favourite toggles.
    const hits=()=>[...nav.querySelectorAll("button:not(.pin):not(:disabled)")].filter(b=>b.getClientRects().length);
    search.onkeydown=e=>{
      if(e.isComposing||!search.value.trim()||!["Enter","ArrowDown","ArrowUp"].includes(e.key))return;
      e.preventDefault();
      const list=hits();
      if(e.key==="ArrowUp")list.at(-1)?.focus();
      else list[0]?.focus();
    };
    nav.addEventListener("keydown",e=>{
      if(!search.value.trim()||e.altKey||e.ctrlKey||e.metaKey||!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;
      const list=hits(),i=list.indexOf(e.target);
      if(i<0)return;
      e.preventDefault();
      const next=e.key==="Home"?0:e.key==="End"?list.length-1:i+(e.key==="ArrowUp"?-1:1);
      (list[next]||search).focus();
    });
    by("reset-search").onclick=()=>{search.value="";filter();search.focus()};
    modal.addEventListener("close",()=>{search.value="";filter()});
    by("travel").onclick=by("explore").onclick=()=>{
      reloadPins();search.value="";filter();modal.showModal();modal.scrollTop=0;
    };
  }
  const landscapes=["bloom","sun","amber","snow","rain","clear"];
  const landscapeNames=["Floración","Verano","Otoño","Invierno","Lluvia","Claro"];
  // Stable wire order. Never serialize the profile, guest or habit history.
  const rooms=["nest","library","terrace"];
  const decor=["none","bed","books","plant","lamp","crystal","stool","telescope"];
  function roomStamp({room,pieces}){
    const pos=n=>String(Math.round(n)).padStart(2,"0");
    return ":H"+rooms.indexOf(room)+pieces.map(p=>decor.indexOf(p.kind)+pos(p.x)+pos(p.y)).join("");
  }
  function parsePost(value,now=Date.now()){
    if(typeof value!=="string"||value.length>160)return null;
    const match=/^VALLE1:(invita|acepta):([a-f0-9]{32}):(\d{13}):(fox|sprout|dragon|axolotl|bunny|kitten|panda|wolf|sakura):([0-5]):([0-2]):([0-2])(?::H([0-2])((?:[0-7]\d{4}){3}))?$/.exec(value.trim());
    if(!match)return null;
    const [,kind,id,when,species,place,gift,quest,room,layout]=match;
    let home;
    if(layout){
      if(kind!=="invita")return null;
      const pieces=layout.match(/.{5}/g).map(v=>({kind:decor[v[0]],x:+v.slice(1,3),y:+v.slice(3)}));
      if(pieces.some(p=>p.x<13||p.x>87||p.y<15||p.y>85))return null;
      home={room:rooms[room],pieces};
    }
    if(Number(when)>now+300000||now-Number(when)>=172800000)return null;
    return {kind,id,when,species,place:Number(place),gift:Number(gift),quest:Number(quest),...(home?{home}:{})};
  }
  function postOffice(read){
    const el=id=>by("post-"+id),pending=()=>"vq.post."+global.VitaStore.localScope();
    const note=text=>{el("note").textContent=text};
    function draft(){
      try{return parsePost(localStorage.getItem(pending())||"")}catch{return null}
    }
    function token(kind,id,when,quest){
      const species=read().companion.species||"sprout";
      const place=Math.max(0,landscapes.indexOf(document.documentElement.dataset.weather));
      return ["VALLE1",kind,id,when,species,place,el("gift").selectedIndex,quest].join(":")+
        (kind==="invita"&&el("share-room").checked?roomStamp(global.vqAtlas.home()):"");
    }
    function display(post){
      const view=el("view"),other=global.VitaCompanion;
      view.dataset.place=landscapes[post.place];
      const creature=other.CREATURES[post.species];
      view.innerHTML=other.renderSvg(0,creature.palette,"postal",{species:post.species});
      const label=document.createElement("span");
      label.textContent=landscapeNames[post.place]+" · "+creature.name;
      const gift=document.createElement("b");
      gift.textContent=["✿","✦","❧"][post.gift];
      view.append(label,gift);
    }
    function endVisit(){
      el("visit").hidden=true;
      el("duo").hidden=true;
      el("finish").onclick=null;
      el("view").classList.remove("visiting");
    }
    function together(post){
      const c=read().companion,view=el("view"),duo=el("duo");
      view.classList.add("visiting");
      view.insertAdjacentHTML("afterbegin",global.VitaCompanion.renderSvg(c.xp,c.palette,"host",{species:c.species,accessory:c.accessory}));
      duo.hidden=false;
      duo.querySelector("strong").textContent=el("quest").options[post.quest].text;
      duo.querySelector("p").textContent=[
        "Cada uno propone un ingrediente. Armen una receta con los dos y compartan la idea.",
        "Elijan una canción o un momento de silencio y descansen juntos hasta que termine.",
        "Propongan una actividad cada uno. Elijan una y acuerden a qué hora les viene bien."
      ][post.quest];
      const button=el("finish");
      button.textContent="Marcar en este dispositivo";
      button.setAttribute("aria-pressed","false");
      button.onclick=()=>{
        const done=button.getAttribute("aria-pressed")!=="true";
        button.setAttribute("aria-pressed",String(done));
        button.textContent=done?"✓ Hecha · Deshacer":"Marcar en este dispositivo";
      };
    }
    function output(text){
      el("out").hidden=!text;el("token").value=text;
    }
    function reset(){
      endVisit();el("share-room").checked=false;
      el("accept").hidden=true;el("accept").onclick=null;
      el("in").value="";el("view").replaceChildren();note("");output("");
    }
    const clear=()=>{try{localStorage.removeItem(pending())}catch{}};
    el("new").onclick=()=>{
      if(draft()&&!confirm("¿Sustituir la invitación pendiente? Su respuesta ya no se podrá asociar aquí."))return;
      const text=token("invita",crypto.randomUUID().replaceAll("-",""),Date.now(),el("quest").selectedIndex);
      reset();
      const post=parsePost(text);
      if(!post)return note("No se pudo preparar la postal.");
      try{localStorage.setItem(pending(),text)}catch{return note("No se pudo guardar la invitación.")}
      output(text);display(post);note("Comparte el código y pega aquí la respuesta en las próximas 48 horas.");
    };
    el("copy").onclick=async()=>{
      try{await navigator.clipboard.writeText(el("token").value);note("Postal copiada. Tú decides con quién compartirla.")}
      catch{el("token").select();note("Copia el texto seleccionado.")}
    };
    el("in").oninput=()=>{endVisit();el("accept").hidden=true;el("accept").onclick=null;note("");el("view").replaceChildren()};
    el("open").onclick=()=>{
      el("in").oninput();
      const post=parsePost(el("in").value),own=draft(),owner=pending();
      if(!post)return note("Postal no válida o caducada.");
      const quest=el("quest").options[post.quest].text;
      if(post.kind==="acepta"){
        if(!own||own.id!==post.id||own.when!==post.when||post.quest!==own.quest)return note("La respuesta no corresponde a tu invitación pendiente.");
        clear();output("");display(post);together(post);
        return note("Misión aceptada · "+quest+". Regalo recibido · "+el("gift").options[post.gift].text+".");
      }
      if(own?.id===post.id)return note("Esta es tu propia invitación. Espera la respuesta.");
      display(post);output("");el("visit").hidden=!post.home;
      note("Te invitan a "+quest.toLowerCase()+". Recibes "+el("gift").options[post.gift].text+". Elige tu regalo para responder.");
      el("accept").hidden=false;
      el("accept").onclick=()=>{
        if(owner!==pending()||!parsePost(el("in").value))return reset();
        together(post);
        output(token("acepta",post.id,post.when,post.quest));
        el("accept").hidden=true;
        note("Devuelve la postal para confirmar la misión · "+quest+".");
      };
    };
    el("clear").onclick=()=>{clear();reset();note("Visita cerrada.")};
    global.addEventListener("vitaquest:profile-selected",()=>{reset();el("office").open=false});
    el("office").ontoggle=()=>{
      if(!el("office").open)return reset();
      const post=draft();
      if(post){display(post);output(localStorage.getItem(pending()));note("Invitación pendiente · "+el("quest").options[post.quest].text)}
      else clear();
    };
  }
  function loadRecord(name,sessions){
    let best=null;
    for(const session of global.VitaInsights.completed(sessions||[])){
      for(const log of session.exerciseLogs||[]){
        if(!log.exerciseName||normalize(log.exerciseName)!==normalize(name)||global.VitaInsights.timed(log.targetReps))continue;
        for(const set of log.sets||[]){
          if(!global.VitaInsights.loaded(set))continue;
          if(!best||set.loadKg>best.loadKg||(set.loadKg===best.loadKg&&set.reps>best.reps))best=set;
        }
      }
    }
    return best&&{loadKg:best.loadKg,reps:best.reps};
  }
  function personalBests(session,sessions){
    const loads=s=>{
      const best=new Map();
      for(const log of s.exerciseLogs||[]){
        if(!log.exerciseName||global.VitaInsights.timed(log.targetReps))continue;
        for(const set of log.sets||[])if(global.VitaInsights.loaded(set)){
          const name=normalize(log.exerciseName);
          best.set(name,Math.max(best.get(name)||0,set.loadKg));
        }
      }
      return best;
    };
    const current=loads(session),prior=new Map();
    if(!current.size)return [];
    for(const s of global.VitaInsights.completed(sessions)){
      if(Date.parse(s.completedAt)>=Date.parse(session.completedAt))continue;
      for(const [name,kg] of loads(s))prior.set(name,Math.max(prior.get(name)||0,kg));
    }
    return [...current].filter(([n,v])=>prior.has(n)&&v>prior.get(n)).map(([n,v])=>n+" · "+v+" kg");
  }
  function adventure(state,today,filter=0){
    const lines=new Map();
    function note(date,kind,text){
      if(!date||date>today||(filter&&filter!==kind))return;
      if(!lines.has(date))lines.set(date,[]);
      lines.get(date).push(text);
    }
    const local=stamp=>{
      const d=new Date(stamp);
      if(!Number.isFinite(+d)||+d>Date.now())return;
      return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
    };
    for(const s of global.VitaInsights.completed(state.routineSessions||[])){
      note(local(s.completedAt),1,"◇ "+s.routineName+" · "+s.minutes+" min programados");
    }
    const days=new Map((state.dailyHistory||[]).map(d=>[d.date,d]));
    days.set(state.lastActiveDate,{foodLogs:state.calories.foodLogs,waterMl:state.water.currentMl,habitsDone:state.habits.filter(h=>h.done).length});
    for(const [date,d] of days){
      if(d.foodLogs?.length)note(date,2,"♧ "+d.foodLogs.map(x=>x.name).join(" · "));
      if(d.habitsDone>0)note(date,3,"✓ Hábitos completados · "+d.habitsDone);
      if(d.waterMl>0)note(date,3,"◌ Agua · "+d.waterMl+" ml");
    }
    for(const e of state.companion.progressHistory||[])if(e.type==="mission")note(local(e.at),4,"✦ "+e.title);
    return [...lines].sort(([a],[b])=>b.localeCompare(a));
  }
  const skies=[["natural","Luz dorada",0],["mist","Bruma lunar",100],["rose","Pétalos de alba",300],["polar","Aurora boreal",700],["quiet","Sin destellos",0]];
  function skyFor(xp){
    let saved;
    try{saved=localStorage.getItem("vq.sky."+global.VitaStore.localScope())}catch{}
    return skies.find(([key,,cost])=>key===saved&&xp>=cost)||skies[0];
  }
  function sunlight(){
    const hour=new Date().getHours();
    document.documentElement.dataset.vqTime=hour<6||hour>=20?"night":hour<9?"dawn":hour>=17?"sunset":"day";
  }
  function practice(){
    const dialog=by("vq-practice");
    const lessons=[
      ["¿Dónde registrarías un vaso de agua?","Hábitos","habits"],
      ["¿Dónde consultarías tu despensa?","Nutrición","calories"],
      ["¿Dónde prepararías una rutina?","Entrenamiento","workouts"]
    ];
    let index=0;
    function step(){
      by("practice-question").textContent=(index+1)+" / 3 · "+lessons[index][0];
      by("practice-result").textContent="";
      by("practice-go").hidden=by("practice-next").hidden=true;
      by("practice-next").textContent=index===2?"Terminar":"Siguiente";
      by("practice-options").replaceChildren(...lessons.map(([,name],i)=>{
        const b=document.createElement("button");b.className="chip-btn";b.textContent=name;
        b.onclick=()=>{
          by("practice-result").textContent=i===index?"¡Exacto! Puedes ir allí o seguir practicando.":"Inténtalo de nuevo.";
          by("practice-go").hidden=by("practice-next").hidden=i!==index;
        };
        return b;
      }));
    }
    by("practice-open").onclick=()=>{index=0;step();dialog.showModal()};
    by("practice-next").onclick=()=>{if(++index===3)dialog.close();else step()};
    by("practice-go").onclick=()=>{
      dialog.close();by("close-profile").click();
      document.querySelector('.nav-btn[data-tab="'+lessons[index][2]+'"]').click();
    };
  }
  const paths=[["",0],["Agua",100],["Tierra",100],["Aire",300],["Fuego",300]];
  function formKey(c){return "vq.form."+global.VitaStore.localScope()+"."+c.species}
  function chosenForm(c){
    try{
      const val=localStorage.getItem(formKey(c));
      return paths.find(([id,xp])=>id===val&&c.xp>=xp)?.[0]||"";
    }catch{return ""}
  }
  function refuge(read){
    const el=n=>by("ce-"+n),panel=by("cel"),light=el("light"),deco=el("deco");
    let limit=7,owner,period=0,monthly=false;
    const scope=()=>"vq.sanctuary."+global.VitaStore.localScope();
    const {STAGES,getStageInfo,renderSvg}=global.VitaCompanion;
    const sky=el("sky");
    function paintSky(key){
      by("living-garden").dataset.sky=key;
      el("stage").dataset.sky=key;
    }
    sky.onchange=()=>{
      if(scope()!==owner)return panel.close();
      const option=skies.find(([id,,cost])=>id===sky.value&&read().companion.xp>=cost);
      if(!option)return;
      try{localStorage.setItem("vq.sky."+global.VitaStore.localScope(),option[0]);paintSky(option[0])}
      catch{sky.value=skyFor(read().companion.xp)[0];el("talk").textContent="No se pudo guardar el cielo."}
    };
    const phase=el("phase");
    for(const stage of STAGES)phase.add(new Option(stage.level+" · "+stage.name,String(stage.level)));
    let previewVersion=0;
    function preview(){
      const c=read().companion,stage=STAGES[phase.selectedIndex];
      el("preview").innerHTML=renderSvg(stage.minXp,c.palette,"future",{species:c.species,accessory:c.accessory});
      const version=++previewVersion;
      if(el("evo").open)loadStudio().then(()=>{
        if(version!==previewVersion||!el("evo").open||!panel.open||document.hidden||unavailable)return;
        const canvas=document.createElement("canvas");
        const figure=global.arcadiaStudio(canvas,{...c,xp:stage.minXp},chosenForm(c),true);
        try{
          figure.act("idle");
          const photo=canvas.toDataURL("image/webp",.94);
          if(photo.length>128)el("preview").querySelector("svg").style.backgroundImage='url("'+photo+'")';
        }finally{figure.close()}
      }).catch(()=>{ /* El retrato local sigue disponible. */ });
      el("story").textContent=(c.xp>=stage.minXp?"Alcanzada":"Vista previa")+" · "+stage.minXp+" XP. "+stage.desc;
    }
    phase.onchange=preview;
    el("evo").ontoggle=()=>{if(el("evo").open)preview()};
    function grow(c){
      const {current,next,progressPct,missingXp}=getStageInfo(c.xp);
      el("level").textContent=current.name;
      const mark={fox:"✦",dragon:"✧",axolotl:"◌",sprout:"❋"}[c.species]||"✦";
      el("aura").replaceChildren(...Array.from({length:current.level},(_,i)=>{
        const spark=document.createElement("span");
        const t=current.level===1?0:i/(current.level-1)*2-1;
        spark.textContent=mark;
        spark.style.left=(50+t*32)+"%";
        spark.style.top=(5+38*t*t)+"%";
        return spark;
      }));
      el("growth").value=progressPct;
      el("goal").textContent=(next?missingXp+" XP para "+next.name:"Evolución máxima · "+c.xp+" XP")+" ›";
      el("goal").onclick=()=>{
        if(scope()!==owner)return panel.close();
        phase.value=String((next||current).level);
        if(el("evo").open)preview();
        else el("evo").open=true;
        el("evo").querySelector("summary").focus();
        el("evo").scrollIntoView({block:"nearest"});
      };
      el("trunk").setAttribute("transform","translate(73 130) scale("+(0.43+current.level*.08)+") translate(-73 -130)");
      for(const branch of el("trunk").querySelectorAll("[data-growth]")){
        branch.style.display=current.level>=Number(branch.dataset.growth)?"":"none";
      }
      el("evo").open=false;
      phase.value=String(current.level);
      el("preview").replaceChildren();
    }
    function adventureRoom(){
      const s=read(),name=s.companion.name;
      const trails=[
        ["Manantial","Registra agua",s.water.currentMl>0,"💧","Rocío"],
        ["Bosque","Completa un hábito",s.habits.some(h=>h.done),"🌿","Jade"],
        ["Cumbre","Completa una sesión",s.workoutsCompletedToday>0,"🏆","Ámbar"]
      ];
      const id=owner+".rewards";
      let saved={};
      try{saved=JSON.parse(localStorage.getItem(id))||{}}catch{}
      const earned=trails.map((t,i)=>saved.earned?.[i]===true);
      const mood=trails[2][2]?"Orgullo":trails[1][2]?"Alegría":trails[0][2]?"Curiosidad":"Calma";
      el("stage").dataset.mood=mood;
      el("talk").textContent=name+" · "+mood+" · Toca para saludar.";
      el("trail").replaceChildren(...trails.map(t=>new Option(t[0])));
      el("trail").selectedIndex=Math.max(0,trails.findIndex((t,i)=>t[2]&&!earned[i]));
      const prize=el("prize"),tint=el("tint");
      function options(sel,field,base,value){
        sel.replaceChildren(new Option(base),...trails.map((t,i)=>{
          const option=new Option(t[field]+" · "+t[0]);option.disabled=!earned[i];return option;
        }));
        sel.selectedIndex=Number.isInteger(value)&&earned[value-1]?value:0;
      }
      function paint(){
        el("treasure").textContent=trails[prize.selectedIndex-1]?.[3]||"";
        document.documentElement.dataset.vqTheme=tint.selectedIndex;
        const i=el("trail").selectedIndex,t=trails[i];
        el("task").textContent=t[3]+" "+(earned[i]?"Tesoro conseguido":t[2]?"¡Expedición completada!":t[1]+" hoy para desbloquear "+t[4]);
        el("claim").hidden=earned[i]||!t[2];
      }
      function save(){
        if(scope()!==owner)return panel.close();
        paint();
        try{localStorage.setItem(id,JSON.stringify({earned,prize:prize.selectedIndex,tint:tint.selectedIndex}))}
        catch{el("task").textContent="Sin espacio para guardar el tesoro."}
      }
      options(prize,3,"Ninguno",saved.prize);
      options(tint,4,"Original",saved.tint);
      prize.onchange=tint.onchange=save;
      el("trail").onchange=paint;
      const date=global.VitaStore.getTodayKey();
      el("claim").onclick=()=>{
        if(scope()!==owner||date!==global.VitaStore.getTodayKey())return panel.close();
        const i=el("trail").selectedIndex;
        if(earned[i]||!trails[i][2])return;
        earned[i]=true;
        options(prize,3,"Ninguno",i+1);options(tint,4,"Original",i+1);save();panel.scrollTop=0;
      };
      paint();
    }
    function room(){
      const hour=new Date().getHours();
      el("stage").dataset.light=light.selectedIndex||(hour<6||hour>=19?2:hour<10?1:0);
      el("plant").toggleAttribute("hidden",deco.selectedIndex>1);
      el("gems").toggleAttribute("hidden",deco.selectedIndex%2===1);
    }
    const symbols=["☀","☾","✦"],names=["Sol","Luna","Estrella"];
    let chain=[],step=0;
    function round(){
      const level=getStageInfo(read().companion.xp).current.level;
      chain=Array.from({length:3+Math.floor(level/3)},()=>Math.floor(Math.random()*3));
      step=0;
      el("again").hidden=true;
      el("stars").replaceChildren(...symbols.map((symbol,i)=>{
        const b=document.createElement("button");
        b.type="button";b.textContent=symbol;b.setAttribute("aria-label",names[i]);
        b.onclick=()=>{
          if(scope()!==owner||step>=chain.length)return;
          if(chain[step]!==i){clue("Prueba con "+names[chain[step]]+". ");return}
          step++;
          if(document.documentElement.dataset.motion!=="reduced"&&!document.documentElement.classList.contains("still-world")&&!global.matchMedia("(prefers-reduced-motion: reduce)").matches)
            el("pet").animate?.([{transform:"translateY(0)"},{transform:"translateY(-9px) rotate("+[-6,0,6][i]+"deg)"},{transform:"translateY(0)"}],{duration:340});
          if(step<chain.length)return clue();
          el("clue").removeAttribute("aria-label");
          el("clue").textContent="¡Constelación completa! "+read().companion.name+" encontró "+step+" luces.";
          el("again").hidden=false;
          for(const button of el("stars").children)button.disabled=true;
          el("again").focus({preventScroll:true});
        };
        return b;
      }));
      clue();
    }
    function clue(hint=""){
      const label=chain.slice(step).map(i=>symbols[i]).join(" · ");
      el("clue").textContent=hint+"Sigue las luces · "+step+"/"+chain.length;
      const sequence=document.createElement("strong");
      sequence.textContent=label;
      el("clue").append(sequence);
      el("clue").setAttribute("aria-label",hint+"Faltan "+chain.slice(step).map(i=>names[i]).join(", "));
    }
    el("again").onclick=()=>{if(scope()!==owner)return panel.close();round();el("stars").firstElementChild.focus()};
    function journal(){
      const rows=adventure(read(),global.VitaStore.getTodayKey(),el("filter").selectedIndex);
      const list=el("entries");
      const recent=new Map(rows),today=global.VitaStore.getTodayKey();
      const start=new Date(today.slice(0,7)+"-01T12:00:00Z");
      start.setUTCMonth(start.getUTCMonth()-period);
      const first=start.toISOString().slice(0,10);
      const offset=(start.getUTCDay()+6)%7;
      start.setUTCMonth(start.getUTCMonth()+1);
      const end=monthly?dayOffset(start.toISOString().slice(0,10),-1):dayOffset(today,-7*period);
      const days=monthly?Array.from({length:Number(end.slice(-2))},(_,i)=>dayOffset(first,i)):Array.from({length:7},(_,i)=>dayOffset(end,i-6));
      el("month").textContent=monthly?"Ver semana":"Ver mes";
      el("week").classList.toggle("monthly",monthly);
      el("week").setAttribute("aria-label",monthly?"Calendario mensual":"Semana");
      el("prev").setAttribute("aria-label",monthly?"Mes anterior":"Semana anterior");
      el("next").setAttribute("aria-label",monthly?"Mes siguiente":"Semana siguiente");
      const format=date=>new Date(date+"T12:00").toLocaleDateString("es",{day:"numeric",month:"short"});
      el("range").textContent=monthly?new Date(first+"T12:00").toLocaleDateString("es",{month:"long",year:"numeric"}):format(days[0])+" – "+format(end);
      el("prev").disabled=!rows.some(([date])=>date<days[0]);
      el("next").disabled=!period;
      const previous=days.filter(date=>recent.has(dayOffset(date,-7))).length;
      const visible=monthly||period?rows.filter(([date])=>date>=days[0]&&date<=end):rows;
      const counts=days.map(date=>recent.get(date)?.length||0);
      const max=Math.max(1,...counts);
      el("stat").textContent=counts.filter(Boolean).length+" de "+days.length+" días con actividad";
      if(!monthly&&previous)el("stat").textContent+=" · Antes "+previous+"/7";
      el("caption").textContent=monthly?"Toca una fecha con actividad.":"Toca una barra para ver las entradas del día.";
      el("week").replaceChildren(...days.map((date,i)=>{
        const d=new Date(date+"T12:00"),b=document.createElement("button"),bar=document.createElement("i");
        const label=d.toLocaleDateString("es",{day:"numeric",month:"short"})+" · "+counts[i]+(counts[i]===1?" entrada":" entradas");
        b.type="button";b.setAttribute("aria-label",label);
        bar.style.height=(3+44*counts[i]/max)+"px";
        b.dataset.filled=String(counts[i]>0);
        if(monthly){
          b.textContent=d.getDate();b.disabled=!counts[i];
          if(!i)b.style.gridColumnStart=String(offset+1);
          if(date===today)b.setAttribute("aria-current","date");
        }else b.append(bar,date===today?"Hoy":d.toLocaleDateString("es",{weekday:"short"}).slice(0,2));
        b.onclick=()=>{
          for(const peer of el("week").children)peer.setAttribute("aria-pressed",String(peer===b));
          el("caption").textContent=label;
          for(const item of list.children)item.hidden=item.querySelector("time").dateTime!==date;
          el("more").hidden=false;
          el("more").textContent=monthly?"Ver todo el mes":period?"Ver esta semana":"Ver todos los días";
          el("more").onclick=()=>journal();
        };
        return b;
      }));
      if(monthly){
        el("week").prepend(...[..."LMXJVSD"].map(letter=>{
          const h=document.createElement("span");h.textContent=letter;return h;
        }));
        limit=31;
      }
      el("more").textContent="Ver días anteriores";
      el("more").onclick=()=>{limit+=7;journal()};
      list.textContent=visible.length?"":"Sin registros en esta vista.";
      for(const [date,lines] of visible.slice(0,limit)){
        const item=document.createElement("article"),d=document.createElement("time");
        d.dateTime=date;d.textContent=new Date(date+"T12:00").toLocaleDateString("es",{dateStyle:"long"});
        item.append(d);
        for(const line of lines){
          const p=document.createElement("p");p.textContent=line;item.append(p);
        }
        list.append(item);
      }
      el("more").hidden=visible.length<=limit;
    }
    function open(home){
      owner=scope();
      el("title").textContent=home?"Santuario":"Diario de aventuras";
      el("room").hidden=!home;el("journal").hidden=home;
      if(home){
        const c=read().companion;
        grow(c);
        el("play").open=false;round();
        sky.replaceChildren(...skies.map(([key,name,cost])=>{
          const o=new Option(name+(cost>c.xp?" · "+cost+" XP":""),key);
          o.disabled=cost>c.xp;return o;
        }));
        sky.value=skyFor(c.xp)[0];paintSky(sky.value);
        const reward=skies.find(x=>x[2]>c.xp);
        el("reward").textContent=reward?"Faltan "+(reward[2]-c.xp)+" XP para "+reward[1]:"Todos los cielos desbloqueados";
        const form=el("form");
        form.replaceChildren(...paths.map(([element,min])=>{
          const option=new Option((element||"Original")+(c.xp<min?" · "+min+" XP":""),element);
          option.disabled=c.xp<min;return option;
        }));
        form.value=chosenForm(c);
        const paintForm=()=>el("pet").innerHTML=global.VitaCompanion.renderSvg(c.xp,c.palette,"celestia",{species:c.species,accessory:c.accessory,element:form.value});
        paintForm();
        form.onchange=()=>{
          if(scope()!==owner)return panel.close();
          try{localStorage.setItem(formKey(c),form.value)}catch{form.value=chosenForm(c);el("talk").textContent="No se pudo guardar la forma.";return}
          paintForm();updateMap?.();global.dispatchEvent(new Event("vq-form"));
        };
        el("talk").textContent="Toca a "+c.name+" para saludar.";
        light.selectedIndex=deco.selectedIndex=0;
        try{
          const saved=localStorage.getItem(owner);
          if(/^[0123][0123]$/.test(saved)){light.selectedIndex=+saved[0];deco.selectedIndex=+saved[1]}
        }catch{}
        room();adventureRoom();
      }else{monthly=false;period=0;limit=7;el("filter").selectedIndex=0;journal()}
      panel.showModal();panel.scrollTop=0;
    }
    const studio=by("arc-studio"),launch=by("arc-open");
    let viewer,loader;
    async function loadStudio(){
        if(!global.arcadiaStudio){
          loader ||= new Promise((resolve,reject)=>{
            const script=document.createElement("script");script.src="js/vendor/arcadia.js";
            script.onload=resolve;script.onerror=()=>{script.remove();loader=null;reject(Error("load"))};
            document.head.append(script);
          });
          await loader;
        }
    }
    global.loadAtlasStudio=loadStudio;
    const petLink=by("pet-link");
    const flower=by("arc-flower"),path=by("arc-path");
    const roomStyle=by("room-style");
    const gardenKey=()=>scope()+".garden";
    function paintGarden(){
      by("ce-stage").dataset.room=roomStyle.selectedIndex;
      const colors=["#ffefd2","#ff96b5","#bda2ff","#ffcb42"];
      const blooms=Array.from({length:26},(_,i)=>{
        const x=7+i*13.7,y=55-23*Math.sin(i*.82)**2,h=10+i%5*2;
        const petals=Array.from({length:flower.selectedIndex===2?4:7},(_,j)=>flower.selectedIndex===2?
          `<ellipse cy="${-j*3}" cx="${j%2?1:-1}" rx="2.5" ry="3"/>`:
          `<ellipse cy="-4" ry="4" rx="2.7" transform="rotate(${j*360/7})"/>`).join("");
        return `<g transform="translate(${x} ${y})"><path d="M0 0v-${h}m0 9q-7 0-8-6 7 0 8 6m0 3q7 0 8-6-7 0-8 6" stroke="#458065" fill="#a5d276"/><g transform="translate(0 -${h})" fill="${colors[flower.selectedIndex]}">${petals}<circle r="2.6" fill="${flower.selectedIndex===3?"#82402b":"#ffe08f"}"/></g></g>`;
      }).join("");
      const ornaments=[46,122,238,314].map(x=>`<g transform="translate(${x} 17)">${path.selectedIndex===1?
        '<circle r="15" fill="#ffdf7377"/><path d="M0 4v19" stroke="#503738" stroke-width="3"/><rect x="-5" y="-7" width="10" height="14" rx="3" fill="#fff5bc" stroke="#e99b47"/><path d="M-8-7L0-14 8-7Z" fill="#934b53"/>':
        '<path d="M0-12L8 1 0 15-8 1Z" fill="#66e2ff" stroke="#fff"/><path d="M0-12V15L-8 1Z" fill="#b9aeff"/>'}</g>`).join("");
      const art=`<svg viewBox="0 0 360 60" aria-hidden="true">${blooms}${path.selectedIndex?ornaments:""}</svg>`;
      by("arc-sample").innerHTML=art;
      by("arc-bed").innerHTML=flower.selectedIndex||path.selectedIndex?art:"";
    }
    function restoreGarden(){
      let data;
      try{data=JSON.parse(localStorage.getItem(gardenKey()))}catch{}
      [flower,path,roomStyle].forEach((field,i)=>field.selectedIndex=Number.isInteger(data?.[i])&&field.options[data[i]]?data[i]:0);
      paintGarden();
    }
    roomStyle.onchange=flower.onchange=path.onchange=()=>{
      paintGarden();
      try{localStorage.setItem(gardenKey(),JSON.stringify([flower.selectedIndex,path.selectedIndex,roomStyle.selectedIndex]))}
      catch{by("arc-garden-note").textContent="Solo durante esta sesión."}
    };
    restoreGarden();
    global.addEventListener("vitaquest:profile-selected",restoreGarden);
    for(const tool of ["garden","shop"]){
      const control=by("arc-"+tool),box=by(control.id+"-room");
      control.setAttribute("aria-controls",box.id);
      control.setAttribute("aria-expanded","false");
      control.onclick=()=>{
        const show=box.hidden;
        for(const name of ["garden","shop"]){
          by("arc-"+name+"-room").hidden=true;
          by("arc-"+name).setAttribute("aria-expanded","false");
        }
        if(show){
          box.hidden=false;control.setAttribute("aria-expanded","true");
          box.scrollIntoView({block:"nearest"});
        }
      };
    }
    panel.addEventListener("close",()=>{
      for(const name of ["garden","shop"]){
        by("arc-"+name+"-room").hidden=true;
        by("arc-"+name).setAttribute("aria-expanded","false");
      }
      by("arc-stock").querySelectorAll("[data-confirm]").forEach(b=>{
        b.textContent=b.dataset.original;delete b.dataset.confirm;
      });
    });
    // Miniaturas del horizonte. Solo se usan formas y colores internos.
    function horizon(skin=document.documentElement.dataset.skin,sample){
      const palette={
        cherry:["#e698b7","#ffeabd","#c5658b","#ffb9cf"],
        sakura:["#2d275b","#f399bc","#502a60","#e888ae"],
        forest:["#164863","#e0ffa5","#144746","#5fbc89"],
        cottage:["#c27764","#ffe48d","#835547","#cf8645"],
        ocean:["#154b8d","#9bfff2","#16739b","#73e6e8"],
        stellar:["#101538","#846fe2","#302d75","#b9abff"],
        gold:["#1b1e35","#e69d43","#403042","#ffdb84"],
        tokyo:["#241544","#e858a9","#271955","#7cf3fe"]
      };
      const host=sample||by("arc-horizon");
      if(!Object.hasOwn(palette,skin)){host.replaceChildren();return}
      const [sky,dawn,shade,accent]=palette[skin];
      const repeat=(count,paint)=>Array.from({length:count},(_,i)=>paint(i)).join("");
      const grove=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})">
        <path d="M-4 33Q3 8 -20 -4L-3 3 4 -22 4 2 21 -11 7 9 5 33Z" fill="${shade}"/>
        ${repeat(23,i=>`<circle cx="${23*Math.sin(i*2.4)}" cy="${-7+Math.cos(i*3.7)*11}" r="${8+i%7}" fill="${i%4?accent:dawn}" opacity=".84"/>`)}
      </g>`;
      const house=(x,y)=>`<g transform="translate(${x} ${y})">
        <rect width="32" height="27" rx="3" fill="#fff1cd"/>
        <path fill="${shade}" d="M-6 2L16 -17 38 2Z"/><path fill="${accent}" d="M-6 0L16 -19 38 0 16 -13Z"/>
        <path fill="${shade}" d="M12 26V17a4 4 0 018 0v9"/><circle cx="16" cy="3" r="4" fill="#ffdc7e"/>
      </g>`;
      let scene="";
      if(skin==="tokyo"||skin==="gold"){
        scene=repeat(21,i=>{
          const h=28+(i*39)%67;
          return `<g transform="translate(${i*18} ${143-h})"><rect width="17" height="${h}" fill="${shade}"/><path stroke="${accent}" d="M2 0h12M14 0v${h*.6}"/>${repeat(5,j=>`<path stroke="${j%2?accent:dawn}" d="M3 ${6+j*5}h6"/>`)}</g>`;
        });
      }else if(skin==="stellar"){
        scene=`<circle cx="253" cy="77" r="29" fill="${accent}"/><ellipse cx="253" cy="77" rx="49" ry="9" fill="none" stroke="#ffeecf" stroke-width="3" transform="rotate(-21 253 77)"/>`;
      }else if(skin==="ocean"){
        scene=`<path fill="${shade}" d="M0 96H360V180H0Z"/><path fill="#fff3dd" d="M105 102h47l-8 7h-32zm22-3V59l-21 40zm4 0V69l18 30z"/>${repeat(42,i=>`<path stroke="${accent}" d="M${i*83%360} ${100+i*7%38}h${6+i%19}"/>`)}`;
      }else{
        scene=repeat(10,i=>grove(i*41,89+Math.sin(i)*12,.71))+
          (skin==="forest"?"":house(84,104)+house(244,99))+
          grove(18,108,1.5)+grove(329,101,1.3);
      }
      host.innerHTML=`<svg viewBox="0 0 360 180" preserveAspectRatio="none" width="100%" height="100%">
        <defs><linearGradient id="arc-dawn" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".65" stop-color="${dawn}"/></linearGradient></defs>
        <rect width="360" height="180" fill="url(#arc-dawn)"/>
        <circle cx="138" cy="66" r="19" fill="#fff4ce"/>
        ${repeat(60,i=>`<circle cx="${i*97%360}" cy="${i*i*13%92}" r="${.4+i%3*.44}" fill="#fff6cd"/>`)}
        <path d="M0 98L48 67 89 91 163 76 218 98 283 59 360 91V180H0Z" fill="${shade}" opacity=".42"/>
        ${scene}</svg>`;
    }
    const worlds={
      cherry:"Villa de los lazos",sakura:"Cerezos de medianoche",stellar:"Órbita violeta",forest:"Arboleda esmeralda",
      gold:"Torres de ámbar",ocean:"Bahía de las velas",cottage:"Aldea de otoño",tokyo:"Distrito de neón"
    };
    const scenes=new Map();
    function panorama(id){
      if(!scenes.has(id)){
        const div=document.createElement("div");
        if(Object.hasOwn(worlds,id))horizon(id,div);
        else global.Lumina.scenery(id,div);
        const svg=div.firstElementChild;
        svg.setAttribute("xmlns","http://www.w3.org/2000/svg");
        scenes.set(id,'url("data:image/svg+xml,'+encodeURIComponent(svg.outerHTML)+'")');
      }
      return scenes.get(id);
    }
    let paintedSkin;
    function paintSky(){
      const root=document.documentElement,id=root.dataset.skin||"shadow";
      if(id===paintedSkin)return;
      paintedSkin=id;
      horizon(id);
      root.style.setProperty("--realm-sky",panorama(id));
      if(Object.hasOwn(worlds,id))by("valley-title").textContent=worlds[id];
    }
    function samples(){
      for(const card of by("style-cards-grid").children){
        card.style.setProperty("--realm-sky",panorama(card.dataset.id));
      }
    }
    paintSky();
    new MutationObserver(()=>{if(by("appearance-dialog").open)samples()}).observe(by("appearance-dialog"),{attributes:true,attributeFilter:["open"]});
    new MutationObserver(paintSky).observe(document.documentElement,{attributes:true,attributeFilter:["data-skin"]});
    let mapPet,mapKey,frame,disposeValley,valleyKey,terrainLost=false;
    function landscape(){
      const {quality,season,landscape}=document.documentElement.dataset;
      const key=JSON.stringify([quality,season,landscape]);
      if(valleyKey===key)return;
      disposeValley?.();disposeValley=null;valleyKey=key;
      if(landscape!=="model"||quality==="eco"||(!quality&&navigator.deviceMemory<=2))return;
      const terrain=document.createElement("canvas");
      terrain.id="arc-land";terrain.setAttribute("aria-hidden","true");
      document.querySelector(".valley .terrain").after(terrain);
      try{
        disposeValley=global.arcadiaValley(terrain);terrainLost=false;
        terrain.addEventListener("webglcontextlost",()=>{if(terrain.isConnected){terrainLost=true;disposeValley?.();disposeValley=null}});
      }catch{terrain.remove()}
    }
    function clearMap(){
      document.documentElement.style.removeProperty("--lumi-portrait");
      mapPet?.close();mapPet=null;mapKey=null;
      by("arc-pet")?.remove();
    }
    let unavailable=false;
    function failed(){
      clearMap();unavailable=true;
      by("arc-notice").textContent="Vista 3D fija · toca Ampliar para reintentar.";
    }
    async function paintMap(){
      if(document.hidden||unavailable)return;
      try{
        await loadStudio();
        if(document.hidden||unavailable)return;
        landscape();
        const c=read().companion,form=chosenForm(c);
        const key=JSON.stringify([scope(),c.species,c.palette,c.accessory,global.vqAtlas?.charm(),global.VitaCompanion.getStageInfo(c.xp).current.level,form,document.documentElement.dataset.skin,document.documentElement.dataset.quality]);
        if(key===mapKey&&by("arc-pet")){positionPet();return}
        const old=mapKey&&JSON.parse(mapKey);
        const current=JSON.parse(key);
        const evolved=old&&old[0]===current[0]&&old[1]===current[1]&&current[5]>old[5];
        clearMap();
        const canvas=document.createElement("canvas");
        canvas.id="arc-pet";canvas.setAttribute("aria-hidden","true");
        canvas.onportrait=()=>{
          const url=canvas.toDataURL("image/webp",.94);
          if(url.length>128)document.documentElement.style.setProperty("--lumi-portrait",'url("'+url+'")');
        };
        mapPet=global.arcadiaStudio(canvas,{...c,charm:global.vqAtlas?.charm()},form,true);
        mapKey=key;
        canvas.addEventListener("webglcontextlost",()=>{if(canvas.isConnected)failed()});
        petLink.prepend(canvas);positionPet();
        if(evolved)mapPet.act("evolve");else if(mapPet.mood!=="Con sueño")mapPet.act("wave");
      }catch{failed()}
    }
    updateMap=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(paintMap)};

    function positionPet(){
      const arena=by("main-companion-svg");
      const source=by("arc-pet");
      if(!source)return;
      const target=panel.open&&!el("room").hidden?el("stage"):
        arena.closest(".tab-panel")?.classList.contains("active")?arena:petLink;
      if(source.parentElement!==target)target.prepend(source);
    }
    for(const [id,pose] of [["main-companion-svg","joy"],["dance-comp-btn","wave"],["pet-comp-btn","joy"]]){
      by(id).addEventListener("click",()=>mapPet?.act(pose));
    }
    panel.addEventListener("close",positionPet);
    new MutationObserver(positionPet).observe(panel,{attributes:true,attributeFilter:["open"]});
    new MutationObserver(positionPet).observe(by("tab-companion"),{attributes:true,attributeFilter:["class"]});
    petLink.addEventListener("pointerenter",event=>{
      const box=petLink.getBoundingClientRect();
      mapPet?.act("joy",box.width&&Number.isFinite(event.clientX)?2*(event.clientX-box.left)/box.width-1:0);
    });
    // Recover once on return, never recreate a failed context every frame.
    function resumeValley(){
      if(terrainLost){terrainLost=false;valleyKey=null}
      updateMap();
    }
    panel.addEventListener("close",resumeValley);
    // The studio pauses drawing while hidden. Keep its context for short app switches.
    let releaseTimer;
    document.addEventListener("visibilitychange",()=>{
      clearTimeout(releaseTimer);
      if(document.hidden){
        releaseTimer=setTimeout(()=>{if(document.hidden)clearMap()},30000);
        return;
      }
      if(unavailable){unavailable=false;by("arc-notice").textContent=""}
      resumeValley();
    });
    new MutationObserver(updateMap).observe(document.documentElement,{attributes:true,attributeFilter:["data-skin","data-season","data-landscape","data-quality"]});
    updateMap();
    const games=by("arc-games"),voice=by("arc-voice");
    let board,turn;
    function clearGame(){
      clearTimeout(turn);
      board?.remove();board=null;by("arc-walk")?.remove();studio.onkeydown=null;
      by("arc-actions").hidden=false;
      games.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed","false"));
    }
    function explore(){
      const items=global.vqAtlas.discoveries();
      let x=0,z=0,friend=false;
      const zone=()=>x< -1.8?"Bosque rosa":x>1.8?"Ribera":"Prado";
      const status=()=>zone()+" · "+items.filter(i=>i.found).length+"/3 cristales";
      const surface=document.createElement("button");
      surface.type="button";surface.id="arc-walk";
      surface.setAttribute("aria-label","Toca el terreno o usa las flechas para caminar");
      by("arc-view").append(surface);
      board=document.createElement("div");board.id="arc-steps";
      games.after(board);
      viewer.garden(4,null);
      viewer.roam(x,z,items);
      voice.textContent=status()+" · Toca el suelo para explorar.";
      const invite=document.createElement("button");
      function walk(dx,dz){
        if(owner!==scope()||!viewer)return;
        x=Math.min(3.4,Math.max(-3.4,x+dx));z=Math.min(1.25,Math.max(-1.25,z+dz));
        const near=Math.hypot(x-.96,z+.72)<.82;
        invite.disabled=!friend&&!near;
        invite.textContent=friend?"Despedir":near?"Invitar":"Acércate a Pío";
        const prize=items.find(i=>!i.found&&Math.hypot(x-i.x,z-i.z)<.47);
        voice.textContent=status()+(near&&!friend?" · ¡Pío quiere jugar!":"");
        const duration=viewer.roam(x,z,items,friend);
        clearTimeout(turn);
        if(prize)turn=setTimeout(()=>{
          if(!studio.open||owner!==scope()||!surface.isConnected)return;
          const saved=global.vqAtlas.collect(prize.id);
          prize.found=saved;
          viewer.roam(x,z,items,friend);
          if(saved)viewer.act("joy");
          voice.textContent=saved?status()+" · ¡"+prize.name+"!":"No se pudo guardar el cristal.";
        },duration+40);
      }
      surface.onclick=e=>{
        if(!e.detail)return;
        const r=surface.getBoundingClientRect();
        walk(4*((e.clientX-r.left)/r.width-.5),5*((e.clientY-r.top)/r.height-.53)-z);
      };
      const moves={ArrowLeft:[- .6,0,"←","Izquierda"],ArrowUp:[0,-.6,"↑","Arriba"],ArrowDown:[0,.6,"↓","Abajo"],ArrowRight:[.6,0,"→","Derecha"]};
      studio.onkeydown=e=>{
        if(Object.hasOwn(moves,e.key)){e.preventDefault();walk(...moves[e.key])}
      };
      for(const [dx,dz,label,title] of Object.values(moves)){
        const b=document.createElement("button");b.type="button";b.textContent=label;
        b.setAttribute("aria-label",title);b.onclick=()=>walk(dx,dz);board.append(b);
      }
      invite.type="button";invite.textContent="Acércate a Pío";invite.disabled=true;
      invite.onclick=()=>{
        friend=!friend;walk(0,0);
        voice.textContent=friend?"¡Pío te acompaña!":"Pío vuelve al prado.";
      };
      board.append(invite);
      const climate=document.createElement("select");
      climate.setAttribute("aria-label","Clima del paseo");
      for(const [key,label] of Object.entries({auto:document.documentElement.dataset.season==="zone"?"Según la zona":"Según estación",sun:"Despejado",rain:"Lluvia",snow:"Nieve",petals:"Pétalos"}))
        climate.add(new Option(label,key));
      climate.onchange=()=>viewer?.weather(climate.value);
      board.append(climate);
    }
    function play(mode){
      if(!viewer)return;
      clearGame();
      viewer.garden(null,null);
      voice.textContent="Toca o arrastra para girar";
      if(!mode)return;
      games.querySelector('[data-game="'+mode+'"]').setAttribute("aria-pressed","true");
      by("arc-actions").hidden=true;
      if(mode==="walk")return explore();
      board=document.createElement("div");board.id="arc-grid";
      by("arc-view").append(board);
      let position=4,score=0,first=null,locked=false,attempts=0;
      const deck=["♥","☀","✿","☾","♥","☀","✿","☾"];
      for(let i=7;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];
      }
      deck.splice(4,0,"");
      const tiles=Array.from({length:9},(_,i)=>{
        const b=document.createElement("button");b.type="button";
        b.onclick=()=>move(i);
        b.onkeydown=e=>{
          const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:3,ArrowUp:-3}[e.key];
          if(d){e.preventDefault();tiles[i+d]?.focus()}
        };
        board.append(b);return b;
      });
      const route=mode==="trail";
      let goal;
      function mark(){
        const options=tiles.map((_,i)=>i).filter(i=>Math.abs(i%3-position%3)+Math.abs(Math.floor(i/3)-Math.floor(position/3))>=2);
        goal=options[Math.floor(Math.random()*options.length)];
      }
      function paint(message){
        viewer.garden(position,route&&score<5?goal:null);
        tiles.forEach((b,i)=>{
          const face=route?"":b.dataset.found||i===first?deck[i]:i===4?"":"?";
          b.textContent=face;
          b.setAttribute("aria-label","Casilla "+(i+1)+(position===i?" · Lumi":"")+(route&&i===goal&&score<5?" · Estrella":"")+(face?" · "+face:"")+(b.dataset.found?" · pareja":""));
        });
        voice.textContent=message||(route?"Avanza una casilla sin diagonales · "+score+"/5 ★":"Encuentra las parejas · "+score+"/4");
      }
      function move(i){
        if(locked)return;
        if(route){
          if(Math.abs(i%3-position%3)+Math.abs(Math.floor(i/3)-Math.floor(position/3))!==1){
            voice.textContent="Toca una casilla vecina en horizontal o vertical.";return;
          }
          position=i;attempts++;
          if(position===goal){score++;mark()}
        }else{
          if(i===4||i===first||tiles[i].dataset.found)return;
          if(first===null){first=i;paint();return}
          attempts++;
          if(deck[first]!==deck[i]){
            locked=true;
            tiles[i].textContent=deck[i];tiles[i].setAttribute("aria-label",deck[i]);
            voice.textContent="Son distintas. Intenta otra vez.";
            turn=setTimeout(()=>{first=null;locked=false;paint()},1050);return;
          }
          tiles[first].dataset.found=tiles[i].dataset.found="yes";
          first=null;score++;
        }
        locked=score===(route?5:4);
        paint(locked?"¡Lo lograste! "+attempts+(route?" pasos":" intentos")+" · Toca el juego para repetir.":"");
        if(locked)viewer.act("joy");
      }
      mark();paint();
    }
    games.onclick=e=>{if(e.target.matches("button"))play(e.target.dataset.game)};
    function closeStudio(){
      clearGame();
      games.hidden=false;viewer?.close();viewer=null;
      by("arc-view").replaceChildren();
    }
    studio.onclose=()=>{if(!studio.open)closeStudio()};
    const zoom=document.createElement("input");zoom.type="range";zoom.min=80;zoom.max=135;zoom.step=5;zoom.value=100;
    zoom.setAttribute("aria-label","Zoom de la vista 3D");zoom.oninput=()=>viewer?.zoom(+zoom.value/100);
    const views=by("house-views");
    function selectView(key){
      for(const b of views.children)b.setAttribute("aria-pressed",String(b.dataset.view===key));
      zoom.value=100;
    }
    for(const b of views.children)b.onclick=()=>{
      selectView(b.dataset.view);
      viewer?.frameRoom(b.dataset.view);
    };
    by("arc-voice").before(zoom);
    const camera=document.createElement("button");
    camera.type="button";camera.className="chip-btn";camera.textContent="Ver sobre la cámara";
    by("arc-voice").after(camera);
    let stream,cameraToken=0;
    function stopCamera(){
      cameraToken++;
      stream?.getTracks().forEach(t=>t.stop());stream=null;
      by("arc-view").querySelector("video")?.remove();
      camera.textContent="Ver sobre la cámara";camera.disabled=false;
    }
    camera.onclick=async()=>{
      if(stream)return stopCamera();
      const token=++cameraToken;
      camera.disabled=true;
      try{
        const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
        if(token!==cameraToken||!studio.open||document.hidden){next.getTracks().forEach(t=>t.stop());return}
        stream=next;
        const video=document.createElement("video");video.muted=true;video.playsInline=true;
        video.srcObject=next;by("arc-view").prepend(video);
        await video.play();
        if(token!==cameraToken)return;
        camera.disabled=false;camera.textContent="Apagar cámara";
        next.getVideoTracks()[0].onended=()=>{if(token===cameraToken)stopCamera()};
      }catch{
        if(token===cameraToken){stopCamera();by("arc-voice").textContent="Cámara no disponible. Puedes seguir jugando."}
      }
    };
    const spatial=document.createElement("button");
    spatial.type="button";spatial.className="chip-btn";spatial.hidden=true;
    spatial.textContent="Colocar en una superficie";
    camera.after(spatial);
    let presenting=false;
    spatial.onclick=async()=>{
      if(!viewer||presenting)return;
      const current=viewer;
      stopCamera();presenting=spatial.disabled=true;
      by("arc-voice").textContent="Busca el aro en el suelo. Toca para colocar o mover a Lumi.";
      try{await current.placeInRoom()}
      catch{if(current===viewer)by("arc-voice").textContent="No se pudo iniciar la vista espacial. Prueba la cámara."}
      finally{presenting=spatial.disabled=false}
    };
    studio.addEventListener("close",stopCamera);
    games.addEventListener("click",stopCamera,true);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)stopCamera()});
    global.addEventListener("vitaquest:profile-selected",()=>studio.close());
    document.addEventListener("visibilitychange",()=>{if(document.hidden&&studio.open&&!presenting)studio.close()});
    launch.onclick=()=>openViewer(false);
    by("arc-house").onclick=()=>openViewer(true);
    by("post-visit").onclick=()=>{
      const post=parsePost(by("post-in").value);
      if(!post?.home){by("post-note").textContent="Postal no válida o caducada.";return}
      openViewer(true,post.home);
    };
    async function openViewer(house,visit=null){
      if(studio.open)return;
      if(viewer)closeStudio();
      const startOwner=visit?scope():owner;
      by("arc-house").disabled=launch.disabled=true;
      by("arc-notice").textContent="";
      try{
        await loadStudio();
        if(startOwner!==scope()||(visit?!by("post-office").open:!panel.open))return;
        const c=read().companion,canvas=document.createElement("canvas");
        const speciesTitle=global.VitaCompanion.CREATURES[c.species||"sprout"].name;
        by("arc-title").textContent=c.name&&c.name!==speciesTitle?c.name+" · "+speciesTitle:speciesTitle;
        by("arc-voice").textContent="Arrastra para girar";
        by("arc-view").replaceChildren(canvas);
        games.hidden=house;
        views.hidden=!house;selectView("home");spatial.hidden=true;
        if(!house&&navigator.xr)navigator.xr.isSessionSupported("immersive-ar").then(ok=>{
          if(canvas.isConnected)spatial.hidden=!ok;
        }).catch(()=>{});
        camera.hidden=house||!navigator.mediaDevices?.getUserMedia;
        const room=visit||(house?global.vqAtlas.home():null);
        if(visit)by("arc-title").textContent="De visita · "+speciesTitle;
        viewer=global.arcadiaStudio(canvas,{...c,home:room,roomLight:visit?0:Number(el("stage").dataset.light),guest:room?.guest,lanterns:global.vqAtlas.hasReward("lanterns"),festival:global.vqAtlas.hasReward("festival"),charm:global.vqAtlas.charm(),pace:global.vqAtlas.bond().pace},chosenForm(c));
        canvas.addEventListener("pet-touch",e=>{
          const greeting=e.detail==="wave"?"¡Hola!":"¡Gracias por la caricia!";
          voice.textContent=(greeting+" "+global.vqAtlas.bond(e.detail).response.trim()).trim();
        });
        canvas.addEventListener("room-touch",e=>voice.textContent=({stool:"¡Un descanso!",telescope:"¡A mirar estrellas!",dim:"El cristal descansa",crystal:"¡El cristal brilla!",lamp:"Lámpara encendida",dark:"Lámpara apagada",stars:"¡Encontré una estrella!",story:"Una página más…",books:"¡Hora del cuento!",bed:"Dulces sueños…",plant:"¡Qué bien huele!"})[e.detail]||"¡Voy!");
        by("arc-voice").textContent=house?(room.guest?"Toca un mueble · Arrastra para girar":"Toca el suelo o un mueble · Arrastra para girar"):global.vqAtlas.bond().info;
        canvas.addEventListener("webglcontextlost",()=>{if(studio.open&&canvas.isConnected)studio.close()});
        studio.showModal();
        if(unavailable){unavailable=false;updateMap()}
      }catch{
        closeStudio();
        by(visit?"post-note":"arc-notice").textContent="Vista 3D no disponible. Puedes seguir jugando en el Santuario.";
      }finally{by("arc-house").disabled=launch.disabled=false}
    };
    for(const b of by("arc-actions").children)b.onclick=()=>{
      viewer?.act(b.dataset.pose);
      if(b.dataset.pose==="evolve"){
        const stage=global.VitaCompanion.getStageInfo(read().companion.xp).current;
        voice.textContent=stage.name+" · Nivel "+stage.level;return;
      }
      by("arc-voice").textContent=global.vqAtlas.bond(b.dataset.pose).response||({feed:"¡Qué rica fruta!",fetch:"¡Otra vez!",joy:"¡Qué alegría! ♥",wave:"¡Hola! ✦",sleep:"Dulces sueños…",idle:"¡Estoy aquí!"})[b.dataset.pose];
    };
    el("home").onclick=()=>open(true);
    el("book").onclick=()=>open(false);
    el("room").addEventListener("furniture-touch",e=>{
      const response={stool:["sleep","¡Un descanso!"],telescope:["wave","¡A mirar estrellas!"],crystal:["evolve","¡El cristal brilla!"],lamp:["joy","¡Qué luz tan cálida!"],bed:["sleep","Dulces sueños…"],books:["wave","¡Hora del cuento!"],plant:["cuddle","¡Qué bien huele!"]}[e.detail];
      if(!response)return;
      mapPet?.act(response[0]);
      el("talk").textContent=response[1];
    });
    let greetingStep=0;
    panel.addEventListener("close",()=>{greetingStep=0});
    el("stage").onclick=event=>{
      const c=read().companion;
      const rect=el("stage").getBoundingClientRect();
      const x=event.detail?(event.clientX-rect.left)/rect.width:.5;
      const y=event.detail?(event.clientY-rect.top)/rect.height:.6;
      const pose=x<.27||x>.73?"wave":y<.4?"cuddle":"joy";
      if(pose==="joy"&&++greetingStep%2===0){
        const {current,next,missingXp}=getStageInfo(c.xp);
        mapPet?.act("evolve");
        el("talk").textContent=c.name+" · "+(next?
          "¡Me faltan "+missingXp+" XP para "+next.name+"!":
          "¡Llegamos a "+current.name+" juntos!");
        return;
      }
      mapPet?.act(pose,2*x-1);
      const greeting={bunny:"¿Saltamos hasta la luna?",panda:"Tengo una merienda para dos.",kitten:"Miau… ¿una caricia?",wolf:"¿Exploramos la montaña?",sakura:"Hoy llueven pétalos.",fox:"Encontré un rincón tranquilo entre los árboles.",dragon:"Hoy guardo el fuego para iluminar tu camino.",axolotl:"Hagamos una pausa junto al agua.",sprout:"Cada brote crece a su ritmo."};
      const reply=pose==="cuddle"?"¡Me encantan esas caricias!":pose==="wave"?"¡Hola! Te veo desde aquí.":greeting[c.species]||greeting.sprout;
      el("talk").textContent=c.name+" · "+reply;
      if(document.documentElement.dataset.motion!=="reduced"&&!global.matchMedia("(prefers-reduced-motion: reduce)").matches)
        el("pet").animate?.([{transform:"translateY(0)"},{transform:"translateY(-10px) rotate(-4deg)"},{transform:"translateY(0)"}],{duration:420});
    };
    light.onchange=deco.onchange=()=>{
      if(scope()!==owner)return panel.close();
      room();
      try{localStorage.setItem(owner,""+light.selectedIndex+deco.selectedIndex)}
      catch{el("talk").textContent="Cambio temporal. Sin espacio en el dispositivo."}
    };
    el("month").onclick=()=>{monthly=!monthly;period=0;limit=7;journal()};
    el("prev").onclick=()=>{period++;limit=7;journal()};
    el("next").onclick=()=>{period=Math.max(0,period-1);limit=7;journal()};
    el("filter").onchange=()=>{period=0;limit=7;journal()};
    el("more").onclick=()=>{limit+=7;journal()};
    global.addEventListener("vitaquest:profile-selected",()=>{
      panel.close();el("entries").replaceChildren();el("pet").replaceChildren();el("talk").textContent="";
    });
  }
  function bind(read){
    refuge(read);practice();sunlight();
    let timer;
    function resume(){
      clearTimeout(timer);
      if(document.hidden)return;
      sunlight();
      timer=setTimeout(resume,3600000-Date.now()%3600000);
    }
    document.addEventListener("visibilitychange",resume);resume();
    postOffice(read);
    refresh=together();
    by("exp-scene").onchange=event=>{
      try{localStorage.setItem(key(),event.target.value);draw(read())}
      catch{by("exp-status").textContent="Sin espacio para guardar el escenario."}
    };
    // Keep the live controls, listeners and timer intact.
    const panel=by("immersion"),expand=by("expand-session"),card=expand.parentElement;
    const anchor=document.createComment("timer");
    expand.onclick=()=>{
      card.before(anchor);
      panel.append(card);
      expand.hidden=true;
      panel.showModal();
    };
    panel.onclose=()=>{
      anchor.replaceWith(card);
      expand.hidden=false;
      expand.focus();
    };
  }
  // Local vector silhouettes serve as category signs, not technique instructions.
  const icons={
    balance:"M16 9V19L10 28M16 19L22 28M4 8L10 13H22L28 8",
    legs:"M9 7V25M15 14H9M18 8L13 16L21 17L20 25H24M13 16H8M16 12L22 11L26 8",
    push:"M3 23L10 17L22 14L25 23H29M10 17L6 23M20 15L18 23H21",
    pull:"M4 4H28M8 5L10 13L16 16L22 13L24 5M16 16V21L12 26H7M16 21L20 26H25",
    walk:"M18 10L14 19L20 22L23 28M14 19L10 25H5M16 13L10 12L6 17M18 11L21 16H27",
    weight:"M3 13V19M6 10V22M9 13V19M9 16H23M23 13V19M26 10V22M29 13V19",
    rest:"M7 12H23V18Q23 26 15 26T7 18ZM23 13Q32 16 23 20M12 4Q16 6 12 9M18 4Q22 6 18 9",
    dawn:"M3 22H29M8 21A8 8 0 0 1 24 21M16 5V9M6 9L9 12M26 9L23 12M10 26H22",
    noon:"M16 3V6M16 26V29M3 16H6M26 16H29M7 7L9 9M23 23L25 25M7 25L9 23M23 9L25 7M23 16A7 7 0 1 1 9 16A7 7 0 1 1 23 16",
    moon:"M13 4A12 12 0 1 0 28 20A12 12 0 0 1 13 4ZM23 5V13M19 9H27",
    fruit:"M16 12C3 3 3 26 12 27L16 26L20 27C29 26 29 3 16 12ZM16 12L13 5M17 9Q24 10 24 4Q17 3 17 9Z"
  };
  function picture(type){
    const head={balance:[16,5],legs:[20,5],push:[26,12],pull:[16,11],walk:[19,6]}[type];
    return '<svg class="sign-art" aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[type]+'"/>'+
      (head?'<circle fill="currentColor" stroke="none" r="2.7" cx="'+head[0]+'" cy="'+head[1]+'"/>':'')+'</svg>';
  }
  function exercise(name){
    return picture(/descanso|pausa/i.test(name)?"rest":/sentadilla|sentarse|silla/i.test(name)?"legs":/flexion|flexión|plancha/i.test(name)?"push":/dominada/i.test(name)?"pull":/marcha|camin|trote|paso|zancada/i.test(name)?"walk":/peso muerto|mancuerna|barra|press|curl/i.test(name)?"weight":"balance");
  }
  function diary(box,meal,items,kcal,total){
    const index=["Desayuno","Almuerzo","Cena","Snack"].indexOf(meal);
    const head=document.createElement("div");
    head.className="meal-group-head";
    head.innerHTML=picture(["dawn","noon","moon","fruit"][index])+"<strong>"+meal+"</strong><span>"+(items.length?kcal+" kcal":"Sin registro")+"</span>";
    const add=document.createElement("button");
    add.type="button";add.className="meal-plus";add.textContent="＋";
    add.setAttribute("aria-label","Añadir a "+meal);
    add.onclick=()=>{by("food-jump-add").click();by("food-meal-select").value=meal};
    head.append(add);
    box.append(head);
    if(items.length){
      const bar=document.createElement("progress");
      bar.max=Math.max(1,total);bar.value=kcal;
      bar.setAttribute("aria-label",meal+" · proporción de las kcal registradas");
      const strip=document.createElement("div");
      strip.className="macro-strip";
      for(const [i,key] of ["prot","carbs","fat"].entries()){
        const value=items.every(x=>Number.isFinite(x[key]))?Number(items.reduce((n,x)=>n+x[key],0).toFixed(1))+" g":"—";
        const cell=document.createElement("span");
        const amount=document.createElement("b");
        amount.textContent=value;
        cell.append(["Proteína","Carbohidratos","Grasa"][i],amount);
        strip.append(cell);
      }
      box.append(bar,strip);
    }
  }
  // Side view, in order: shoulder, hip, knee, ankle, elbow, hand.
  const standing=[57,29,57,66,58,92,57,118,59,49,60,69];
  const hinge=[81,52,46,67,60,92,57,118,81,72,80,92];
  const guides=[
    [/^press de piso con mancuernas$/i,[26,113,63,113,80,94,90,118,43,116,43,96],[26,113,63,113,80,94,90,118,26,93,26,73],"Apoya los pies. Con los antebrazos verticales, empuja hacia arriba y baja hasta apoyar suavemente los brazos."],
    [/^press de hombro sentado$/i,"rack","press","Apoya los pies y mantén el torso estable. Empuja hacia arriba sin arquear la espalda y desciende con control."],
    [/^elevación lateral$/i,"low","wide","Con los codos ligeramente flexionados, eleva los brazos hasta una altura cómoda, como máximo a los hombros. Baja despacio."],

    [/^sentadillas?( goblet| con peso corporal| con tempo)?$/i,[...standing.slice(0,8),73,47,73,29],[55,53,34,84,62,92,57,118,75,69,79,52],"Mantén todo el pie apoyado. Baja hasta una profundidad cómoda y empuja el suelo para subir."],
    [/^peso muerto rumano$/i,standing,hinge,"Lleva la cadera atrás con las rodillas suaves. Mantén la carga cerca de las piernas y vuelve a erguirte."],
    [/^curl (de bíceps|martillo)$/i,standing,[...standing.slice(0,10),72,34],"Deja el codo junto al torso. Flexiona sin balancearte y baja con control."],
    [/^remo (inclinado con mancuernas|con mochila estable)$/i,hinge,[...hinge.slice(0,8),62,46,67,65],"Conserva la inclinación del tronco. Lleva el codo hacia la cadera y baja despacio."],
    [/^(elevación de pantorrillas|pantorrilla de pie)$/i,standing,standing.map((n,i)=>i%2?n-8:n+4),"Usa un apoyo si lo necesitas. Sube sobre el antepié y baja los talones sin rebote."],
    [/^puente de glúteo(s| con mancuerna)?$/i,[23,115,60,115,79,95,86,118,43,118,63,118],[23,115,56,98,80,86,86,118,43,118,63,118],"Apoya hombros y pies. Eleva la pelvis hasta alinear rodillas, caderas y hombros sin arquear la espalda."],
    [/^flexiones( inclinadas o en suelo| \(Push-ups o en rodillas\))?$/i,[89,79,55,94,31,105,8,116,89,99,89,119],[90,105,54,110,29,114,4,118,71,99,84,119],"Variante en suelo. Mantén el cuerpo alineado y dobla los codos en diagonal. Empuja con ambas manos."],
    [/^flexiones inclinadas$/i,[86,43,55,70,32,92,10,115,86,63,86,83],[92,65,57,87,32,101,10,115,72,68,86,83],"Apoya las manos en una superficie firme. Mantén el cuerpo alineado y acerca el pecho al apoyo sin dejar caer la cadera."],
    [/^sentadilla dividida( con mancuernas)?$/i,[60,34,55,68,75,90,77,118,63,54,64,74],[63,56,55,90,82,92,77,118,66,76,67,96],"Mantén los pies separados. Baja la rodilla trasera sin golpear el suelo y empuja con el pie delantero. Repite al otro lado."],
    [/^remo a una mano$/i,hinge,[...hinge.slice(0,8),62,46,67,65],"Con el tronco estable, lleva el codo hacia la cadera sin girar el torso. Baja la carga con control y cambia de lado."],
    [/^sentadilla a silla$/i,[...standing.slice(0,8),77,30,97,30],[58,55,35,84,63,91,58,118,78,55,98,55],"Coloca detrás una silla estable sin ruedas. Toca el asiento con control y vuelve a levantarte con los pies apoyados."]
  ];
  const guide=ex=>guides.find(([pattern])=>pattern.test(ex?.name));
  // Shared scenery and athlete. Keep the node order identical between key poses.
  const dojo=`<path fill="#ffe7ac" opacity=".14" d="M15 111V60a45 45 0 0 1 90 0v51Z"/>
    <path stroke="#e8c189" opacity=".32" d="M11 111V60a49 49 0 0 1 98 0v51M4 111h112M24 111l-15 22m87-22 15 22"/>
    <path fill="#7778ac" opacity=".48" d="M15 106V75l21-18 27 23 21-29 21 16v39Z"/>
    <path fill="#303d66" d="M15 110V79l24 7 20-13 27 15 19-12v34Z"/>
    <ellipse cx="60" cy="122" rx="58" ry="5" fill="#070f27" opacity=".66"/>
    <path stroke="#a5bfe3" opacity=".5" d="M3 123H117"/>`;
  const bell=`<path stroke="#c1cce5" stroke-width="3" d="M-6 0H6"/>
    <path stroke="#17203f" stroke-width="5" d="M-6 -4V4M6 -4V4"/>
    <path stroke="#ffc66a" stroke-width="2" d="M-6 -4V4M6 -4V4"/>`;
  function head(x,y,front,angle=0){
    return `<circle cx="${x}" cy="${y}" r="8" fill="#40254a"/>
    <g transform="translate(${x} ${y})"><g transform="rotate(${angle})">
      <path fill="#3a2548" d="${angle===-90?"M-4-4Q-9-13-4-13L0-10Q-5-9-4-4":"M-5-4Q-13-10-13 0L-16 6Q-7 5-5-4"}"/>
      <path fill="#f4ac80" d="M-6-1Q-7 7 1 8Q8 8 7-3Q0-6-6-1"/>
      <path fill="#382244" d="M-8 2Q-1 1 3-5L8-1Q6-10-3-8Q-9-6-8 2"/>
      <path stroke="#ffcc65" stroke-width="2" d="M-8-2Q0-5 7-3"/>
      <path stroke="#392441" stroke-width="1.5" d="M4 1v1${front?"M-2 1v1":""}"/>
      <path stroke="#ffe6b2" d="M-5 3v1"/>
    </g></g>`;
  }
  function frontPose(key){
    const seated=key==="rack"||key==="press";
    const [elbow,hand]={rack:["29 64","29 44"],press:["45 34","47 14"],low:["40 58","37 75"],wide:["27 43","9 45"]}[key];
    const arm=`<path d="M48 ${seated?53:40}L${elbow} ${hand}" stroke="#f4ac80" stroke-width="7"/><g transform="translate(${hand})">${bell}</g>`;
    return `<svg viewBox="-4 0 128 134" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${dojo}
    ${seated?'<path d="M37 119V91H83V119" stroke="#b28e89" stroke-width="5"/>':""}
    <path d="M45 117L47 91 54 ${seated?84:72}H66L73 91 75 117" stroke="#8389cf" stroke-width="11"/>
    <path d="M39 119h8m26 0h8" stroke="#fff3d4" stroke-width="7"/>
    <g transform="translate(0 ${seated?13:0})">${head(60,25,true)}
    <path d="M46 37Q60 33 74 37L70 72H50Z" fill="#45d6bf"/>
    <path d="M47 39L60 52 73 39M51 66H69" stroke="#1c7883" stroke-width="4"/>
    <path fill="#fff4ac" d="M60 41l4 6-4 6-4-6z"/></g>
    ${arm}<g transform="translate(120 0) scale(-1 1)">${arm}</g></svg>`;
  }
  function pose([x,y,h,v,k,l,a,b,e,f,w,z],name){
    const weighted=/mancuerna|curl|goblet|peso muerto|remo a una mano/i.test(name);
    const bridge=/puente/i.test(name);
    const angle=Math.atan2(y-v,x-h), hx=x+15*Math.cos(angle),hy=y+15*Math.sin(angle);
    const leg=`M${h} ${v}L${k} ${l} ${a} ${b}`,torso=`M${h} ${v}L${x} ${y}`;
    return `<svg viewBox="-6 -5 132 139" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${dojo}
      ${/a silla/i.test(name)?'<path d="M8 67V119M8 94H49V119" stroke="#bf926e" stroke-width="5"/>':""}
      ${/flexiones inclinadas$/i.test(name)?'<path d="M80 88H115M86 88V120M111 88V120" stroke="#cf9975" stroke-width="6"/>':""}
      ${/dividida/i.test(name)?`<path stroke="#5c69a2" stroke-width="10" d="M${h} ${v}L${v>80?46:37} ${v>80?113:93} 18 116"/><path stroke="#ffecc7" stroke-width="5" d="M18 116l9 4"/>`:""}
      <path stroke="#494c87" stroke-width="12" d="${leg}"/>
      <path stroke="#979ee7" stroke-width="8" d="${leg}"/>
      <path stroke="#484777" stroke-width="12" d="M${h} ${v}L${(h+k)/2} ${(v+l)/2}"/>
      <path stroke="#208c92" stroke-width="17" d="${torso}"/>
      <path stroke="#5ce6c6" stroke-width="12" d="${torso}"/>
      <path stroke="#fff2a9" stroke-width="3" d="M${x} ${y}L${x*.68+h*.32} ${y*.68+v*.32}"/>
      ${head(hx,hy,false,/flexiones/i.test(name)?80:bridge||/piso/i.test(name)?-90:0)}
      <path stroke="#ef9666" stroke-width="8" d="M${x} ${y}L${e} ${f} ${w} ${z}"/>
      <path stroke="#ffcb98" stroke-width="5" d="M${x} ${y}L${e} ${f} ${w} ${z}"/>
      <path stroke="#fff1cf" stroke-width="6" d="M${a} ${b}L${a+10} 120"/>
      <g transform="translate(${bridge&&weighted?h:w} ${bridge&&weighted?v-10:z})">${weighted?bell:'<circle r="4" fill="#ffbc82"/>'}</g></svg>`;
  }
  const muscles=["Pectoral · tríceps","Deltoides · tríceps","Deltoides lateral","Cuádriceps · glúteos","Isquiotibiales · glúteos","Flexores del codo","Dorsal · espalda media","Gemelos · sóleo","Glúteos · isquiotibiales","Pectoral · tríceps","Pectoral · tríceps","Cuádriceps · glúteos","Dorsal · espalda media","Cuádriceps · glúteos"];
  function motion(panel,entry){
    const [a,b]=panel.querySelectorAll("svg");
    const preview=document.getElementById("tech-motion");
    const play=document.getElementById("tech-play");
    const controls=by("tech-controls"),pause=by("tech-pause"),slow=by("tech-slow");
    controls.hidden=true;
    const root=document.documentElement;
    preview.replaceChildren();
    preview.hidden=true;
    play.hidden=matchMedia("(prefers-reduced-motion: reduce)").matches||root.dataset.motion==="reduced"||root.classList.contains("still-world");
    play.textContent="Ver movimiento";
    const dialog=document.getElementById("tech");
    const stop=()=>{
      controls.hidden=true;
      pause.onclick=slow.onclick=null;
      preview.replaceChildren();
      preview.hidden=true;
      panel.hidden=false;
      play.textContent="Ver movimiento";
    };
    dialog.onclose=stop;
    document.addEventListener("visibilitychange",function hide(){
      if(document.hidden)stop();
    },{signal:motion.listener.signal});
    play.onclick=()=>{
      if(!preview.hidden)return stop();
      const svg=a.cloneNode(true);
      const end=b.querySelectorAll("*");
      svg.querySelectorAll("*").forEach((node,i)=>{
        for(const key of ["d","cx","cy","transform"]){
          const from=node.getAttribute(key),to=end[i].getAttribute(key);
          if(!from||!to||from===to)continue;
          const transform=key==="transform";
          const anim=document.createElementNS(svg.namespaceURI,transform?"animateTransform":"animate");
          if(transform)anim.setAttribute("type","translate");
          const coords=v=>transform?v.slice(10,-1):v;
          anim.setAttribute("attributeName",key);
          anim.setAttribute("values",[from,to,from].map(coords).join(";"));
          anim.setAttribute("dur","3.6s");
          anim.setAttribute("repeatCount","indefinite");
          anim.setAttribute("calcMode","spline");
          anim.setAttribute("keySplines",".4 0 .6 1;.4 0 .6 1");
          node.append(anim);
        }
      });
      panel.hidden=true;
      preview.hidden=false;
      preview.append(svg);
      controls.hidden=false;
      pause.textContent="Pausar";
      slow.setAttribute("aria-pressed","false");
      by("tech-frame").textContent="Ver posición final";
      by("tech-frame").onclick=()=>{
        svg.pauseAnimations();
        const final=by("tech-frame").textContent==="Ver posición final";
        svg.setCurrentTime(final?(slow.getAttribute("aria-pressed")==="true"?3.6:1.8):0);
        by("tech-frame").textContent=final?"Ver inicio":"Ver posición final";
        pause.textContent="Reanudar";
      };
      pause.onclick=()=>{
        if(svg.animationsPaused())svg.unpauseAnimations();
        else svg.pauseAnimations();
        pause.textContent=svg.animationsPaused()?"Reanudar":"Pausar";
      };
      slow.onclick=()=>{
        const on=slow.getAttribute("aria-pressed")!=="true";
        const position=(svg.getCurrentTime()/(on?3.6:7.2))%1;
        const duration=on?7.2:3.6;
        svg.querySelectorAll("animate,animateTransform").forEach(a=>a.setAttribute("dur",duration+"s"));
        svg.setCurrentTime(position*duration);
        slow.setAttribute("aria-pressed",String(on));
      };
      play.textContent="Volver a las posiciones";
    };
  }
  function showGuide(ex,sequence=[]){
    const entry=guide(ex);
    if(!entry)return;
    const id=name=>document.getElementById(name);
    const index=sequence.indexOf(ex);
    id("demo-nav").hidden=index<0||sequence.length<2;
    id("demo-count").textContent=(index+1)+" de "+sequence.length;
    for(const [key,step] of [["demo-prev",-1],["demo-next",1]]){
      const next=sequence[index+step];
      id(key).disabled=!next;
      id(key).onclick=()=>{if(next)showGuide(next,sequence)};
    }
    id("tech-name").textContent=ex.name;
    global.vqAtlas?.technique(entry,guides.indexOf(entry),ex.name);
    id("tech-tip").textContent=entry[3];
    const errors=[
      "rebotar los codos contra el suelo","arquear la zona lumbar al empujar","impulsar el peso con el tronco",
      "levantar los talones al bajar","redondear la espalda para bajar más","balancear el torso al subir",
      "tirar con un giro del tronco","rebotar al bajar los talones","arquear la espalda al elevar la cadera",
      "dejar caer la cadera","apoyarte en una superficie inestable","perder el equilibrio al bajar",
      "girar el tronco al tirar","dejarte caer en la silla"
    ];
    id("tech-avoid").textContent="Evita "+errors[guides.indexOf(entry)]+".";
    const panel=id("poses");
    panel.innerHTML=entry.slice(1,3).map((p,i)=>`<div>${typeof p==="string"?frontPose(p):pose(p,ex.name)}${i?"02 · Movimiento":"01 · Inicio"}</div>`).join("");
    panel.dataset.focus="0";
    id("alternate").onclick=()=>{panel.dataset.focus=panel.dataset.focus==="0"?"1":"0"};
    id("tech-area").textContent=muscles[guides.indexOf(entry)];
    motion.listener?.abort();
    motion.listener=new AbortController();
    motion(panel,entry);
    if(!id("tech").open)id("tech").showModal();
    id("tech").scrollTop=0;
  }
  global.Expedition={loadRecord,chosenForm,skyFor,adventure,personalBests,parsePost,guide,showGuide,exercise,diary,directory,mealPlan,dayOffset,draw,bind,readyRecipes,groceries};
})(window);

;// Shared UI. The QA builder requires the authenticated transport.
(()=>{
 const by=id=>document.getElementById('tg-'+id);
 const root=by('content'), box=document.getElementById('lumi-pair');
 const greetings=['Cuenta conmigo','Hoy a tu ritmo','Gracias por acompañarme','Disfruta tu descanso'];
 const names=['Sol','Luna'], gifts=['Flor de luna','Estrella','Hoja dorada'];
 // Keep the live WebGL canvas and round only while the same home is shared.
 let activeVisit=null,challenge=null;
 function visitKey(state){
   const extras=state?.pairExtras,home=extras?.homes?.[1-me];
   return state?.accepted&&home?JSON.stringify([state.id,me,home,extras.profiles]):null;
 }
 let cleanup=()=>{},showModels=false;
 let changed=false,queued=false;
 let me=window.togetherActor??0, link=null, busy=false;
 const local=async({op,id,product,grams,revision,gift,greeting,requestId,code})=>{
   if(op==='invite'&&!link)link={id:crypto.randomUUID(),host:me,ticket:crypto.randomUUID(),expires:Date.now()+86400000,accepted:false,goods:[],notes:[],shopping:[]};
   if(op!=='read'&&op!=='invite'){
     if(!link||link.id!==id)throw Error();
     if(op==='leave')link=null;
     else if(op==='accept'&&link.host!==me&&code===link.ticket&&Date.now()<link.expires){
       link.accepted=true;link.ticket=null;
     }
     else if(!link.accepted)throw Error();
     else if(op==='gift'){
       if(link.notes.some(n=>n.author===me))throw Error();
       link.notes.push({author:me,gift,greeting});
     }else if(op==='need'){
       if(link.shopping.some(x=>x.item.toLowerCase()===product.toLowerCase()))throw Error();
       link.shopping.push({id:crypto.randomUUID(),item:product,grams});
     }else if(op==='bought'){
       link.shopping=link.shopping.filter(x=>x.id!==requestId);
     }else{
       const item=link.goods.find(x=>x.product===product);
       if(item?.revision!==revision)throw Error();
       if(item)link.goods.splice(link.goods.indexOf(item),1);
       if(grams)link.goods.push({product,grams,revision:crypto.randomUUID()});
     }
   }
   return link?structuredClone({...link,ticket:me===link.host?link.ticket:null,expired:Date.now()>=link.expires}):null;
 };
 const connected=true;
 const request=connected?cmd=>window.vqPairRequest(cmd):window.togetherQA||local;
 let epoch=0,seen='',activeId=null,revision=null,day=null;
 function invalidate(){
   challenge=null;showModels=false;epoch++;day=null;revision=null;seen='';activeId=null;changed=false;queued=false;
   cleanup();root.replaceChildren();by('status').textContent='';box.open=false;
 }
 function add(parent,tag,text,cls){
   const node=document.createElement(tag);
   if(cls)node.className=cls;
   node.textContent=text;parent.append(node);return node;
 }
 function button(parent,text,action,light=false){
   const b=add(parent,'button',text,light?'tg-light':'');
   b.type='button';b.onclick=action;return b;
 }
 async function run(op='read',params={},silent=false){
   if(connected&&navigator.onLine===false){by("status").textContent="Sin conexión. Vuelve a intentarlo cuando tengas red.";return;}
   const generation=epoch;
   if(busy){if(!silent)by('status').textContent='Actualización en curso. Vuelve a intentarlo en un momento.';return;}
   busy=true;root.inert=!silent;by('user').disabled=true;if(!silent)by('status').textContent='';
   try{
     const state=await request({op,...params});
     if(generation!==epoch)return;
     if(state?.unchanged)return;
     const key=JSON.stringify([state?.id,state?.rev,state?.expired,state?.contact,state?.notes?.length,state?.day]);
     if(silent&&key===seen)return;
     if(activeVisit&&activeVisit.key!==visitKey(state))activeVisit.close();
     if(silent&&changed&&activeId===state?.id){
       by('status').textContent='Hay cambios en el valle. Revisa antes de guardar.';
       return;
     }
     const homesOpen=!!root.querySelector('.tg-homes[open]')&&activeId===state?.id;
     const reopen=!!root.querySelector('.tg-route[open]')&&activeId===state?.id;
     day=state?.day;seen=key;activeId=state?.id;revision=state?.rev;by('status').textContent='';
     if(connected)me=state?.me??0;
     changed=false;render(state);
     if(homesOpen&&root.querySelector('.tg-homes'))root.querySelector('.tg-homes').open=true;
     if(reopen&&root.querySelector('.tg-route'))root.querySelector('.tg-route').open=true;
     if(op==='leave')by('status').textContent='Acceso cerrado. Los perfiles privados siguen intactos.';
   }catch(error){
     if(generation!==epoch)return;
     if(silent&&changed&&error.message!=='session'){
       activeVisit?.close();
       by('status').textContent='No se pudo actualizar el valle. Tu borrador sigue aquí.';
       return;
     }
     if(error.message==='home-format'){
       by('status').textContent='El servidor rechazó esta decoración. Prueba con los muebles clásicos. Tu casa local sigue intacta.';
       return;
     }
     revision=null;seen='';
     cleanup();root.replaceChildren();
     by('status').textContent='Cambio sin confirmar. Revisa el vínculo y las cantidades antes de reintentar.';
     if(error.message==='session')by('status').textContent=window.VitaCloud?.accessDenied?.()?'La sincronización está bloqueada. Revisa tu cuenta en Perfil.':window.VitaCloud?.getUser?.()?'Esperando la verificación de tu cuenta.':'Inicia sesión para abrir tu valle.';
     if(error.message==='missing')by('status').textContent='El servidor de QA aún no tiene activado Lumi Together.';
     button(root,'Consultar de nuevo',()=>run());
   }finally{busy=false;root.inert=false;by('user').disabled=false;if(queued){queued=false;refresh()}}
 }
 function render(state){
   const retained=activeVisit&&activeVisit.key===visitKey(state)?activeVisit:null;
   cleanup(retained);root.replaceChildren();
   const extras=state?.pairExtras;
   // Celebrate a confirmed transition in the same room, never the initial read.
   const complete=!!(state?.marks?.[0]&&state?.marks?.[1]);
   const celebrateNow=complete&&challenge?.id===state.id&&challenge.day===state.day&&!challenge.complete;
   challenge=state?.accepted&&state.day?{id:state.id,day:state.day,complete}:null;
   const names=[extras?.profiles[0]?.nickname||'Sol',extras?.profiles[1]?.nickname||'Luna'];
   const other=1-me,name=names[other];
   const call=(op,data)=>run(op,{id:state?.id,...data});
   add(root,'h3',names[me]+' · '+(state?.accepted?'En pareja':'Tu valle'));
   if(connected&&!state?.id){
     if(!state?.contact)return button(root,'Volver a consultar',()=>run());
     add(root,'p','Comparte tu identificador solo con quien quieras vincular. Caduca en 24 horas. La otra persona deberá devolverte un código privado.');
     const mine=add(root,'input','');
     mine.readOnly=true;mine.value=state.contact;mine.setAttribute('aria-label','Mi identificador temporal');mine.onclick=()=>mine.select();
     button(root,'Renovar identificador',()=>call('rotate'),true);
     const contact=add(root,'input','');contact.autocomplete='off';contact.placeholder='Identificador de la otra persona';contact.setAttribute('aria-label',contact.placeholder);
     contact.oninput=()=>{changed=true};
     button(root,'Crear invitación',()=>call('invite',{contact:contact.value.trim()}));
     button(root,'Consultar invitaciones',()=>run(),true);
     return;
   }
   if(!state?.accepted){
     add(root,'p','Ambos podrán cambiar la despensa común y ver los regalos. Tus comidas, peso y actividad quedan fuera.');
     if(!state)return button(root,'Invitar a '+name,()=>call('invite'));
     const mine=state.host===me;
     add(root,'strong',mine?'Esperando a '+name:name+' te invita a su valle');
     if(state.expired)add(root,'p','Invitación caducada. Ciérrala para empezar de nuevo.');
     else {
       const label=add(root,'label',mine?'Código privado · válido 24 horas':'Código recibido');
       const ticket=add(label,'input','');
       ticket.id='tg-ticket';ticket.autocomplete='off';ticket.spellcheck=false;
       ticket.maxLength=36;
       if(mine){
         ticket.readOnly=true;ticket.value=state.ticket;
         ticket.onclick=()=>ticket.select();
         if(connected)add(root,'small','Envía el código en privado. Comprueba con tu pareja antes de aceptar.');
         else if(!window.togetherQA)add(root,'small','Copia el código, cambia a '+name+' arriba y pégalo para responder.');
       }else button(root,'Aceptar invitación',()=>{
         const code=ticket.value.trim().toLowerCase();
         if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(code)){
           by('status').textContent='Revisa el código de la invitación.';return;
         }
         call('accept',{code});
       });
     }
     button(root,mine?'Cancelar invitación':'Rechazar',()=>call('leave'),true);
     return;
   }
   const scene=add(root,'div','','tg-scene'),species=extras?.profiles[other]?.pet||(other?'dragon':'fox');
   const pet=VitaCompanion.CREATURES[species];
   scene.innerHTML=VitaCompanion.renderSvg(0,pet.palette,'together',{species});
   add(scene,'strong','Valle de '+name+' · '+pet.name);
   {
     const friend=extras?.profiles[me]?.pet||(me?'dragon':'fox');
     const icons=add(scene,'div','','tg-friends');
     icons.append(scene.querySelector('svg'));
     icons.insertAdjacentHTML('beforeend',VitaCompanion.renderSvg(0,VitaCompanion.CREATURES[friend].palette,'visiting',{species:friend}));
     scene.prepend(icons);
     const memory=add(scene,'small',names.join(' y ')+' · Compañeros del valle');
     let rigs=[];
     function reset(){
       for(const rig of rigs)rig.close();
       rigs=[];
       for(const node of icons.querySelectorAll('canvas'))node.remove();
       icons.removeAttribute('data-models');
     }
     const toggle=button(scene,'Ver en 3D',async()=>{
       if(rigs.length){showModels=false;reset();toggle.textContent='Ver en 3D';return}
       toggle.disabled=true;
       try{
         await window.loadAtlasStudio();
         if(!icons.isConnected||!box.open)return;
         for(const id of [species,friend]){
           const canvas=add(icons,'canvas','');
           const info=VitaCompanion.CREATURES[id];
           canvas.setAttribute('aria-label',info.name);
           const rig=window.arcadiaStudio(canvas,{species:id,palette:info.palette,xp:0},info.element,true);
           rigs.push(rig);rig.act('wave');
         }
         icons.dataset.models='yes';showModels=true;toggle.textContent='Ver retratos';
       }catch{reset();showModels=false;memory.textContent='Vista 3D no disponible en este equipo.'}
       finally{toggle.disabled=false}
     },true);
     let expire;
     cleanup=()=>{clearTimeout(expire);reset()};
     if(showModels)toggle.click();
     if(extras?.homes){
       const shared=extras.homes[other],mine=extras.homes[me];
       const homes=add(root,'details','','tg-homes');
       add(homes,'summary','Visitas al hogar');
       if(shared){
         const visit=retained?.node||add(homes,'div','','tg-visit');
         if(retained)homes.append(visit);
         let visiting=retained?.rig,loading=false;
         const leave=()=>{
           visiting?.close();visiting=null;visit.replaceChildren();
           if(activeVisit?.node===visit)activeVisit=null;
           enter.textContent='Visitar a '+names[other];
         };
         const previous=cleanup;
         cleanup=keep=>{homes.ontoggle=null;if(keep?.node!==visit)leave();previous()};
         const enter=button(homes,'Visitar a '+names[other],async()=>{
           if(loading)return;
           if(visiting){leave();enter.textContent='Visitar a '+names[other];return}
           loading=true;
           try{
             await window.loadAtlasStudio();
             if(!homes.isConnected||!homes.open||!box.open)return;
             visit.replaceChildren();
             const canvas=add(visit,'canvas','');
             canvas.setAttribute('aria-label','Visita de las mascotas de '+names.join(' y '));
             visiting=window.arcadiaStudio(canvas,{species,xp:0,palette:pet.palette,home:shared,guest:friend},pet.element);
             activeVisit={key:visitKey(state),node:visit,rig:visiting,close:leave};
             visiting.act('wave');
             if(extras.waves){
               const greet=button(visit,'Saludar desde la casa',()=>call('wave'),true);
               activeVisit.syncWave=(received,sent)=>{
                 const incoming=received>0;
                 greet.disabled=sent>50000;
                 greet.textContent=greet.disabled?'Saludo enviado ✦':incoming?'Devolver el saludo':'Saludar desde la casa';
               };
               activeVisit.syncWave(Date.parse(extras.waves[other])+60000-Date.now(),Date.parse(extras.waves[me])+60000-Date.now());
             }
             const result=add(visit,'output','');
             let sequence=[],index=0;
             const moves=[['Salto','joy'],['Saludo','wave'],['Mimo','cuddle']];
             const controls=add(visit,'div','');controls.hidden=true;
             function round(){
               index=0;sequence.push(Math.floor(Math.random()*3));
               result.textContent='Repite · '+sequence.map(i=>moves[i][0]).join(' › ');
               controls.hidden=false;
             }
             button(visit,'Jugar juntos',()=>{sequence=[];visiting.act('joy');round()},true);
             moves.forEach(([label,pose],i)=>button(controls,label,()=>{
               visiting.act(pose);
               if(i!==sequence[index]){
                 index=0;result.textContent='Otra vez · '+sequence.map(i=>moves[i][0]).join(' › ');return;
               }
               if(++index===sequence.length){
                 if(index===4){controls.hidden=true;result.textContent='¡Dúo perfecto! ✦'}
                 else round();
               }else result.textContent=index+' / '+sequence.length;
             },true));
             enter.textContent='Salir de la casa';
           }catch{leave();add(visit,'small','Esta visita necesita WebGL 2.')}
           finally{loading=false}
         });
         if(retained){
           activeVisit.close=leave;
           enter.textContent='Salir de la casa';
         }
         homes.ontoggle=()=>{if(!homes.open){leave();enter.textContent='Visitar a '+names[other]}};
       }else add(homes,'small',names[other]+' aún no ha compartido una casa.');
       add(homes,'small','Comparte solo la habitación actual y la posición de sus muebles. Los cambios posteriores quedan en tu perfil hasta que actualices la copia.');
       button(homes,mine?'Actualizar mi casa':'Compartir mi casa',()=>{
         const {room,pieces}=window.vqAtlas.home();
         return call('home',{room,pieces:pieces.map(({kind,x,y})=>({kind,x,y}))});
       });
       if(mine)button(homes,'Retirar mi casa',()=>call('home',{room:'closed'}),true);
     }
     if(extras?.waves){
       const wave=add(scene,'small','');
       wave.setAttribute('role','status');
       const inbound=extras.waves[other],outbound=extras.waves[me];
       function updateWave(){
         const now=Date.now();
         const received=Date.parse(inbound)+60000-now,sent=Date.parse(outbound)+60000-now;
         wave.textContent=received>0?names[other]+' te saluda ✦':sent>0?'Saludo enviado':'';
         wave.hidden=!wave.textContent;
         activeVisit?.syncWave?.(received,sent);
         if(activeVisit&&received>0&&activeVisit.lastWave!==inbound){
           activeVisit.lastWave=inbound;
           activeVisit.rig.act('wave');
         }
         if(received>0||sent>0)expire=setTimeout(updateWave,1000);
       }
       updateWave();
       button(scene,'Enviar saludo',()=>call('wave'),true);
     }
     scene.addEventListener('celebrate',()=>{
       rigs.forEach(rig=>rig.act('joy'));
       activeVisit?.rig.act('joy');
       icons.removeAttribute('data-party');
       void icons.offsetWidth;
       icons.dataset.party='yes';
     });
     button(scene,'Saludar en pareja',()=>{
       scene.dispatchEvent(new Event('celebrate'));
       memory.textContent=state.notes.length<2?'¡'+names.join(' y ')+' se saludan!':names.join(' y ')+' combinan '+state.notes.map(n=>gifts[n.gift]).join(' + ')+'.';
     },true);
   }
   if(extras){
     const mine=extras.profiles[me]||{},theirs=extras.profiles[other]||{};
     const days=state.sharedDays?.length||0;
     const level=days>=5?4:days>=3?3:days>=1?2:1;
     add(scene,'strong',['🌱 Semilla','🌿 Brote','🌳 Árbol','🌸 Floración'][level-1]+' · vínculo semanal '+level);
     const next=[1,3,5].find(n=>n>days);
     const progress=add(scene,'progress','','tg-bond-progress');
     progress.max=5;progress.value=Math.min(days,5);
     progress.setAttribute('aria-label','Días de reto compartido esta semana');
     const remaining=next-days;
     const bond=add(scene,'small',next?(remaining===1?'Un día más':remaining+' días más')+' para '+['','Brote','','Árbol','','Floración'][next]:'✦ Vínculo semanal completo','tg-bond-note');
     if(celebrateNow){
       scene.dispatchEvent(new Event('celebrate'));
       bond.setAttribute('role','status');
       bond.textContent='¡Lo lograron juntos! · '+bond.textContent;
     }
     const half={luna:'#30245c',rosa:'#9e4270',bosque:'#126353'};
     scene.style.backgroundImage='linear-gradient(112deg,'+(half[extras.profiles[0]?.style]||half.luna)+'b0,'+(half[extras.profiles[1]?.style]||half.bosque)+'9a),url("icons/valley.webp")';
     const profile=add(root,'details','');
     add(profile,'summary','Nuestro refugio');
     const form=add(profile,'form','');
     add(form,'small','Tu pareja verá solo lo que compartas aquí. Puedes retirarlo en cualquier momento.');
     const input=(label,type,value)=>{
       const node=add(add(form,'label',label),'input','');
       node.type=type;node.value=value||'';return node;
     };
     const nick=input('Apodo','text',mine.nickname);nick.maxLength=24;
     const anniversary=input('Fecha especial','date',mine.anniversary);
     anniversary.min='1900-01-01';anniversary.max=state.day;
     const petSelect=add(add(form,'label','Compañero del valle'),'select','');
     for(const [k,c] of Object.entries(VitaCompanion.CREATURES))petSelect.add(new Option(c.name,k));
     petSelect.value=mine.pet||(me?'dragon':'fox');
     const palette=add(add(form,'label','Tu mitad del paisaje'),'select','');
     for(const k of Object.keys(half))palette.add(new Option(k,k));
     palette.value=mine.style||'luna';
     form.oninput=()=>changed=true;
     form.onsubmit=e=>{
       e.preventDefault();
       call('portrait',{nickname:nick.value.trim(),pet:petSelect.value,style:palette.value,anniversary:anniversary.value});
     };
     add(form,'button','Compartir perfil del valle').type='submit';
     button(profile,'Retirar mi perfil y mis cartas',()=>{
       if(confirm('¿Eliminar tu perfil compartido y todas tus cartas de este valle?'))call('private');
     },true);
     for(const date of new Set([mine.anniversary,theirs.anniversary].filter(Boolean))){
       add(profile,'p',(state.day.slice(5)===date.slice(5)?'🌸 ¡Feliz aniversario! · ':'Fecha especial · ')+date);
     }
     const letters=add(root,'details','');
     add(letters,'summary','Cartas y recuerdos');
     const note=add(letters,'input','');note.maxLength=200;note.placeholder='Escribe algo bonito';note.setAttribute('aria-label','Carta para tu pareja');
     note.oninput=()=>changed=true;
     const gift='✦ Jardín de estrellas ✦ ';
     if(window.vqAtlas?.hasReward('letter'))button(letters,'Añadir regalo',()=>{
       if(!note.value.startsWith(gift)&&note.value.length+gift.length<=200){note.value=gift+note.value;changed=true}
       note.focus();
     },true);
     add(letters,'small','Se conservan las últimas diez cartas de cada persona en el valle.');
     button(letters,'Enviar a '+name,()=>{if(note.value.trim())call('card',{text:note.value.trim()})});
     for(const i of [other,me]){
       for(const card of extras.cards[i]||[]){
         const envelope=add(letters,'details','');
         add(envelope,'summary','♡ '+names[i]+' · '+card.day);
         add(envelope,'p',card.text,card.text.startsWith(gift)?'ely-gift':'');
       }
     }
     if(extras.journey){
       const stages=[
         ['Sendero de los helechos','Camina un minuto o mueve los pies sentado.','Haz cinco círculos suaves con los hombros.'],
         ['Puente de cristal','Haz una pausa para beber agua.','Descansa la vista mirando a lo lejos.'],
         ['Mirador de las estrellas','Respira despacio tres veces.','Recuerda algo agradable del día.']
       ];
       const guides=[0,1].map(i=>extras.profiles[i]?.pet||(i?'dragon':'fox'));
       const invitations={bunny:'Busca algo suave cerca de ti.',fox:'Encuentra un objeto del color del bosque.',dragon:'Busca algo del color del fuego.',sakura:'Encuentra algo del color de una flor.',wolf:'Escucha un sonido a lo lejos.',axolotl:'Encuentra algo azul.',kitten:'Busca un lugar cómodo.',panda:'Busca algo verde.',sprout:'Encuentra algo que te recuerde la naturaleza.'};
       const steps=extras.journey,stage=Math.min(steps[0]||0,steps[1]||0);
       const route=add(root,'details','','tg-route');
       add(route,'summary',stage===3?'✦ Expedición completada':'Expedición en pareja · '+stage+'/3');
       const map=add(route,'div','','tg-itinerary');
       stages.forEach(([name],i)=>{
         const pin=add(map,'span',i<stage?'✓':String(i+1));
         pin.setAttribute('aria-label',name);pin.dataset.done=String(i<stage);
       });
       add(route,'strong',stages[stage]?.[0]||'¡Llegaron juntos al mirador!');
       if(stage<3){
         if(steps[me]>stage)add(route,'p','Tu parte está lista. Falta '+names[other]+'.');
         else{
           const guide=guides[me],partner=names[other];
           const cue=stage===2?(me===0?invitations[guide]+' Dale una pista a '+partner+'.':'Escucha la pista de '+partner+' e intenta adivinar qué encontró.'):stages[stage][1+((me+stage)%2)];
           add(route,'p',VitaCompanion.CREATURES[guide].name+' · '+cue,'tg-step-cue');
           button(route,'Completar mi etapa',()=>call('journey',{day:state.day,step:stage}));
         }
       }
       add(route,'small','Avanzan cuando ambos confirman. Se reinicia a medianoche UTC.');
     }
     const meet=add(root,'details','');
     add(meet,'summary','Entrenar juntos');
     const time=Date.parse(extras.meet);
     if(time>Date.now()-300000){
       const stamp=add(meet,'output','');
       const tick=()=>{
         if(!stamp.isConnected||!box.open)return;
         const left=Math.ceil((time-Date.now())/1000);
         stamp.textContent=left>0?'Empiecen en '+left+' s':'¡A entrenar! Cada uno a su ritmo.';
         if(left>0)setTimeout(tick,1000);
       };
       tick();meet.open=true;
       button(meet,'Elegir mi rutina',()=>document.getElementById('today-workout').click());
     }else{
       add(meet,'small','Comparte una salida dentro de un minuto. Solo se comparte la hora de inicio.');
       button(meet,'Proponer salida',()=>call('meet'));
     }
     const dates=new Set(state.sharedDays||[]);
     const album=add(root,'details','','tg-album');
     scene.after(album);
     add(album,'summary','Postales de la semana · '+dates.size+(dates.size===1?' reto':' retos'));
     const tabs=add(album,'div','','tg-dates');
     let chosen=state.day,assets;
     for(const date of [...new Set([state.day,...dates])].sort().reverse()){
       const label=date===state.day?'Hoy':new Date(date+'T12:00Z').toLocaleDateString('es',{weekday:'short',day:'numeric',timeZone:'UTC'});
       const tab=button(tabs,label,()=>{chosen=date;paint()},true);
       tab.dataset.date=date;
     }
     const canvas=add(album,'canvas','');
     canvas.width=960;canvas.height=680;canvas.setAttribute('role','img');
     const privacy=add(album,'label','Incluir apodos en la imagen');
     const opt=add(privacy,'input','');opt.type='checkbox';privacy.prepend(opt);
     opt.onchange=()=>paint();
     const hint=add(album,'small','Usa los retratos actuales. La descarga queda en tu dispositivo.');
     const save=button(album,'Descargar PNG',()=>{
       const link=document.createElement('a');
       link.download='Valle-'+chosen+'.png';link.href=canvas.toDataURL();link.click();
     });
     save.disabled=true;
     function paint(){
       if(!assets||!album.isConnected||!album.open)return;
       for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.date===chosen));
       const ctx=canvas.getContext('2d');
       const title=dates.has(chosen)?'Reto en pareja logrado':'Un día en el valle';
       const date=new Date(chosen+'T12:00Z').toLocaleDateString('es',{dateStyle:'long',timeZone:'UTC'});
       canvas.setAttribute('aria-label',title+' · '+date+(opt.checked?' · '+names.join(' y '):''));
       ctx.drawImage(assets[0],0,0,960,680);
       const sky=ctx.createLinearGradient(0,0,0,680);
       sky.addColorStop(0,'#170e3bef');sky.addColorStop(.54,'#39216144');sky.addColorStop(1,'#120c2dfa');
       ctx.fillStyle=sky;ctx.fillRect(0,0,960,680);
       ctx.strokeStyle='#ffe1a5';ctx.lineWidth=3;ctx.strokeRect(20,20,920,640);
       ctx.textAlign='center';ctx.fillStyle='#ffe2a1';ctx.font='bold 26px system-ui';
       ctx.fillText('✦   L U M I   T O G E T H E R   ✦',480,76);
       ctx.font='bold 48px system-ui';ctx.fillStyle='white';ctx.fillText(title,480,143);
       for(const i of [0,1]){
         ctx.drawImage(assets[i+1],95+390*i,146,380,380);
         if(opt.checked){ctx.font='bold 34px system-ui';ctx.fillText(names[i],285+390*i,549,355)}
       }
       ctx.fillStyle='#ffe2a1';ctx.font='bold 30px system-ui';ctx.fillText(date,480,615);
       save.disabled=false;
     }
     album.ontoggle=async()=>{
       if(!album.open){opt.checked=false;canvas.removeAttribute('aria-label');canvas.getContext('2d')?.clearRect(0,0,960,680);save.disabled=true;return}
       if(!assets){
         const pets=[0,1].map(i=>extras.profiles[i]?.pet||(i?'dragon':'fox'));
         try{
           assets=await Promise.all(['icons/valley.webp',...pets.map(id=>'icons/lumi-'+encodeURIComponent(id)+'.webp')].map(async src=>{
             const img=new Image();img.src=src;await img.decode();return img;
           }));
         }catch{hint.textContent='No se pudo cargar la postal. Cierra y vuelve a abrir el álbum.';return}
       }
       paint();
     };
     if(dates.has(state.day)){
       const celebrate=button(scene,'Celebrar el reto',()=>{
         scene.dispatchEvent(new Event('celebrate'));
         album.open=true;chosen=state.day;paint();
         album.scrollIntoView({block:'nearest'});
       },true);
       celebrate.setAttribute('aria-label','Celebrar el reto');
     }
   }
   const received=state.notes.find(n=>n.author===other);
   if(received){
     add(root,'p',name+' · «'+greetings[received.greeting]+'»');
     add(scene,'i',['✿','✦','❧'][received.gift]);
     add(root,'small',name+' te dejó '+gifts[received.gift].toLowerCase()+'.');
   }
   if(state.day&&state.marks){
     const tasks=[
       ["Cena en equipo","Elige un ingrediente disponible.","Propón una receta con ese ingrediente."],
       ["Un respiro","Busca un lugar tranquilo.","Elige un momento para descansar juntos."],
       ["Pequeñas alegrías","Comparte algo que te hizo sonreír.","Cuenta qué te gustó de la historia de tu pareja."],
       ["Una ruta nueva","Propón un destino cercano.","Elige una hora para salir juntos."],
       ["Despensa en orden","Revisa qué alimento vence antes.","Planea cómo aprovecharlo a tiempo."],
       ["Banda sonora","Elige una canción para compartir.","Elige una segunda canción para la lista compartida."],
       ["Nuestra semana","Recuerda algo que lograron juntos.","Elige algo que te gustaría repetir."]
     ];
     const day=Math.floor(Date.parse(state.day+"T00:00:00Z")/86400000);
     const task=tasks[day%7],first=Math.floor(day/7)%2;
     const mission=add(root,'section','','tg-mission');
     const count=Number(!!state.marks[0])+Number(!!state.marks[1]);
     const goals=[!!state.marks[0],!!state.marks[1],state.notes.some(n=>n.author===0),state.notes.some(n=>n.author===1)];
     const total=goals.filter(Boolean).length;
     const pairGifts=state.notes.slice().sort((a,b)=>a.author-b.author);
     if(pairGifts.length){
       const garland=add(scene,'div','','tg-garland');
       for(const note of pairGifts){
         const charm=add(garland,'span',['✿','✦','❧'][note.gift]);
         charm.setAttribute('aria-label',gifts[note.gift]+' de '+names[note.author]);
         charm.dataset.gift=note.gift;
       }
     }
     if(count===2){
       scene.dataset.bloom=total===4?'gold':'silver';
       add(scene,'small',total===4?'✦ Jardín dorado · 4/4':'✧ Dúo del día','tg-badge');
     }
     if(Array.isArray(state.sharedDays)){
       const days=state.sharedDays.length;
       const weekly=add(root,'details','','tg-weekly');
       add(weekly,'summary',days>=3?'✦ Semana en equipo · lograda':'Semana en equipo · '+days+'/3 días');
       add(weekly,'p','Completen juntos el reto diario en tres días distintos. La semana empieza el lunes UTC.');
       add(weekly,'small',days?state.sharedDays.map(d=>new Date(d+'T12:00').toLocaleDateString('es',{weekday:'short',day:'numeric'})).join(' · '):'Hoy pueden conseguir la primera marca.');
     }
     const garden=add(scene,'div','','tg-garden');
     garden.setAttribute('role','img');
     garden.setAttribute('aria-label','Jardín compartido · '+total+' de 4 flores');
     goals.forEach(done=>add(garden,'span',done?'✿':'○'));
     const goal=add(mission,'details','','tg-goals');
     add(goal,'summary',total===4?'Jardín en flor · 4/4':'Jardín compartido · '+total+'/4');
     names.forEach((person,i)=>add(goal,'p',person+(me===i?' · tú':'')+' · '+(goals[i]?'✓':'○')+' tarea de hoy · '+(goals[i+2]?'✓':'○')+' regalo'));
     add(goal,'small','Una flor por cada tarea y regalo de hoy. Se renuevan a medianoche UTC.');
     add(mission,'strong',count===2?'✦ ¡Reto en pareja logrado!':'✦ Reto diario · '+count+'/2');
     add(mission,'h4',task[0]);
     add(mission,'p',task[me===first?1:2],'tg-mine');
     const details=add(mission,'details','');
     add(details,'summary','Parte de '+names[1-me]);
     add(details,'p',task[me===first?2:1]);
     const plans=add(mission,'details','');
     add(plans,'summary','Ideas para dos');
     const ideas=[
       ['Paseo de 10 minutos','Uno elige la ruta y el otro busca tres detalles curiosos.'],
       ['Cocina a dúo','Elijan dos ingredientes de la despensa e inventen una merienda.'],
       ['Una pausa juntos','Aparten las pantallas cinco minutos y cuenten lo mejor del día.'],
       ['Turno de guía','Cada uno propone un movimiento cómodo para estirarse juntos.']
     ];
     let idea=day%ideas.length;
     const plan=add(plans,'p','');
     plan.setAttribute('aria-live','polite');
     const paintPlan=()=>{plan.textContent=ideas[idea].join(' · ')};
     paintPlan();
     button(plans,'Otra idea',()=>{idea=(idea+1)%ideas.length;paintPlan()},true);
     const meter=add(mission,'progress','');
     meter.max=2;meter.value=count;meter.setAttribute('aria-label','Progreso del reto compartido');
     const trail=add(mission,'div','','tg-row');
     names.forEach((n,i)=>add(trail,'span',(state.marks[i]?'✓ ':'○ ')+n+(me===i?' · tú':'')));
     button(mission,state.marks[me]?'Deshacer mi marca':'Hecho por mí',()=>{
       if(changed&&!confirm('Se descartará el formulario sin guardar. ¿Continuar?'))return;
       call('mission',{day:state.day,done:!state.marks[me]});
     },!!state.marks[me]);
     add(mission,'small','Se renueva a las 00:00 UTC. Cada persona marca su parte.');
   }else if(connected)add(root,'small','El servidor necesita la actualización de Together para habilitar los retos diarios.');
   const quest=add(root,'section','');
   add(quest,'strong','Intercambiar regalos · '+state.notes.length+'/2');
   if(!state.notes.some(n=>n.author===me)){
     const hello=add(quest,'select','');
     hello.setAttribute('aria-label','Mensaje de ánimo');
     greetings.forEach(g=>hello.add(new Option(g)));
     const row=add(quest,'div','','tg-row'),pick=add(row,'select','');
     pick.setAttribute('aria-label','Regalo');
     gifts.forEach((g,i)=>pick.add(new Option(['✿ ','✦ ','❧ '][i]+g)));
     button(row,'Regalar',()=>call('gift',{gift:pick.selectedIndex,greeting:hello.selectedIndex}));
   }else add(quest,'small',received?'¡Misión compartida completa!':'Regalo entregado');
   const pantry=add(root,'section','');
   add(pantry,'h3','Despensa común');
   if(!state.goods.length)add(pantry,'small','Añade el primer producto para compartirlo.');
   const editor=add(root,'div','');
   function edit(item){
     changed=!!item;editor.replaceChildren();
     const form=add(editor,'form','');
     form.oninput=()=>{changed=true};
     const product=add(form,'input','');
     product.placeholder='Producto';product.setAttribute('aria-label','Producto');
     product.maxLength=60;product.required=true;product.value=item?.product||'';product.readOnly=!!item;
     const row=add(form,'div','','tg-row'),grams=add(row,'input','');
     Object.assign(grams,{type:'number',min:1,max:999999,required:true,placeholder:'Gramos',value:item?.grams||''});
     grams.setAttribute('aria-label','Cantidad en gramos');
     const submit=add(row,'button',item?'Guardar':'Añadir');
     submit.type='submit';
     let subtract=false;
     if(item){
       const mode=add(form,'select','');
       mode.setAttribute('aria-label','Acción sobre el producto');
       mode.add(new Option('Cambiar cantidad total','total'));
       mode.add(new Option('Descontar lo utilizado','used'));
       form.insertBefore(mode,row);
       const preview=add(form,'small','');
       preview.setAttribute('role','status');
       grams.oninput=()=>{
         preview.textContent=subtract&&grams.checkValidity()?'Quedarán '+(item.grams-grams.valueAsNumber)+' g en la despensa común.':'';
       };
       mode.onchange=()=>{
         subtract=mode.value==='used';
         grams.max=subtract?item.grams:999999;
         grams.value=subtract?'':item.grams;
         grams.placeholder=subtract?'Gramos usados':'Gramos';
         grams.setAttribute('aria-label',subtract?'Gramos usados':'Cantidad en gramos');
         submit.textContent=subtract?'Descontar':'Guardar';
         grams.oninput();
         grams.focus();
       };
     }
     form.onsubmit=e=>{
       e.preventDefault();
       const key=product.value.trim().normalize('NFC');
       if(!key||(!item&&state.goods.some(x=>x.product.toLowerCase()===key.toLowerCase()))){
         by('status').textContent='Usa un nombre nuevo o edita el producto existente.';return;
       }
       const amount=subtract?item.grams-grams.valueAsNumber:grams.valueAsNumber;
       if(subtract&&amount===0&&!confirm('Se agotará este producto y se quitará para ambos. ¿Continuar?'))return;
       call('save',{product:key,grams:amount,revision:item?.revision});
     };
     if(item){
       button(form,'Quitar producto',()=>{if(confirm('¿Quitar este producto para ambos?'))call('save',{...item,grams:0})},true);
       button(form,'Cancelar',()=>edit(),true);
       grams.focus();
     }
   }
   edit();
   for(const item of state.goods){
     const row=add(pantry,'div','','tg-item');
     add(row,'span',item.product+' · '+item.grams+' g');
     button(row,'Editar',()=>edit(item),true);
   }
   const shopping=add(root,'details','');
   const wanting=state.shopping||[];
   add(shopping,'summary','Compras pendientes · '+wanting.length);
   shopping.open=wanting.length>0;
   if(wanting.length){
     add(shopping,'small',wanting.reduce((sum,x)=>sum+Number(x.grams),0)+' g en total');
     button(shopping,'Copiar pendientes',async()=>{
       try{
         await navigator.clipboard.writeText(wanting.map(x=>x.item+' · '+x.grams+' g').join('\n'));
         if(shopping.isConnected)by('status').textContent='Lista copiada.';
       }catch{if(shopping.isConnected)by('status').textContent='Puedes seleccionar las cantidades manualmente.'}
     },true);
   }
   add(shopping,'small',state.day?'Pasar a despensa suma los gramos a las existencias comunes y quita el pedido.':'Marcar comprado quita la petición para ambos. Registra el lote aparte.');
   const ask=add(shopping,'form',''),item=add(ask,'input','');
   Object.assign(item,{placeholder:'Qué hace falta',maxLength:60,required:true});
   item.setAttribute('aria-label','Qué hace falta');
   const line=add(ask,'div','','tg-row'),weight=add(line,'input','');
   Object.assign(weight,{placeholder:'Gramos',type:'number',min:1,max:999999,required:true});
   weight.setAttribute('aria-label','Gramos por comprar');
   add(line,'button','Pedir').type='submit';
   ask.oninput=()=>{changed=true};
   ask.onsubmit=e=>{
     e.preventDefault();
     const product=item.value.trim().normalize('NFC');
     if(!product||wanting.some(x=>x.item.toLowerCase()===product.toLowerCase())){
       by('status').textContent='Elige un producto que falte en la lista.';return;
     }
     call('need',{product,grams:weight.valueAsNumber});
   };
   for(const x of wanting){
     const row=add(shopping,'div','','tg-item');
     add(row,'span',x.item+' · '+x.grams+' g');
     button(row,state.day?'Solo quitar':'Comprado',()=>call('bought',{requestId:x.id}),true);
     if(state.day)button(shopping,'Pasar a despensa · '+x.grams+' g',()=>{
       if(changed&&!confirm('Se descartará el formulario sin guardar. ¿Continuar?'))return;
       call('receive',{requestId:x.id});
     }).setAttribute('aria-label','Pasar a despensa · '+x.item+' · '+x.grams+' g');
   }
   const tools=add(root,'div','','tg-tools');
   button(tools,'Actualizar valle',()=>{if(!changed||confirm('¿Descartar el borrador para actualizar?'))run()},true);
   button(tools,'Desvincular',()=>{
     if(confirm('Se borrarán las cartas, perfiles compartidos, despensa, pedidos, reto y regalos de ambos. ¿Continuar?'))call('leave');
   },true);
 }
 function refresh(){
   if(!box.open)return;
   if(busy){queued=true;return}
   if(changed&&activeVisit)return run('read',{},true);
   if(changed){
     by('status').textContent='Hay cambios en el valle. Conservamos tu borrador hasta que decidas.';
     return;
   }
   run();
 }
 if(connected||window.togetherQA){
   by('user').parentElement.style.display='none';
   window.addEventListener('together-change',refresh);
   window.addEventListener('together-closed',()=>{changed=false;cleanup();root.replaceChildren();refresh()});
 }
 if(connected){
   by('switch').style.display='none';
   for(const type of ['vitaquest:profile-selected','vitaquest:cloud-session'])window.addEventListener(type,invalidate);
   window.addEventListener('offline',()=>{
     clearTimeout(timer);
     if(!box.open)return;
     if(!busy&&changed){
       by('status').textContent='Sin conexión. Tu borrador sigue aquí. Revisa antes de enviar.';
       return;
     }
     challenge=null;showModels=false;epoch++;day=null;revision=null;seen='';queued=false;
     cleanup();root.replaceChildren();
     by('status').textContent='Sin conexión. Consultaremos el valle al volver.';
   });
   let lastPoll=0,timer;
   let recovering=false,attempts=0;
   const poll=()=>{
     clearTimeout(timer);
     if(!box.open||document.hidden||navigator.onLine===false)return;
     const now=Date.now();
     if(recovering&&!window.VitaCloud?.isReady()&&attempts++<6){timer=setTimeout(poll,1500);return}
     recovering=false;
     if(now-lastPoll<2000||busy){timer=setTimeout(poll,Math.max(500,2000-(now-lastPoll)));return}
     if(box.getClientRects().length){
       lastPoll=now;run('read',{seen:revision,day},true);
     }
     timer=setTimeout(poll,showModels?6000:30000);
   };
   box.addEventListener('toggle',poll);
   window.addEventListener('online',()=>{
     if(changed)by('status').textContent='Conexión recuperada. Revisa tu borrador.';
     attempts=0;recovering=true;lastPoll=0;poll();
   });
   poll();
   document.addEventListener('visibilitychange',poll);
   window.addEventListener('focus',poll);
 }
 by('user').onchange=()=>{me=Number(by('user').value);run()};
 box.ontoggle=()=>{if(box.open)run();else if(connected)invalidate();else cleanup()};
})();
