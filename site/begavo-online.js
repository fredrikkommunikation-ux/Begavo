/* Aggregate BEGAVO Realtime Presence (no lifetime visitor writes or account metadata). */
(() => {
  "use strict";
  if(window.BEGAVOOnline)return;
  const topic="begavo-online-v1";
  const storageKey="begavo_online_browser_v1";
  const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const randomId=()=>window.crypto.randomUUID?.()||Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");
  let browserId;
  function getBrowserId(){
    try{
      const now=Date.now();
      const saved=JSON.parse(localStorage.getItem(storageKey)||"null");
      if(saved&&idPattern.test(saved.id)&&saved.expires>now){browserId=saved.id;}
      if(!browserId)browserId=randomId();
      localStorage.setItem(storageKey,JSON.stringify({id:browserId,expires:now+2*60*60*1000}));
    }catch{if(!browserId)browserId=randomId();}
    return browserId;
  }
  function display(count){
    for(const node of document.querySelectorAll("[data-begavo-online]")){
      const value=node.querySelector("[data-online-value]");
      const live=Number.isSafeInteger(count)&&count>=0;
      const text=live?count.toLocaleString("sv-SE"):"–";
      if(value&&value.textContent!==text)value.textContent=text;
      node.dataset.state=live?"live":"unavailable";
      node.title=live?"Aktiva anslutna webbläsare på BEGAVO; inte totalt antal besökare.":"Online-räknaren väntar på anslutning.";
    }
  }
  function attach(client){
    if(!client||typeof client.channel!=="function"||window.BEGAVOOnline.attached)return;
    window.BEGAVOOnline.attached=true;
    let channel=null, leaving=null, subscribed=false, revision=0, timer=0, pageActive=true;
    const visible=()=>pageActive&&document.visibilityState!=="hidden"&&navigator.onLine!==false;
    function sync(current,rev){
      if(current!==channel||rev!==revision||!subscribed)return;
      const ids=new Set();
      for(const rows of Object.values(current.presenceState()||{})){
        if(!Array.isArray(rows))continue;
        for(const row of rows)if(typeof row?.browser==="string"&&idPattern.test(row.browser))ids.add(row.browser);
      }
      // Never show a stale or fabricated total before our connection appears in the state.
      display(ids.has(browserId)?ids.size:null);
    }
    function start(){
      if(!visible()||channel||leaving)return;
      const rev=++revision;
      try{
        getBrowserId();
        let current=client.channel(topic,{config:{presence:{key:randomId()}}});
        channel=current;
        subscribed=false;
        current.on("presence",{event:"sync"},()=>sync(current,rev)).subscribe(async status=>{
          if(current!==channel||rev!==revision)return;
          if(status==="SUBSCRIBED"){
            if(!visible()){stop();return;}
            subscribed=true;
            try{
              const result=await current.track({browser:browserId});
              if(current===channel&&rev===revision){
                if(result!=="ok"){subscribed=false;display(null);}
                else sync(current,rev);
              }
            }catch{if(current===channel){subscribed=false;display(null);}}
          }else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){
            subscribed=false;display(null);
          }
        });
      }catch{channel=null;subscribed=false;display(null);}
    }
    function stop(){
      revision++;subscribed=false;display(null);
      const old=channel;channel=null;
      if(old){
        // Public presence is removed by Realtime when a connection leaves.
        leaving=Promise.resolve().then(()=>client.removeChannel(old)).catch(()=>{}).finally(()=>{
          leaving=null;if(visible())start();
        });
      }
    }
    function refresh(){
      clearTimeout(timer);
      if(visible()){start();}else timer=setTimeout(()=>{if(!visible())stop();},800);
    }
    document.addEventListener("visibilitychange",refresh);
    window.addEventListener("pagehide",()=>{pageActive=false;clearTimeout(timer);stop();});
    window.addEventListener("pageshow",()=>{pageActive=true;refresh();});
    window.addEventListener("offline",()=>{display(null);refresh();});
    window.addEventListener("online",refresh);
    start();
  }
  window.BEGAVOOnline={attach,attached:false};
})();
