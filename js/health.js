// Only a bounded counter survives reloads. Never persist exception text or URLs.
(() => {
  "use strict";
  const key="vq-local-health-155";
  const label=document.getElementById("local-health");
  let count=0,started=false;
  try { count=Number(sessionStorage.getItem(key)); } catch {}
  if(!Number.isInteger(count)||count<0||count>99)count=0;
  function show(){
    if(!label||!count)return;
    label.textContent="Incidencias en esta pestaña · "+count+" · web 164";
    label.hidden=false;
  }
  function record(){
    if(count<99){
      count++;
      try {sessionStorage.setItem(key,String(count));} catch {}
      show();
    }
    if(started)return;
    const retry=document.getElementById("retry-launch");
    if(retry){
      retry.textContent="Reintentar inicio";
      retry.classList.add("startup-error");
    }
  }
  window.addEventListener("vitaquest:rendered",()=>{started=true},{once:true});
  window.addEventListener("error",event=>{
    if(event.target===window||event.target?.tagName==="SCRIPT")record();
  },true);
  window.addEventListener("unhandledrejection",record);
  show();
})();
