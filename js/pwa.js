(function () {
  "use strict";

  let installPrompt = null;
  const installButton = document.getElementById("install-app-btn");

  function markInstalled() {
    installButton.innerHTML = "✅ <span>Instalada</span>";
    installButton.disabled = true;
    installButton.setAttribute("aria-label", "VitaQuest ya está instalada");
  }

  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) {
    markInstalled();
  }

  function showInstallHelp(message) {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.replaceChildren(toast);
    window.setTimeout(() => toast.remove(), 6000);
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    markInstalled();
    showInstallHelp("¡VitaQuest quedó instalada en tu dispositivo!");
  });

  installButton.addEventListener("click", async () => {
    if (!installPrompt) {
      const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      showInstallHelp(isAppleMobile
        ? "En Safari, toca Compartir y elige “Añadir a pantalla de inicio”."
        : "Abre el menú del navegador y elige “Instalar aplicación” o “Añadir a pantalla de inicio”.");
      return;
    }

    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
  });

  if (!window.Capacitor?.isNativePlatform?.() && "serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/vitaquest-qa-web/service-worker.js").then(reg=>{
        if(!reg)return;
        const button=document.getElementById("edition-check");
        const status=document.getElementById("edition-result");
        button.hidden=false;
        let changed=false,last=Date.now();
        const ready=()=>{
          changed=true;
          status.textContent="Actualización lista. Guarda lo que estás haciendo y vuelve a abrir VitaQuest.";
          showInstallHelp(status.textContent);
        };
        const previous=navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener("controllerchange",()=>{
          if(previous && !changed)ready();
        });
        async function check(manual){
          if(button.disabled||changed)return;
          button.disabled=true;
          last=Date.now();
          try{
            await reg.update();
            if(manual&&!changed)status.textContent=reg.installing?"Descargando…":"Sin cambios detectados.";
          }catch{
            if(manual)status.textContent="No se pudo comprobar la versión. Conservas tu copia local.";
          }finally{button.disabled=false}
        }
        reg.addEventListener("updatefound",()=>{
          const worker=reg.installing;
          worker?.addEventListener("statechange",()=>{
            if(worker.state==="redundant"&&!changed)status.textContent="Actualización incompleta. Conservas tu copia local.";
          });
        });
        button.onclick=()=>check(true);
        document.addEventListener("visibilitychange",()=>{
          if(!document.hidden&&Date.now()-last>900000)check(false);
        });
        window.addEventListener("online",()=>check(false));
      }).catch((error) => {
        console.warn("No se pudo activar el modo sin conexión de VitaQuest:", error);
      });
    });
  }
})();
