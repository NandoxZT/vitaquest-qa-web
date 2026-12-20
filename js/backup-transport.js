(function(global){
  "use strict";
  const android=()=>global.Capacitor?.getPlatform?.()==="android";
  async function send(state,share=false){
    const text=global.VitaBackup.serialize(state);
    const blob=new Blob([text],{type:"application/json"});
    if(blob.size>global.VitaBackup.MAX_BACKUP_BYTES) throw Error("size");
    const name="vitaquest-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
    if(!android()){
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download=name;
      document.body.append(link);
      link.click();
      link.remove();
      global.setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      return "Descarga solicitada. Comprueba el archivo en Descargas.";
    }
    const {Filesystem,Share,BackupDocument}=global.Capacitor.Plugins;
    const path="vq-backups/"+name;
    const file={path,directory:"CACHE",encoding:"utf8"};
    let handedOff=false;
    try{
      const {uri}=await Filesystem.writeFile({...file,data:text,recursive:true});
      if(!uri?.startsWith("file://") || (await Filesystem.readFile(file)).data!==text) throw Error("cache");
      if(share){
        await Share.share({title:"Respaldo de VitaQuest",files:[uri],dialogTitle:"Compartir copia privada"});
        // The target may open the URI after the chooser returns.
        handedOff=true;
        return "Selector cerrado. Confirma la recepción en la aplicación de destino.";
      }
      const saved=await BackupDocument.save({name});
      if(!saved?.verified) throw Error("verification");
      return "Respaldo guardado y verificado en la ubicación elegida.";
    } finally {
      if(!handedOff) {
        try{await Filesystem.deleteFile({directory:"CACHE",path});}catch{}
      }
    }
  }
  global.VitaBackupTransport={android,send};
})(window);
