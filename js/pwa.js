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
      navigator.serviceWorker.register("/vitaquest-qa-web/service-worker.js").catch((error) => {
        console.warn("No se pudo activar el modo sin conexión de VitaQuest:", error);
      });
    });
  }
})();
