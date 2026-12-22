# BEGAVO TRUST – tryggare global upptäckt och vidareförmedling

## Mål
BEGAVO ska hjälpa besökare att hitta relevanta produkter och seriösa företag globalt och sedan gå vidare till företagets egen webbshop, bokning eller försäljningskanal. TRUST ska minska risken för bedrägerier, spam, kopierade annonser och skadliga länkar utan att lova att en extern webbplats är riskfri.

## Grundprinciper
- Ingen extern annons eller produktfeed publiceras utan dokumenterad rätt att visa innehåll, bilder och källänk.
- Företagets egen webbplats är destinationen; BEGAVO är upptäckts- och förmedlingslagret.
- Verifiering betyder att angivna företagsuppgifter har kontrollerats enligt en beskriven metod – inte att varje vara, betalning eller leverans garanteras.
- Inga betalda API:er, abonnemang, provperioder med kort eller andra kostnader utan Fredriks uttryckliga godkännande.
- Ingen scraping eller återpublicering av tredjepartsannonser utan uttryckliga rättigheter.
- Bygg vidare på befintlig annons- och feedstruktur. Skapa inte en parallell annonsdatabas.

## Trust-statusar
1. **Ej verifierat** – företagsuppgifter är ännu inte kontrollerade.
2. **Under granskning** – uppgifter eller länkar behöver kontrolleras.
3. **Verifierat företag** – företagsidentitet och koppling till webbplats har kontrollerats enligt BEGAVO:s publicerade kriterier.
4. **Begränsat / avstängt** – tillfälligt stopp på grund av rapporter, policybrott eller säkerhetsrisk.

Visa inte en verifieringssymbol enbart för att ett företag har skapat ett konto. Visa gärna statusen som text och förklara vad kontrollen omfattar.

## Kontroller före publicering
### Företag
- Samla endast nödvändiga uppgifter: juridiskt företagsnamn, registreringsland, organisations-/registreringsnummer där tillämpligt, webbplats och kontaktuppgift.
- Kontrollera att företagsuppgifter går att matcha mot en relevant officiell företagskälla eller dokumenterad manuell kontroll.
- Kontrollera rimlig koppling mellan företagsnamn, webbplatsdomän och kontaktadress.
- Spara kontrolltidpunkt, kontrollmetod och granskningsstatus. Begränsa åtkomst till dokument och personuppgifter.

### Externa länkar
- Tillåt endast http/https och normalisera URL innan kontroll.
- Blockera lokala, privata och reserverade IP-adresser, localhost, interna värdnamn och icke-webbprotokoll.
- Kontrollera omdirigeringar stegvis och gör om säkerhetskontrollen för varje slutdestination.
- Skydda mot DNS-rebinding, IDN-/homoglyf-förväxling och domäner som efterliknar kända varumärken.
- Kontrollera domänens rykte mot en vald hotdatakälla när sådan integration är godkänd. Kontrollera kostnad, villkor, dataskydd och täckning innan val av leverantör.
- Vid timeout, okänt svar eller osäker klassning: sätt länken i karantän eller märk den för granskning – anta inte att den är säker.
- Kör inte externa länkar automatiskt i användarens webbläsare eller servermiljö. Hämtning av metadata ska ske i en isolerad tjänst med strikta nätverksregler.

### Annonser och produktflöden
- Kräv stabilt käll-ID, käll-URL, avsändare, land, kategori, tidsstämpel och rättighetsunderlag.
- Dubblettkontrollera på källa + externt ID och komplettera med normaliserad URL/hash där det passar.
- Importera först till karantän; publicera efter schema-, rättighets- och säkerhetskontroller.
- Synkronisera sålda, borttagna och utgångna objekt så att gamla länkar inte ligger kvar.
- Behåll tydlig källmärkning och attribuering.
- Håll nya produkter och begagnatannonser åtskilda och märk skick korrekt.

## Besökarens trygghet
- Visa vem som står bakom annonsen och vilken extern webbplats besökaren skickas till.
- Visa verifieringsstatus med en kort förklaring av vad den innebär.
- Ge besökaren möjlighet att rapportera misstänkt annons, företag eller länk.
- Visa varning vid ej kontrollerad eller misstänkt destination; blockera bekräftat skadliga destinationer.
- Skriv aldrig "100 % säker" eller garantera externa köp, betalningar, leveranser eller produktkvalitet.

## Moderering och incidenthantering
- Rapportorsaker: misstänkt bedrägeri, skadlig länk, falskt företag, kopierad annons, felaktig vara, spam och övrigt.
- Inför hastighetsbegränsning, spamdetektion, dubblettkontroll och skydd mot massregistrering.
- Sätt misstänkta objekt i karantän och logga orsak, tidpunkt och åtgärd.
- Ha en enkel process för omprövning och återaktivering när uppgifter har rättats.
- Prioritera snabb avpublicering av bekräftat skadliga länkar.

## Föreslagen teknisk ordning
1. Inventera befintlig Supabase-tabell, RLS-policy, annonsflöde, importer och rapporteringsfunktioner.
2. Dokumentera datamodell och behörigheter innan schemaändringar.
3. Lägg till minsta möjliga trust-status och granskningslogg i befintlig struktur eller en separat, begränsad modereringstabell om det behövs.
4. Bygg serverbaserad URL-validering och karantän; aldrig lita på enbart klientkontroller.
5. Lägg till rapportering och adminvy för granskning.
6. Koppla in extern hotdatakälla först efter kostnads- och integritetsgodkännande.
7. Testa mobil, desktop, svenska och engelska samt befintliga annonser och importflöden.
8. Aktivera stegvis efter test; ingen automatisk produktionsändring innan säkerhets- och regressionskontroller är godkända.

## Acceptanskriterier
- Vanliga legitima företagslänkar fungerar.
- Icke-http(s), localhost, privata nät, reserverade adresser och misstänkta omdirigeringar blockeras eller sätts i karantän.
- Oklara externa kontrollresultat ger inte en grön verifieringsstatus.
- En verifieringssymbol förklarar vad som faktiskt har kontrollerats.
- Användare kan rapportera annons/företag/länk och admin kan granska samt dokumentera beslut.
- Feedimport kräver rättighetsunderlag, käll-ID och borttagningssynk.
- Inga befintliga annonser, inloggningar, konton eller partnerflöden bryts.
- Inga kostnader eller betalda externa tjänster introduceras utan uttryckligt godkännande.

## Viktig avgränsning
Det här dokumentet är en produkt- och säkerhetsspecifikation. Det innebär inte att kontrollerna redan är implementerade eller att externa webbplatser har säkerhetsgranskats.