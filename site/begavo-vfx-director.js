/* BEGAVO VFX Director — deterministic creative brief planner.
 * This module converts a typed/dictated idea into a structured VFX shot plan.
 * It does NOT generate pixels, segment objects, track motion, or claim AI understanding.
 * Real generative VFX remains unavailable until a licensed, qualified model runtime exists.
 */
(() => {
  "use strict";
  if (typeof window === "undefined" || window.BEGAVO_VFXDirector) return;

  const clampText = (value, max = 500) => String(value || "").trim().slice(0, max);
  const includes = (text, patterns) => patterns.some(pattern => pattern.test(text));

  // Absolute product boundary: block pornography and sexually explicit
  // generation requests before any scene/effect plan can be produced.
  const DISALLOWED_CONTENT = [
    /\b(?:porn|porno|pornography|pornographic|xxx)\b/i,
    /\b(?:porr|pornografi|porrfilm|porrigt)\b/i,
    /\b(?:explicit sexual|sexually explicit|graphic sex|sex act|sexual act|sexual intercourse)\b/i,
    /\b(?:sexuellt explicit|grafiskt sex|sexhandling|samlag|sexscen)\b/i,
    /\b(?:blowjob|handjob|orgasm|masturbat\w*|fetish|hardcore sex)\b/i,
    /\b(?:oral sex|anal sex|genitalia|genitals)\b/i,
    /\b(?:oralsex|analsex|könsorgan|könsdelar)\b/i
  ];

  function checkContentPolicy(prompt) {
    const brief = clampText(prompt);
    const blocked = includes(brief, DISALLOWED_CONTENT);
    return Object.freeze({
      allowed: !blocked,
      status: blocked ? "blocked" : "allowed",
      reason: blocked
        ? "BEGAVO skapar inte pornografiskt eller sexuellt explicit innehåll."
        : null
    });
  }

  function plan(prompt, context = {}) {
    const brief = clampText(prompt);
    const normalized = brief.toLocaleLowerCase("sv-SE");
    const policy = checkContentPolicy(brief);
    if (!policy.allowed) {
      return Object.freeze({
        schemaVersion: 1, prompt: brief, effect: "blocked",
        label: "Innehåll stoppat", status: "blocked",
        generationAvailable: false, requiresQualifiedGenerativeModel: true,
        targetConfirmationRequired: false, layers: Object.freeze([]),
        requirements: Object.freeze([]), limitations: Object.freeze([policy.reason]),
        policy
      });
    }
    const duration = Number(context.duration);
    const sourceDuration = Number.isFinite(duration) && duration > 0 ? duration : null;

    let effect = "creative";
    let label = "Kreativ scen";
    let layers = ["subject-isolation", "motion-tracking", "lighting-match", "temporal-consistency"];
    let requirements = [
      "Identifiera huvudmotivet och skapa en kontrollerbar mask.",
      "Följ motivets rörelse bildruta för bildruta.",
      "Matcha perspektiv, ljus, skuggor och ocklusioner.",
      "Bevara originalkamerans rörelse och scenens kontinuitet."
    ];

    if (includes(normalized, [/brinn|brinna|eld|lågor|brand|flamma|fire|flames?|burn(?:ing)?/])) {
      effect = "fire";
      label = "Realistisk eld";
      layers = ["subject-isolation", "motion-tracking", "flame-simulation", "smoke-volume", "embers-and-sparks", "heat-distortion", "light-wrap", "dynamic-shadows", "reflection-pass", "temporal-consistency"];
      requirements = [
        "Frilägg det valda objektet och ange exakt var elden får fästa.",
        "Spåra objektets form och rörelse genom hela klippet.",
        "Skapa flammor med varierande höjd, turbulens och glöd.",
        "Lägg rök, gnistor och värmedaller med djup och vindriktning.",
        "Lägg brandljus på närliggande ytor, skuggor och realistiska reflexer.",
        "Hantera ocklusioner så att eld hamnar bakom och framför rätt delar."
      ];
    } else if (includes(normalized, [/explos|detoner|spräng|smäll|blast/])) {
      effect = "explosion";
      label = "Filmiskt explosionsförlopp";
      layers = ["subject-isolation", "motion-tracking", "flash", "debris-simulation", "smoke-volume", "shockwave-distortion", "dynamic-lighting", "shadow-pass", "temporal-consistency"];
      requirements = [
        "Bestäm explosionscentrum och skydda områden som inte ska påverkas.",
        "Bygg upp blixt, tryckvåg, partiklar, rök och fallande fragment.",
        "Matcha skuggor, ljus och kamerarörelse genom hela förloppet.",
        "Kontrollera kontinuitet och att effekten inte hoppar mellan bildrutor."
      ];
    } else if (includes(normalized, [/förvandl|förvandlas|transform|robot|metall/])) {
      effect = "transformation";
      label = "Objektförvandling";
      layers = ["subject-segmentation", "part-and-material-tracking", "geometry-transition", "surface-shading", "contact-shadows", "temporal-consistency"];
      requirements = [
        "Identifiera objektets delar och materialgränser.",
        "Spåra geometri och skapa en sammanhängande övergång.",
        "Matcha material, reflektioner, skuggor och kontakt med omgivningen."
      ];
    } else if (includes(normalized, [/blixt|elektr|energifält|laser|portal|magi|lightning|electricity|energy/])) {
      effect = "energy";
      label = "Energi- och ljuseffekt";
      layers = ["subject-isolation", "motion-tracking", "energy-core", "light-emission", "volumetric-rays", "environment-light-wrap", "temporal-consistency"];
      requirements = [
        "Placera effekten i scenens perspektiv och följ rörelsen.",
        "Matcha ljusspill, reflektioner och exponering i omgivningen.",
        "Håll form och intensitet stabila mellan bildrutorna."
      ];
    } else if (includes(normalized, [/vatten|våg|tsunami|stänk|vattenfall|water|wave|splash|flood|rain/])) {
      effect = "water";
      label = "Vatten- och vätskesimulering";
      layers = ["subject-isolation", "motion-tracking", "fluid-simulation", "splash-and-droplets", "foam-and-spray", "refraction", "caustics", "wet-surface-reflections", "temporal-consistency"];
      requirements = [
        "Förankra vattenkällan i scenens geometri och rörelse.",
        "Skapa sammanhängande vätskeflöde, stänk, droppar och skum.",
        "Matcha brytning, reflexer, våta ytor och kontakt med omgivningen.",
        "Bevara vätskans riktning och volym mellan bildrutorna."
      ];
    } else if (includes(normalized, [/krock|kollision|kollider|crash|collision|impact|smash|träff/])) {
      effect = "collision";
      label = "Filmiskt kollision- och impactförlopp";
      layers = ["object-tracking", "impact-timing", "controlled-deformation", "debris-and-glass", "dust-and-particles", "camera-shake", "contact-shadows", "temporal-consistency"];
      requirements = [
        "Spåra de berörda objekten och fastställ kontaktpunkten.",
        "Synkronisera deformation, partiklar och kamerareaktion med kontakten.",
        "Matcha skuggor, material och rörelse utan att ändra orelaterade delar av scenen."
      ];
    } else if (includes(normalized, [/rök|dimma|dis|smoke|fog|mist/])) {
      effect = "smoke";
      label = "Volymetrisk rök och dimma";
      layers = ["source-tracking", "volumetric-fluid", "turbulence", "wind-direction", "depth-occlusion", "light-scattering", "temporal-consistency"];
      requirements = [
        "Förankra rökens källa och följ vindriktningen genom scenen.",
        "Skapa volym, turbulens och djup med korrekt ljusspridning.",
        "Hantera ocklusioner så att röken passerar bakom och framför rätt objekt."
      ];
    }

    return Object.freeze({
      schemaVersion: 1,
      prompt: brief,
      effect,
      label,
      sourceDuration,
      status: "plan-only",
      generationAvailable: false,
      requiresQualifiedGenerativeModel: true,
      targetConfirmationRequired: true,
      layers: Object.freeze(layers),
      requirements: Object.freeze(requirements),
      limitations: Object.freeze([
        "Detta är en redigeringsspecifikation, inte en renderad effekt.",
        "Motivmaskning och rörelsespårning kräver en kvalificerad modell eller manuell markering.",
        "Ingen video skickas till en extern tjänst av den här planeraren."
      ])
    });
  }

  window.BEGAVO_VFXDirector = Object.freeze({ plan, checkContentPolicy });
})();
