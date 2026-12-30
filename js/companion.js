(function (global) {
  "use strict";

  const STAGES = [
    {
      level: 1,
      name: "Semilla Luminosa",
      minXp: 0,
      desc: "Aún está despertando. ¡Necesita energía de tus primeros hábitos!"
    },
    {
      level: 2,
      name: "Brote Curioso",
      minXp: 100,
      desc: "¡Ha salido del cascarón! Crece rápido con agua y constancia."
    },
    {
      level: 3,
      name: "Guardián Juvenil",
      minXp: 300,
      desc: "Ágil y enérgico. Sus rasgos brillan cuando completas rutinas."
    },
    {
      level: 4,
      name: "Héroe Vital",
      minXp: 700,
      desc: "Rodeado de orbes de energía, domina la disciplina diaria."
    },
    {
      level: 5,
      name: "Titán Legendario",
      minXp: 1500,
      desc: "Tus hábitos mantienen encendida la corona."
    },
    { level:6, name:"Guía Estelar", minXp:2400, desc:"Una estrella acompaña tus pausas y tus avances." },
    { level:7, name:"Guardián Celeste", minXp:3600, desc:"Un nuevo halo ilumina el camino." }
  ];

  const PALETTES = {
    emerald: { main: "#10b981", dark: "#047857", light: "#6ee7b7", accent: "#fbbf24" },
    cyan: { main: "#06b6d4", dark: "#0e7490", light: "#67e8f9", accent: "#a78bfa" },
    violet: { main: "#8b5cf6", dark: "#5b21b6", light: "#c4b5fd", accent: "#34d399" },
    amber: { main: "#f59e0b", dark: "#b45309", light: "#fde68a", accent: "#38bdf8" },
    rose: { main: "#f43f5e", dark: "#be123c", light: "#fda4af", accent: "#fcd34d" }
  };

  const CREATURES = {
    sakura: { name:"Dragón sakura", emoji:"🌸", element:"Tierra", cost:0, palette:"rose" },
    wolf: { name:"Lobo de hielo", emoji:"❄", element:"Agua", cost:0, palette:"cyan" },
    panda: { name:"Panda rojo", emoji:"🐾", element:"Fuego", cost:0, palette:"amber" },
    kitten: { name:"Gato celeste", emoji:"🐱", element:"Agua", cost:0, palette:"cyan" },
    bunny: { name:"Conejo lunar", emoji:"🌙", element:"Aire", cost:0, palette:"violet" },
    sprout: { name: "Brote", emoji: "🌱", element: "Planta", cost: 0, palette: "emerald" },
    fox: { name: "Zorro", emoji: "🦊", element: "Fuego", cost: 0, palette: "amber" },
    dragon: { name: "Dragón", emoji: "🐉", element: "Rayo", cost: 0, palette: "violet" },
    axolotl: { name: "Nébula", emoji: "🫧", element: "Agua", cost: 120, palette: "cyan" }
  };

  function getCreatureInfo(id) {
    return CREATURES[id] || CREATURES.sprout;
  }

  function ascension(pet){
    const level=getStageInfo(pet.xp).current.level;
    const rank=["E","D","C","B","A","S","S"][level-1];
    const days=Object.keys(pet.missionDays||{}).length;
    const awards=[
      {id:"orbit",title:"Órbita",days:1},
      {id:"wings",title:"Alas de luz",days:3},
      {id:"nova",title:"Nova",days:7}
    ].map(a=>({...a,earned:days>=a.days}));
    return {rank,days,awards};
  }

  const ACCESSORIES = [
    { id: "none", label: "Ninguno", icon: "🚫", cost: 0, minLevel: 1 },
    { id: "glasses", label: "Lentes", icon: "😎", cost: 0, minLevel: 1 },
    { id: "cap", label: "Gorra", icon: "🧢", cost: 0, minLevel: 1 },
    { id: "scarf", label: "Pañuelo jade", icon: "🧣", cost: 0, minLevel: 1 },
    { id: "bow", label: "Lazo", icon: "🎀", cost: 0, minLevel: 1 },
    { id: "cape", label: "Capa", icon: "🦸", cost: 25, minLevel: 2 },
    { id: "crown", label: "Corona", icon: "👑", cost: 45, minLevel: 3 },
    { id: "aura", label: "Aura", icon: "✨", cost: 70, minLevel: 4 }
  ];

  function getStageInfo(xp) {
    let current = STAGES[0];
    let next = STAGES[1];
    for (let i = 0; i < STAGES.length; i++) {
      if (xp >= STAGES[i].minXp) {
        current = STAGES[i];
        next = STAGES[i + 1] || null;
      }
    }
    const prevMin = current.minXp;
    const nextMin = next ? next.minXp : current.minXp;
    const progressPct = next
      ? Math.min(100, Math.max(0, Math.round(((xp - prevMin) / (nextMin - prevMin)) * 100)))
      : 100;
    const missingXp = next ? Math.max(0, nextMin - xp) : 0;

    return { current, next, progressPct, missingXp };
  }

  function getMood(state) {
    if (state.workoutsCompletedToday > 0) return "🔥 Motivado";
    if ((state.companion.affection || 0) >= 3) return "🥰 Consentido";
    if ((state.water.currentMl || 0) === 0) return "💧 Sediento";
    return "😊 Feliz";
  }

  function renderAccessoryBack(accessory, p) {
    if (accessory === "cape") {
      return `<path d="M62 110 L36 164 Q100 174 164 164 L138 110 Z" fill="${p.dark}" opacity="0.88" />`;
    }
    if (accessory === "aura") {
      return `
        <circle cx="100" cy="106" r="82" fill="none" stroke="${p.accent}" stroke-width="2.5" stroke-dasharray="8 7" opacity="0.8" />
        <circle cx="32" cy="54" r="4.5" fill="${p.accent}" />
        <circle cx="168" cy="54" r="4.5" fill="${p.accent}" />
        <circle cx="100" cy="16" r="5" fill="${p.light}" />
      `;
    }
    return "";
  }

  function renderAccessoryFront(accessory, p, lvl) {
    const eyeY = lvl === 1 ? 112 : lvl >= 4 ? 98 : 103;
    const topY = lvl === 1 ? 52 : 56;

    if (accessory === "glasses") {
      return `
        <g>
          <rect x="68" y="${eyeY - 9}" width="26" height="16" rx="5" fill="#0f172a" stroke="#fff" stroke-width="2" />
          <rect x="106" y="${eyeY - 9}" width="26" height="16" rx="5" fill="#0f172a" stroke="#fff" stroke-width="2" />
          <line x1="94" y1="${eyeY - 2}" x2="106" y2="${eyeY - 2}" stroke="#fff" stroke-width="2.5" />
          <line x1="73" y1="${eyeY - 5}" x2="82" y2="${eyeY - 5}" stroke="${p.light}" stroke-width="2" stroke-linecap="round" />
          <line x1="111" y1="${eyeY - 5}" x2="120" y2="${eyeY - 5}" stroke="${p.light}" stroke-width="2" stroke-linecap="round" />
        </g>
      `;
    }
    if (accessory === "cap") {
      return `
        <g transform="translate(0, ${topY - 56})">
          <path d="M68 62 C68 38 132 38 132 62 Z" fill="${p.accent}" />
          <path d="M65 61 L148 64 Q145 71 124 68 L65 65 Z" fill="${p.dark}" />
        </g>
      `;
    }
    if (accessory === "bow") {
      return `
        <g transform="translate(124, ${topY + 6}) rotate(18)">
          <polygon points="0,0 -16,-10 -16,10" fill="#ec4899" />
          <polygon points="0,0 16,-10 16,10" fill="#ec4899" />
          <circle cx="0" cy="0" r="4.5" fill="#fdf2f8" />
        </g>
      `;
    }
    if (accessory === "crown") {
      return `
        <polygon points="78,${topY + 2} 83,${topY - 22} 94,${topY - 8} 100,${topY - 28} 106,${topY - 8} 117,${topY - 22} 122,${topY + 2}" fill="#fbbf24" stroke="#b45309" stroke-width="1.5" />
      `;
    }
    return "";
  }

  function renderSpeciesFeatures(species, p, lvl) {
    if (species === "fox") {
      return `
        <!-- Fluffy Tail -->
        <path d="M140 140 C178 136 184 96 164 88 C154 98 150 118 138 126 Z" fill="${p.main}" />
        <path d="M164 88 C176 92 178 106 168 114 C162 106 160 96 164 88 Z" fill="#fff" opacity="0.9" />
        <!-- Fox Ears -->
        <polygon points="64,74 44,32 86,58" fill="${p.dark}" />
        <polygon points="65,68 52,42 79,59" fill="${p.light}" />
        <polygon points="136,74 156,32 114,58" fill="${p.dark}" />
        <polygon points="135,68 148,42 121,59" fill="${p.light}" />
      `;
    }
    if (species === "axolotl") {
      return `
        <path d="M138 137 Q175 142 178 116 Q188 110 178 104 Q169 125 137 126 Z" fill="${p.dark}" />
        <path d="M56 95 Q35 81 38 65 Q52 69 61 88" fill="${p.accent}" stroke="${p.dark}" stroke-width="2" />
        <path d="M144 95 Q165 81 162 65 Q148 69 139 88" fill="${p.accent}" stroke="${p.dark}" stroke-width="2" />
        <circle cx="42" cy="63" r="5" fill="${p.light}" /><circle cx="34" cy="72" r="4" fill="${p.main}" />
        <circle cx="158" cy="63" r="5" fill="${p.light}" /><circle cx="166" cy="72" r="4" fill="${p.main}" />
      `;
    }
    if (species === "dragon") {
      return `
        <!-- Dragon Tail -->
        <path d="M138 144 Q174 148 176 122 L184 114 L172 116 Q164 134 136 134 Z" fill="${p.dark}" />
        <!-- Dragon Wings -->
        <path d="M58 102 C20 68 14 106 30 132 C42 128 50 116 60 116 Z" fill="${p.accent}" opacity="0.88" />
        <path d="M142 102 C180 68 186 106 170 132 C158 128 150 116 140 116 Z" fill="${p.accent}" opacity="0.88" />
        <!-- Dragon Horns -->
        <path d="M74 66 Q60 36 48 34 Q60 52 66 72 Z" fill="${p.accent}" />
        <path d="M126 66 Q140 36 152 34 Q140 52 134 72 Z" fill="${p.accent}" />
      `;
    }
    // Default sprout features for lvl >= 2
    if (lvl >= 2) {
      return `
        <path d="M100 56 C100 34 118 22 132 30 C125 46 112 52 100 56 Z" fill="${p.light}" />
        <path d="M100 56 C94 34 76 26 66 36 C74 49 88 54 100 56 Z" fill="${p.main}" />
      `;
    }
    return "";
  }

  function renderSvg(xp, paletteKey, uidPrefix, options) {
    const opts = options || {};
    const species = opts.species || "sprout";
    const accessory = opts.accessory || "none";
    const { current } = getStageInfo(xp);
    const aspects = {
      Fuego: {main:"#e77339",dark:"#8a3543",light:"#ffcc78",accent:"#ffe9a0", crest:"M58 94Q37 69 46 44Q54 61 63 63Q57 39 73 20Q70 47 89 60L108 57Q118 43 119 26Q139 43 133 62Q145 58 153 44Q158 74 139 94Z"},
      Agua: {main:"#39adbb",dark:"#28628b",light:"#a9efe6",accent:"#c9f8ff", crest:"M66 90Q41 62 24 67Q42 81 39 91L24 95Q41 111 64 110L135 111Q157 111 177 94L162 89Q164 81 178 69Q154 66 134 90Z"},
      Tierra: {main:"#849852",dark:"#565e3a",light:"#d5df91",accent:"#f6d484", crest:"M70 90Q49 74 49 54L39 39L53 46L51 27L61 47L73 38L63 57Q65 67 79 70L120 69Q136 57 134 42L147 26L143 47L160 39L146 57Q145 75 131 90Z"},
      Aire: {main:"#9c92dc",dark:"#5b629e",light:"#ede3ff",accent:"#d7f7ff", crest:"M72 111Q43 115 19 77Q30 82 42 84Q24 68 21 49Q41 63 54 65Q42 50 44 34Q72 55 83 87L119 88Q130 58 157 34Q158 53 147 65Q165 58 182 47Q178 72 157 85L182 76Q160 113 132 112Z"}
    };
    const aspect = aspects[opts.element];
    const p = aspect || PALETTES[paletteKey] || PALETTES.emerald;
    const gid = (uidPrefix || "pet") + "-fur";
    const lvl = current.level;
    const models = {
      fox: {
        tail:"M112 151C165 150 133 98 186 76Q179 88 186 104L190 98C198 154 167 184 117 163Z",
        body:"M58 154 Q58 118 93 108 Q140 106 143 151 Q132 177 78 168Z",
        head:"M48 87C47 69 39 26 51 30Q71 36 84 56Q97 52 112 55Q141 24 149 31C155 35 150 70 147 88L155 98L148 99L153 108C126 143 68 144 43 109L49 103L39 102Z",
        detail:'<path fill="#733a51" d="M56 75Q47 34 56 43Q70 52 75 65ZM121 65Q150 25 141 55L138 76Z"/><path fill="#ffb8a3" d="M58 72l-4-21 15 16zm70-6 13-17-5 23z"/><path fill="#fff3de" d="M43 104Q67 96 98 114Q130 95 152 106C136 141 63 144 43 104Z"/><path d="M69 84q6-5 12-3m34 0q6-2 12 3" stroke="#fff3de" stroke-width="4" stroke-linecap="round" fill="none"/><g fill="#ff9581" opacity=".64"><ellipse cx="64" cy="108" rx="7" ry="3"/><ellipse cx="132" cy="108" rx="7" ry="3"/></g>'
      },
      dragon: {
        tail:"M114 150 Q146 167 168 145 Q178 130 171 109 Q192 136 177 155 Q151 184 112 165Z",
        body:"M67 152 Q64 121 88 106 Q112 100 135 125 Q149 149 135 162 Q111 177 77 167Z",
        head:"M59 93 Q58 69 77 60 L79 40 L92 60 L110 55 L127 31 L128 64 Q148 72 139 98 L125 119 Q112 130 83 127 L57 117 Q44 106 59 93Z",
        detail:'<path d="M72 79q14-18 27-10m13 0 14-2" fill="none" stroke="#e8ddb2" stroke-width="4"/><path d="M72 117q24 9 46-3-17 20-42 10z" fill="#d4decb"/>'
      },
      axolotl: {
        tail:"M115 145 Q160 146 169 110 Q168 89 178 84 Q195 132 162 156 Q139 173 117 161Z",
        body:"M53 148 Q68 124 94 119 Q130 116 149 137 Q155 151 136 160 Q103 176 65 163Z",
        head:"M50 96 Q49 71 78 66 Q113 57 137 77 Q155 92 144 110 Q132 130 94 131 Q55 130 49 114Z",
        detail:'<path d="M68 110q28 13 60-2-23 23-57 10z" fill="#edc9bc"/>'
      },
      sprout: {
        tail:"M121 147 Q149 137 154 111 Q169 131 154 149 Q144 161 122 162Z",
        body:"M61 153 Q58 128 78 112 Q98 100 125 115 Q148 136 137 157 Q125 174 91 169Z",
        head:"M59 94 Q55 70 70 58 L85 67 Q102 58 116 65 L135 51 Q145 69 137 89 Q145 109 126 122 Q107 139 87 128 Q62 125 54 108Z",
        detail:'<path d="M88 68Q64 52 65 33q23 6 30 29Q94 34 123 25q-2 26-29 43z" fill="#9cce92"/><path d="M77 113q19-14 40 0-9 21-21 17-13-3-19-17z" fill="#e2dbba"/>'
      }
    };
    const speciesId=Object.hasOwn(CREATURES,species)?species:"sprout";
    const model = models[speciesId]||models.sprout;
    const eyes = [77,118].map(x => `<g transform="translate(${x} 97)">
      <g class="bright-eye"><ellipse rx="8" ry="10" fill="#25192d"/><path d="M-6 2Q0 6 6 2Q1 14-6 2" fill="${p.main}"/>
      <circle cx="-2" cy="-4" r="3" fill="white"/><circle cx="4" cy="2" r="1.5" fill="white"/><path fill="white" d="M3-8l.9 2.3L6-5l-2.1.8L3-2l-.8-2.2L0-5l2.2-.7Z"/></g>
      <path class="sleep-eye" d="M-7 0Q0 7 7 0" stroke="#392634" stroke-width="3" stroke-linecap="round" fill="none"/></g>`).join("");
    return `<svg data-creature="${speciesId}" viewBox="0 0 200 200" role="img" aria-label="${getCreatureInfo(species).name}, nivel ${lvl}" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="${gid}" cx="34%" cy="26%" r="80%"><stop stop-color="${p.light}"/><stop offset=".58" stop-color="${p.main}"/><stop offset="1" stop-color="${p.dark}"/></radialGradient></defs>
      <ellipse cx="104" cy="172" rx="54" ry="8" fill="#162c32" opacity=".16"/>
      <g transform="translate(100 171) scale(${.84+.032*lvl}) translate(-100 -171)">
      ${opts.gift==="orbit"?'<g fill="none" stroke="#ffdf80" stroke-width="2"><ellipse cx="101" cy="96" rx="91" ry="43" transform="rotate(-32 101 96)"/><circle cx="168" cy="41" r="5" fill="#fff8ce"/></g>':""}
      ${opts.gift==="wings"?'<path fill="#d6ffff" stroke="#7acbfe" stroke-width="2" d="M80 150Q9 150 9 72L75 116ZM118 150Q191 150 190 72L125 116Z"/>':""}
      ${opts.gift==="nova"?'<g fill="#fff6ac" stroke="#f8ab50">'+[0,60,120,180,240,300].map(n=>'<path transform="rotate('+n+' 100 100)" d="M100 1l5 12 9 4-9 5-5 11-5-11-9-5 9-4Z"/>').join("")+'</g>':""}
      ${lvl>=3?'<g fill="none" stroke="'+p.light+'" opacity=".8"><ellipse cx="100" cy="166" rx="79" ry="16" stroke-dasharray="3 5"/><path d="M21 154l3 7 6 2-6 2-3 7-3-7-6-2 6-2Zm155 0 3 7 6 2-6 2-3 7-3-7-6-2 6-2Z" fill="'+p.accent+'"/></g>':""}
      ${renderAccessoryBack(accessory,p)}
      <g class="plume"><path d="${model.tail}" fill="url(#${gid})"/>
      ${species==="fox"?'<path d="M153 113Q159 88 186 76Q179 88 186 104L190 98L190 127L181 119L179 130L168 116L162 121Z" fill="#fff2d4"/>':""}</g>
      ${species==="axolotl" || species==="dragon" ? renderSpeciesFeatures(species,p,lvl) : ""}
      <path d="${model.body}" fill="url(#${gid})"/>
      <path d="M76 141q-7 11-7 22-10 6-4 10 12 5 20-3l7-27m26-2q-3 14 0 23-7 7-1 10 14 4 19-4l-2-27" fill="url(#${gid})"/>
      ${aspect ? '<path d="'+aspect.crest+'" fill="url(#'+gid+')" stroke="'+p.dark+'" stroke-width="1.4"/>' : ""}
      <path d="${model.head}" fill="url(#${gid})" stroke="${p.dark}" stroke-width="1.2"/><g class="markings">${model.detail}</g>
      ${speciesId==="fox"?'<path class="ear-tip" fill="'+p.light+'" d="M46 52Q42 12 70 42L58 39L57 45Z"/><path fill="#fff" opacity=".5" d="M81 62Q97 54 113 61Q95 60 81 67Z"/>':""}
      ${speciesId==="dragon"?'<path class="ember" fill="#ffd983" d="M173 119Q152 110 166 91L168 102L177 86Q187 109 173 119Z"/>':""}
      ${speciesId==="axolotl"?'<g class="bubbles" fill="none" stroke="#bcffff" stroke-width="2"><circle cx="158" cy="50" r="6"/><circle cx="170" cy="32" r="3"/></g>':""}
      ${species==="fox"?'<path fill="#fff5db" opacity=".86" d="M81 62Q98 56 114 61L105 65L99 70L94 66Z"/><path fill="#fff2d3" d="M79 133Q94 145 118 134L111 149L106 146L98 158L89 146L86 150Z"/><path stroke="#fff" opacity=".62" stroke-width="2.5" stroke-linecap="round" fill="none" d="M53 64Q51 53 53 43M143 44L141 57M48 93L54 87"/>':""}
      <g class="lumi-face"><ellipse cx="66" cy="109" rx="8" ry="4" fill="#ff887c" opacity=".4"/><ellipse cx="131" cy="109" rx="8" ry="4" fill="#ff887c" opacity=".4"/>${eyes}
      <path d="M92 112Q98 109 104 112Q99 122 92 112" fill="#362031"/>
      <path d="M90 119Q94 124 98 118Q102 124 106 119" fill="none" stroke="#502c3e" stroke-width="1.8" stroke-linecap="round"/>
      </g><g class="wave"><ellipse cx="55" cy="137" rx="12" ry="16" fill="url(#${gid})"/><circle cx="55" cy="140" r="6" fill="#ffd4be"/><path d="M49 132h1m4-3h1m4 3h1" stroke="#ffd4be" stroke-width="4" stroke-linecap="round"/></g>
      ${lvl>=2 ? '<g fill="'+p.accent+'"><ellipse cx="94" cy="77" rx="2" ry="4"/><ellipse cx="101" cy="74" rx="2" ry="5"/></g>' : ""}
      ${lvl>=3 ? '<path d="M73 130q21 16 51-1-6 19-25 26-19-9-26-25z" fill="'+p.light+'"/>' : ""}
      ${lvl>=4 ? '<path d="M99 137l6 7-6 8-6-8z" fill="'+p.accent+'"/>' : ""}
      ${lvl>=5 ? '<path d="M82 56l2-13 10 7 7-15 7 15 11-8-2 14z" fill="'+p.accent+'"/>' : ""}
      ${lvl>=6?'<path class="pet-star" fill="'+p.accent+'" d="M37 40l4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/>':""}
      ${lvl>=7?'<ellipse cx="100" cy="20" rx="33" ry="6" fill="none" stroke="'+p.accent+'" stroke-width="3"/>':""}
      ${renderAccessoryFront(accessory,p,lvl)}</g></svg>`;
  }

  function transferPoints(state, requestedAmount, attrKey) {
    const bank = state.pointsBank || 0;
    if (bank <= 0) {
      return { ok: false, reason: "No tienes puntos disponibles. Completa hábitos, bebe agua o termina una rutina." };
    }

    const amount = requestedAmount === "all" ? bank : Math.min(bank, Number(requestedAmount) || 0);
    if (amount <= 0) {
      return { ok: false, reason: "Cantidad inválida." };
    }

    const prevStage = getStageInfo(state.companion.xp).current.level;
    state.pointsBank -= amount;

    const statGain = Math.max(1, Math.round(amount / 10));
    const validAttr = ["vitality", "strength", "discipline"].includes(attrKey) ? attrKey : "vitality";
    state.companion.stats[validAttr] = (state.companion.stats[validAttr] || 1) + statGain;

    const newInfo = getStageInfo(state.companion.xp);
    const evolved = newInfo.current.level > prevStage;

    const attrNames = { vitality: "Vitalidad", strength: "Fuerza", discipline: "Disciplina" };
    state.companion.lastMessage = `¡Gracias por esos +${amount} pts! Mi ${attrNames[validAttr]} subió (+${statGain}).`;

    return {
      ok: true,
      transferred: amount,
      statGain,
      evolved: false,
      newLevel: newInfo.current.level,
      stageName: newInfo.current.name
    };
  }

  global.VitaCompanion = {
    STAGES,
    PALETTES,
    CREATURES,
    getCreatureInfo,
    ACCESSORIES,
    getStageInfo,ascension,
    getMood,
    renderSvg,
    transferPoints
  };
})(window);
