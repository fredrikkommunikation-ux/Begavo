(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const title = document.querySelector("main h1").textContent;
  const price = document.querySelector(".price")?.textContent || "";
  const url = document.querySelector("link[rel=canonical]").href;
  const status = text => { get("share-status").textContent = text; };
  async function copy() {
    try { await navigator.clipboard.writeText(url); status("Länken kopierad / Link copied"); }
    catch { status(url); }
  }
  get("copy-ad").addEventListener("click", copy);
  get("share-ad").addEventListener("click", async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({title, text: [title,price,"BEGAVO"].filter(Boolean).join(" · "),url}); }
    catch (error) { if (error.name !== "AbortError") await copy(); }
  });
  function wrap(ctx, text, width, maxLines) {
    const words = Array.from(text.trim().split(/\s+/));
    const lines = [];
    let line = "";
    for (const word of words) {
      for (const character of Array.from((line ? " " : "") + word)) {
        const next = line + character;
        if (ctx.measureText(next).width > width) {
          lines.push(line.trim());
          if (lines.length === maxLines) {
            let last = lines[maxLines-1];
            while (last && ctx.measureText(last+"…").width > width) last = Array.from(last).slice(0,-1).join("");
            lines[maxLines-1] = last + "…";
            return lines;
          }
          line = character.trimStart();
        } else line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }
  async function imageForCard(src) {
    if (!src) return null;
    return new Promise(resolve => {
      const img = new Image();
      const timeout = setTimeout(()=>resolve(null),4000);
      img.crossOrigin = "anonymous";
      img.onload = () => {clearTimeout(timeout);resolve(img);};
      img.onerror = () => {clearTimeout(timeout);resolve(null);};
      img.src = src;
    });
  }
  get("download-ad").addEventListener("click", async () => {
    const button = get("download-ad");
    button.disabled = true;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("Canvas unavailable");
      ctx.fillStyle = "#090d14"; ctx.fillRect(0,0,1080,1080);
      ctx.fillStyle = "#eab64d"; ctx.fillRect(0,0,1080,12);
      ctx.font = "bold 62px system-ui, sans-serif"; ctx.fillText("BEGAVO",60,105);
      ctx.fillStyle = "#d8dee8";ctx.font="30px system-ui, sans-serif";ctx.fillText("A new owner, a new life.",60,150);
      // The public listing photo is used only if its origin permits canvas reuse.
      const photo = document.querySelector("img.photo");
      const image = await imageForCard(photo?.src);
      if (image && image.naturalWidth && image.naturalHeight) {
        const scale=Math.min(960/image.naturalWidth,505/image.naturalHeight);
        const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
        ctx.drawImage(image,(1080-w)/2,185+(505-h)/2,w,h);
      }
      const top = image ? 745 : 400;
      ctx.fillStyle = "#f5f7fb";ctx.font="bold 48px system-ui, sans-serif";
      wrap(ctx,title,960,3).forEach((line,i)=>ctx.fillText(line,60,top+i*57));
      ctx.fillStyle="#eab64d";ctx.font="bold 42px system-ui, sans-serif";
      ctx.fillText(price.slice(0,36),60,top+180);
      ctx.fillStyle="#d8dee8";ctx.font="bold 34px system-ui, sans-serif";ctx.fillText("begavo.se",60,1010);
      const blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if (!blob) throw Error("Image encoding failed");
      const file = new File([blob],"begavo-annons.png",{type:"image/png"});
      if (navigator.canShare?.({files:[file]}) && navigator.share) {
        try { await navigator.share({files:[file],title,text:url}); status("Reklambild klar / Card ready");return; }
        catch(error) {if(error.name==="AbortError") return;}
      }
      const href=URL.createObjectURL(blob), link=document.createElement("a");
      link.href=href;link.download=file.name;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(href),30000);
      status("Reklambild sparad / Card downloaded. Kopiera länken för att dela / Copy the link to share.");
    } catch { status("Kunde inte skapa bilden. Dela länken istället / Share the link instead."); }
    finally {button.disabled=false;}
  });
})();