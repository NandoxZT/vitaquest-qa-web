(function (global) {
  "use strict";
  const TABLE = "vitaquest_qa_leaderboard";
  const verified = false; // Enable only with the isolated ranking schema and trusted event ingestion.
  let refreshTimer = null;
  let activeWeek = "";
  let channel = null;
  let lastPublished = "";

  function weekKey() {
    return global.VitaStore.getIsoWeekKey(verified ? new Date().toISOString().slice(0,10) : new Date());
  }
  function status(message) {
    const node = document.getElementById("leaderboard-status");
    if (node) node.textContent = message;
  }
  function renderRows(rows, userId) {
    const list = document.getElementById("leaderboard-list");
    if (!list) return;
    list.replaceChildren();
    rows.forEach((row, index) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = row.alias + (row.user_id === userId ? " (tú)" : "");
      const score = document.createElement("strong");
      score.textContent = row.tier + " · " + row.score + " pts";
      item.append(name, score);
      list.appendChild(item);
    });
  }
  async function loadRows(client, user) {
    if (!client || !user) return;
    const key = weekKey();
    const query = client.from(TABLE).select("alias,score,tier,updated_at")
      .eq("week_key", key).eq("is_public", true);
    if (verified) query.eq("verified", true);
    const result = await query
      .order("score", { ascending: false }).order("updated_at", { ascending: true }).limit(25);
    if (global.VitaCloud.getUser() !== user) return;
    if (result.error) {
      status("No se pudo cargar el ranking. Tu progreso sigue guardado.");
      return;
    }
    status(result.data.length ? "Participan solo quienes activan su alias público." : "Aún no hay participantes esta semana. Invita a tus amigos.");
    renderRows(result.data, user.id);
  }
  function subscribe(client, user) {
    const key = weekKey();
    if (channel && activeWeek === key) return;
    if (channel) void client.removeChannel(channel);
    activeWeek = key;
    channel = client.channel("vitaquest-ranking-" + key)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: "week_key=eq." + key }, () => {
        void loadRows(client, user);
      }).subscribe();
  }
  async function sync(state) {
    if(global.VitaCloud?.isNexus?.())return status("Nexus sincroniza el perfil privado. El ranking se mantiene local.");
    if(global.VitaCloud?.isReadOnly?.())return status("Ranking local durante la recuperación de solo lectura.");
    const client = global.VitaCloud?.getClient();
    const user = global.VitaCloud?.getUser();
    if (!client || !user) {
      status("Inicia sesión para participar en el ranking comunitario.");
      renderRows([], null);
      return;
    }
    if (!global.VitaCloud.isReady()) return;
    subscribe(client, user);
    const config = state.leaderboard || { optIn: false, alias: "" };
    const toggle = document.getElementById("leaderboard-opt-in");
    const aliasInput = document.getElementById("leaderboard-alias");
    if (toggle) toggle.checked = Boolean(config.optIn);
    if (aliasInput && aliasInput.value !== config.alias) aliasInput.value = config.alias || "";
    const week = weekKey();
    if (verified) {
      const alias = String(config.alias || "").trim().slice(0,24);
      const visible = Boolean(config.optIn && alias.length >= 2);
      const { error } = await client.rpc("vq_rank", { p_alias: alias, p_visible: visible });
      if (error) return status("No se pudo actualizar la clasificación verificada.");
      return loadRows(client,user);
    }
    if (config.optIn) {
      const alias = String(config.alias || "").trim().slice(0, 24);
      if (alias.length < 2) {
        const hiddenSignature = "invalid|" + user.id + "|" + week;
        if (lastPublished !== hiddenSignature) {
          const { error } = await client.from(TABLE).update({ is_public: false }).eq("user_id", user.id).eq("week_key", week);
          if (!error) lastPublished = hiddenSignature;
        }
        status("Escribe un alias de 2 a 24 caracteres para aparecer.");
        return loadRows(client, user);
      }
      const rank = global.VitaStore.getWeeklyRank(state);
      const score = Math.min(40, rank.score);
      const signature = [user.id, week, alias, score, rank.rank.name].join("|");
      if (signature !== lastPublished) {
        const { error } = await client.from(TABLE).upsert({
          user_id: user.id, week_key: week, alias, score,
          tier: rank.rank.name, is_public: true, updated_at: new Date().toISOString()
        }, { onConflict: "user_id,week_key" });
        if (error) status("No se pudo actualizar tu posición. Revisa la conexión.");
        else {
          lastPublished = signature;
          status("Tu alias y puntuación semanal aparecen en la clasificación. Actividad autodeclarada.");
        }
      }
    } else {
      const hiddenSignature = "off|" + user.id;
      if (lastPublished !== hiddenSignature) {
        const { error } = await client.from(TABLE).update({ is_public: false }).eq("user_id", user.id);
        if (error) status("No se pudo pausar el ranking; revisa tu conexión.");
        else {
          lastPublished = hiddenSignature;
          status("Ranking pausado. Tu alias ya no aparece en semanas anteriores.");
        }
      }
    }
    await loadRows(client, user);
  }
  let publications=Promise.resolve();
  function refresh(state) {
    clearTimeout(refreshTimer);
    const owner=global.VitaCloud?.getUser();
    refreshTimer = setTimeout(() => {
      publications=publications.then(()=>{
        if (owner && owner===global.VitaCloud?.getUser()) return sync(state);
      }).catch(()=>status("No se pudo sincronizar el ranking."));
    }, 500);
  }
  global.VitaLeaderboard = { refresh };
  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.getElementById("leaderboard-opt-in");
    const alias = document.getElementById("leaderboard-alias");
    function reflect(state) {
      if(toggle) toggle.checked=state.leaderboard?.optIn===true;
      if(alias) alias.value=state.leaderboard?.alias||"";
    }
    function change() {
      const state=global.VitaStore.loadState();
      const name=alias.value.trim().slice(0,24);
      state.leaderboard={alias:name||(toggle.checked?"Atleta":""),optIn:toggle.checked};
      if (!global.VitaStore.saveState(state)) return reflect(global.VitaStore.loadState());
      reflect(state);
      global.dispatchEvent(new CustomEvent("vitaquest:ranking-preference",{detail:state.leaderboard}));
    }
    toggle?.addEventListener("change",change);
    alias?.addEventListener("change",change);
    global.addEventListener("vitaquest:profile-selected",()=>reflect(global.VitaStore.loadState()));
    global.addEventListener("vitaquest:remote-state",()=>reflect(global.VitaStore.loadState()));
    global.addEventListener("vitaquest:cloud-session", () => {
      clearTimeout(refreshTimer);
      if (channel) void global.VitaCloud.getClient().removeChannel(channel);
      channel = null;
      lastPublished = "";
      renderRows([], null);
    });
    global.addEventListener("vitaquest:cloud-ready", () => refresh(global.VitaStore.loadState()));
    global.addEventListener("vitaquest:state-saved", () => global.VitaLeaderboard.refresh(global.VitaStore.loadState()));
  }, { once: true });
})(window);