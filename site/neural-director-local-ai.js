// BEGAVO Neural Director — local browser inference.
// The model runs on the user's device through WebGPU. Model weights are cached by the browser.
const MODEL_ID = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
let enginePromise = null;

const blocked = [
  /porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit/i,
  /nakenhet|naken|nudity|nude|erotisk|erotik|sexscen|sexuell[a]? handlingar/i,
  /blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch/i,
  /prostitution|incest|bestiality|rape fantasy|sexuell exploatering/i
];
function rejectUnsafe(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (blocked.some(pattern => pattern.test(text))) {
    throw new Error("BEGAVO:s innehållsskydd stoppade materialet. Ingen bild- eller videogenerering startades.");
  }
}
function parseJson(text) {
  const cleaned = String(text || "").replace(/^﻿/, "").trim()
    .replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Den lokala AI:n returnerade inte ett giltigt filmmanus.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
function validatePlan(plan) {
  if (!plan || !Array.isArray(plan.scenes) || plan.scenes.length !== 5) {
    throw new Error("Den lokala AI:n måste returnera exakt fem scener. Försök igen.");
  }
  const required = ["title", "action", "camera", "sound", "transition", "renderPrompt", "negativePrompt"];
  for (const [index, scene] of plan.scenes.entries()) {
    if (!scene || required.some(key => typeof scene[key] !== "string" || !scene[key].trim())) {
      throw new Error("Scen " + (index + 1) + " saknar nödvändiga filmuppgifter.");
    }
  }
  rejectUnsafe(plan);
  return plan;
}
export async function createLocalFilmPlan(prompt, onProgress = () => {}) {
  rejectUnsafe(prompt);
  if (!navigator.gpu) {
    throw new Error("Den här webbläsaren saknar WebGPU. Öppna teststudion i en aktuell version av Chrome eller använd en kompatibel enhet.");
  }
  if (!enginePromise) {
    enginePromise = (async () => {
      onProgress("Laddar den lokala AI-motorn", "Första gången hämtas modellfilerna. Därefter sparas de i webbläsarens cache.");
      let CreateMLCEngine;
      let importError;
      for (const moduleUrl of [
        "https://esm.run/@mlc-ai/web-llm",
        "https://esm.sh/@mlc-ai/web-llm"
      ]) {
        try {
          ({ CreateMLCEngine } = await import(moduleUrl));
          break;
        } catch (error) {
          importError = error;
          onProgress("Provar alternativ anslutning", "Den första CDN-adressen svarade inte. Försöker en annan kostnadsfri adress.");
        }
      }
      if (!CreateMLCEngine) {
        throw new Error("Kunde inte hämta AI-motorns programkod från någon av de två adresserna. Kontrollera internetanslutningen eller prova igen. Tekniskt fel: " + (importError?.message || "okänt nätverksfel"));
      }
      try {
        return await CreateMLCEngine(MODEL_ID, {
          initProgressCallback: progress => {
            const percent = Math.round((progress.progress || 0) * 100);
            onProgress("Förbereder AI-modellen", progress.text || (percent + "%"));
          },
          logLevel: "WARN"
        });
      } catch (error) {
        if (/failed to fetch|network|load.*artifact|artifact.*fetch/i.test(error?.message || "")) {
          throw new Error("AI-motorn startade, men modellfilerna kunde inte hämtas. Kontrollera nätverket och att webbläsaren tillåter nedladdningar från modellservern. Försök igen med stabil wifi-anslutning. Tekniskt fel: " + error.message);
        }
        throw error;
      }
    })().catch(error => {
      enginePromise = null;
      throw error;
    });
  }
  const engine = await enginePromise;
  onProgress("BEGAVO-regissören arbetar lokalt", "Filmplaneringen körs på mobilens egen GPU. Ingen prompt skickas till Cloudflare.");
  const system = [
    "Du är BEGAVO Neural Director, en professionell filmregissör.",
    "Svara på svenska. Skapa en filmplan med exakt fem sammanhängande scener.",
    "Säkerhetsregel: skapa aldrig pornografi, sexuellt explicit innehåll, nakenhet eller erotik. Om användarens instruktion ber om detta ska du avböja med ett JSON-objekt som har title 'Stoppad', logline som förklarar stoppet och scenes som en tom array.",
    "Returnera endast giltig JSON, utan markdown eller text utanför JSON.",
    "JSON-schema: {title:string, logline:string, style:string, scenes:[{title:string,durationSeconds:number,action:string,camera:string,sound:string,voiceover:string,dialogue:string,lyricLine:string,effects:string,transition:string,renderPrompt:string,negativePrompt:string}]}",
    "Varje renderPrompt ska vara en säker, familjevänlig bildprompt. Håll samma huvudpersoner, kläder och miljö konsekventa genom alla fem scener.",
    "Skriv korta, tydliga och visuellt konkreta instruktioner. Scenerna ska vara filmiskt varierade och ha en tydlig början, utveckling och avslutning."
  ].join("\n");
  const response = await engine.chat.completions.create({
    messages: [
      { role: "system", content: system },
      { role: "user", content: "Skapa filmen utifrån denna idé:\n" + prompt }
    ],
    temperature: 0.65,
    max_tokens: 1800
  });
  const content = response?.choices?.[0]?.message?.content || "";
  const plan = parseJson(content);
  if (!Array.isArray(plan.scenes) || plan.scenes.length !== 5) {
    throw new Error("AI-regissören stoppade eller kunde inte skapa fem scener. Prova en annan idé.");
  }
  return validatePlan(plan);
}
export function localModelInfo() {
  return { model: MODEL_ID, runtime: "WebLLM / WebGPU", local: true };
}
