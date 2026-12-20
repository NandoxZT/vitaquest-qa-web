(function(global){
  "use strict";
  async function sanitize(file) {
    if (!file.size || file.size > 12*1024*1024) throw Error("El máximo es 12 MB.");
    const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
    const match=(offset,...sig)=>sig.every((n,i)=>bytes[offset+i]===n);
    const type=match(0,255,216,255)?"image/jpeg":match(0,137,80,78,71,13,10,26,10)?"image/png":
      match(0,82,73,70,70)&&match(8,87,69,66,80)?"image/webp":null;
    if(!type || type!==file.type) throw Error("Usa una foto JPEG, PNG o WebP válida.");
    const img=await createImageBitmap(file);
    try {
      if(img.width*img.height>50000000) throw Error("Reduce la resolución de la foto.");
      const scale=Math.min(1,1600/Math.max(img.width,img.height));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(img.width*scale));
      canvas.height=Math.max(1,Math.round(img.height*scale));
      canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.85));
      if(!blob) throw Error("No se pudo preparar la imagen.");
      return blob;
    } finally { img.close(); }
  }
  global.VitaPhotos={sanitize};
})(window);
