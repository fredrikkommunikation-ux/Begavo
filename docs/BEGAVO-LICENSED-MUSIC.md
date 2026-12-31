# BEGAVO Studio — licensierad musikmodul

## Status
Isolerad första implementation. Befintlig Neural Director-sida och renderingskod är orörda. Modulen är inte aktiverad i befintliga studion och visar inga låtar förrän leverantör har godkänt BEGAVO:s användningsfall och backend har konfigurerats.

## Rekommenderad leverantör att utvärdera: Soundstripe
Soundstripe beskriver en plattforms-API med sökning, metadata, förhandslyssning och nedladdning där licensiering sker på API-nivå. API-villkoren kräver bland annat CDN-leverans, hantering av slutanvändarvillkor och att högupplösta ljudfiler/API-nycklar hålls på serversidan.
- https://www.soundstripe.com/api
- https://www.soundstripe.com/api-terms-of-use
- https://docs.soundstripe.com/docs/integrating-soundstripes-content-into-your-application

Detta innebär INTE att BEGAVO redan har licens. Soundstripe måste skriftligen bekräfta att BEGAVO:s användning omfattas: kommersiella produktannonser, exporterade videor, användarnas publicering på externa plattformar, territorier, gratis användare och volymer.

Feed.fm:s publika villkor begränsar synkronisering av API-innehåll med extern video utan separat skriftligt medgivande. Det används därför inte som standard för denna exportfunktion.

## Backend-kontrakt
Frontend frågar endast BEGAVO:s egen server:
GET /api/music/catalog/search?q=<artist eller låttitel>

Exempelsvar:
{
  "tracks": [{
    "id": "provider-track-id",
    "title": "Track title",
    "artist": "Artist",
    "previewUrl": "https://provider-cdn.example/preview.mp3",
    "license": {
      "status": "cleared",
      "sync": true,
      "videoExport": true,
      "territories": ["SE"],
      "allowedDestinations": ["commercial-video", "social-platforms"]
    }
  }]
}

Frontend avvisar resultat utan status cleared, sync true, videoExport true och HTTPS-förhandslyssning. Backend måste verifiera rättigheterna igen vid export; frontend-kontrollen är inte en säkerhetsgräns.

När användaren väljer låt skickas bara trackId, titel och artist i eventet begavo-music-selected. Exportmotorn ska skicka trackId till BEGAVO-backend, som hämtar godkänd ljudfil enligt leverantörens regler och bygger in den i projektet. Skicka aldrig API-nycklar eller permanenta ljudfiler till webbläsaren.

## Säker aktivering
1. Inget abonnemang, köp eller betalt avtal utan ägarens uttryckliga godkännande.
2. Få skriftligt besked om synkronisering, export, kommersiell reklam, användarpublicering och alla aktuella länder.
3. Konfigurera leverantörsnycklar som serverhemligheter.
4. Implementera backend-sökning, licensmetadata, rättighetskontroll vid export, attribution och rapportering.
5. Testa på separat testmiljö. Aktivera inte i ordinarie studio förrän testerna passerat.
6. Om rättigheter eller katalog saknas ska funktionen visa att katalogen inte är ansluten och låta videoflödet fortsätta utan musik.

## Frontend
Efter att backend-kontraktet implementerats kan sidan ladda /neural-music-picker.js och använda elementet <begavo-music-picker></begavo-music-picker>. Lyssna på begavo-music-selected för att koppla ett valt spår till exportmotorn.
