# BEGAVO – Stripe för annonsavgifter: separat, låst testförberedelse

## Vad som har implementerats
- Servermodul med explicit sandbox-lås. Endast testnycklar (sk_test_ eller rk_test_) accepteras, och bara en separat HTTPS-testmiljö. Inga nätverksanrop sker vid laddning.
- Enbart syntetiska testannonser som ägs av användaren; priset kommer från en betrodd serverpolicy i ören. Adminens prisutkast från PR #184 är inte en aktiv betalningspolicy. Ej bestämt är aldrig samma sak som gratis.
- Engångsbetalning via Stripe Checkout. Stabil idempotensnyckel per order, verifierade belopp/valuta/metadata och Stripe-testlänkar. Ingen aktiv publik checkout finns.
- Webhookverifiering på originalmeddelandet (HMAC SHA-256, tidsfönster, testläge). Verifierad händelse hämtar aktuell Checkout-status från Stripe; en webbläsarredirect kan aldrig markera betalt. Betalt kan inte nedgraderas av en sen misslyckad/utgången händelse.
- Ekonomi: utkast till avstämningspost med brutto, Stripes faktiska avgift, saldoeffekt netto, datum och unik saldotransaktionsreferens. CSV med svensk decimal och semikolon, märkt TEST, kan öppnas i Excel. Det är inte ett bankutbetalningskvitto, en bokförd verifikation eller momsberäkning.

## Säker driftgräns
Servermodulen ligger utanför publicerade site-filer; den har ingen HTTP-route, inget anrop från startsidan, ingen schemaläggning och ingen aktivering av Stripe. Det finns ingen live-kodväg. Ingenting skrivs till Supabase, Stripe eller ekonomipanelen av testerna. Det gamla Stripe-flödet för fordonsfrågor, annonser, videogalleri, sponsring och donationer lämnas orörda.

## Nästa integration i riktig testmiljö
1. Fredrik skapar eller väljer separat Stripe-sandbox efter att ha godkänt tjänsten. Lägg endast dess servernyckel och webhook-signaturhemlighet i en skyddad serverhemlighetshanterare; aldrig i GitHub, webbläsaren eller chatten. Verifiera betalvillkor och bankkonto direkt hos Stripe. Inget live-konto ansluts här.
2. Skapa isolerat testlager med unika order-, Checkout-session- och event-/saldotransaktions-ID:n. Ingen FK eller trigger till de riktiga annonserna. Backend måste läsa den syntetiska annonsens ägare och priset själv, begränsa anropsfrekvensen och skapa/låsa ordern atomärt. Håll en aktiv session per testorder. Spara session-ID innan URL lämnas ut; behåll idempotensnyckeln och hantera oklara anrop så dubbla betalningar aldrig uppstår.
3. Validera Stripe SDK/webhook-version i aktuell testmiljö. Webhooken måste använda rå request-body utan modifiering. Persistens: spara unikt event-ID och orderuppdatering i samma DB-transaktion, med lås/jämförelse av föregående status. Repetera vid konflikt och returnera framgång först när transaktionen skrivits. Kör även samtidiga, dubbla, försenade, misslyckade och avbrutna testbetalningar.
4. Ekonomi: den befintliga tabellen begavo_finance_transactions kräver company_id, transaction_date, description, amount, currency, transaction_type, source och kan bära external_reference. Visa testposterna separat; importera aldrig testposter till verkliga företagets transaktioner eller verifikationer. För live när det uttryckligen godkänts: bind rätt företags-ID på servern, unikt index på företag/källa/extern referens, separerad Stripe-clearing mot bankutbetalningar, full avstämning av återbetalningar, tvister och valutaväxling. Moms, kontoplan och verifikationer beslutas efter företagsregistrering och korrekt redovisningsupplägg. Netto är inte nödvändigtvis utbetalt till banken. Inga antagna avgiftssatser.
5. Ingen verklig betalning eller publiceringsspärr innan företagsregistrering, godkänd betaltjänst/avgiftsvillkor, verifierat utbetalningskonto, test av mobilflödet, regelrätt bokföringshantering samt Fredriks uttryckliga godkännande. Då måste separat live-implementation granskas; denna modul kan inte aktivera live.

## Test
Kör: `node --test tests/ad-stripe-sandbox.test.mjs`

Tio automatiserade tester kör med mockade Stripe-svar och syntetiska signaturer. De verifierar bland annat ägarskap, priskälla, testnyckellås, idempotensnyckel, felbelopp, förfalskad signatur, fel valuta, sena händelser och avstämning. Faktisk Stripe-sandbox, autentiserad endpoint, transaktionssäker DB-persistens, full ekonomiimport samt PDF/XLSX är inte anslutna eller verifierade.

## Officiella API-referenser
- https://docs.stripe.com/api/checkout/sessions/create
- https://docs.stripe.com/api/idempotent_requests
- https://docs.stripe.com/keys
- https://docs.stripe.com/webhooks/signature
- https://docs.stripe.com/api/balance_transactions/object
