# BEGAVO – kravregister

Detta register sparar överenskomna produktkrav. Ett krav är inte klart förrän det är implementerat och testat.

## Annonser – bilder
- Bilder ska visas stora och tydliga direkt i annonsflödet, inte som små miniatyrer.
- Bildytan ska vara responsiv och fungera på mobil och dator.
- Bildförhållandet ska bevaras; motiv ska inte kapas på ett sätt som döljer viktig information.
- Tryck/klick på en annonsbild öppnar en stor helskärmsvisning/lightbox.
- Om en annons har flera bilder ska användaren kunna bläddra framåt och bakåt mellan dem.
- Varje bild ska gå att förstora.
- Annonsformuläret ska stödja flera bilder per annons och visa tydlig förhandsgranskning före publicering.

Status: Överenskommet krav – ännu inte verifierat i den senast publicerade versionen.

## Versionsskydd
- Varje lyckad publicering arkiveras med datum, commit-SHA, workflow-ID, filförteckning och testresultat.
- Föregående fungerande version ska finnas kvar som återställningspunkt.
- Ingen publicering får ersätta funktionsrik kod utan jämförelse och kontroll.
- Krav får inte markeras som klara förrän de är testade i den publicerade miljön.
