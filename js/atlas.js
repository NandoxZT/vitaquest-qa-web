"use strict";
window.mountAtlas=({read,save,logFoodEntry,getAllFoods,switchTab,showToast,addBuilderExerciseRow})=>{
 const $=id=>document.getElementById(id),html=document.documentElement;
 const today=()=>VitaStore.getTodayKey();
 function el(tag,text,host){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  host?.append(node);
  return node;
 }
 function button(host,label,action){
  const b=el("button",label,host);b.type="button";b.className="chip-btn";b.onclick=action;return b;
 }
 function panel(target,title,id,first=false){
  const d=el("details");d.id=id;d.className="more atlas-fold";
  el("summary",title,d);
  if(first)target.prepend(d);else target.append(d);
  const body=el("div",null,d);body.className="atlas-stack";return body;
 }
 function field(host,label,type,props={}){
  const wrap=el("label",label,host);
  const input=el(type==="select"?"select":"input",null,wrap);
  if(type!=="select")input.type=type;
  return Object.assign(input,props);
 }
 function choice(host,label,items){
  const node=field(host,label,"select");
  for(const [id,text] of Object.entries(items))node.add(new Option(text,id));
  return node;
 }
 const owner=()=>VitaStore.localScope();
 function local(key,fallback){
  try{return JSON.parse(localStorage.getItem(owner()+":atlas:"+key))??fallback}catch{return fallback}
 }
 function keep(key,value){
  try{localStorage.setItem(owner()+":atlas:"+key,JSON.stringify(value));return true}
  catch{showToast("Sin espacio para guardar en este dispositivo.");return false}
 }
 const prefs=()=>read().atlasPrefs||{};
 function store(key,value){
  const state=read(),before=state.atlasPrefs;
  state.atlasPrefs={...prefs(),[key]:value};
  if(!save()){state.atlasPrefs=before;refresh()}
 }
 const style=panel($("edit-personal").parentElement,"Inicio y paisaje","atlas-style");
 const options=[];
 function pref(host,key,label,list,device=false){
  const node=choice(host,label,list);
  node.id="preference-"+key;
  node.onchange=()=>{if(device){keep(key,node.value);refresh()}else store(key,node.value)};
  options.push({node,key,device});
  return node;
 }
 const worlds={default:"Tema actual",sakura:"Sakura Dream",ribbon:"Strawberry Ribbon",nebula:"Astralis",forest:"Emerald Forest",ocean:"Atlantis",obsidian:"Obsidian",cloud:"Cotton Cloud",crimson:"Crimson",ice:"Crystal Kingdom",gold:"Golden Hour",matcha:"Matcha",cyber:"Cyber Neon"};
 pref(style,"world","Mundo",worlds);
 const covers={valley:"Valle",aurora:"Aurora",grove:"Bosque",sunset:"Atardecer",midnight:"Medianoche"};
 const cover=pref(style,"cover","Portada del perfil",covers);
 const award=pref(style,"badge","Insignia destacada",{none:"Sin insignia",orbit:"Órbita",wings:"Alas de luz",nova:"Nova"});
 const passport=document.querySelector("#identity-profile .passport");
 const emblem=el("span",null,passport);emblem.id="realm-emblem";
 const customize=button($("profile-tools"),"Portada",()=>{
  for(let parent=cover.parentElement;parent;parent=parent.parentElement)if(parent.tagName==="DETAILS")parent.open=true;
  cover.focus();cover.click();
 });
 customize.id="realm-cover";
 award.onchange=()=>{
  if(award.value==="none"||VitaCompanion.ascension(read().companion).awards.some(a=>a.earned&&a.id===award.value))store("badge",award.value);
  else refresh();
 };
 pref(style,"frame","Marco del retrato",{none:"Sencillo",sun:"Oro",moon:"Luna",leaf:"Jade"});
 pref(style,"layout","Inicio",{full:"Completo",simple:"Esencial"});
 pref(style,"dock","Barra inferior",{yes:"Visible",no:"Oculta"},true);
 const shortcut=pref(style,"shortcut","Último acceso de la barra",{companion:"Lumi",habits:"Hábitos",profile:"Perfil"},true);
 pref(style,"landscape","Mapa del valle",{vista:"Valle encantado",model:"Relieve 3D",classic:"Ilustrado"},true);
 pref(style,"quality","Gráficos en este equipo",{"":"Automático",eco:"Ahorro",high:"Alta calidad"},true);
 el("small","Los ajustes gráficos se aplican al volver a abrir el visor.",style);
 button(style,"Compartir mi tarjeta",async()=>{
  const s=read(),c=s.companion;
  const text=[$("profile-name").textContent,"VitaQuest · "+c.name+" · Nivel "+VitaCompanion.getStageInfo(c.xp).current.level,VitaCompanion.ascension(c).awards.filter(a=>a.earned).map(a=>a.title).join(" · ")].filter(Boolean).join("\n");
  try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);showToast("Tarjeta copiada")}}
  catch(e){if(e.name!=="AbortError")showToast("No se pudo compartir en este equipo.")}
 });
 const positions=new Map();
 let scrollOwner;
 function visit(id){
  const area=shell.dataset.area;
  if(scrollOwner!==owner()){positions.clear();scrollOwner=owner()}
  positions.set(area,window.scrollY);
  switchTab(id);
  if(area!==id&&positions.has(id)&&id!=="workouts"){
   window.scrollTo({top:positions.get(id),behavior:"instant"});
  }
 }
 const dock=el("nav",null,document.body);dock.id="atlas-dock";dock.setAttribute("aria-label","Accesos principales");
 for(const [title,id,icon] of [["Inicio","dashboard","M3 11L12 3L21 11V21H15V14H9V21H3Z"],["Entrenar","workouts","M2 9V15M5 6V18M19 6V18M22 9V15M5 12H19"],["Registrar","add","M5 12H19M12 5V19"],["Bienestar","calories","M4 3V9Q8 14 12 9V3M8 3V21M20 21V3Q15 6 16 13H20"],["Lumi","companion","M4 10L3 3L9 6H15L21 3L20 10Q25 21 12 21Q0 21 4 10M8 12V13M16 12V13"]]){
  const b=button(dock,title,()=>id==="add"?$("log-now").click():visit(id));
  b.dataset.areaLink=id;
  b.insertAdjacentHTML("afterbegin",'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icon+'"/></svg>');
 }
 if(window.ResizeObserver)new ResizeObserver(()=>{
  if(dock.offsetHeight)document.documentElement.style.setProperty("--vq-dock-height",dock.offsetHeight+"px");
 }).observe(dock);
 const last=dock.lastElementChild;
 const icons={companion:last.querySelector("path").getAttribute("d"),habits:"M3 12L9 18L21 5",profile:"M8 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M4 21a8 7 0 0 1 16 0"};
 last.onclick=()=>shortcut.value==="profile"?$("open-profile").click():visit(shortcut.value);
 const shell=document.querySelector(".app-shell");
 const highlight=()=>{
  const current=shell.dataset.area==="habits"&&last.dataset.areaLink!=="habits"?"calories":shell.dataset.area;
  for(const b of dock.children)b.setAttribute("aria-current",current===b.dataset.areaLink?"page":"false");
 };
 for(const area of ["calories","habits"]){
  const panel=$("tab-"+area);
  const nav=el("nav");nav.className="realm-wellness";nav.setAttribute("aria-label","Bienestar");
  panel.prepend(nav);
  for(const [title,id] of [["Nutrición","calories"],["Agua","water"],["Hábitos","habits"]]){
   const b=button(nav,title,()=>{
    const target=id==="calories"?"calories":"habits";
    if(target!==area)switchTab(target);
    if(id==="calories")document.querySelector('[data-food-view="balance"]').click();
    if(id==="habits")$("add-habit-form").closest("article").scrollIntoView({block:"start"});
    else window.scrollTo(0,0);
   });
   b.dataset.wellness=id;
   if(area==="calories"&&id==="calories")b.setAttribute("aria-current","page");
  }
 }
 const trackHabits=()=>{
  if(shell.dataset.area!=="habits")return;
  const active=$("add-habit-form").closest("article").getBoundingClientRect().top<innerHeight*.48?"habits":"water";
  for(const b of document.querySelectorAll("#tab-habits [data-wellness]")){
   const next=active===b.dataset.wellness?"page":"false";
   if(b.getAttribute("aria-current")!==next)b.setAttribute("aria-current",next);
  }
 };
 window.addEventListener("scroll",trackHabits,{passive:true});
 new MutationObserver(trackHabits).observe(shell,{attributes:true,attributeFilter:["data-area"]});
 new MutationObserver(highlight).observe(shell,{attributes:true,attributeFilter:["data-area"]});highlight();
 const map=document.querySelector(".valley");
 const garden=$("arc-garden-room");
 const region=pref(garden,"region","Región",{vale:"Valle",lake:"Lago · Nv. 2",summit:"Cumbre · Nv. 4",stars:"Observatorio · Nv. 6"});
 const room=pref(garden,"room","Habitación",{nest:"Dormitorio",library:"Biblioteca",terrace:"Terraza"});
 const guestMode=pref(garden,"dailyGuest","Visitas de animales en Casa 3D",{off:"Sin visitas",on:"Un visitante al día"});
 function guestToday(){
  if(guestMode.value!=="on")return null;
  const others=Object.keys(VitaCompanion.CREATURES).filter(id=>id!==read().companion.species);
  return others[Math.floor(Date.parse(today()+"T00:00Z")/86400000)%others.length];
 }
 const furnitureNames={none:"Ninguno",bed:"Cama",books:"Libros",plant:"Maceta",lamp:"Lámpara",crystal:"Cristal",stool:"Puf · Nv. 2",telescope:"Telescopio · Nv. 3"};
 const furniture=choice(garden,"Mueble",furnitureNames);
 furniture.id="preference-piece";
 const deco=el("button",null);deco.type="button";deco.id="atlas-piece";
 const stageWrap=el("div");stageWrap.id="atlas-room";$("ce-stage").before(stageWrap);stageWrap.append($("ce-stage"),deco);
 const shapes={
 stool:'<ellipse cx="40" cy="36" rx="31" ry="17" fill="#544593"/><ellipse cx="40" cy="27" rx="31" ry="16" fill="#ba9fff"/><path fill="#ffe493" d="M40 16l4 8 12 3-12 3-4 8-4-8-12-3 12-3Z"/>',
 telescope:'<path stroke="#ffc46c" stroke-width="5" d="M39 26L24 54M39 26L54 54M39 26V54"/><path stroke="#7863bc" stroke-width="14" d="M13 34L65 9"/><path stroke="#98ecff" stroke-width="8" d="M60 2L69 19"/>',
 crystal:'<path fill="#9967dc" d="M10 48L4 21L32 42L40 3L54 31L72 18L63 48Z"/><path fill="#e6ceff" d="M32 42L40 3L45 48ZM45 48L72 18L53 48Z"/><ellipse cx="38" cy="49" rx="32" ry="4" fill="#ffc679"/>',
 bed:'<ellipse cx="40" cy="38" rx="36" ry="15" fill="#984b74"/><ellipse cx="40" cy="33" rx="36" ry="14" fill="#efa3b8"/><ellipse cx="40" cy="32" rx="25" ry="8" fill="#673d69"/><rect x="14" y="18" width="30" height="15" rx="7" fill="#fff0cb"/>',
 books:'<path fill="#85565d" d="M6 11h68v39H6z"/><path stroke="#fff1ba" stroke-width="5" d="M11 21h46M11 32h57M11 43h43"/><path stroke="#50bcaa" stroke-width="5" d="M16 12h42M20 27h52"/>',
 plant:'<path fill="#67ca92" d="M40 42Q-15 10 20 8Q40 9 40 35Q32-2 51 1Q65 8 45 34Q72 4 77 19Q78 35 40 42"/><path fill="#ffae76" d="M22 32H60L55 53H28Z"/>',
 lamp:'<circle cx="40" cy="23" r="24" fill="#ffc36455"/><path stroke="#fcc979" stroke-width="5" d="M40 20V51M24 51H56"/><path fill="#fff3b2" d="M29 8H51L63 29H17Z"/>'
 };

 const slots=[furniture,choice(garden,"Segundo mueble",furnitureNames),choice(garden,"Tercer mueble",furnitureNames)];
 const looks=el("div");looks.id="aurora-looks";
 furniture.parentElement.before(looks);
 let undoLayout=null;
 function changeLayout(items){
  const state=read(),before=state.atlasPrefs,next={...prefs()},previous={};
  slots.forEach((_,i)=>{
   const key=room.value+(i?"_"+i:"");
   for(const prefix of ["decor_","spot_"]){
    const k=prefix+key;
    previous[k]=next[k];
    const value=items?(prefix==="decor_"?items[i]:undefined):undoLayout.values[k];
    if(value===undefined)delete next[k];else next[k]=value;
   }
  });
  const last=undoLayout;
  undoLayout=items?{scope:owner(),room:room.value,values:previous}:null;
  state.atlasPrefs=next;
  if(!save()){state.atlasPrefs=before;undoLayout=last;refresh()}
 }
 for(const [label,...items] of [["Descanso","bed","lamp","plant"],["Lectura","books","plant","lamp"],["Aurora","crystal","bed","crystal"]]){
  const b=button(looks,label,()=>changeLayout(items));
  b.setAttribute("aria-label",label+" · "+items.map(k=>furnitureNames[k]).join(", "));
  b.insertAdjacentHTML("afterbegin",'<svg viewBox="0 0 160 72" aria-hidden="true">'+items.map((k,i)=>'<g transform="translate('+[0,80,44][i]+' '+[18,18,0][i]+') scale(.92)">'+shapes[k]+'</g>').join("")+'</svg>');
 }
 const undo=button(looks,"Deshacer decoración",()=>{
  if(undoLayout?.scope===owner()&&undoLayout.room===room.value)changeLayout(null);
 });
 const furnishings=slots.map((select,i)=>{
  const node=i?el("button",null,stageWrap):deco;
  node.type="button";node.className="atlas-furniture";
  const key=()=>room.value+(i?"_"+i:"");
  const pos=()=>prefs()["spot_"+key()]||[[24,77],[77,77],[82,35]][i];
  function place([x,y]){
   node.style.left=Math.max(13,Math.min(87,x))+"%";node.style.top=Math.max(15,Math.min(85,y))+"%";
  }
  function commit(){
   const stage=$("ce-stage").getBoundingClientRect();
   const x=parseFloat(node.style.left),y=parseFloat(node.style.top);
   const others=[...stageWrap.querySelectorAll(".atlas-furniture:not([hidden])")]
    .filter(other=>other!==node).map(other=>other.getBoundingClientRect());
   const box=node.getBoundingClientRect();
   const fits=(a,b)=>others.every(r=>
    Math.abs(stage.left+a*stage.width/100-r.left-r.width/2)>=(box.width+r.width)/2+3||
    Math.abs(stage.top+b*stage.height/100-r.top-r.height/2)>=(box.height+r.height)/2+3);
   let spot=[x,y];
   if(!fits(x,y)){
    let best=Infinity;
    spot=pos();
    for(let a=13;a<=87;a+=2)for(let b=15;b<=85;b+=2){
     const distance=((a-x)*stage.width)**2+((b-y)*stage.height)**2;
     if(distance<best&&fits(a,b)){best=distance;spot=[a,b]}
    }
    place(spot);
   }
   undoLayout=null;
   store("spot_"+key(),spot);
  }
  select.onchange=()=>{if(select.selectedOptions[0]?.disabled)return refresh();undoLayout=null;store("decor_"+key(),select.value)};
  let origin,moved=false;
  node.onpointerdown=e=>{
   if(!e.isPrimary)return;
   origin=[e.clientX,e.clientY];moved=false;node.setPointerCapture(e.pointerId);
  };
  node.onclick=e=>{
   if(e.detail&&moved)return;
   node.dispatchEvent(new CustomEvent("furniture-touch",{bubbles:true,detail:select.value}));
  };
  node.onpointermove=e=>{
   if(!origin||!node.hasPointerCapture(e.pointerId))return;
   if(!moved&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])<6)return;
   moved=true;
   const rect=$("ce-stage").getBoundingClientRect();
   place([(e.clientX-rect.left)*100/rect.width,(e.clientY-rect.top)*100/rect.height]);
  };
  node.onpointerup=e=>{if(e.isPrimary&&moved)commit();origin=null};
  node.onpointercancel=()=>place(pos());
  node.onkeydown=e=>{
   const step={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]}[e.key];
   if(step){e.preventDefault();place(pos().map((n,j)=>n+step[j]));commit()}
  };
  return ()=>{
   const piece=prefs()["decor_"+key()]??(i?"none":prefs().piece||"bed");
   select.value=Object.hasOwn(furnitureNames,piece)?piece:"none";
   node.hidden=!Object.hasOwn(shapes,select.value);
   if(node.hidden)return;
   if(node.dataset.piece!==select.value)node.innerHTML='<svg viewBox="0 0 80 56" aria-hidden="true">'+shapes[select.value]+'</svg>';
   node.dataset.piece=select.value;
   node.setAttribute("aria-label",select.selectedOptions[0].text+" · Toca para jugar o arrastra para mover");
   place(pos());
  };
 });
 button(garden,"Reordenar muebles",()=>{
  undoLayout=null;
  const next={...prefs()};
  for(const suffix of ["","_1","_2"])delete next["spot_"+room.value+suffix];
  read().atlasPrefs=next;save();
 });
 const calendar=pref(garden,"season","Estación del paseo",{zone:"Paisaje por zona",north:"Calendario norte",south:"Calendario sur",spring:"Primavera",summer:"Verano",autumn:"Otoño",winter:"Invierno"});
 const traits={
  sprout:["Paciente","joy","¡Me creció una hojita!",.98],
  fox:["Travieso","fetch","¡Ahora lánzala más lejos!",1.94],
  bunny:["Curioso","wave","¿Qué habrá detrás del bosque?",1.65],
  kitten:["Mimoso","joy","Rrrrr… otra caricia.",1.12],
  panda:["Goloso","feed","¡Me guardé un bocado!",1.05],
  dragon:["Valiente","fetch","¡La atrapé al vuelo!",1.53],
  wolf:["Leal","wave","Voy contigo al fin del valle.",1.33],
  sakura:["Soñador","joy","Hoy soñé con pétalos.",1.19],
  axolotl:["Tranquilo","feed","¡Burbujas de alegría!",.88]
 };
 function bond(action){
  if(action==="cuddle")action="joy";
  const id=read().companion.species||"sprout";
  const [trait,favorite,phrase,pace]=traits[id]||traits.sprout;
  const key="friend_"+id+"_";
  let count=0;
  while(count<14&&prefs()[key+count])count++;
  const day=today(),canGrow=count<14&&(!count||prefs()[key+(count-1)]<day);
  let grew=false;
  if(canGrow&&["joy","feed","wave","fetch"].includes(action)){
   const state=read(),old=state.atlasPrefs;
   state.atlasPrefs={...prefs(),[key+count]:day};
   if(save()){count++;grew=true}else state.atlasPrefs=old;
  }
  const rank=count>=14?"Inseparables":count>=7?"Cómplices":count>=3?"Amigos":"Conociéndonos";
  const tip={joy:"Mimar",feed:"Dar fruta",wave:"Saludar",fetch:"Lanzar"}[favorite];
  return {pace:pace*(1+count/140),info:trait+" · "+rank+" · "+count+"/14 días · ♥ "+tip,
   response:(action===favorite?phrase:action&&count>=7?"¡Otra vez, "+rank.toLowerCase()+"!":"")+(grew?" ♥ "+count+"/14 días":"")};
 }
 const inventory=panel($("ce-room"),"Colección del valle","atlas-inventory");
 const discoveries=()=>[
  {id:"rose",name:"Rosa del bosque",x:-3,z:-.6},
  {id:"sun",name:"Sol del prado",x:-.6,z:.6},
  {id:"tide",name:"Luna del río",x:3,z:.6}
 ].map(item=>({...item,found:prefs()["gem_"+item.id]==="yes"}));
 function collect(id){
  const gem=discoveries().find(i=>i.id===id);
  if(!gem||gem.found)return !!gem;
  const state=read(),previous=state.atlasPrefs;
  state.atlasPrefs={...prefs(),["gem_"+id]:"yes"};
  if(save())return true;
  state.atlasPrefs=previous;refresh();return false;
 }
 const nest=el("div",null,inventory);nest.className="star-review";
 const gems=el("div",null,inventory);
 const medals=el("div",null,inventory);
 const chest=button(inventory,"Abrir cofre de hoy",()=>{
  const d=today(),bag=read().keepsakes||{};
  if(bag[d]||!read().habits.some(h=>h.done))return;
  const prize=treasures[Math.floor(Math.random()*(new Date().getDay()%6===0?6:5))];
  read().keepsakes={...bag,[d]:prize};save();showToast("Encontraste "+prize);
 });
 const treasures=["Cuarzo","Trébol","Concha","Ámbar","Ópalo raro","Cometa de fin de semana"];
 // Progress and earned cosmetics use independent keys so discoveries merge across devices.
 const festivals={
  spring:["Jardín de los susurros","Un brote pide luz bajo una nube de pétalos.","Guiar luciérnagas","Apartar las ramas","Las luces dibujan una espiral.","Una mariposa sale de su refugio.","Flor de alba"],
  summer:["Regata de las estrellas","Una barca de papel gira atrapada entre los juncos.","Crear una ola","Tender una hoja","La barca llega a una isla de arena.","Una ranita cruza el nuevo puente.","Sol de coral"],
  autumn:["Festival del arce","El viento se lleva la última carta de la fiesta.","Seguir las hojas","Preguntar a Pío","La carta descansa sobre un farol.","Pío la encuentra en un nido de musgo.","Hoja de cobre"],
  winter:["Noche de los cristales","La nieve cubrió el camino hasta el observatorio.","Encender faroles","Seguir las huellas","La luz revela una escalera de hielo.","Un zorro espera junto a la cúpula.","Estrella polar"]
 };
 const chapter=panel($("ce-room"),"Aventura de estación","arc-story",true);
 $("arc-notice").after(chapter.parentElement);
 const seasonKey=()=>Object.hasOwn(festivals,html.dataset.season)?html.dataset.season:["spring","summer","autumn","winter"][Math.floor(((new Date().getMonth()+10)%12)/3)];
 const charm=()=>{
  const key=prefs()["charm_"+read().companion.species];
  return Object.hasOwn(festivals,key)&&prefs()["award_"+key]?key:"";
 };
 const home=()=>({guest:guestToday(),room:room.value,firefly:Object.keys(read().keepsakes||{}).length>=7,flowers:weekKeys(today()).reverse().map(d=>d===today()?read().habits.some(h=>h.done):read().dailyHistory?.some(h=>h.date===d&&h.habitsDone>0)),pieces:slots.map((select,i)=>{
  const node=stageWrap.querySelectorAll(".atlas-furniture")[i];
  return {kind:select.value,x:parseFloat(node.style.left)||50,y:parseFloat(node.style.top)||50};
 })});
 function story(){
  chapter.replaceChildren();
  const key=seasonKey(),event=festivals[key],progress="story_"+key,step=prefs()[progress];
  const unlocked=prefs()["award_"+key];
  chapter.parentElement.querySelector("summary").textContent="✦ "+event[0]+(unlocked?" · ✓":"");
  function change(values){
   const state=read(),old=state.atlasPrefs;
   state.atlasPrefs={...old,...values};
   if(!save()){state.atlasPrefs=old;story();showToast("No se pudo guardar la elección.");return}
   window.dispatchEvent(new Event("vq-form"));
  }
  const take=(label,values)=>button(chapter,label,()=>change(values));
  if(!step){
   el("p",event[1],chapter);
   take(event[2],{[progress]:"0"});take(event[3],{[progress]:"1"});
  }else if(step==="0"||step==="1"){
   el("p",event[4+Number(step)]+" ¿Cómo celebran el hallazgo?",chapter);
   take("Invitar a los vecinos",{[progress]:step+"a",["award_"+key]:"yes"});
   take("Guardar el momento con Lumi",{[progress]:step+"b",["award_"+key]:"yes"});
  }else{
   el("p",event[4+Number(step[0]==="1")]+(step.endsWith("a")?" El valle se llena de risas.":" Lumi guarda un recuerdo en su diario."),chapter);
   el("strong","Insignia 3D · "+event[6],chapter);
   take("Probar otro camino",{[progress]:""});
  }
  const options={"":"Sin insignia"};
  for(const [id,row] of Object.entries(festivals))if(prefs()["award_"+id])options[id]=row[6];
  if(Object.keys(options).length>1){
   const pick=choice(chapter,"Insignia de tu mascota",options);
   pick.id="arc-charm";pick.value=charm();
   pick.onchange=()=>change({["charm_"+read().companion.species]:pick.value});
  }
  el("small","Cambia la estación en Jardín. Conservas las insignias al repetir.",chapter);
 }
 let lastStory;
 const hasReward=id=>prefs()["ely_"+id]==="on";
 const boutique=panel($("arc-shop-room"),"Estilos y regalos","ely-shop");
 const rewardOffers=[["lanterns","Faroles de casa",15],["festival","Saludo estelar",20],["cover","Portada aurora",25],["theme","Tema Boreal",30],["letter","Carta de regalo · Together",10]];
 let pending="";
 boutique.parentNode.ontoggle=()=>{pending="";paintOffers()};
 function paintOffers(){
  const scope=owner(),s=read();
  boutique.replaceChildren();
  for(const [id,label,cost] of rewardOffers){
   const key="ely_"+id,owned=["on","off"].includes(prefs()[key]),active=hasReward(id);
   const text=owned?(active?"Desactivar":"Activar"):(pending===id?"Confirmar · ":"")+cost+" pts";
   const b=button(boutique,label+" · "+text,()=>{
    if(scope!==owner()||s!==read()||!b.isConnected)return;
    if(!owned&&pending!==id){pending=id;paintOffers();boutique.children[rewardOffers.findIndex(o=>o[0]===id)].focus();return}
    pending="";
    const before=s.atlasPrefs,balance=s.pointsBank;
    if(!owned){
     if(!Number.isFinite(balance)||balance<cost)return;
     s.pointsBank-=cost;
    }
    s.atlasPrefs={...before,[key]:active?"off":"on"};
    if(!save()){
     s.atlasPrefs=before;s.pointsBank=balance;refresh();$("arc-wallet").textContent=balance+" pts";
     showToast("No se pudo guardar el cambio.");
    }
   });
   if(owned)b.setAttribute("aria-pressed",String(active));
   else b.disabled=!(s.pointsBank>=cost);
  }
 }
 function paintRewards(){
  html.dataset.elyTheme=hasReward("theme")?"on":"off";
  html.dataset.elyCover=hasReward("cover")?"on":"off";
  const days=VitaCompanion.ascension(read().companion).days;
  Array.from($("ely-landmarks").children).forEach((item,i)=>item.hidden=days<[1,3,5,7][i]);
  pending="";if(boutique.parentNode.open)paintOffers();
 }
 function refresh(){
  paintRewards();
  if(plateOwner!==owner()){
   plateOwner=owner();
   const saved=local("plate-sizes",null);
   for(const disc of discs)disc.checked=Array.isArray(saved)?saved.includes(disc.value):disc.defaultChecked;
   splitLoad();
  }
  for(const {node,key,device} of options){
   const value=device?local(key,null):prefs()[key];
   node.value=[...node.options].some(o=>o.value===value)?value:node.options[0].value;
  }
  const awards=VitaCompanion.ascension(read().companion).awards;
  for(const medal of awards){
   const option=award.querySelector('[value="'+medal.id+'"]');
   option.disabled=!medal.earned;
   option.textContent=medal.title+(medal.earned?"":" · "+medal.days+" d de misión");
  }
  const selected=awards.find(a=>a.earned&&a.id===award.value);
  if(!selected)award.value="none";
  emblem.hidden=!selected;
  emblem.textContent=selected?"✦ "+selected.title:"";
  passport.dataset.cover=cover.value;
  if(last.dataset.areaLink!==shortcut.value){
   last.dataset.areaLink=shortcut.value;
   last.lastChild.textContent=shortcut.selectedOptions[0].text;
   last.querySelector("path").setAttribute("d",icons[shortcut.value]);
   highlight();
  }
  for(const key of ["world","frame","layout","quality","landscape","dock","room"]){
   const v=$("preference-"+key).value;
   if(html.dataset[key]!==v)html.dataset[key]=v;
  }
  const level=VitaCompanion.getStageInfo(read().companion.xp).current.level;
  [...region.options].forEach((o,i)=>o.disabled=level<[1,2,4,6][i]);
  html.dataset.region=region.selectedOptions[0]?.disabled?"vale":region.value;
  if(undoLayout?.scope!==owner()||undoLayout.room!==room.value)undoLayout=null;
  undo.hidden=!undoLayout;
  for(const slot of slots){
   slot.querySelector('[value="stool"]').disabled=level<2;
   slot.querySelector('[value="telescope"]').disabled=level<3;
  }
  furnishings.forEach(draw=>draw());
  const shift=calendar.value==="south"?6:0;
  const season=["north","south"].includes(calendar.value)?
   ["spring","summer","autumn","winter"][Math.floor(((new Date().getMonth()+10+shift)%12)/3)]:calendar.value;
  if(html.dataset.season!==season)html.dataset.season=season;
  const identity=JSON.stringify([owner(),seasonKey(),read().companion.species,charm(),...Object.keys(festivals).map(id=>[prefs()["award_"+id],prefs()["story_"+id]])]);
  if(identity!==lastStory){lastStory=identity;story()}
  const bag=read().keepsakes||{},collected=new Set(Object.values(bag));
  gems.textContent=discoveries().map(i=>(i.found?"◆ ":"◇ ")+i.name).join(" · ");
  medals.textContent=treasures.map(t=>(collected.has(t)?"✦ ":"○ ")+t).join(" · ");
  const count=Object.keys(bag).length;
  nest.replaceChildren();
  el("strong",count>=7?"✦ Nació Lucero":count>=3?"El huevo se mueve":"Huevo de Lucero",nest);
  el("span",count>=7?"Tu luciérnaga ya está en la casa.":count+" / 7 cofres · Abre uno en cada día con hábitos.",nest);
  el("small","Cada día con hábitos florece una maceta en Casa 3D. Se muestran los últimos siete días.",nest);
  chest.disabled=!!bag[today()]||!read().habits.some(h=>h.done);
  chest.textContent=bag[today()]?"Hoy · "+bag[today()]:chest.disabled?"Completa un hábito para abrir el cofre":"Abrir cofre de hoy";
 }
 const tech=$("tech"),view=el("div");let pose=el("canvas",null,view);
 $("tech-area").after(view);
 view.hidden=true;view.id="atlas-rig";
 const launch=button(null,"Explorar en 3D",async()=>{
  const current=guide;
  try{
   await window.loadAtlasStudio();
   if(current!==guide||!tech.open||rig)return;
   rig=window.atlasRig(pose,...current);
   view.hidden=false;launch.hidden=true;$("poses").hidden=true;$("tech-play").hidden=true;$("alternate").hidden=true;
   frame.value=0;angle.value=0;drawRig();
  }catch{launch.textContent="3D no disponible · Usa las posiciones"}
 });
 view.before(launch);
 const views=el("div",null,view);views.id="rig-views";
 for(const [label,degrees] of [["Frente",0],["Lado",90],["Espalda",180]]){
  button(views,label,()=>{
   angle.value=typeof guide[0]==="string"?degrees:degrees-90;
   drawRig();
  });
 }
 const frame=field(view,"Movimiento","range",{min:0,max:100,value:0});
 const angle=field(view,"Girar","range",{min:-180,max:180,value:0});
 let rig,guide,playFrame;
 const drawRig=()=>rig?.render(frame.value/100,angle.value*Math.PI/180);
 const stopRig=()=>{cancelAnimationFrame(playFrame);playFrame=null;runRig.textContent="Reproducir"};
 frame.oninput=()=>{stopRig();drawRig()};angle.oninput=drawRig;
 const runRig=button(view,"Reproducir",()=>{
  if(playFrame)return stopRig();
  const begin=performance.now()-Number(frame.value)*35;
  const step=now=>{
   if(!rig||document.hidden)return stopRig();
   frame.value=(now-begin)/35;drawRig();
   if(Number(frame.value)>=100)return stopRig();
   playFrame=requestAnimationFrame(step);
  };
  if(+frame.value===100){frame.value=0;return runRig.click()}
  runRig.textContent="Pausar";playFrame=requestAnimationFrame(step);
 });
 el("small","Modelo orientativo. Coral indica la zona principal. Usa las dos posiciones para revisar los apoyos.",view);
 function closeRig(){
  stopRig();if(rig){rig.close();const next=el("canvas");pose.replaceWith(next);pose=next;rig=null}view.hidden=true;launch.hidden=false;
  $("poses").hidden=false;$("alternate").hidden=false;
 }
 const anatomy=el("div");anatomy.id="tech-anatomy";
 $("tech-area").before(anatomy);
 const stats=el("div",null,anatomy);
 stats.append($("tech-area"));
 const record=el("small",null,stats);
 const diagram=el("div",null,anatomy);
 diagram.setAttribute("aria-hidden","true");
 function muscleMap(index){
  const zones=["chest tri","shoulder tri","shoulder","quad glute","ham glute","curl","back","calf","glute ham","chest tri","chest tri","quad glute","back","quad glute"][index].split(" ");
  const tone=key=>zones.includes(key)?"#ff916d":"#747da6";
  const half=rear=>`
    <path fill="${tone(rear?"back":"chest")}" d="M0 15Q5 16 10 19L8 28Q2 30 0 26Z"/>
    <path fill="${tone("shoulder")}" d="M9 18Q16 18 15 26L10 25Z"/>
    <path fill="${tone(rear?"tri":"curl")}" d="M10 26L15 27 16 36 12 36Z"/>
    <path fill="${tone(rear?"glute":"hip")}" d="M.5 40L8 39 10 47Q5 51 .5 48Z"/>
    <path fill="${tone(rear?"ham":"quad")}" d="M1 50L10 49 8 65H4Z"/>
    <path fill="${tone(rear?"calf":"shin")}" d="M4 67H9Q11 72 7 81H5Z"/>`;
  diagram.innerHTML='<svg viewBox="0 0 94 102">'+[false,true].map((rear,i)=>`
    <g transform="translate(${23+i*48} 0)"><circle cy="8" r="6" fill="#aab2d6"/>
    <path fill="#52587d" d="M-3 12H3L4 16 10 19 7 35 9 44H-9L-7 35-10 19-4 16Z"/>
    <path fill="none" stroke="#52587d" stroke-linecap="round" stroke-width="4" d="M-14 33L-18 49M14 33L18 49M-6 46V84H-9M6 46V84H9"/>
    ${half(rear)}<g transform="scale(-1 1)">${half(rear)}</g>
    <text y="98" font-size="9" fill="#f2efff" text-anchor="middle">${rear?"Espalda":"Frente"}</text></g>`).join("")+"</svg>";
 }
 function technique(entry,index,name){
  muscleMap(index);
  const best=Expedition.loadRecord(name,read().routineSessions);
  record.hidden=!best;
  record.textContent=best?"Mayor carga · "+best.loadKg+" kg × "+best.reps+" rep.":"";

  closeRig();guide=[entry[1],entry[2],index];
  launch.textContent="Explorar en 3D";
 }
 button(view,"Dos posiciones",()=>{closeRig();$("tech-play").hidden=read().reduceMotion||matchMedia("(prefers-reduced-motion: reduce)").matches});
 tech.addEventListener("close",closeRig);
 $("tech-play").addEventListener("click",()=>{launch.hidden=!$("tech-motion").hidden});
 const list=$("rb-exercises-list");
 let dragged;
 function enhanceRow(row){
  if(row.querySelector(".atlas-sort"))return;
  const tools=el("div");tools.className="atlas-sort";
  row.lastElementChild.before(tools);
  const handle=button(tools,"⠿ Mover",()=>showToast("Arrastra o usa las flechas"));
  handle.draggable=true;
  handle.ondragstart=e=>{dragged=row;e.dataTransfer.setData("text/plain","ejercicio")};
  handle.ondragend=()=>dragged=null;
  row.ondragover=e=>{if(dragged)e.preventDefault()};
  row.ondrop=e=>{if(dragged&&dragged!==row){e.preventDefault();row.before(dragged);dragged=null}};
  button(tools,"↑",()=>row.previousElementSibling?.before(row)).setAttribute("aria-label","Subir ejercicio");
  button(tools,"↓",()=>row.nextElementSibling?.after(row)).setAttribute("aria-label","Bajar ejercicio");
  const mode=choice(row.lastElementChild,"Tipo de serie",{normal:"Normal",warm:"Calentamiento",drop:"Descendente",pair:"Superserie con siguiente"});
  mode.className="atlas-set-kind";
  mode.onchange=()=>{
   const rest=row.querySelector(".rb-recovery");
   rest.disabled=mode.value==="pair"||$("rb-mode").value!=="sets";
   rest.placeholder=mode.value==="pair"?"Después del par":"General";
  };
 }
 [...list.children].forEach(enhanceRow);
 new MutationObserver(()=>[...list.children].forEach(enhanceRow)).observe(list,{childList:true});
 const share=panel($("catalog-library"),"Importar o compartir rutina","atlas-routine");
 const pick=choice(share,"Rutina",{});
 share.parentNode.ontoggle=()=>{
  pick.replaceChildren(...read().routines.map(r=>new Option(r.name,r.id)));
 };
 button(share,"Descargar rutina",()=>{
  const r=read().routines.find(r=>r.id===pick.value);
  if(!r)return;
  const safe={type:"VQ-R1",name:r.name,rest:r.restSec||60,sets:r.format==="sets",moves:r.exercises.map(e=>({name:e.name,seconds:e.seconds||30,sets:e.sets||3,reps:e.reps||"8–12",kind:e.kind||"normal",...(Number.isInteger(e.restSec)&&e.restSec>=30&&e.restSec<=300?{restSec:e.restSec}:{})}))};
  const a=el("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(safe)],{type:"application/json"}));a.download="rutina.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 });
 const upload=field(share,"Abrir como borrador","file",{accept:".json"});
 upload.onchange=async()=>{
  const f=upload.files[0];upload.value="";if(!f)return;
  try{
   if(f.size>50000)throw Error();
   const data=JSON.parse(await f.text());
   if(data.type!=="VQ-R1"||typeof data.name!=="string"||!Array.isArray(data.moves)||data.moves.length<1||data.moves.length>40||data.moves.some(m=>typeof m.name!=="string"||!m.name.trim()||m.name.length>100||!Number.isInteger(m.sets)||m.sets<1||m.sets>10||!Number.isFinite(m.seconds)||m.seconds<5||m.seconds>600||(m.restSec!=null&&(!Number.isInteger(m.restSec)||m.restSec<30||m.restSec>300))))throw Error();
   openDraft(data);
  }catch{showToast("Revisa el archivo de rutina. No se pudo importar.")}
 };
 function openDraft(data){
   if(!$("routine-builder-card").classList.contains("hidden")&&!confirm("¿Reemplazar el borrador actual?"))return;
   $("routine-builder-card").classList.remove("hidden");
   $("rb-mode").value=data.sets?"sets":"time";$("rb-mode").dispatchEvent(new Event("change"));
   $("rb-name").value=data.name.slice(0,80);$("rb-rest").value=Math.min(300,Math.max(5,Number(data.rest)||60));
   list.replaceChildren();
   for(const move of data.moves){
    addBuilderExerciseRow(move.name,move.seconds);
    const row=list.lastElementChild;enhanceRow(row);
    const inputs=row.querySelectorAll("input");
    inputs[2].value=move.sets;inputs[3].value=String(move.reps||"").slice(0,24);
    const kind=row.querySelector(".atlas-set-kind");kind.value=move.kind;if(!kind.value)kind.value="normal";
    row.querySelector(".rb-recovery").value=move.restSec??"";kind.onchange();
   }
   $("rb-name").focus();
   return true;
 }
 const rir=$("live-rir");
 const reserve=el("div");reserve.id="realm-rir";
 reserve.setAttribute("role","group");reserve.setAttribute("aria-label","Repeticiones en reserva");
 $("live-reference").before(reserve);
 const reserveHint=el("small","Repeticiones en reserva",reserve);
 for(const value of [0,1,2,3,4]){
  const pick=button(reserve,String(value),()=>{
   rir.value=rir.valueAsNumber===value?"":String(value);
   rir.dispatchEvent(new Event("input",{bubbles:true}));
   rir.dispatchEvent(new Event("change",{bubbles:true}));
  });
  pick.dataset.rir=String(value);
 }
 function showRpe(){
  const value=rir.valueAsNumber;
  for(const pick of reserve.querySelectorAll("button"))pick.setAttribute("aria-pressed",String(Number(pick.dataset.rir)===value));
  reserveHint.textContent=!rir.checkValidity()?"Indica un RIR de 0 a 10":!Number.isFinite(value)?"Repeticiones en reserva":value===0?"Sin repeticiones en reserva":value===1?"Quedaba una repetición":"Quedaban "+value+" repeticiones";

  rir.parentElement.firstChild.textContent=Number.isInteger(value)&&value>=0&&value<=4?"RIR · RPE "+(10-value):"RIR";
 }
 rir.addEventListener("input",showRpe);
 showRpe();
 new MutationObserver(showRpe).observe($("live-set"),{attributes:true,attributeFilter:["hidden","data-key"]});
 function weekKeys(day){
  const anchor=Date.parse(day+"T12:00:00Z");
  return Array.from({length:7},(_,i)=>new Date(anchor-i*86400000).toISOString().slice(0,10));
 }
 const cardio=panel($("catalog-library"),"Caminata o carrera","atlas-cardio",true);
 const activity=choice(cardio,"Actividad",{walk:"Caminata",run:"Carrera"});
 const distance=field(cardio,"Distancia en km","number",{step:0.01,min:0.01,max:500});
 const fast=field(cardio,"Intervalo activo · s","number",{min:5,max:3600,value:60});
 const easy=field(cardio,"Recuperación · s","number",{min:5,max:3600,value:30});
 const clock=el("output",null,cardio);
 let start=0,total=0,interval=null;
 const elapsed=()=>total+(start?Date.now()-start:0);
 function tick(){
  const t=Math.floor(elapsed()/1000),a=+fast.value,b=+easy.value,s=t%(a+b);
  clock.textContent=VitaWorkout.formatMMSS(t)+" · "+(s<a?"Activo ":"Suave ")+(s<a?a-s:a+b-s)+" s";
 }
 const toggle=button(cardio,"Iniciar",()=>{
  if(start){total=elapsed();start=0;clearInterval(interval);toggle.textContent="Continuar"}
  else{
   if(!fast.value||!easy.value||!fast.reportValidity()||!easy.reportValidity())return;
   start=Date.now();toggle.textContent="Pausar";interval=setInterval(tick,1000);
  }
  fast.disabled=easy.disabled=activity.disabled=!!start;tick();
 });
 function resetRun(){
  clearInterval(interval);start=total=0;distance.value="";clock.textContent="";
  fast.disabled=easy.disabled=activity.disabled=false;toggle.textContent="Iniciar";
 }
 button(cardio,"Reiniciar cronómetro",()=>{
  if(!elapsed()||confirm("¿Descartar el tiempo y la distancia sin guardar?"))resetRun();
 });
 document.addEventListener("visibilitychange",()=>{
  clearInterval(interval);
  if(!document.hidden&&start){tick();interval=setInterval(tick,1000)}
 });
 const records=el("div",null,cardio);
 const renderRuns=()=>{
  records.replaceChildren();
  const days=weekKeys(today()),week=(read().outings||[]).filter(r=>days.includes(r.day));
  if(week.length){
   const km=week.reduce((sum,r)=>sum+r.km,0),seconds=week.reduce((sum,r)=>sum+r.seconds,0);
   el("strong","7 días · "+km.toFixed(2)+" km · "+Math.round(seconds/60)+" min",records);
  }
  for(const r of (read().outings||[]).slice(-8).reverse()){
   const pace=Math.round(r.seconds/r.km);
   const line=el("p",r.day+" · "+(r.kind==="run"?"Carrera":"Caminata")+" · "+r.km+" km · "+VitaWorkout.formatMMSS(pace)+"/km",records);
   button(line,"Quitar",()=>{
    if(!confirm("¿Eliminar este recorrido del "+r.day+"?"))return;
    const s=read(),previous=s.outings;s.outings=previous.filter(x=>x.id!==r.id);
    if(!save()){s.outings=previous;showToast("No se pudo eliminar el recorrido.")}
    renderRuns();
   });

  }
 };
 button(cardio,"Guardar recorrido",()=>{
  if(!distance.value||!distance.reportValidity()||elapsed()<1000)return showToast("Indica la distancia y cronometra el recorrido.");
  if(start)toggle.click();
  const s=read(),previous=s.outings;
  s.outings=[...(previous||[]),{id:crypto.randomUUID(),day:today(),kind:activity.value,seconds:Math.round(total/1000),km:+distance.value}];
  if(!save()){s.outings=previous;return showToast("No se pudo guardar. Conservamos el tiempo y la distancia.")}
  resetRun();renderRuns();
 });
 cardio.parentNode.ontoggle=renderRuns;
 const food=panel($("food-section-recorder"),"Favoritos y recientes","atlas-food",true);
 const excluded=field(food,"Evitar nombres que contengan (separa con comas)","text",{maxLength:200});
 const amount=choice(food,"Porción a repetir",{"0.5":"Media porción","1":"Una porción","1.5":"Una y media","2":"Dos porciones"});
 amount.id="repeat-portion";amount.value="1";amount.onchange=drawFood;
 const foodChoices=el("div",null,food);
 const clean=v=>String(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
 const allowed=name=>!(prefs().avoid||"").split(",").map(s=>clean(s.trim())).some(s=>s&&clean(name).includes(s));
 function toggleFood(item){
  const s=read(),old=s.favouriteFoods,key="food-"+item.name,fav={...old};
  if(fav[key])delete fav[key];
  else fav[key]={name:item.name,portion:String(item.portion||"1 porción"),kcal:item.kcal,prot:item.prot,carbs:item.carbs,fat:item.fat};
  s.favouriteFoods=fav;
  if(!save()){s.favouriteFoods=old;showToast("No se pudo guardar el favorito.")}
  drawFood();
 }
 function drawFood(){
  foodChoices.replaceChildren();
  const s=read(),starred=s.favouriteFoods||{},seen=new Set();
  const usual=VitaInsights.usualFoods(s.dailyHistory||[],s.calories.foodLogs,today());
  const all=[...Object.values(starred),...usual.items];
  for(const item of all){
   if(seen.size>=8)break;
   if(typeof item.name!=="string"||!allowed(item.name)||seen.has(item.name)||!["kcal","prot","carbs","fat"].every(k=>Number.isFinite(item[k])))continue;
   seen.add(item.name);
   const row=el("div",null,foodChoices);row.className="atlas-pick";
   const key="food-"+item.name;
   button(row,starred[key]?"★":"☆",()=>{
    toggleFood(item);
   }).setAttribute("aria-label","Favorito · "+item.name);
   const factor=Number(amount.value);
   const portions={name:item.name,portion:(factor===1?"":factor+" × ")+(item.portion||"1 porción")};
   for(const k of ["kcal","prot","carbs","fat"])portions[k]=k==="kcal"?Math.round(item[k]*factor):Number((item[k]*factor).toFixed(1));
   const add=button(row,"+ "+item.name+" · "+portions.kcal+" kcal",()=>{
    logFoodEntry({...portions,meal:$("food-meal-select").value});
    amount.value="1";drawFood();
   });
   el("small",(usual.count(item)>=3?"Habitual · ":"")+portions.portion+" · "+portions.prot+" g de proteína",add);

  }
  if(!seen.size)foodChoices.textContent="Aquí aparecerán los alimentos que registres.";
 }
 el("small","Repite la porción registrada sin descontar existencias. El filtro por nombre no verifica alérgenos.",food);
 excluded.onchange=()=>{store("avoid",excluded.value);drawFood();window.dispatchEvent(new Event("vitaquest:food-preferences"))};
 food.parentNode.ontoggle=()=>{if(!food.parentNode.open){amount.value="1";return}excluded.value=prefs().avoid||"";drawFood()};
 const shopping=panel($("food-section-pantry"),"Presupuesto y compras","atlas-budget",true);
 const budget=field(shopping,"Presupuesto del mes","number",{min:0,step:.01});
 const cost=field(shopping,"Importe de la compra","number",{min:.01,step:.01,max:1000000});
 const balance=el("output",null,shopping),bills=el("div",null,shopping);
 function breakdown(){
  const month=today().slice(0,7);
  const entries=(read().receipts||[]).filter(e=>e.day.startsWith(month));
  const spent=entries.reduce((a,b)=>a+b.cents,0)/100;
  budget.value=prefs().budget||"";
  balance.textContent="Gasto "+spent.toFixed(2)+(budget.value?" · Saldo "+(+budget.value-spent).toFixed(2):"");
  bills.replaceChildren();
  for(const r of entries.slice(-8).reverse())button(bills,r.day+" · "+(r.cents/100).toFixed(2)+" ×",()=>{
   if(!confirm("¿Quitar este importe?"))return;
   read().receipts=read().receipts.filter(x=>x.id!==r.id);save();breakdown();
  });
 }
 shopping.parentNode.ontoggle=breakdown;
 budget.onchange=()=>{if(budget.reportValidity()){store("budget",budget.value);breakdown()}};
 button(shopping,"Registrar importe",()=>{
  if(!cost.value||!cost.reportValidity())return;
  read().receipts=[...(read().receipts||[]),{id:crypto.randomUUID(),day:today(),cents:Math.round(cost.value*100)}];
  cost.value="";save();breakdown();
 });
 const kitchen=panel($("recipe-card"),"Cocina paso a paso","atlas-cooking");
 const weeklyBasket=panel(shopping,"Lista de los próximos siete días","astralis-shopping");
 const basket=el("output",null,weeklyBasket);
 function buildBasket(){
  const days=weekKeys(new Date(Date.parse(today()+"T12:00:00Z")+6*86400000).toISOString().slice(0,10));
  const {menu=[],recipes=[]}=read().calories;
  const totals=new Map();
  let missing=0,known=0,unknown=0,subtotal=0;
  for(const row of menu.filter(item=>days.includes(item.date))){
   const r=recipes.find(item=>item.id===row.recipeId);
   if(!r){missing++;continue}
   const cost=local("recipe-cost-"+r.id,"");
   if(cost!==""&&Number.isFinite(+cost)&&+cost>=0){subtotal+=cost*row.qty/r.serves;known++}
   else unknown++;
   for(const item of r.items){
    const key=item.name.trim().toLocaleLowerCase("es");
    totals.set(key,(totals.get(key)||0)+item.grams*row.qty/r.serves);
   }
  }
  const list=Array.from(totals,([name,g])=>name+" · "+Math.ceil(g)+" g").sort().join("\n");
  basket.textContent=(list||"Planifica recetas para ver los ingredientes.")+(missing?"\nHay recetas que ya no están disponibles.":"");
  if(known)basket.textContent+="\n"+(unknown||missing?"Coste parcial":"Coste estimado")+" · "+subtotal.toFixed(2);
  return list;
 }
 weeklyBasket.parentNode.ontoggle=buildBasket;
 el("small","Cantidades del menú antes de descontar la despensa.",weeklyBasket);
 button(weeklyBasket,"Compartir lista",()=>shareText(buildBasket()));
 const instructions=el("textarea",null,kitchen);
 instructions.placeholder="Una instrucción por línea";instructions.maxLength=3000;
 const step=el("output",null,kitchen);
 let cursor=0;
 const recipe=()=>(read().calories.recipes||[]).find(r=>r.id===$("recipe-pick").value);
 function showStep(delta){
  const steps=instructions.value.split("\n").filter(s=>s.trim());
  cursor=Math.max(0,Math.min(steps.length-1,cursor+delta));
  step.textContent=steps.length?(cursor+1)+" / "+steps.length+" · "+steps[cursor]:"Escribe los pasos de la preparación.";
 }
 function loadSteps(){
  const r=recipe();if(!r)return;
  instructions.value=r.steps??r.items.map(i=>"Prepara "+i.grams+" g de "+i.name).join("\n");
  cursor=0;showStep(0);
 }
 kitchen.parentNode.ontoggle=loadSteps;
 $("recipe-pick").addEventListener("change",loadSteps);
 instructions.onchange=()=>{const r=recipe();if(r){r.steps=instructions.value;save();showStep(0)}};
 const stepTools=el("div",null,kitchen);stepTools.className="atlas-sort";
 button(stepTools,"Anterior",()=>showStep(-1));button(stepTools,"Siguiente",()=>showStep(1));
 const mins=field(kitchen,"Minutos","number",{min:1,max:240,value:5});
 let timer;
 const cook=button(kitchen,"Iniciar temporizador",()=>{
  if(timer){clearInterval(timer);timer=null;cook.textContent="Iniciar temporizador";return}
  if(!mins.value||!mins.reportValidity())return;
  const end=Date.now()+mins.value*60000;
  const update=()=>{
   const left=Math.ceil((end-Date.now())/1000);
   if(left<=0){cook.click();showToast("Terminó el temporizador de cocina.");return}
   cook.textContent="Cancelar · "+VitaWorkout.formatMMSS(left);
  };
  timer=setInterval(update,1000);update();
 });
 const health=panel($("journey-record").parentElement,"Diario de bienestar","atlas-health",true);
 const fields=[
  ["weight","Peso · kg",1,600,.1],["waist","Cintura · cm",1,350,.1],["sleep","Sueño · h",0,24,.25],
  ["energy","Energía · 1 a 5",1,5,1],["steps","Pasos",0,200000,1]
 ].map(([key,title,min,max,step])=>[key,field(health,title,"number",{min,max,step})]);
 const mood=choice(health,"Ánimo",{"":"Sin indicar",good:"Bien",quiet:"En calma",low:"Día difícil",rest:"Día de recuperación"});
 const dateChoice=choice(health,"Día del registro",{});
 dateChoice.id="wellness-day";
 health.prepend(dateChoice.parentElement);
 const measurements=el("div");measurements.className="wellness-fields";
 dateChoice.parentElement.after(measurements);
 measurements.append(...fields.map(([,input])=>input.parentElement),mood.parentElement);
 const metrics={sleep:"Sueño",steps:"Pasos",energy:"Energía",weight:"Peso",waist:"Cintura"};
 const units={sleep:" h",steps:" pasos",energy:"/5",weight:" kg",waist:" cm"};
 const metric=choice(health,"Últimos siete días",metrics);
 metric.id="wellness-metric";
 const chart=el("div",null,health),summary=el("output",null,health);
 chart.id="wellness-week";summary.setAttribute("aria-live","polite");
 function trend(){
  const days=weekKeys(today()).reverse(),key=metric.value;
  const values=days.map(d=>read().wellnessDays?.[d]?.[key]);
  const numbers=values.filter(Number.isFinite);
  chart.replaceChildren();
  if(!numbers.length){el("small","Sin datos de "+metrics[key].toLowerCase()+" esta semana.",chart);return}
  const avg=numbers.reduce((a,b)=>a+b,0)/numbers.length;
  el("strong","Media · "+Number(avg.toFixed(key==="steps"?0:1))+units[key]+" · "+numbers.length+"/7 días",chart);
  const bars=el("div",null,chart);bars.className="wellness-bars";
  const max=Math.max(1,...numbers);
  days.forEach((date,i)=>{
   const col=el("div",null,bars),value=values[i];
   col.setAttribute("role","img");
   col.setAttribute("aria-label",date+" · "+(Number.isFinite(value)?value+units[key]:"sin registro"));
   const bar=el("i",null,col);
   if(Number.isFinite(value))bar.style.height=Math.max(3,value/max*44)+"px";
   el("small",date.slice(-2),col);
  });
 }
 function healthDraw(day=today()){
  history.parentElement.open=false;history.replaceChildren();
  const data=read().wellnessDays||{};
  const days=weekKeys(today());
  dateChoice.replaceChildren(...days.map((d,i)=>new Option(i?new Date(d+"T12:00").toLocaleDateString("es",{weekday:"short",day:"numeric",month:"short"}):"Hoy",d)));
  dateChoice.value=days.includes(day)?day:today();
  const now=data[dateChoice.value]||{};
  for(const [key,input] of fields)input.value=now[key]??"";
  mood.value=now.mood||"";
  const suffix=dateChoice.value===today()?"hoy":"el "+dateChoice.value.slice(5).split("-").reverse().join("/");
  recordBtn.textContent="Guardar "+suffix;removeBtn.textContent="Borrar "+suffix;
  removeBtn.hidden=!data[dateChoice.value];summary.textContent="";trend();
 }
 metric.onchange=trend;
 dateChoice.onchange=()=>healthDraw(dateChoice.value);
 health.parentNode.ontoggle=()=>{if(health.parentNode.open)healthDraw()};
 el("small","Opcional. Estos datos se guardan con tu progreso y se sincronizan si tienes una cuenta vinculada.",health);
 function recordDay(record){
  const day=dateChoice.value;
  if(!weekKeys(today()).includes(day)){summary.textContent="El día quedó fuera de la semana. Revisa la fecha.";return}
  const s=read(),before=s.wellnessDays,next={...before};
  if(record)next[day]=record;else delete next[day];
  s.wellnessDays=next;
  if(!save()){s.wellnessDays=before;summary.textContent="No se pudo guardar. Vuelve a intentarlo.";return}
  healthDraw(day);summary.textContent=record?"Guardado en este dispositivo.":"Registro eliminado.";
 }
 const recordBtn=button(health,"Guardar hoy",()=>{
  const record={mood:mood.value};
  for(const [k,input] of fields){if(!input.reportValidity())return;if(input.value!=="")record[k]=+input.value}
  if(!record.mood&&Object.keys(record).length===1){summary.textContent="Añade al menos un dato.";return}
  recordDay(record);
 });
 const removeBtn=button(health,"Borrar hoy",()=>{
  if(confirm("¿Borrar el registro de bienestar del "+dateChoice.value+"?"))recordDay(null);
 });
 const actions=el("div");actions.className="wellness-actions";
 actions.append(recordBtn,removeBtn);measurements.after(actions,summary);
 const charts=panel(health,"Evolución corporal","weight-history");
 const measure=choice(charts,"Medida",{weight:"Peso",waist:"Cintura",sleep:"Sueño",steps:"Pasos",energy:"Energía"});
 const history=el("div",null,charts);
 measure.onchange=()=>charts.parentNode.ontoggle();
 charts.parentNode.ontoggle=()=>{
  if(!charts.parentNode.open)return;
  const metric=measure.value,unit={weight:" kg",waist:" cm",sleep:" h",steps:" pasos",energy:"/5"}[metric];

  const rows=Object.entries(read().wellnessDays||{}).filter(([,r])=>Number.isFinite(r[metric])).sort(([a],[b])=>a.localeCompare(b)).slice(-30);
  history.replaceChildren();
  if(!rows.length){el("small","Aún no hay registros de esta medida.",history);return}
  const kg=rows.map(([,r])=>r[metric]),low=Math.min(...kg),high=Math.max(...kg);
  if(rows.length>1){
   const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 280 80");
   const line=document.createElementNS(svg.namespaceURI,"polyline");
   line.setAttribute("points",kg.map((w,i)=>[6+268*i/(kg.length-1),70-60*(w-low)/Math.max(.1,high-low)].join(",")).join(" "));
   line.setAttribute("stroke","currentColor");line.setAttribute("fill","none");line.setAttribute("stroke-width","3");svg.append(line);
   history.append(svg);
  }
  el("small",rows[0][0]+" → "+rows.at(-1)[0]+" · "+kg.at(-1)+unit+" · Δ "+(kg.at(-1)-kg[0]).toFixed(1)+unit,history);
 };
 // Private photographs stay on this device, separate from the synchronized state.
 function transaction(action){
  return new Promise((resolve,reject)=>{
   const open=indexedDB.open("vitaquest-gallery-1",1);
   open.onupgradeneeded=()=>open.result.createObjectStore("photos");
   open.onerror=()=>reject(open.error);
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction("photos","readwrite");
    const result=action(tx.objectStore("photos"));
    tx.oncomplete=()=>{db.close();resolve(result.result)};
    tx.onabort=()=>{db.close();reject(tx.error)};
   };
  });
 }
 function gallery(container,key){
 let photoEpoch=0,urls=[];
 const revoke=()=>{photoEpoch++;urls.forEach(url=>URL.revokeObjectURL(url));urls=[]};
  const picker=field(container,"Foto local · JPEG, PNG o WebP","file",{accept:"image/jpeg,image/png,image/webp"});
  const galleryHost=el("div",null,container);galleryHost.className="atlas-photos";
  const compare=button(container,"Comparar primera y última",()=>{
   compare.setAttribute("aria-pressed",String(galleryHost.classList.toggle("ely-compare")));
  });
  compare.hidden=true;
  const empty=()=>{revoke();galleryHost.replaceChildren();compare.hidden=true;picker.value=""};
  const keys=()=>owner()+":photos:"+key();
  async function draw(){
   empty();const id=keys(),epoch=photoEpoch;
   if(!key())return;
   try{
    const photos=await transaction(store=>store.get(id))||[];
    if(id!==keys()||epoch!==photoEpoch)return;
    compare.hidden=key()!=="progress"||photos.length<2;
    galleryHost.classList.remove("ely-compare");compare.setAttribute("aria-pressed","false");
    for(const photo of photos.slice().sort((a,b)=>a.day.localeCompare(b.day))){
     const box=el("div",null,galleryHost),img=el("img",null,box);
     img.alt=photo.day;img.src=URL.createObjectURL(photo.blob);urls.push(img.src);
     button(box,"Quitar · "+photo.day,async()=>{
      if(id!==keys()||!confirm("¿Quitar esta foto del dispositivo?"))return;
      try{await transaction(store=>store.put(photos.filter(p=>p.day!==photo.day),id));await draw()}
      catch{showToast("No se pudo retirar la foto.")}
     });
    }
   }catch{picker.disabled=true;showToast("Las fotos locales no están disponibles.")}
  }
  picker.onchange=async()=>{
   const id=keys(),file=picker.files[0],day=today();
   if(!file||!key())return;
   try{
    const blob=await VitaPhotos.sanitize(file);
    const photos=await transaction(store=>store.get(id))||[];
    if(id!==keys())return;
    if(photos.some(p=>p.day===day)&&!confirm("¿Reemplazar la foto de hoy?"))return;
    if(photos.length>=12&&!photos.some(p=>p.day===day))return showToast("Quita una foto para añadir otra.");
    await transaction(store=>store.put([...photos.filter(p=>p.day!==day),{day,blob}],id));
    if(id===keys())await draw();
   }catch{showToast("No se pudo guardar la foto. Máximo 12 MB.")}
   finally{picker.value=""}
  };
  container.parentElement.addEventListener("toggle",()=>container.parentElement.open?draw():empty());
  window.addEventListener("vitaquest:profile-selected",empty);
  return draw;
 }
 const photos=panel(health,"Fotos de progreso","atlas-gallery");
 el("small","Hasta 12 fotos por perfil en este navegador. No se suben a la cuenta ni se incluyen en la copia. Pueden perderse al borrar los datos locales.",photos);
 gallery(photos,()=>"progress");
 const foodImage=gallery(kitchen,()=>recipe()?.id?"recipe-"+recipe().id:"");
 $("recipe-pick").addEventListener("change",()=>{if(kitchen.parentElement.open)foodImage()});
 const breathe=button(health,"Respirar un minuto",()=>{
  if(breath){clearInterval(breath);breath=null;breathe.textContent="Respirar un minuto";return}
  const end=Date.now()+60000;
  breath=setInterval(()=>{
   const left=Math.ceil((end-Date.now())/1000);
   if(left<=0)return breathe.click();
   breathe.textContent=(left%10>=7||left%10===0?"Inspira":"Suelta el aire")+" · "+left+" s · Detener";
  },300);
 });
 let breath;
 // Entrenamiento. Un borrador reutiliza la edición y la validación del importador.
 const tools=panel($("catalog-library"),"Plan y discos","astralis-training");
 const goal=choice(tools,"Objetivo",{strength:"Fuerza",size:"Hipertrofia",endurance:"Resistencia"});
 const level=choice(tools,"Experiencia",{new:"Estoy empezando",regular:"Entreno con regularidad"});
 const gear=choice(tools,"Equipo",{body:"Sin material",db:"Mancuernas",bar:"Barra y banco"});
 const cycle=choice(tools,"Semana del bloque",{1:"1 · Adaptación",2:"2 · Práctica",3:"3 · Consolidación",4:"4 · Ligera"});
 const period=el("output",null,tools);
 const schedule=button(tools,"Iniciar bloque de cuatro semanas",()=>{
  if(prefs().blockStart&&!confirm("¿Reiniciar el bloque con los ajustes actuales? Tus sesiones anteriores se conservan."))return;
  const s=read(),prev=s.atlasPrefs;
  s.atlasPrefs={...prefs(),blockStart:today(),blockGear:gear.value,blockGoal:goal.value,trainingLevel:level.value};
  if(save())loadBlock();else s.atlasPrefs=prev;
 });
 function loadBlock(){
  const p=prefs();
  const days=(Date.parse(today()+"T00:00Z")-Date.parse(p.blockStart+"T00:00Z"))/86400000;
  period.textContent="";
  schedule.textContent="Iniciar bloque de cuatro semanas";
  level.value=p.trainingLevel==="regular"?"regular":"new";
  goal.value=read().coachGoal||"strength";if(!goal.value)goal.selectedIndex=0;
  if(days>=0&&days<28){
   cycle.value=String(1+Math.floor(days/7));gear.value=p.blockGear;goal.value=p.blockGoal;
   if(!gear.value)gear.selectedIndex=0;if(!goal.value)goal.selectedIndex=0;
   period.textContent="Día "+(days+1)+" de 28 · Semana "+cycle.value;
   schedule.textContent="Reiniciar bloque";
  }else if(days>=28)period.textContent="Bloque completado. Puedes iniciar otro cuando quieras.";
  draft();
 }
 const plan=el("output",null,tools);
 function draft(){
  const light=cycle.value==="4",begin=level.value==="new",force=goal.value==="strength";
  const sets=light?1:begin?2:cycle.value==="3"?4:3;
  const reps=force?(begin?"6–8":"4–6"):goal.value==="size"?"8–12":"12–15";
  const rest=force?150:goal.value==="size"?90:60;
  const names={
   body:["Sentadilla","Flexiones en pared","Puente de glúteos","Bird dog"],
   db:["Sentadilla goblet","Press de suelo con mancuernas","Remo con mancuerna","Peso muerto rumano con mancuernas"],
   bar:["Sentadilla con barra","Press de banca","Remo con barra","Peso muerto rumano"]
  }[gear.value];
  plan.textContent=names.join(" · ")+" — "+sets+" × "+reps+" · "+rest+" s de descanso. "+(light?"Reduce el esfuerzo.":"Deja repeticiones en reserva.");
  return {name:goal.selectedOptions[0].text+" · Semana "+cycle.value,sets:true,rest,moves:names.map(name=>({name,sets,reps,seconds:30}))};
 }
 for(const node of [goal,level,gear,cycle])node.onchange=draft;
 tools.parentNode.ontoggle=()=>{
  if(!tools.parentNode.open)return;
  loadBlock();
 };
 button(tools,"Editar esta rutina",()=>{
  if(openDraft(draft())){
   $("rb-equipment").value={db:"weights",body:"none",bar:"gym"}[gear.value];
   $("rb-equipment").dispatchEvent(new Event("change"));
   $("rb-level").selectedIndex=level.selectedIndex;
   read().coachGoal=goal.value;store("trainingLevel",level.value);
   $("rb-name").scrollIntoView({block:"center"});
  }
 });
 const plates=panel(tools,"Discos por lado","astralis-plates");
 const targetLoad=field(plates,"Peso total en kg","number",{min:0,max:1000,step:0.5,value:80,required:true});
 const bar=field(plates,"Barra en kg","number",{min:0,max:100,step:0.5,value:20,required:true});
 const load=el("output",null,plates);
 const sizes=panel(plates,"Discos disponibles","plate-sizes");
 el("small","Marca los pesos que tienes. Se pueden repetir por pares.",sizes);
 let plateOwner;
 const grid=el("div",null,sizes);
 const discs=[25,20,15,10,5,2.5,1.25,.5,.25].map(kg=>{
  const input=field(grid,kg+" kg","checkbox",{checked:[20,10,5,2.5,1.25].includes(kg),value:String(kg)});
  input.defaultChecked=input.checked;
  input.onchange=()=>{keep("plate-sizes",discs.filter(d=>d.checked).map(d=>d.value));splitLoad()};
  return input;
 });
 const lower=button(plates,"",()=>{targetLoad.value=lower.dataset.weight;splitLoad()});
 const barPreview=el("div");barPreview.id="realm-bar";
 barPreview.setAttribute("aria-hidden","true");load.before(barPreview);
 function drawWeights(pairs){
  const sorted=[...pairs].sort(([a],[b])=>b-a);
  barPreview.hidden=false;
  for(const side of ["left","right"]){
   const sleeve=el("div",null,barPreview);
   sleeve.className=side;
   for(const [u,n] of sorted){
    const kg=u/4;
    const color=({25:"#ec6879",20:"#5596ed",15:"#f5bf58",10:"#45c597",5:"#e2dfea"})[kg]||"#ad84eb";
    // For large stacks, group identical weights. The exact count is shown below.
    for(let i=0;i<Math.min(n,4);i++){
     const disc=el("i",null,sleeve);
     disc.style.setProperty("--disc",color);
     disc.style.height=(22+Math.min(52,Math.sqrt(kg)*12))+"px";
    }
   }
  }
  el("strong",targetLoad.valueAsNumber+" kg"+(sorted.some(([,n])=>n>4)?" · Discos agrupados":""),barPreview);
 }
 function splitLoad(){
  barPreview.hidden=true;barPreview.replaceChildren();
  lower.hidden=true;
  if(!targetLoad.checkValidity()||!bar.checkValidity()||+targetLoad.value<+bar.value){load.textContent="Revisa los pesos. El total debe incluir la barra.";return}
  // One unit is half a kg across the two sides. Find the fewest pairs.
  const goal=(targetLoad.value-bar.value)*2;
  const best=Array(goal+1).fill(Infinity),pick=[];
  best[0]=0;
  for(const disc of discs){
   if(!disc.checked)continue;
   const units=Number(disc.value)*4;
   for(let i=units;i<=goal;i++)if(best[i-units]+1<best[i]){
    best[i]=best[i-units]+1;pick[i]=units;
   }
  }
  if(!Number.isFinite(best[goal])){
   let i=goal-1;while(i>0&&!pick[i])i--;
   lower.dataset.weight=String(+bar.value+i/2);
   lower.textContent="Usar "+lower.dataset.weight+" kg";
   lower.hidden=false;
   load.textContent="No se alcanza el peso exacto con estos discos.";
   return;
  }
  const pairs=new Map();
  for(let i=goal;i>0;i-=pick[i])pairs.set(pick[i],(pairs.get(pick[i])||0)+1);
  drawWeights(pairs);
  load.textContent=goal?"Cada lado · "+[...pairs].sort(([a],[b])=>b-a).map(([u,n])=>n+" × "+u/4+" kg").join(" + "):"Solo la barra";
 }
 targetLoad.oninput=bar.oninput=splitLoad;splitLoad();

 const batch=panel(kitchen,"Porciones y coste","astralis-batch");
 const unit=choice(batch,"Calcular por",{batch:"Recetas completas",portion:"Porciones"});
 const times=field(batch,"Veces la receta","number",{min:1,max:30,value:2,required:true});
 const price=field(batch,"Coste por receta (opcional)","number",{min:0,max:100000,step:.01});
 const ingredients=el("output",null,batch);
 let loadedRecipe;
 const loadCost=()=>{
  loadedRecipe=recipe()?.id;
  price.value=loadedRecipe?local("recipe-cost-"+loadedRecipe,""):"";
  scaleRecipe();
 };
 price.onchange=()=>{
  if(recipe()?.id===loadedRecipe&&loadedRecipe&&price.checkValidity())keep("recipe-cost-"+loadedRecipe,price.value);
 };
 el("small","Los costes de receta se guardan en este dispositivo.",batch);
 function scaleRecipe(){
  const r=recipe();
  if(!r||!times.checkValidity()||!price.checkValidity()){
   ingredients.textContent=r?"Revisa la cantidad y el coste.":"Selecciona una receta.";return "";
  }
  const count=unit.value==="portion"?+times.value:r.serves*times.value;
  const factor=count/r.serves;
  const list=r.items.map(i=>i.name+" · "+Number((i.grams*factor).toFixed(2))+" g").join("\n");
  const nutrition=VitaInsights.serving(r);
  const heading=count+(count===1?" porción":" porciones");
  const cost=price.value?"\nTotal · "+(factor*price.value).toFixed(2)+" · "+(price.value/r.serves).toFixed(2)+" por porción":"";
  ingredients.textContent=heading+"\n"+list+cost+"\nPor porción · "+Math.round(nutrition.kcal)+" kcal · "+Number(nutrition.prot.toFixed(1))+" g de proteína";
  return r.name+" · "+heading+"\n"+list;
 }
 unit.onchange=()=>{
  const portion=unit.value==="portion";
  times.parentElement.firstChild.textContent=portion?"Porciones":"Veces la receta";
  times.max=portion?300:30;
  scaleRecipe();
 };
 times.oninput=price.oninput=scaleRecipe;
 batch.parentNode.ontoggle=loadCost;
 $("recipe-pick").addEventListener("change",loadCost);
 async function shareText(text){
  if(!text)return;
  try{
   if(navigator.share)await navigator.share({text});
   else{await navigator.clipboard.writeText(text);showToast("Copiado")}
  }catch(err){if(err.name!=="AbortError")showToast("No se pudo compartir.")}
 }
 button(batch,"Compartir ingredientes",()=>shareText(scaleRecipe()));

 const journey=panel(health,"Mi semana con Lumi","astralis-week");
 const review=el("div",null,journey);review.className="star-review";
 const restDay=button(journey,"",()=>{
  store("restDate",prefs().restDate===today()?"":today());reviewWeek();
 });
 function reviewWeek(){
  const s=read(),week=VitaStore.getWeeklySummary(s),rest=prefs().restDate===today();
  review.replaceChildren();
  el("small","DESDE EL LUNES",review);
  el("strong",week.activeDays+" días activos · "+week.workouts+" sesiones",review);
  el("span",week.habitDays+" días con hábitos · "+week.waterDays+" con ≥80 % del agua",review);
  const energy=s.wellnessDays?.[today()]?.energy;
  const lastWeek=new Set(weekKeys(today()));
  const byHour=new Map();
  for(const entry of s.dailyHistory||[]){
   if(!lastWeek.has(entry.date)||!Array.isArray(entry.waterEntries))continue;
   for(const hour of new Set(entry.waterEntries.filter(w=>Number.isFinite(w?.at)).map(w=>new Date(w.at).getHours()))){
    if(Number.isInteger(hour))byHour.set(hour,1+(byHour.get(hour)||0));
   }
  }
  const best=[...byHour].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];
  if(best?.[1]>=3)el("small","En los últimos 7 días registraste agua entre las "+best[0]+":00 y las "+best[0]+":59 en "+best[1]+" días.",review);
  el("p",rest?"Hoy toca descansar. Elige una pausa de respiración si te apetece.":energy&&energy<=2?"Hoy registraste poca energía. Puedes descansar o hacer una pausa breve.":s.habits.some(h=>!h.done)?"Prueba con un hábito pequeño que te quede pendiente.":"Buen momento para revisar tus logros.",review);
  restDay.textContent=rest?"Volver al plan de hoy":"Hoy prefiero descansar";
  const bag=s.keepsakes||{};
  for(const day of weekKeys(today()))if(bag[day])el("small",day.slice(5)+" · "+bag[day],review);
 }
 journey.parentNode.ontoggle=reviewWeek;
 const focus=panel(health,"Concentración y descanso","astralis-focus");
 const duration=choice(focus,"Sesión",{25:"Concentración · 25 min",5:"Descanso · 5 min",10:"Pausa nocturna · 10 min",1:"Pausa breve · 1 min"});
 const focusClock=el("output",null,focus);focusClock.setAttribute("aria-live","off");
 let focusInterval;
 function tickFocus(){
  const end=local("focusUntil",0),seconds=Math.ceil((end-Date.now())/1000);
  const active=Number.isFinite(seconds)&&seconds>0&&seconds<=1500;
  focusClock.textContent=active?VitaWorkout.formatMMSS(seconds):end?"Sesión terminada":"Todo listo";
  toggleFocus.textContent=active?"Detener":"Empezar";duration.disabled=active;
  clearTimeout(focusInterval);
  if(active&&focus.parentNode.open&&!document.hidden&&!$("identity-profile").hidden)focusInterval=setTimeout(tickFocus,1000);
 }
 const toggleFocus=button(focus,"Empezar",()=>{
  keep("focusUntil",duration.disabled?0:Date.now()+Number(duration.value)*60000);tickFocus();
 });
 new MutationObserver(tickFocus).observe($("identity-profile"),{attributes:true,attributeFilter:["hidden"]});
 focus.parentNode.ontoggle=tickFocus;document.addEventListener("visibilitychange",tickFocus);

 const report=panel($("versions").parentElement,"Comentarios de la beta","astralis-report");
 const letters=panel($("post-office"),"Cartas y amistades","lumi-letters");
 const address=choice(letters,"Para",{});
 const alias=field(letters,"Apodo en este dispositivo","text",{maxLength:30});
 const book=()=>{const rows=local("friends",[]);return Array.isArray(rows)?rows.filter(x=>typeof x==="string").slice(0,30):[]};
 function listFriends(){
  address.replaceChildren(new Option("Sin destinatario",""),...book().map(n=>new Option(n,n)));
  alias.value="";
 }
 button(letters,"Añadir apodo",()=>{
  const name=alias.value.trim(),rows=book();
  if(!name||rows.includes(name)||rows.length>=30)return showToast("Usa un apodo distinto. Máximo 30.");
  if(keep("friends",[...rows,name])){listFriends();address.value=name}
 });
 button(letters,"Quitar de mi lista",()=>{
  if(address.value&&keep("friends",book().filter(n=>n!==address.value)))listFriends();
 });
 const message=el("textarea",null,letters);message.maxLength=320;
 message.placeholder="Hoy me acordé de ti…";message.setAttribute("aria-label","Carta personal");
 el("small","La lista es local. Elige a quién enviar la carta en el menú de compartir. El apodo se incluye en el texto.",letters);
 button(letters,"Compartir carta",()=>{
  if(message.value.trim())shareText("✦ VitaQuest"+(address.value?" · Para "+address.value:"")+"\n"+message.value.trim());
 });
 listFriends();
 const limitPanel=panel(shopping,"Recetas por presupuesto","budget-pick");
 const maxCost=field(limitPanel,"Máximo por porción","number",{required:true,min:0,max:100000,step:.01});
 const offers=el("div",null,limitPanel);
 function suggest(){
  offers.replaceChildren();
  if(!maxCost.checkValidity())return;
  const items=(read().calories.recipes||[]).map(r=>{
   const amount=local("recipe-cost-"+r.id,"");
   return {r,cost:amount===""?Infinity:Number(amount)/r.serves};
  }).filter(({r,cost})=>cost>=0&&cost<=maxCost.valueAsNumber&&[r,...r.items].every(x=>allowed(x.name)))
    .sort((a,b)=>a.cost-b.cost);
  if(!items.length)el("small","Sin coincidencias. Añade el coste en Recetas → Cocina paso a paso → Porciones y coste.",offers);
  for(const {r,cost} of items.slice(0,6)){
   button(offers,r.name+" · "+cost.toFixed(2),()=>{
    document.querySelector('[data-food-view="recipes"]').click();
    $("recipe-pick").value=r.id;$("recipe-pick").dispatchEvent(new Event("change"));
    kitchen.parentNode.open=true;batch.parentNode.open=true;batch.parentNode.scrollIntoView({block:"center"});
   });
  }
 }
 maxCost.oninput=suggest;limitPanel.parentNode.ontoggle=suggest;
 const memory=panel(health,"Mi historia","astralis-history");
 if($("lumi-pair"))button(memory,"Postales en pareja ›",()=>{
  $("close-profile").click();
  document.querySelector('#atlas [aria-label="Lumi Together"]')?.click();
  const cards=$("lumi-pair").querySelector(".tg-album");
  if(cards){cards.open=true;cards.scrollIntoView({block:"center"})}
 });
 const recordsView=el("div",null,memory);
 let windowEnd=0;
 function showHistoryPage(){
  const s=read(),byDay=new Map((s.dailyHistory||[]).map(row=>[row.date,row]));
  const album=new Map(),loads=new Map();
  function remember(at,text){
   const date=new Date(at);
   if(!Number.isFinite(+date))return;
   const day=date.toLocaleDateString("sv-SE");
   if(!album.has(day))album.set(day,new Set());
   album.get(day).add(text);
  }
  for(const entry of s.companion.progressHistory||[])remember(entry.at,entry.name+" · "+entry.title);
  const sessions=VitaInsights.completed(s.routineSessions||[]).sort((a,b)=>Date.parse(a.completedAt)-Date.parse(b.completedAt));
  if(sessions.length)remember(sessions[0].completedAt,"Primera sesión registrada · "+(sessions[0].routineName||"Entrenamiento"));
  for(const session of sessions){
   for(const log of session.exerciseLogs||[]){
    if(!log.exerciseName||VitaInsights.timed(log.targetReps))continue;
    const key=clean(log.exerciseName),best=(log.sets||[]).filter(VitaInsights.loaded).reduce((n,x)=>Math.max(n,x.loadKg),0);
    if(best>(loads.get(key)||0)){
     if(loads.has(key))remember(session.completedAt,"Récord · "+log.exerciseName+" · "+best+" kg");
     loads.set(key,best);
    }
   }
  }
  const dates=[...new Set([...album.keys(),...byDay.keys(),...Object.keys(s.keepsakes||{}),...Object.keys(s.wellnessDays||{}),today()])].sort().reverse();
  recordsView.replaceChildren();
  for(const date of dates.slice(windowEnd,windowEnd+7)){
   const item=el("div",null,recordsView);item.className="star-review";
   el("strong",new Date(date+"T12:00").toLocaleDateString("es",{dateStyle:"medium"}),item);
   const day=date===today()?{habitsDone:s.habits.filter(h=>h.done).length,workouts:s.workoutsCompletedToday}:byDay.get(date);
   if(day)el("span",(day.habitsDone||0)+" hábitos · "+(day.workouts||0)+" sesiones",item);
   if(s.wellnessDays?.[date])el("small","Diario de bienestar registrado",item);
   if(album.has(date)){
    const events=el("details",null,item);
    el("summary","Recuerdos · "+album.get(date).size,events);
    for(const event of album.get(date))el("p",event,events);
   }
   if(s.keepsakes?.[date])el("span","✦ "+s.keepsakes[date],item);
  }
  if(windowEnd>0)button(recordsView,"Más recientes",()=>{windowEnd-=7;showHistoryPage()});
  if(windowEnd+7<dates.length)button(recordsView,"Anteriores",()=>{windowEnd+=7;showHistoryPage()});
 }
 memory.parentNode.ontoggle=()=>{windowEnd=0;if(memory.parentNode.open)showHistoryPage()};
 const dream=el("dialog",null,document.body);dream.id="dreamland";
 dream.setAttribute("aria-label","Pausa nocturna");
 el("h2","Buenas noches",dream);
 el("p","Respira a tu ritmo. Deja que el día termine aquí.",dream);
 const orb=el("div","☾",dream);orb.setAttribute("aria-hidden","true");
 button(dream,"Terminar la pausa",()=>dream.close());
 button(focus,"Pausa nocturna a pantalla completa",()=>dream.showModal());
 window.addEventListener("vitaquest:profile-selected",()=>{
  dream.close();listFriends();message.value="";offers.replaceChildren();maxCost.value="";
  recordsView.replaceChildren();memory.parentNode.open=false;letters.parentNode.open=false;
 });
 if(typeof window.vqCircleRequest==="function"){
  const family=panel($("post-office"),"Mi círculo privado","astralis-circle",true);
  const missions=["Una pausa juntos","Compartir una receta","Un paseo a tu ritmo"];
  const messages=["Estoy contigo","¡Bien hecho!","Un abrazo","¿Descansamos?"];
  let epoch=0;
  function clearFamily(){
   epoch++;family.replaceChildren();
  }
  async function circle(cmd={op:"read"}){
   clearFamily();
   const token=epoch,scope=owner();
   el("span","Consultando el círculo…",family);
   const active=()=>token===epoch&&scope===owner()&&family.parentNode.open;
   try{
    const data=await window.vqCircleRequest(cmd);
    if(!active())return;
    family.replaceChildren();
    if(!data.members){
     el("p","Hasta 8 personas. Se comparten un alias aleatorio, tu saludo y tu marca del día. El grupo no ve tus datos de salud.",family);
     const code=field(family,"Código de invitación","text",{maxLength:36,autocomplete:"off"});
     button(family,"Unirme",()=>{
      if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code.value.trim()))return showToast("Revisa el código de invitación.");
      circle({op:"join",ticket:code.value.trim()});
     });
     button(family,"Crear círculo",()=>circle({op:"create"}));return;
    }
    const send=(op,props={})=>circle({op,rev:data.rev,...props});
    const self=data.members.find(m=>m.me);
    const gifts=["✿ Flor de luna","✦ Estrella dorada","❧ Hoja de jade"];
    if(Object.hasOwn(self,"score")){
     const board=panel(family,"Retos de los últimos 7 días","circle-board");
     el("small","Solo quienes participan muestran su total. Salir elimina tu puntuación.",board);
     const scores=data.members.filter(m=>Number.isInteger(m.score)).sort((a,b)=>b.score-a.score);
     for(const m of scores)el("span",(m.me?"Tú":"Lumi "+m.badge.slice(0,6))+" · "+m.score+" / 7",board);
     button(board,self.score==null?"Participar":"Salir de la clasificación",()=>send("rank",{enabled:self.score==null}));
     const gift=choice(board,"Regalo para el círculo",gifts);
     button(board,"Dejar regalo",()=>send("gift",{gift:+gift.value}));
     if(self.gift!=null)button(board,"Retirar regalo",()=>send("gift",{gift:null}));
    }
    el("strong",missions[data.mission],family);
    el("small",data.members.filter(m=>m.done).length+" de "+data.members.length+" · Reinicio a medianoche UTC",family);
    button(family,self.done?"Desmarcar mi reto":"Marcar mi reto",()=>send("mark",{done:!self.done}));
    for(const m of data.members){
     const label=(m.me?"Tú":"Lumi")+" · "+m.badge.slice(0,6);
     el("span",(m.done?"✓ ":"○ ")+label+(gifts[m.gift]?" · "+gifts[m.gift]:"")+(m.greeting!=null?" · "+messages[m.greeting]:""),family);
     if(data.leader&&!m.me)button(family,"Bloquear "+m.badge.slice(0,6),()=>{
      if(confirm("¿Expulsar a "+label+" e impedir su regreso a este círculo?"))send("block",{badge:m.badge});
     });
    }
    const greeting=choice(family,"Saludo",messages);
    button(family,"Enviar al grupo",()=>send("greet",{greeting:+greeting.value}));
    if(self.greeting!=null)button(family,"Quitar saludo",()=>send("greet",{greeting:null}));
    if(data.ticket){
     field(family,"Un uso · 24 horas","text",{readOnly:true,value:data.ticket});
     button(family,"Compartir código",()=>shareText(data.ticket));
    }
    if(data.leader){
     const manage=panel(family,"Administrar grupo","circle-manage");
     if(data.members.length<8)button(manage,"Generar código y anular el anterior",()=>send("invite"));
     const mission=choice(manage,"Reto",missions);mission.value=data.mission;
     button(manage,"Cambiar reto",()=>{
      if(+mission.value!==data.mission&&confirm("Se reiniciarán las marcas del grupo. ¿Cambiar?"))send("mission",{mission:+mission.value});
     });
    }
    button(family,"Actualizar",()=>circle());
    button(family,data.leader?"Disolver grupo":"Salir del círculo",()=>{
     if(confirm(data.leader?"¿Eliminar el círculo y sus datos para todos?":"¿Salir y borrar tu marca y saludo?"))send("leave");
    });
   }catch(e){
    if(!active())return;
    family.replaceChildren();
    el("p",e.message==="session"?"Entra con tu cuenta y comprueba la conexión.":e.message==="missing"?"Círculos aún no está activo en este servidor.":"No se pudo confirmar el cambio. Actualiza y revisa el grupo o la invitación.",family);
    button(family,"Actualizar",()=>circle());
   }
  }
  family.parentNode.ontoggle=()=>family.parentNode.open?circle():clearFamily();
  const closeFamily=()=>{family.parentNode.open=false;clearFamily()};
  $("post-office").addEventListener("toggle",()=>{if(!$("post-office").open)closeFamily()});
  window.addEventListener("vitaquest:profile-selected",closeFamily);
  window.addEventListener("offline",closeFamily);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)closeFamily()});
 }
 const area=choice(report,"Sección",{home:"Inicio",lumi:"Lumi",gym:"Entrenar",food:"Comidas",profile:"Cuenta",other:"Otra"});
 const feedback=choice(report,"Experiencia",{good:"Fácil de usar",lost:"Me costó encontrarlo",slow:"Se siente lento",broken:"Algo falló"});
 const preview=el("output",null,report);
 function reportText(){
  return preview.textContent=["VitaQuest · web 136",area.selectedOptions[0].text,feedback.selectedOptions[0].text,navigator.onLine?"En línea":"Sin conexión"].join(" · ");
 }
 area.onchange=feedback.onchange=reportText;report.parentNode.ontoggle=reportText;
 button(report,"Compartir comentario",()=>shareText(reportText()));
 window.addEventListener("vitaquest:profile-selected",()=>{
  loadedRecipe=null;basket.textContent="";bills.replaceChildren();balance.textContent="";cost.value="";budget.value="";times.value="2";price.value="";ingredients.textContent="";instructions.value="";step.textContent="";
  gear.selectedIndex=cycle.selectedIndex=duration.selectedIndex=0;
  tools.parentNode.open=false;period.textContent=plan.textContent="";reviewWeek();tickFocus();
 });

 window.addEventListener("vitaquest:profile-selected",()=>{healthDraw();summary.textContent="";amount.value="1";excluded.value=prefs().avoid||"";drawFood();resetRun();renderRuns();if(timer)cook.click();if(breath)breathe.click();refresh()});
 refresh();
 return {hasReward,toggleFood,charm,home,bond,refresh,technique,allowed,discoveries,collect};
};
