const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_PROMPT_CHARS = 8000;

const blockedPatterns = [
  /porn|pornografi|pornografisk|xxx|hardcore|explicit sex|sexuellt explicit/i,
  /nakenhet|naken|nudity|nude|erotisk|erotik|sexscen|sexuell[a]? handlingar/i,
  /blowjob|oral sex|genital|penis|vagina|masturbat|orgasm|fetish|fetisch/i,
  /prostitution|incest|bestiality|rape fantasy|sexuell exploatering/i
];

function blocked(value) {
  return blockedPatterns.some((pattern) => pattern.test(String(value || "")));
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function extractText(result) {
  return result?.choices?.[0]?.message?.content ||
    result?.response ||
    result?.output_text ||
    "";
}

function parsePlan(raw) {
  const cleaned = String(raw).trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI returned no JSON object");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1) {
    throw new Error("AI returned no scenes");
  }
  return {
    title: String(parsed.title || "Din film").slice(0, 120),
    style: String(parsed.style || "").slice(0, 1000),
    logline: String(parsed.logline || "").slice(0, 1000),
    scenes: parsed.scenes.map((scene, index) => ({
      title: String(scene.title || `Scen ${index + 1}`).slice(0, 160),
      action: String(scene.action || "").slice(0, 1400),
      camera: String(scene.camera || "").slice(0, 700),
      sound: String(scene.sound || "").slice(0, 700),
      effects: String(scene.effects || "").slice(0, 700),
      transition: String(scene.transition || "").slice(0, 500),
      renderPrompt: String(scene.renderPrompt || "").slice(0, 2400),
      negativePrompt: String(scene.negativePrompt || "").slice(0, 900)
    }))
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/neural-director/plan") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      const origin = request.headers.get("Origin");
      if (origin) {
        try {
          const host = new URL(origin).hostname;
          if (host !== "begavo.se" && host !== "www.begavo.se" && !host.endsWith(".workers.dev") && host !== "localhost") {
            return json({ error: "Origin not allowed" }, 403);
          }
        } catch {
          return json({ error: "Invalid origin" }, 403);
        }
      }

      let body;
      try { body = await request.json(); } catch { return json({ error: "Ogiltig förfrågan." }, 400); }
      const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
      const imageDataUrl = typeof body?.imageDataUrl === "string" ? body.imageDataUrl : "";
      if (imageDataUrl && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 5_600_000)) {
        return json({ error: "Bilden måste vara PNG, JPEG eller WebP och högst 4 MB." }, 413);
      }
      if (!prompt && !imageDataUrl) return json({ error: "Ladda upp en bild eller beskriv filmen först." }, 400);
      if (prompt.length > MAX_PROMPT_CHARS) return json({ error: "Beskrivningen är för lång. Korta ned den och försök igen." }, 413);
      if (blocked(prompt)) return json({ error: "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll. Beskriv en annan typ av film." }, 400);
      if (!env.AI) return json({ error: "AI-tjänsten är inte aktiverad på testmiljön ännu." }, 503);

      const system = `Du är BEGAVO Neural Director, en professionell filmregissör och storyboard-arkitekt. Omvandla användarens beskrivning till en konkret, sammanhängande filmplan. Bestäm själv det antal scener som berättelsen behöver: aldrig ett fast standardantal och slå inte ihop separata viktiga händelser. Varje scen ska driva berättelsen framåt. Bevara kontinuitet i personer, kläder, fordon, miljö, väder, rekvisita och ljusriktning. Variera bildutsnitt, kamerarörelse, objektivkänsla, tempo, ljud och övergångar med avsikt. Beskriv visuella effekter som filmiska VFX, inte praktiska instruktioner för verklig skadegörelse. För varje scen ska renderPrompt vara en färdig, detaljerad prompt på engelska för en extern text-till-video- eller bild-till-video-motor: lås motivets utseende och miljö, beskriv en tydlig huvudrörelse, kamerarörelse, objektivkänsla, ljus, material, realistisk fysik och exakt VFX-utseende. Skriv en negativ prompt i negativePrompt som motverkar flimmer, morphing, extra objekt, felaktiga proportioner, text/vattenstämplar och kontinuitetsbrott. Undvik att lägga till händelser som användaren inte bett om. Inget pornografiskt eller sexuellt explicit innehåll. Returnera ENDAST giltig JSON enligt formen: {"title":"...","logline":"...","style":"...","scenes":[{"title":"...","action":"...","camera":"...","sound":"...","effects":"...","transition":"...","renderPrompt":"...","negativePrompt":"..."}]}. Skriv på svenska. Gör inte en generell mall: var specifik för användarens berättelse.`;
      const userText = `Skapa en komplett scen-för-scen-regiplan för följande idé och/eller visuella referens. Om en bild bifogas ska du först beskriva motivet korrekt och bevara dess synliga kännetecken i filmplanen. Föreslå en passande filmisk berättelse om användaren inte har skrivit någon instruktion. Välj antal scener efter berättelsens verkliga händelser och dramaturgi.\n\n${prompt}`;
      const user = imageDataUrl ? [
        { type: "text", text: userText },
        { type: "image_url", image_url: { url: imageDataUrl } }
      ] : userText;

      try {
        const result = await env.AI.run(MODEL, {
          messages: [
            { role: "system", content: system },
            { role: "user", content: user }
          ],
          max_tokens: 2400,
          temperature: 0.45,
          chat_template_kwargs: { enable_thinking: false }
        });
        const raw = extractText(result);
        if (!raw) throw new Error("Empty AI response");
        if (blocked(raw)) return json({ error: "AI-resultatet stoppades av innehållskontrollen. Ändra beskrivningen och försök igen." }, 422);
        const plan = parsePlan(raw);
        if (blocked(JSON.stringify(plan))) return json({ error: "AI-resultatet stoppades av innehållskontrollen." }, 422);
        return json({ plan, model: MODEL });
      } catch (error) {
        return json({ error: "AI-regin kunde inte skapa filmplanen just nu. Försök igen om en stund." }, 502);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
