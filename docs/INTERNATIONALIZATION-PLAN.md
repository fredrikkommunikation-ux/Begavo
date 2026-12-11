# BEGAVO – internationell grund (förberedelse)

Status: planeringsunderlag. Sverige är fortsatt enda aktiva marknad. Den här filen aktiverar inte nya länder och ändrar inte webbplatsens beteende.

## Principer

- Separera **land/marknad** från **språk**. Land styr marknadsregler, valuta, tillgängliga kategorier och marknadsstatus. Språk styr gränssnittstexter.
- Besökaren ska kunna välja land och språk manuellt. Ett manuellt val ska väga tyngre än automatisk språkföreslagning.
- Föreslå språk från webbläsarens språkpreferens, men tvinga aldrig en omdirigering som hindrar besökaren från att välja själv.
- Använd inte exakt position för att avgöra land. Om land behöver föreslås ska det ske med en tydlig, frivillig kontroll eller med en integritetsvänlig metod som granskas separat.
- Saknade översättningar ska falla tillbaka till svenska under utveckling, men en marknad får inte lanseras med ofullständiga obligatoriska juridiska texter.
- Ingen landsspecifik funktion eller annonsering blir aktiv innan landets granskningsstatus är godkänd.

## Föreslagen teknisk modell

### Marknad
Varje marknad får en stabil ISO 3166-1 alpha-2 landskod, exempelvis `SE`.

Föreslagna fält:
- `countryCode`: ISO-landskod.
- `marketStatus`: `preparing`, `review_required`, `approved`, `active` eller `paused`.
- `defaultLocale`: marknadens föreslagna språk.
- `supportedLocales`: språk som faktiskt har granskats och översatts.
- `currency`: ISO 4217-valutakod.
- `legalReviewDate`: datum för senaste juridiska granskning.
- `legalReviewSources`: officiella källor och dokumenterade bedömningar.
- `countryCode` ska även kopplas till varje annons så att annonsens marknad är tydlig och inte härleds från språk eller besökarens plats.
- Varje annons ska behålla sitt ursprungliga land även när den visas i en sökning över flera aktiva marknader.
- Pris ska lagras tillsammans med en uttrycklig valutakod (ISO 4217); visa inte en annons i en annan valuta utan tydlig omräkning och markering.
- Befintliga annonser ska migreras till `SE` som standard endast efter kontroll av befintliga data; ingen annons får tappas bort eller ändras i pris.

### Språk
Använd BCP 47-taggar, exempelvis `sv-SE`, `en-GB` och `en-US`. Språk får inte antas vara samma sak som land.

### Valordning
1. Besökarens sparade manuella språkval.
2. Besökarens sparade manuella landval.
3. Webbläsarens språkpreferens som ett förslag.
4. Svensk standard tills marknadsval har implementerats och testats.

## Juridisk kontroll före aktivering

Varje land ska granskas separat, med datum och officiella källor, för:
- regler för digitala marknadsplatser och plattformsansvar
- konsumenträtt, distansavtal och information före köp
- privatpersoner kontra näringsidkare, skatt och eventuell rapportering
- fordonsannonser, fordonsregistrering, ägarbyte, import/export och säkerhetskrav
- förbjudna eller begränsade varor, produktsäkerhet och återkallelser
- personuppgifter, cookies, lagring och internationella dataöverföringar
- moderering, anmälan av olagligt innehåll och myndighetskrav
- språkkrav, användarvillkor, integritetstexter och kundsupport

En marknad får status `active` först när samtliga tillämpliga krav är dokumenterade och ansvarig granskare har godkänt lanseringen. Vid osäkerhet ska status vara `review_required`, inte aktiv.

## Rekommenderad genomförandeordning

Innan annonser kan blandas mellan länder måste sökningen filtrera på annonsens `countryCode` och marknadens status. Ett val som ”Alla öppna länder” får bara omfatta marknader med status `active`. Landväljaren på startsidan är i första steget endast en förberedande kontroll: Sverige är valbart och övriga länder visas som kommande, ej valbara marknader.

1. Inventera befintlig frontend, Supabase-tabeller, autentisering, e-post och lagring för antaganden om Sverige/svenska/SEK.
2. Bestäm var marknad och språk ska lagras utan att störa befintliga svenska användarkonton eller annonser.
3. Lägg till språkresurser och en synlig manuell språk-/landväljare i en separat utvecklingsgren.
4. Testa svensk funktionalitet oförändrad innan någon ändring slås samman.
5. Ta fram en prioriteringslista för länder och gör juridisk kontroll land för land.
6. Aktivera endast uttryckligen godkända marknader.

## Säkerhets- och kostnadsgränser

- Ingen ändring av produktionsmiljön genom denna plan.
- Ingen ny betaltjänst, prenumeration eller uppgradering utan uttryckligt godkännande.
- Samla inte in mer persondata än vad som är nödvändigt.
- Ingen garanti om juridisk efterlevnad utan aktuell, landsspecifik granskning.

## Första marknadsstatus

| Land | Kod | Språk | Status |
|---|---|---|---|
| Sverige | SE | sv-SE | active (befintlig marknad) |
| Övriga länder | – | – | preparing – ej öppna |
