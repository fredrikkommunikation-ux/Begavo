# BEGAVO – inventering av tidigare funktioner

Inventeringen är gjord genom jämförelse av den tidigare funktionsrika `index.html` (268 544 tecken) med den publicerade startsidan (227 336 tecken) den 2026-12-06.

**Viktigt:** Förekomst av kod, HTML-element eller databasreferenser bevisar inte att funktionen fungerar i produktion. Alla punkter måste testas innan status ändras till verifierad.

## Moduler som finns i den tidigare funktionsrika koden

| Modul | Spår i koden | Status |
|---|---|---|
| Inloggning och registrering | auth-modal, lösenordsflöde, BankID-knappar | Återställ/testa |
| Skapa annons | annonsformulär, bilder, specifikationer | Återställ/testa |
| Mina annonser | användarens annonslista och hantering | Återställ/testa |
| Sökning och filter | fritext, prisintervall, län, ort, kategori, sortering | Återställ/testa |
| Sparade sökningar | spara och ta bort sökningar | Återställ/testa |
| Favoriter | favoritfunktion | Återställ/testa |
| Meddelanden | inkorg och meddelandeflöde | Återställ/testa |
| Aviseringar | notifieringstabell och UI | Återställ/testa |
| Annonsdetaljer | detaljvy och bildvisning | Återställ/testa |
| Bildgalleri | flera bilder, lightbox, föregående/nästa | Återställ/testa |
| Företagskonto | företagsprofil och företagsformulär | Återställ/testa |
| Adminpanel | granskningskö, publicerade annonser, admininställningar, anteckningar | Återställ/testa |
| Fordonsexperten | fråga, bild, svar och källor | Återställ/testa |
| Regeluppdateringar | regelbevakning och källstatus | Återställ/testa |
| Ekonomi | företagsuppgifter, kontoplan, verifikationer, fakturor, rapporter | Återställ/testa |
| Personal och lön | anställda, lönekörningar, lönerader | Återställ/testa |
| Tidrapportering | arbetstid, övertid, frånvaro | Återställ/testa |
| Export och utskrift | SIE-export och utskriftsrapporter | Återställ/testa |

## Databastabeller som den äldre koden refererar till

`annonser`, `begavo_favorites_v2`, `begavo_messages_v2`, `begavo_notifications_v2`, `begavo_admin_settings`, `begavo_admin_notes`, `begavo_business_profiles`, `begavo_companies`, `begavo_accounts`, `begavo_vouchers`, `begavo_reminders`, `begavo_invoices`, `begavo_company_handbook_register`, `begavo_obligations`, `begavo_voucher_lines`, `begavo_employees`, `begavo_payroll_runs`, `begavo_time_entries`, `begavo_employee_absences`, `begavo_payroll_lines`.

## Annonsbilder – krav
- Stora och tydliga bilder i annonsflödet.
- Bevara bildens proportioner; undvik beskärning som döljer motivet.
- Klicka för stor helskärmsvisning.
- Bläddra mellan bilder i samma annons.
- Flera bilder med förhandsgranskning vid uppladdning.
- Fullt responsivt på mobil och dator.

## Skillnader i den publicerade startsidan

Den senaste publicerade filen saknar i jämförelsen tydliga spår av:
- Ekonomi- och bokföringsmodulen.
- Personal-, löne- och tidrapporteringsmodulen.
- BankID-flöden och fordons-/annonsformulärets utökade funktioner.
- Avancerade sökfilter, sparade sökningar och regeluppdateringar.
- Företagskonton.

## Återställningsordning

1. Bevara den senaste kolfiberdesignen som separat designkälla.
2. Återför moduler från den frysta funktionsrika grenen, en modul i taget.
3. Kontrollera Supabase-tabeller, RLS och lagringspolicyer innan anslutning.
4. Kör tester för inloggning, skapa/redigera annons, sökning, bilder, meddelanden och admin.
5. Kontrollera mobilvisning och stora annonsbilder.
6. Skapa versionsarkiv och publicera först när testerna passerar.
