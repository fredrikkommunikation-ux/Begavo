# BEGAVO – integrationsstatus

## Bildvisning i annonsflödet

Ändrat i `index.html` på integrationsgrenen `integration/restore-features-2026-12-06`.

- Annonsbilden visas som en stor bildyta med bevarade proportioner (`object-fit: contain`).
- Klick eller tangentbord (Enter/Mellanslag) öppnar en helskärmsvisning.
- Föregående/nästa fungerar med knappar och piltangenter.
- Mobil svepning byter bild.
- Räknare visar aktuell bild och totalt antal bilder.
- Escape och stängknapp stänger visningen.
- Bildvisningen anpassas till små skärmar.
- Befintligt uppladdningsflöde med upp till sex bilder och Supabase Storage lämnas orört.

## Kontroller utförda

Automatiska källkodskontroller: 8 av 8 godkända:
1. Stor bildyta och ingen beskärning i annonskort.
2. Lightbox-komponent skapas.
3. Klick öppnar bildvisningen.
4. Tangentbordsöppning finns.
5. Piltangenter för bildnavigering finns.
6. Svepning för mobil finns.
7. Stängkontroll finns.
8. Mobil CSS-regel finns.

## Kvar före publicering

- Testa i riktig webbläsare på mobil och dator.
- Testa en annons med flera uppladdade bilder mot Supabase Storage.
- Kontrollera att bilderna visas för utloggad besökare.
- Kontrollera att övriga annonser, sökning, inloggning och admin inte påverkas.

**Status:** Kodändring sparad och källkodskontrollerad. Inte publicerad och inte godkänd som produktionsversion.

## Sökning och filter – återinfört i integrationsgrenen

- Pris från och till.
- Filtrering på ort.
- Sortering efter senaste, lägsta pris och högsta pris.
- Spara upp till 20 sökningar lokalt på enheten.
- Välj en sparad sökning för att återställa sökord, pris, ort, kategori och sortering.
- Ta bort sparade sökningar.
- Befintlig återkoppling vid noll sökträffar finns kvar.

Automatisk källkodskontroll efter ändringen: 10 av 10 kontroller godkända. Detta verifierar att koddelarna finns, inte att hela flödet fungerar i en riktig webbläsare.
