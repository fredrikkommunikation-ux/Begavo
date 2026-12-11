/* BEGAVO translations – phase 1: shared interface text (Swedish/English). */
(function(){
  'use strict';
  const dictionary={
    'Skapa annons':'Create listing','Logga in':'Log in','Logga ut':'Log out','Mina annonser':'My listings','Företagskonto':'Business account','Ekonomi':'Accounting','Inkorg':'Inbox','Tidrapportering':'Time reporting',
    'SVERIGES MARKNADSPLATS FÖR BEGAGNAT':'SWEDEN’S MARKETPLACE FOR PRE-OWNED GOODS',
    'Fordon och prylar.':'Vehicles and goods.','Redo för en ny ägare.':'Ready for a new owner.',
    'Hitta nästa fordon eller sak – eller ge dina egna prylar ett nytt liv.':'Find your next vehicle or item – or give your own belongings a new life.',
    'Vad letar du efter? Sök märke, modell eller pryl…':'What are you looking for? Search by make, model or item…','Sök':'Search','Sök annonser':'Search listings',
    'Hitta det du söker':'Find what you are looking for','Fordon':'Vehicles','Prylar':'Goods','Alla annonser':'All listings','Bilar':'Cars','Mopeder':'Mopeds','Elsparkcyklar':'Electric scooters','A-traktorer':'A-tractors','Husbilar':'Motorhomes','Husvagnar':'Caravans','Släp':'Trailers','Verktyg':'Tools','Elektronik':'Electronics','Kläder & skor':'Clothing & shoes','Hem & inredning':'Home & interiors','Fritid & sport':'Leisure & sports','Barn & familj':'Children & family','Övrigt':'Other',
    'Sortera annonser':'Sort listings','Senast upplagda':'Newest first','Äldst först':'Oldest first','Lägsta pris':'Lowest price','Högsta pris':'Highest price','Fler filter':'More filters','Från pris (kr)':'Minimum price (SEK)','Till pris (kr)':'Maximum price (SEK)','Från':'From','Till':'To','Län':'County','Hela Sverige':'All of Sweden','Ort':'Location','Rensa':'Clear','Mina sparade sökningar':'My saved searches','Välj sparad sökning…':'Choose a saved search…','💾 Spara sökning':'💾 Save search','Ta bort':'Delete','♡ Favoriter':'♡ Favourites','Du är inte inloggad.':'You are not logged in.','Senaste annonserna · Alla kategorier':'Latest listings · All categories','Ansluter till annonser…':'Connecting to listings…','Laddar annonser…':'Loading listings…',
    'Fråga om fordon':'Ask about a vehicle','Kostnadsfri vägledning med stöd av offentliga regler och myndighetskällor. Kontrollera alltid källor och gällande föreskrifter inför beslut.':'Free guidance based on public regulations and official sources. Always check the sources and applicable rules before making a decision.','Ställ en fråga':'Ask a question','Driver du företag?':'Do you run a business?','Skapa ett företagskonto, samla era annonser på ett ställe och visa kunderna att ni säljer som företag.':'Create a business account, manage all your listings in one place and show customers that you are selling as a business.','Skapa företagskonto':'Create business account',
    'Köp och sälj begagnat i hela Sverige på BEGAVO':'Buy and sell pre-owned goods throughout Sweden on BEGAVO','BEGAVO är en svensk marknadsplats för begagnade fordon och prylar. Utforska våra kategorier för att hitta annonser, jämföra pris och skick eller lägga upp något du vill sälja. Varje kategori har en egen sida med information och genväg till annonserna.':'BEGAVO is a Swedish marketplace for pre-owned vehicles and goods. Explore our categories to find listings, compare prices and condition, or post something you want to sell. Each category has its own page with information and a direct link to listings.',
    'Begagnade bilar':'Used cars','Motorcyklar':'Motorcycles','Begagnade prylar':'Pre-owned goods','Begagnade bilar · Motorcyklar':'Used cars · Motorcycles',
    'Logga in på BEGAVO':'Log in to BEGAVO','Logga in med e-post och lösenord.':'Log in with your email and password.','E-postadress':'Email address','Lösenord':'Password','Minst 8 tecken':'At least 8 characters','Skriv lösenordet igen':'Enter the password again','Skapa nytt konto':'Create a new account','Glömt lösenord?':'Forgot password?','Stäng':'Close',
    'Lägg in en annons':'Post a listing','Fyll i uppgifterna. Annonsen kopplas till ditt inloggade konto.':'Fill in the details. The listing will be linked to your signed-in account.','Rubrik *':'Title *','Kategori *':'Category *','Välj kategori':'Choose a category','Pris i kronor *':'Price in Swedish kronor (SEK) *','Exempel: 85000':'Example: 85000','Ort *':'Location *','Exempel: Lysekil':'Example: Lysekil','Välj län':'Choose county','Beskrivning *':'Description *','Telefonnummer (frivilligt)':'Phone number (optional)','Annonsbild (valfritt)':'Listing photo (optional)','Spara företagsuppgifter':'Save business details','Företagskonto på BEGAVO':'Business account on BEGAVO','Fyll i företagets uppgifter en gång. Därefter märks företagets annonser automatiskt och du kan fortsätta använda samma enkla annonsformulär.':'Enter your business details once. Your business listings will then be labelled automatically, and you can keep using the same simple listing form.'
  };
  const originals=new WeakMap();
  const attrOriginals=new WeakMap();
  let active='sv', busy=false;
  function translateText(root){
    if(active!=='en'||busy)return;
    busy=true;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    let node;
    while((node=walker.nextNode())){
      if(!originals.has(node)) originals.set(node,node.nodeValue);
      const original=originals.get(node), trimmed=original.trim();
      if(dictionary[trimmed]) node.nodeValue=original.replace(trimmed,dictionary[trimmed]);
    }
    const attrs=['placeholder','aria-label','title'];
    const elements=root.nodeType===1?[root,...root.querySelectorAll('*')]:root.querySelectorAll('*');
    elements.forEach(el=>attrs.forEach(attr=>{
      if(!el.hasAttribute(attr))return;
      let saved=attrOriginals.get(el);if(!saved){saved={};attrOriginals.set(el,saved);}
      if(!(attr in saved))saved[attr]=el.getAttribute(attr);
      const original=saved[attr];if(dictionary[original])el.setAttribute(attr,dictionary[original]);
    }));
    busy=false;
  }
  function restoreText(root){
    busy=true;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
    while((node=walker.nextNode()))if(originals.has(node))node.nodeValue=originals.get(node);
    const elements=root.nodeType===1?[root,...root.querySelectorAll('*')]:root.querySelectorAll('*');
    elements.forEach(el=>{const saved=attrOriginals.get(el);if(saved)Object.keys(saved).forEach(k=>el.setAttribute(k,saved[k]));});
    busy=false;
  }
  function apply(lang){
    active=lang==='en'?'en':'sv';
    if(active==='en')translateText(document.body);else restoreText(document.body);
    document.documentElement.lang=active;
  }
  window.addEventListener('begavo:preferencesChanged',e=>apply(e.detail&&e.detail.language));
  const observer=new MutationObserver(records=>{
    if(active!=='en'||busy)return;
    records.forEach(record=>record.addedNodes.forEach(node=>{
      if(node.nodeType===1||node.nodeType===3)translateText(node.nodeType===1?node:node.parentElement);
    }));
  });
  observer.observe(document.documentElement,{subtree:true,childList:true});
  window.addEventListener('DOMContentLoaded',()=>{
    let prefs={};try{prefs=JSON.parse(localStorage.getItem('begavoPreferences')||'{}')||{};}catch(_){}
    apply(prefs.language||'sv');
  });
})();