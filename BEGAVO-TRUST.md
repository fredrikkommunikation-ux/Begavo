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

## Första tekniska nulägeskontrollen (22 december 2026)
Read-only-granskning av det anslutna Supabase-projektet och befintliga Edge Functions visar att BEGAVO redan har flera delar som TRUST ska återanvända:

- `public.begavo_external_ads` innehåller 582 externa annonser och har redan `source_key`, `external_id`, `source_url`, `permission_confirmed` och `permission_reference`. Utöka och säkra detta flöde; skapa inte en ny extern annonsdatabas.
- `public.begavo_business_profiles` har redan `org_number`, `website` och `verification_status`. Granska befintliga statusvärden och behörigheter innan de ändras.
- `public.begavo_reports`, `public.ad_reports`, `public.user_reports` och `public.begavo_security_logs` finns redan med RLS aktiverat. Återanvänd lämplig rapportering och loggning efter policygranskning.
- Edge Function `begavo-moderate-ad` finns och använder inloggningskontroll, innehållsmoderering och manuell granskning vid osäkerhet.
- `begavo-universal-feed-pull` innehåller redan HTTPS-/DNS-kontroller för feedvärdar, begränsningar mot privata adresser och manuell redirect-hantering. Detta är en befintlig skyddsnivå, inte bevis för att alla importvägar är säkra.

### Säkerhetsfynd att prioritera
Supabase Security Advisor rapporterade vid kontrollen:
- Två publikt körbara `SECURITY DEFINER`-funktioner.
- 22 `SECURITY DEFINER`-funktioner som kan köras av inloggade användare.
- Läckta/lösenord som förekommit i kända dataläckor kontrolleras inte i Auth eftersom skyddet är avstängt.
- Tillägget `pg_trgm` ligger i schemat `public`.

Dessa varningar är inte automatiskt bevis på exploaterbar sårbarhet; varje funktion behöver granskas mot avsedd behörighet innan något ändras. Stäng inte av funktioner eller ändra RLS brett utan att kontrollera beroenden och testa befintliga flöden.

### Nästa tekniska steg
1. Läs RLS-policyer och SQL-definitioner för företagsprofiler, externa annonser, rapporter och säkerhetsloggar.
2. Granska alla externa feed-ingångar var för sig; skydd i en importerare innebär inte att övriga importerare har samma skydd.
3. Bygg en gemensam, serverbaserad URL-kontroll som används av varje relevant importväg och av länkar som läggs till manuellt.
4. Lägg till granskningsflöde för företag och destinationer med minsta möjliga schemaändring.
5. Åtgärda befintliga Security Advisor-varningar separat och först efter verifierad funktionsgranskning.

*Kontrollen ovan läste endast metadata, funktionskod och säkerhetsråd. Inga produktionsdata, policies, tabeller eller funktioner ändrades.*

### Fördjupad kontroll av åtkomst och Feedflock (22 december 2026)
- RLS på `begavo_business_profiles` ger i nuläget ägaren åtkomst till sin egen profil. Det är bra för integriteten, men betyder att offentlig visning av verifieringsstatus måste ske genom en separat, begränsad och avsiktlig lösning – inte genom att öppna hela profiltabellen.
- RLS på `begavo_external_ads` visar publikt endast rader med `status='approved'`, `permission_confirmed=true` och giltigt publicerings-/utgångsdatum.
- Feedflock-ingången kräver en aktiv feednyckel och uttrycklig rättighetsbekräftelse. Den kontrollerar dock i nuläget att käll-URL är HTTP eller HTTPS och sätter importerade rader direkt till `approved`. Det innebär att en HTTPS-länk kan vara formellt giltig utan att vara säker eller tillhöra det företag som anges. Den vägen behöver få serverbaserad URL-/domänkontroll och karantän eller en tydlig godkännandeprocess innan fler externa källor ansluts.
- Handlarflödesimporten använder redan HTTPS och DNS-kontroller samt blockerar omdirigeringar. Den kontrollen ska återanvändas som gemensam säkerhetskomponent där det är lämpligt, inte kopieras i flera varianter.
- Företagsprofilerna har ägarstyrd RLS; verifieringskontroll och offentlig verifieringsbadge måste därför separeras från privata kontaktuppgifter och interna granskningsunderlag.

**Prioriterad åtgärd:** granska Feedflock-statusflödet och eventuella befintliga adminfunktioner för externa annonser innan ändring. Målet är att nya inkommande poster inte blir publika enbart för att en giltig URL och en rättighetsreferens skickats in.