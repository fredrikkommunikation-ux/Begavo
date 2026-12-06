# BEGAVO – ekonomi, bokföring och lön: teknisk genomgång
Datum: 2026-12-06
Branch: integration/restore-features-2026-12-06

## Återställd grund
Utvecklingsgrenen har återställts från den sparade funktionsrika baslinjen. Den innehåller nu åter:
- Företagskonto och företagsuppgifter.
- Kontoplan, verifikationer och konteringsrader.
- Resultat- och balansrapport, momsöversikt och SIE4-export.
- Kund- och leverantörsfakturaregister.
- Påminnelser och återkommande redovisningsåtaganden.
- Personalregister, lönekörningar, lönerader, tidrapporter och frånvaro.
- Personal-/BankID-flöde.
- Annonsfilter, sparade sökningar och bildvisare.
- Originalemblemet inlagt som synlig reservlogga i sidhuvudet.

Detta är en kodinventering, inte ett påstående om att alla flöden är färdigtestade eller juridiskt godkända.

## Databaskontroll
Supabase-projektet sgbtdwfiijfwfykolobn svarade ACTIVE_HEALTHY.
Följande ekonomitabeller finns och har RLS aktiverat:
- begavo_companies
- begavo_accounts
- begavo_vouchers
- begavo_voucher_lines
- begavo_invoices
- begavo_reminders
- begavo_obligations
- begavo_employees
- begavo_payroll_runs
- begavo_payroll_lines
- begavo_time_entries
- begavo_employee_absences
- begavo_company_handbook_register

Policyinventering visar ägarbegränsningar på dessa tabeller. Personal-, tid-, frånvaro- och löneflöden kräver dessutom BankID-flagga i app_metadata. Ekonomitabellerna har separata ägarpolicyer. Policydetaljer måste granskas tillsammans med varje faktisk operation innan ändringar görs.

## Kända luckor som måste lösas före skarp drift
1. Fakturadelen är uttryckligen ett register i nuläget. Fakturautskick, komplett fakturaflöde, momsrapportering och bankkoppling är inte färdigbyggda.
2. Löneberäkningen skapar utkast och varnar för att övertid/OB-tillägg inte ingår. Månadslön, frånvaro, semester, sjuklön, skatteavdrag och arbetsgivaravgifter måste verifieras mot rätt avtal och aktuella svenska regler innan användning.
3. Bokföringsrapporterna bygger på bokförda verifikationer. Ingående balanser, periodiseringar, rättelser, momsavstämning och fullständig SIE4-kompatibilitet måste verifieras.
4. Ekonomitabellernas RLS är aktiverad. Det krävs ändå operationstester för ägarskap, BankID, företagstillhörighet och skydd mot åtkomst mellan företag.
5. Ingen uppgift om bokförings- eller lönemodulen ska marknadsföras som certifierad, laggranskad eller färdig för myndighetsinlämning innan oberoende kontroll är gjord.

## Arbetsordning
1. Bevara denna funktionsrika kodbas och originaldesignen.
2. Gå igenom varje ekonomiformulär och koppla varje knapp till korrekt databasoperation.
3. Testa dubbel bokföring: varje verifikation ska balansera, låst/bokförd verifikation ska inte kunna ändras tyst, rättelser ska ske spårbart.
4. Testa kontoplan, rapporter, moms och SIE4 mot definierade testfall.
5. Testa lön med testanställda och kända kontrollvärden; håll utbetalning och skattedeklaration avstängda tills beräkningarna verifierats.
6. Testa RLS med två separata testägare så att företag, löner, personal och bokföring aldrig kan läsas eller ändras mellan konton.
7. Publicera inte som färdig produkt förrän dessa kontroller passerat.

## Säkerhetsprincip
Inga befintliga data, tabeller, policyer eller tidigare fungerande versioner ska raderas eller skrivas över som del av denna genomgång. Ändringar ska göras stegvis, granskas och gå att återställa.
