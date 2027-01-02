import fs from "node:fs";
import path from "node:path";
const out = path.resolve("site");
const categories = [{"key":"jobs","sv":"Lediga jobb","svUrl":"lediga-jobb.html","labels":{"en":"Jobs and careers","de":"Jobs und Karriere","ar":"الوظائف والمسارات المهنية","fi":"Työpaikat ja ura","pl":"Praca i kariera","is":"Störf og starfsframi","uk":"Робота та кар’єра"},"desc":{"en":"Find job vacancies and specialist roles on BEGAVO, including healthcare, technology, engineering and skilled professions. Check qualifications, location and application details in each listing.","de":"Finden Sie Stellenangebote und Fachpositionen auf BEGAVO, unter anderem im Gesundheitswesen, in Technik, Ingenieurwesen und qualifizierten Berufen. Prüfen Sie Qualifikationen, Standort und Bewerbungshinweise in jeder Anzeige.","ar":"اكتشف الوظائف الشاغرة والوظائف التخصصية على BEGAVO، بما في ذلك الرعاية الصحية والتكنولوجيا والهندسة والمهن المتخصصة. تحقق من المؤهلات والموقع وتفاصيل التقديم في كل إعلان.","fi":"Löydä BEGAVOsta avoimia työpaikkoja ja asiantuntijatehtäviä esimerkiksi terveydenhuollossa, tekniikassa, insinöörialoilla ja ammateissa. Tarkista kunkin ilmoituksen pätevyysvaatimukset, sijainti ja hakuohjeet.","pl":"Znajdź oferty pracy i stanowiska specjalistyczne na BEGAVO, między innymi w ochronie zdrowia, technologii, inżynierii i zawodach wykwalifikowanych. Sprawdź wymagania, lokalizację i sposób aplikowania w każdym ogłoszeniu.","is":"Finndu laus störf og sérfræðistörf á BEGAVO, meðal annars í heilbrigðisþjónustu, tækni, verkfræði og sérhæfðum starfsgreinum. Kynntu þér hæfniskröfur, staðsetningu og umsóknarferli í hverri auglýsingu.","uk":"Знаходьте вакансії та спеціалізовані посади на BEGAVO, зокрема у сфері охорони здоров’я, технологій, інженерії та кваліфікованих професій. Перевіряйте вимоги, місце роботи та спосіб подання заявки в кожному оголошенні."}},{"key":"cars","sv":"Bilar","svUrl":"begagnade-bilar.html","labels":{"en":"Used cars","de":"Gebrauchtwagen","ar":"سيارات مستعملة","fi":"Käytetyt autot","pl":"Używane samochody","is":"Notaðir bílar","uk":"Вживані автомобілі"},"desc":{"en":"Explore used cars on BEGAVO. Compare makes, models, mileage and vehicle details in listings published by sellers.","de":"Finden Sie Anzeigen für Gebrauchtwagen auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات سيارات مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt autot-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane samochody na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaðir bílar. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані автомобілі. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"motorcycles","sv":"MC","svUrl":"begagnade-motorcyklar.html","labels":{"en":"Used motorcycles","de":"Gebrauchte Motorräder","ar":"دراجات نارية مستعملة","fi":"Käytetyt moottoripyörät","pl":"Używane motocykle","is":"Notuð mótorhjól","uk":"Вживані мотоцикли"},"desc":{"en":"Discover used motorcycles on BEGAVO, from everyday bikes to touring and leisure models. Check each seller’s listing for condition and details.","de":"Finden Sie Anzeigen für Gebrauchte Motorräder auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات دراجات نارية مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt moottoripyörät-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane motocykle na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð mótorhjól. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані мотоцикли. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"mopeds","sv":"Mopeder","svUrl":"begagnade-mopeder.html","labels":{"en":"Used mopeds","de":"Gebrauchte Mopeds","ar":"دراجات صغيرة مستعملة","fi":"Käytetyt mopot","pl":"Używane motorowery","is":"Notuð bifhjól","uk":"Вживані мопеди"},"desc":{"en":"Find second-hand mopeds on BEGAVO. Review model, condition, mileage and important vehicle information before contacting a seller.","de":"Finden Sie Anzeigen für Gebrauchte Mopeds auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات دراجات صغيرة مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt mopot-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane motorowery na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð bifhjól. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані мопеди. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"electric-scooters","sv":"Elsparkcyklar","svUrl":"begagnade-elsparkcyklar.html","labels":{"en":"Used electric scooters","de":"Gebrauchte E-Scooter","ar":"سكوترات كهربائية مستعملة","fi":"Käytetyt sähköpotkulaudat","pl":"Używane hulajnogi elektryczne","is":"Notuð rafhlaupahjól","uk":"Вживані електросамокати"},"desc":{"en":"Browse used electric scooters on BEGAVO. Compare model, battery information, condition and included accessories in each listing.","de":"Finden Sie Anzeigen für Gebrauchte E-Scooter auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات سكوترات كهربائية مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt sähköpotkulaudat-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane hulajnogi elektryczne na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð rafhlaupahjól. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані електросамокати. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"a-tractors","sv":"A-traktorer","svUrl":"a-traktorer.html","labels":{"en":"A-tractors","de":"A-Traktoren","ar":"جرارات A","fi":"A-traktorit","pl":"Ciągniki A","is":"A-dráttarvélar","uk":"A-трактори"},"desc":{"en":"Explore A-tractors on BEGAVO. Check vehicle details, condition and relevant registration information in each seller’s advertisement.","de":"Finden Sie Anzeigen für A-Traktoren auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات جرارات A على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn A-traktorit-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Ciągniki A na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir A-dráttarvélar. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: A-трактори. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"motorhomes","sv":"Husbilar","svUrl":"begagnade-husbilar.html","labels":{"en":"Used motorhomes","de":"Gebrauchte Wohnmobile","ar":"بيوت متنقلة مستعملة","fi":"Käytetyt matkailuautot","pl":"Używane kampery","is":"Notaðir húsbílar","uk":"Вживані автобудинки"},"desc":{"en":"Discover used motorhomes on BEGAVO. Compare layout, mileage, equipment and condition, and review each listing for seller details.","de":"Finden Sie Anzeigen für Gebrauchte Wohnmobile auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات بيوت متنقلة مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt matkailuautot-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane kampery na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaðir húsbílar. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані автобудинки. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"caravans","sv":"Husvagnar","svUrl":"begagnade-husvagnar.html","labels":{"en":"Used caravans","de":"Gebrauchte Wohnwagen","ar":"قوافل سكنية مستعملة","fi":"Käytetyt asuntovaunut","pl":"Używane przyczepy kempingowe","is":"Notuð hjólhýsi","uk":"Вживані каравани"},"desc":{"en":"Browse second-hand caravans on BEGAVO. Compare sleeping capacity, layout, equipment and condition using the information in each listing.","de":"Finden Sie Anzeigen für Gebrauchte Wohnwagen auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات قوافل سكنية مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt asuntovaunut-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane przyczepy kempingowe na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð hjólhýsi. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані каравани. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"trailers","sv":"Släp","svUrl":"begagnade-slap.html","labels":{"en":"Used trailers","de":"Gebrauchte Anhänger","ar":"مقطورات مستعملة","fi":"Käytetyt perävaunut","pl":"Używane przyczepy","is":"Notaðir eftirvagnar","uk":"Вживані причепи"},"desc":{"en":"Find used trailers on BEGAVO. Check dimensions, load capacity, condition and other specifications provided by the seller.","de":"Finden Sie Anzeigen für Gebrauchte Anhänger auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات مقطورات مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt perävaunut-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane przyczepy na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaðir eftirvagnar. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані причепи. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"tools","sv":"Verktyg","svUrl":"begagnade-verktyg.html","labels":{"en":"Used tools","de":"Gebrauchte Werkzeuge","ar":"أدوات مستعملة","fi":"Käytetyt työkalut","pl":"Używane narzędzia","is":"Notuð verkfæri","uk":"Вживані інструменти"},"desc":{"en":"Discover second-hand tools on BEGAVO, including hand tools and power tools. Check brand, model, condition and included accessories.","de":"Finden Sie Anzeigen für Gebrauchte Werkzeuge auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات أدوات مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt työkalut-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane narzędzia na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð verkfæri. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані інструменти. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"electronics","sv":"Elektronik","svUrl":"begagnad-elektronik.html","labels":{"en":"Used electronics","de":"Gebrauchte Elektronik","ar":"إلكترونيات مستعملة","fi":"Käytetty elektroniikka","pl":"Używana elektronika","is":"Notuð raftæki","uk":"Вживана електроніка"},"desc":{"en":"Browse used electronics on BEGAVO. Review product model, functionality, condition and included accessories before arranging a purchase.","de":"Finden Sie Anzeigen für Gebrauchte Elektronik auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات إلكترونيات مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetty elektroniikka-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używana elektronika na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð raftæki. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживана електроніка. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"clothing-shoes","sv":"Kläder & skor","svUrl":"begagnade-klader-skor.html","labels":{"en":"Used clothing and shoes","de":"Secondhand-Kleidung und Schuhe","ar":"ملابس وأحذية مستعملة","fi":"Käytetyt vaatteet ja kengät","pl":"Używana odzież i obuwie","is":"Notuð föt og skór","uk":"Вживаний одяг і взуття"},"desc":{"en":"Explore pre-owned clothing and shoes on BEGAVO. Check sizes, brand, condition and item details in each seller’s listing.","de":"Finden Sie Anzeigen für Secondhand-Kleidung und Schuhe auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات ملابس وأحذية مستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt vaatteet ja kengät-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używana odzież i obuwie na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notuð föt og skór. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживаний одяг і взуття. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"home-interior","sv":"Hem & inredning","svUrl":"begagnad-hem-inredning.html","labels":{"en":"Second-hand home and interior","de":"Secondhand für Haus und Einrichtung","ar":"المنزل والديكور المستعمل","fi":"Käytetyt kodin tavarat ja sisustus","pl":"Używane wyposażenie domu i wnętrza","is":"Notaðir heimilishlutir og innréttingar","uk":"Вживані товари для дому та інтер’єру"},"desc":{"en":"Discover second-hand home and interior items on BEGAVO, from furniture to household goods. Review dimensions and condition in each listing.","de":"Finden Sie Anzeigen für Secondhand für Haus und Einrichtung auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات المنزل والديكور المستعمل على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt kodin tavarat ja sisustus-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane wyposażenie domu i wnętrza na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaðir heimilishlutir og innréttingar. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані товари для дому та інтер’єру. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"leisure-sports","sv":"Fritid & sport","svUrl":"begagnad-fritid-sport.html","labels":{"en":"Second-hand leisure and sports","de":"Secondhand für Freizeit und Sport","ar":"الترفيه والرياضة المستعملة","fi":"Käytetyt vapaa-ajan ja urheilun tuotteet","pl":"Używane artykuły rekreacyjne i sportowe","is":"Notaður útivistar- og íþróttabúnaður","uk":"Вживані товари для дозвілля та спорту"},"desc":{"en":"Browse used leisure and sports equipment on BEGAVO. Compare type, size, specifications and condition before contacting the seller.","de":"Finden Sie Anzeigen für Secondhand für Freizeit und Sport auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات الترفيه والرياضة المستعملة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt vapaa-ajan ja urheilun tuotteet-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane artykuły rekreacyjne i sportowe na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaður útivistar- og íþróttabúnaður. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані товари для дозвілля та спорту. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"children-family","sv":"Barn & familj","svUrl":"begagnade-barnartiklar.html","labels":{"en":"Second-hand children and family items","de":"Secondhand für Kinder und Familie","ar":"أغراض مستعملة للأطفال والعائلة","fi":"Käytetyt lasten ja perheen tuotteet","pl":"Używane artykuły dla dzieci i rodziny","is":"Notaðir munir fyrir börn og fjölskyldu","uk":"Вживані товари для дітей і сім’ї"},"desc":{"en":"Find pre-owned children’s and family items on BEGAVO. Check age or size suitability, condition and safety information in each listing.","de":"Finden Sie Anzeigen für Secondhand für Kinder und Familie auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات أغراض مستعملة للأطفال والعائلة على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Käytetyt lasten ja perheen tuotteet-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Używane artykuły dla dzieci i rodziny na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Notaðir munir fyrir börn og fjölskyldu. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Вживані товари для дітей і сім’ї. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}},{"key":"other-goods","sv":"Övrigt","svUrl":"begagnat-ovrigt.html","labels":{"en":"Other second-hand goods","de":"Weitere gebrauchte Waren","ar":"أغراض مستعملة أخرى","fi":"Muut käytetyt tavarat","pl":"Pozostałe używane przedmioty","is":"Aðrir notaðir munir","uk":"Інші вживані речі"},"desc":{"en":"Explore other second-hand goods on BEGAVO. Browse individual listings and check each item’s description, condition and seller information.","de":"Finden Sie Anzeigen für Weitere gebrauchte Waren auf BEGAVO. Das Angebot hängt davon ab, ob Verkäufer im ausgewählten Markt passende Artikel einstellen.","ar":"تصفح إعلانات أغراض مستعملة أخرى على BEGAVO. يعتمد توفر العروض على نشر البائعين إعلانات مناسبة في السوق المحدد.","fi":"Selaa BEGAVOn Muut käytetyt tavarat-ilmoituksia. Tarjonta riippuu siitä, julkaisevatko myyjät sopivia ilmoituksia valitulla markkina-alueella.","pl":"Przeglądaj ogłoszenia: Pozostałe używane przedmioty na BEGAVO. Dostępność zależy od tego, czy sprzedający publikują odpowiednie oferty na wybranym rynku.","is":"Skoðaðu BEGAVO-auglýsingar fyrir Aðrir notaðir munir. Framboðið ræðst af því hvort seljendur birta viðeigandi auglýsingar á völdum markaði.","uk":"Переглядайте оголошення BEGAVO: Інші вживані речі. Наявність пропозицій залежить від того, чи публікують продавці відповідні оголошення на вибраному ринку."}}];
const langs = {"en":{"name":"English","intro":"BEGAVO is a marketplace for used vehicles and second-hand goods. Choose a country market and browse listings when sellers publish them.","cta":"Browse listings","dir":"ltr"},"de":{"name":"Deutsch","intro":"BEGAVO ist ein Marktplatz für gebrauchte Fahrzeuge und Waren. Wählen Sie einen Ländermarkt und entdecken Sie Anzeigen, sobald Verkäufer dort Angebote veröffentlichen.","cta":"Anzeigen ansehen","dir":"ltr"},"ar":{"name":"العربية","intro":"BEGAVO سوق للمركبات والأغراض المستعملة. اختر سوق بلدك وتصفح الإعلانات عند نشر البائعين لعروضهم.","cta":"تصفح الإعلانات","dir":"rtl"},"fi":{"name":"Suomi","intro":"BEGAVO on käytettyjen ajoneuvojen ja tavaroiden markkinapaikka. Valitse maa ja selaa ilmoituksia, kun myyjät julkaisevat niitä.","cta":"Selaa ilmoituksia","dir":"ltr"},"pl":{"name":"Polski","intro":"BEGAVO to platforma ogłoszeń dotyczących używanych pojazdów i przedmiotów. Wybierz rynek kraju i przeglądaj oferty, gdy sprzedający je opublikują.","cta":"Przeglądaj ogłoszenia","dir":"ltr"},"is":{"name":"Íslenska","intro":"BEGAVO er markaðstorg fyrir notuð ökutæki og muni. Veldu landsmarkað og skoðaðu auglýsingar þegar seljendur birta þær.","cta":"Skoða auglýsingar","dir":"ltr"},"uk":{"name":"Українська","intro":"BEGAVO — майданчик оголошень про вживаний транспорт і речі. Оберіть ринок країни та переглядайте пропозиції, коли продавці їх публікують.","cta":"Переглянути оголошення","dir":"ltr"}};
const codes = Object.keys(langs);
const categoryFilters = {
  "cars": "Bil",
  "motorcycles": "MC",
  "mopeds": "Moped",
  "electric-scooters": "Elsparkcykel",
  "a-tractors": "A-traktor",
  "motorhomes": "Husbil",
  "caravans": "Husvagn",
  "trailers": "Släp",
  "tools": "Verktyg",
  "electronics": "Elektronik",
  "clothing-shoes": "Kläder",
  "home-interior": "Hem",
  "leisure-sports": "Fritid",
  "children-family": "Barn",
  "other-goods": "Övrigt"
};

// Keep Swedish and translated pages connected with reciprocal hreflang annotations.
// This is applied during both GitHub Pages and Cloudflare builds.
function setHreflangLinks(file, alternates) {
  if (!fs.existsSync(file)) return;
  let html = fs.readFileSync(file, "utf8");
  html = html.replace(/\s*<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g, "");
  const tags = alternates.map(item =>
    `<link rel="alternate" hreflang="${item.lang}" href="${item.url}">`
  ).join("\n");
  html = html.replace("</head>", `${tags}\n</head>`);
  fs.writeFileSync(file, html);
}

const homeAlternates = [
  { lang: "sv", url: "https://begavo.se/" },
  ...codes.map(code => ({ lang: code, url: `https://begavo.se/${code}/` })),
  { lang: "x-default", url: "https://begavo.se/" }
];
setHreflangLinks(path.join(out, "index.html"), homeAlternates);
for (const code of codes) {
  setHreflangLinks(path.join(out, code, "index.html"), homeAlternates);
}
const svAlternates = Object.fromEntries(categories.map(c => [c.key, c.svUrl]));
const esc = s => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const sitemapPath = path.join(out,"sitemap.xml");
let sitemap = fs.readFileSync(sitemapPath,"utf8");
const newUrls=["https://begavo.se/global-marketplace.html","https://begavo.se/lediga-jobb.html"];
for (const code of codes) {
  const lang = langs[code];
  const homePath = path.join(out,code,"index.html");
  if (fs.existsSync(homePath)) {
    let home = fs.readFileSync(homePath,"utf8");
    for (const cat of categories) {
      const href = `/${code}/${cat.key}/`;
      const old = new RegExp('href="/'+cat.svUrl.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"','g');
      home = home.replace(old,`href="${href}"`);
    }
    fs.writeFileSync(homePath,home);
  }
  for (const cat of categories) {
    const title = cat.labels[code] + " | BEGAVO";
    const description = cat.desc[code];
    const url = `https://begavo.se/${code}/${cat.key}/`;
    const categoryAlternates = [
      { lang: "sv", url: `https://begavo.se/${cat.svUrl}` },
      ...codes.map(c => ({ lang: c, url: `https://begavo.se/${c}/${cat.key}/` })),
      { lang: "x-default", url: `https://begavo.se/${cat.svUrl}` }
    ];
    setHreflangLinks(path.join(out, cat.svUrl), categoryAlternates);
    const alternates = categoryAlternates.map(item =>
      `<link rel="alternate" hreflang="${item.lang}" href="${item.url}">`
    ).join("\n");
    const html = `<!doctype html>
<html lang="${code}" dir="${lang.dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
${alternates}
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage","name":title,"description":description,"url":url,"inLanguage":code,"isPartOf":{"@type":"WebSite","name":"BEGAVO","url":"https://begavo.se/"}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #ffb21c66}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:900px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}p{color:#c0cada}.intro{font-size:19px;color:#e0e7ef}.cta{display:inline-block;background:#ffb21c;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:18px 0}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/${code}/">BEGAVO</a></div></header>
<main class="wrap"><h1>${esc(cat.labels[code])}</h1><p class="intro">${esc(description)}</p><p>${esc(lang.intro)}</p><a class="cta" href="/?kategori=${encodeURIComponent(categoryFilters[cat.key] || "")}#annonser">${esc(lang.cta)}</a><p><a href="/${code}/" style="color:#f5d28c">${esc(lang.name)} – BEGAVO</a></p></main>
<footer>BEGAVO · ${esc(cat.sv)} · Fordon och prylar. Ny ägare, nytt liv.</footer></body></html>`;
    const dir = path.join(out,code,cat.key);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,"index.html"),html);
    newUrls.push(url);
  }
}
// UAE market hubs: focused, localized entry points for Dubai and the wider UAE.
const uaePages = [
  {
    path: path.join(out,"ae","index.html"),
    url: "https://begavo.se/ae/",
    lang: "en",
    dir: "ltr",
    title: "Used vehicles and second-hand goods in Dubai and the UAE | BEGAVO",
    description: "BEGAVO's UAE market hub for used cars, motorcycles and second-hand goods in Dubai and across the United Arab Emirates.",
    heading: "BEGAVO in Dubai and the UAE",
    intro: "A local marketplace starting point for used vehicles and second-hand goods in Dubai and across the United Arab Emirates.",
    details: "Choose the UAE market to see listings published with the country code AE. Prices for UAE listings are displayed in AED when sellers enter their prices in that currency. BEGAVO does not convert prices between currencies.",
    cta: "Open the UAE market"
  },
  {
    path: path.join(out,"ar","ae","index.html"),
    url: "https://begavo.se/ar/ae/",
    lang: "ar",
    dir: "rtl",
    title: "مركبات وسلع مستعملة في دبي والإمارات | BEGAVO",
    description: "بوابة BEGAVO للسوق الإماراتي للسيارات والدراجات النارية والسلع المستعملة في دبي وجميع أنحاء الإمارات العربية المتحدة.",
    heading: "BEGAVO في دبي والإمارات",
    intro: "نقطة انطلاق محلية للمركبات المستعملة والسلع المستعملة في دبي وجميع أنحاء دولة الإمارات العربية المتحدة.",
    details: "اختر سوق الإمارات لعرض الإعلانات المنشورة برمز الدولة AE. تُعرض أسعار إعلانات الإمارات بالدرهم الإماراتي AED عندما يُدخل البائع السعر بهذه العملة. لا تقوم BEGAVO بتحويل العملات.",
    cta: "افتح سوق الإمارات"
  }
];
for (const page of uaePages) {
  const alternate = page.lang === "en" ? "https://begavo.se/ar/ae/" : "https://begavo.se/ae/";
  const html = `<!doctype html>
<html lang="${page.lang}" dir="${page.dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(page.title)}</title><meta name="description" content="${esc(page.description)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${page.url}">
<link rel="alternate" hreflang="en-AE" href="https://begavo.se/ae/">
<link rel="alternate" hreflang="ar-AE" href="https://begavo.se/ar/ae/">
<link rel="alternate" hreflang="x-default" href="https://begavo.se/ae/">
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="${esc(page.title)}"><meta property="og:description" content="${esc(page.description)}"><meta property="og:url" content="${page.url}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebPage","name":page.title,"description":page.description,"url":page.url,"inLanguage":page.lang,"about":{"@type":"Country","name":"United Arab Emirates"},"spatialCoverage":{"@type":"City","name":"Dubai"},"isPartOf":{"@type":"WebSite","name":"BEGAVO","url":"https://begavo.se/"}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:900px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}.intro{font-size:19px;color:#e0e7ef}p{color:#c0cada}.cta{display:inline-block;background:#d5aa55;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:18px 0}.note{border:1px solid #d5aa5566;border-radius:10px;padding:16px;margin-top:22px}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a> <a href="/markets/" style="float:right;font-size:14px;letter-spacing:0">All markets</a></div></header>
<main class="wrap"><h1>${esc(page.heading)}</h1><p class="intro">${esc(page.intro)}</p><p>${esc(page.details)}</p><div class="note"><strong>${page.lang === "ar" ? "ملاحظة حول توفر الإعلانات" : "Listing availability"}</strong><p>${page.lang === "ar" ? "تظهر الإعلانات فقط عندما ينشر البائعون إعلانات مخصصة لسوق الإمارات. قد لا تتوفر إعلانات محلية بعد." : "Listings appear only when sellers publish ads for the UAE market. Local listings may not be available yet."}</p></div><a class="cta" href="/?market=AE">${esc(page.cta)}</a><p><a href="${alternate}" style="color:#f5d28c">${page.lang === "ar" ? "English" : "العربية"}</a></p></main>
<footer>BEGAVO · Dubai · United Arab Emirates · AED</footer></body></html>`;
  fs.mkdirSync(path.dirname(page.path),{recursive:true});
  fs.writeFileSync(page.path,html);
  newUrls.push(page.url);
}
// Additional English-language market hubs.
const englishMarkets = [
  {code:"US",path:"us",currency:"USD",country:"United States",place:"the United States",title:"Used vehicles and second-hand goods in the United States | BEGAVO",heading:"BEGAVO in the United States",intro:"A dedicated market entry for used vehicles and second-hand goods across the United States.",details:"Choose the US market to see listings published with country code US. Prices are displayed in USD when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the US market",availability:"Listings appear when sellers publish ads for the US market. Local listings may not be available yet."},
  {code:"CA",path:"ca",currency:"CAD",country:"Canada",place:"Canada",title:"Used vehicles and second-hand goods in Canada | BEGAVO",heading:"BEGAVO in Canada",intro:"A dedicated market entry for used vehicles and second-hand goods across Canada.",details:"Choose the Canadian market to see listings published with country code CA. Prices are displayed in CAD when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the Canada market",availability:"Listings appear when sellers publish ads for the Canadian market. Local listings may not be available yet."},
  {code:"AU",path:"au",currency:"AUD",country:"Australia",place:"Australia",title:"Used vehicles and second-hand goods in Australia | BEGAVO",heading:"BEGAVO in Australia",intro:"A dedicated market entry for used vehicles and second-hand goods across Australia.",details:"Choose the Australian market to see listings published with country code AU. Prices are displayed in AUD when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the Australia market",availability:"Listings appear when sellers publish ads for the Australian market. Local listings may not be available yet."},
  {code:"IE",path:"ie",currency:"EUR",country:"Ireland",place:"Ireland",title:"Used vehicles and second-hand goods in Ireland | BEGAVO",heading:"BEGAVO in Ireland",intro:"A dedicated market entry for used vehicles and second-hand goods across Ireland.",details:"Choose the Irish market to see listings published with country code IE. Prices are displayed in EUR when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the Ireland market",availability:"Listings appear when sellers publish ads for the Irish market. Local listings may not be available yet."},
  {code:"NZ",path:"nz",currency:"NZD",country:"New Zealand",place:"New Zealand",title:"Used vehicles and second-hand goods in New Zealand | BEGAVO",heading:"BEGAVO in New Zealand",intro:"A dedicated market entry for used vehicles and second-hand goods across New Zealand.",details:"Choose the New Zealand market to see listings published with country code NZ. Prices are displayed in NZD when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the New Zealand market",availability:"Listings appear when sellers publish ads for the New Zealand market. Local listings may not be available yet."}
];
for (const market of englishMarkets) {
  const url = "https://begavo.se/markets/" + market.path + "/";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(market.title)}</title><meta name="description" content="${esc(market.intro)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="en" href="${url}"><link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="${esc(market.title)}"><meta property="og:description" content="${esc(market.intro)}"><meta property="og:url" content="${url}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebPage","name":market.title,"description":market.intro,"url":url,"inLanguage":"en","about":{"@type":"Country","name":market.country},"isPartOf":{"@type":"WebSite","name":"BEGAVO","url":"https://begavo.se/"}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:900px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}.intro{font-size:19px;color:#e0e7ef}p{color:#c0cada}.note{border:1px solid #d5aa5566;border-radius:10px;padding:16px;margin-top:22px}.cta{display:inline-block;background:#d5aa55;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:18px 0}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a> <a href="/markets/" style="float:right;font-size:14px;letter-spacing:0">All markets</a></div></header>
<main class="wrap"><h1>${esc(market.heading)}</h1><p class="intro">${esc(market.intro)}</p><p>${esc(market.details)}</p><div class="note"><strong>Listing availability</strong><p>${esc(market.availability)}</p></div><a class="cta" href="/?market=${market.code}">${esc(market.cta)}</a></main>
<footer>BEGAVO · ${esc(market.place)} · ${market.currency}</footer></body></html>`;
  const target = path.join(out,"markets",market.path,"index.html");
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,html);
  newUrls.push(url);
}
// Country-specific market hubs for countries with matching BEGAVO language support.
const countryMarkets = [
  {code:"GB",path:"gb",lang:"en",hreflang:"en-GB",currency:"GBP",country:"United Kingdom",place:"the United Kingdom",title:"Used vehicles and second-hand goods in the United Kingdom | BEGAVO",heading:"BEGAVO in the United Kingdom",intro:"Explore a dedicated BEGAVO market entry for used vehicles and second-hand goods across the United Kingdom.",details:"Choose the UK market to see listings published with country code GB. Prices are displayed in GBP when sellers enter their prices in that currency. BEGAVO does not convert currencies.",cta:"Open the UK market",availability:"Listings appear when sellers publish ads for the UK market. Local listings may not be available yet."},
  {code:"DE",path:"de",lang:"de",hreflang:"de-DE",currency:"EUR",country:"Germany",place:"Deutschland",title:"Gebrauchtfahrzeuge und Secondhand-Waren in Deutschland | BEGAVO",heading:"BEGAVO in Deutschland",intro:"Ein eigener Markteinstieg für gebrauchte Fahrzeuge und Secondhand-Waren in Deutschland.",details:"Wählen Sie den deutschen Markt, um Anzeigen mit dem Ländercode DE zu sehen. Preise werden in EUR angezeigt, wenn Verkäufer ihre Preise in dieser Währung eingeben. BEGAVO rechnet Währungen nicht um.",cta:"Deutschen Markt öffnen",availability:"Anzeigen erscheinen, sobald Verkäufer Angebote für den deutschen Markt veröffentlichen. Es sind möglicherweise noch keine lokalen Anzeigen verfügbar."},
  {code:"FI",path:"fi",lang:"fi",hreflang:"fi-FI",currency:"EUR",country:"Finland",place:"Suomi",title:"Käytetyt ajoneuvot ja tavarat Suomessa | BEGAVO",heading:"BEGAVO Suomessa",intro:"Oma markkinasivu käytetyille ajoneuvoille ja tavaroille Suomessa.",details:"Valitse Suomen markkina nähdäksesi FI-maakoodilla julkaistut ilmoitukset. Hinnat näytetään euroina, kun myyjä ilmoittaa hinnan euroissa. BEGAVO ei muunna valuuttoja.",cta:"Avaa Suomen markkina",availability:"Ilmoitukset näkyvät, kun myyjät julkaisevat ilmoituksia Suomen markkinalle. Paikallisia ilmoituksia ei ehkä vielä ole."},
  {code:"PL",path:"pl",lang:"pl",hreflang:"pl-PL",currency:"PLN",country:"Poland",place:"Polska",title:"Używane pojazdy i przedmioty w Polsce | BEGAVO",heading:"BEGAVO w Polsce",intro:"Dedykowana strona rynku używanych pojazdów i rzeczy w Polsce.",details:"Wybierz rynek Polski, aby zobaczyć ogłoszenia opublikowane z kodem kraju PL. Ceny są wyświetlane w PLN, jeśli sprzedający podaje je w tej walucie. BEGAVO nie przelicza walut.",cta:"Otwórz rynek Polski",availability:"Ogłoszenia pojawią się, gdy sprzedający opublikują oferty na rynku polskim. Lokalnych ogłoszeń może jeszcze nie być."},
  {code:"IS",path:"is",lang:"is",hreflang:"is-IS",currency:"ISK",country:"Iceland",place:"Ísland",title:"Notuð ökutæki og notaðar vörur á Íslandi | BEGAVO",heading:"BEGAVO á Íslandi",intro:"Sérstök markaðssíða fyrir notuð ökutæki og vörur á Íslandi.",details:"Veldu íslenska markaðinn til að sjá auglýsingar sem birtar eru með landskóðanum IS. Verð birtast í ISK þegar seljendur skrá verð í þeirri mynt. BEGAVO umbreytir ekki gjaldmiðlum.",cta:"Opna íslenska markaðinn",availability:"Auglýsingar birtast þegar seljendur birta auglýsingar fyrir íslenska markaðinn. Engar staðbundnar auglýsingar kunna að vera tiltækar enn."},
  {code:"AT",path:"at",lang:"de",hreflang:"de-AT",currency:"EUR",country:"Austria",place:"Österreich",title:"Gebrauchtfahrzeuge und Secondhand-Waren in Österreich | BEGAVO",heading:"BEGAVO in Österreich",intro:"Ein eigener Markteinstieg für gebrauchte Fahrzeuge und Secondhand-Waren in Österreich.",details:"Wählen Sie den österreichischen Markt, um Anzeigen mit dem Ländercode AT zu sehen. Preise werden in EUR angezeigt, wenn Verkäufer ihre Preise in dieser Währung eingeben. BEGAVO rechnet Währungen nicht um.",cta:"Österreichischen Markt öffnen",availability:"Anzeigen erscheinen, sobald Verkäufer Angebote für den österreichischen Markt veröffentlichen. Es sind möglicherweise noch keine lokalen Anzeigen verfügbar."},
  {code:"CH",path:"ch",lang:"de",hreflang:"de-CH",currency:"CHF",country:"Switzerland",place:"die Schweiz",title:"Gebrauchtfahrzeuge und Secondhand-Waren in der Schweiz | BEGAVO",heading:"BEGAVO in der Schweiz",intro:"Ein eigener Markteinstieg für gebrauchte Fahrzeuge und Secondhand-Waren in der Schweiz.",details:"Wählen Sie den Schweizer Markt, um Anzeigen mit dem Ländercode CH zu sehen. Preise werden in CHF angezeigt, wenn Verkäufer ihre Preise in dieser Währung eingeben. BEGAVO rechnet Währungen nicht um.",cta:"Schweizer Markt öffnen",availability:"Anzeigen erscheinen, sobald Verkäufer Angebote für den Schweizer Markt veröffentlichen. Es sind möglicherweise noch keine lokalen Anzeigen verfügbar."},
  {code:"UA",path:"ua",lang:"uk",hreflang:"uk-UA",currency:"UAH",country:"Ukraine",place:"Україна",title:"Вживані транспортні засоби та речі в Україні | BEGAVO",heading:"BEGAVO в Україні",intro:"Окрема сторінка ринку вживаного транспорту та товарів в Україні.",details:"Оберіть український ринок, щоб переглянути оголошення з кодом країни UA. Ціни відображаються в UAH, якщо продавці вказують їх у цій валюті. BEGAVO не конвертує валюти.",cta:"Відкрити ринок України",availability:"Оголошення з’являтимуться, коли продавці публікуватимуть пропозиції для українського ринку. Місцевих оголошень поки може не бути."},
  {code:"SA",path:"sa",lang:"ar",hreflang:"ar-SA",currency:"SAR",country:"Saudi Arabia",place:"المملكة العربية السعودية",title:"مركبات مستعملة وأغراض مستعملة في المملكة العربية السعودية | BEGAVO",heading:"BEGAVO في المملكة العربية السعودية",intro:"صفحة سوق مخصصة للمركبات المستعملة والأغراض المستعملة في المملكة العربية السعودية.",details:"اختر سوق المملكة العربية السعودية لعرض الإعلانات المنشورة برمز الدولة SA. تُعرض الأسعار بالريال السعودي عندما يُدخل البائعون الأسعار بهذه العملة. لا تقوم BEGAVO بتحويل العملات.",cta:"افتح سوق السعودية",availability:"تظهر الإعلانات عندما ينشر البائعون عروضًا في السوق السعودي. قد لا تتوفر إعلانات محلية بعد."},
  {code:"QA",path:"qa",lang:"ar",hreflang:"ar-QA",currency:"QAR",country:"Qatar",place:"قطر",title:"مركبات مستعملة وأغراض مستعملة في قطر | BEGAVO",heading:"BEGAVO في قطر",intro:"صفحة سوق مخصصة للمركبات المستعملة والأغراض المستعملة في قطر.",details:"اختر سوق قطر لعرض الإعلانات المنشورة برمز الدولة QA. تُعرض الأسعار بالريال القطري عندما يُدخل البائعون الأسعار بهذه العملة. لا تقوم BEGAVO بتحويل العملات.",cta:"افتح سوق قطر",availability:"تظهر الإعلانات عندما ينشر البائعون عروضًا في السوق القطري. قد لا تتوفر إعلانات محلية بعد."}
];
for (const market of countryMarkets) {
  const url = "https://begavo.se/markets/" + market.path + "/";
  const html = `<!doctype html>
<html lang="${market.lang}"${market.lang==="ar" ? ' dir="rtl"' : ""}>
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(market.title)}</title><meta name="description" content="${esc(market.intro)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="${market.hreflang}" href="${url}"><link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="${esc(market.title)}"><meta property="og:description" content="${esc(market.intro)}"><meta property="og:url" content="${url}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebPage","name":market.title,"description":market.intro,"url":url,"inLanguage":market.lang,"about":{"@type":"Country","name":market.country},"isPartOf":{"@type":"WebSite","name":"BEGAVO","url":"https://begavo.se/"}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:900px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}.intro{font-size:19px;color:#e0e7ef}p{color:#c0cada}.note{border:1px solid #d5aa5566;border-radius:10px;padding:16px;margin-top:22px}.cta{display:inline-block;background:#d5aa55;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:18px 0}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a> <a href="/markets/" style="float:right;font-size:14px;letter-spacing:0">All markets</a></div></header>
<main class="wrap"><h1>${esc(market.heading)}</h1><p class="intro">${esc(market.intro)}</p><p>${esc(market.details)}</p><div class="note"><strong>${market.lang==="de"?"Verfügbarkeit von Anzeigen":market.lang==="fi"?"Ilmoitusten saatavuus":market.lang==="pl"?"Dostępność ogłoszeń":market.lang==="is"?"Framboð auglýsinga":"Listing availability"}</strong><p>${esc(market.availability)}</p></div><a class="cta" href="/?market=${market.code}">${esc(market.cta)}</a></main>
<footer>BEGAVO · ${esc(market.place)} · ${market.currency}</footer></body></html>`;
  const target = path.join(out,"markets",market.path,"index.html");
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,html);
  newUrls.push(url);
}
// Generate a market landing page for every remaining country/territory in the selector.
const selectorSource = fs.readFileSync(path.resolve("site/index.html"), "utf8");
const selectorCodesMatch = selectorSource.match(/const countryCodes=\("([^"]+)"\)\.split\(" "\);/);
const currencyMapMatch = selectorSource.match(/const BEGAVO_CURRENCY_BY_COUNTRY = (\{[^;]+\});/);
if (!selectorCodesMatch || !currencyMapMatch) {
  throw new Error("Could not read the authoritative country and currency maps from index.html");
}
const selectorCodes = selectorCodesMatch[1].split(" ");
const currencyByCountry = JSON.parse(currencyMapMatch[1]);
const currencyOverrides = { "CR":"CRC", "NF":"AUD", "PG":"PGK", "PL":"PLN", "PR":"USD", "PW":"USD", "SM":"EUR", "SV":"USD" };
const existingMarketCodes = new Set([
  "SE", "AE", "GB", "DE", "FI", "PL", "IS", "AT", "CH", "UA", "SA", "QA",
  "US", "CA", "AU", "IE", "NZ"
]);
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
let generatedGlobalMarkets = 0;
for (const code of selectorCodes) {
  if (existingMarketCodes.has(code) || code === "AQ") continue;
  const currency = currencyByCountry[code] || currencyOverrides[code];
  if (!currency) throw new Error(`Missing currency mapping for market ${code}`);
  const country = regionNames.of(code) || code;
  const url = `https://begavo.se/markets/${code.toLowerCase()}/`;
  const title = `Used vehicles and second-hand goods in ${country} | BEGAVO`;
  const intro = `Explore the BEGAVO market for used vehicles and second-hand goods in ${country}.`;
  const details = `Choose this market to see listings published with country code ${code}. Prices are displayed in ${currency} when sellers enter their prices in that currency. BEGAVO does not convert currencies.`;
  const availability = `Listings appear when sellers publish ads for ${country}. Local listings may not be available yet.`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(intro)}">
<meta name="robots" content="noindex,follow">
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="en-${code}" href="${url}"><link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(intro)}"><meta property="og:url" content="${url}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebPage","name":title,"description":intro,"url":url,"inLanguage":"en","about":{"@type":"Country","name":country},"isPartOf":{"@type":"WebSite","name":"BEGAVO","url":"https://begavo.se/"}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:900px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}.intro{font-size:19px;color:#e0e7ef}p{color:#c0cada}.note{border:1px solid #d5aa5566;border-radius:10px;padding:16px;margin-top:22px}.cta{display:inline-block;background:#d5aa55;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:18px 0}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a> <a href="/markets/" style="float:right;font-size:14px;letter-spacing:0">All markets</a></div></header>
<main class="wrap"><h1>BEGAVO in ${esc(country)}</h1><p class="intro">${esc(intro)}</p><p>${esc(details)}</p><div class="note"><strong>Listing availability</strong><p>${esc(availability)}</p></div><a class="cta" href="/?market=${code}">Open the ${esc(country)} market</a></main>
<footer>BEGAVO · ${esc(country)} · ${currency}</footer></body></html>`;
  const target = path.join(out, "markets", code.toLowerCase(), "index.html");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html);
  // Keep generic country pages live for visitors, but out of Google's index and sitemap until they have substantial local content.
  generatedGlobalMarkets++;
}
// Remove generic, non-localized country hubs from the sitemap as well as keeping them noindex.
const genericMarketCodes = new Set(selectorCodes.filter(code => !existingMarketCodes.has(code) && code !== "AQ").map(code => code.toLowerCase()));
sitemap = sitemap.replace(/(<url>\s*<loc>https:\/\/begavo\.se\/markets\/([a-z]{2})\/<\/loc>[\s\S]*?<\/url>)/g, (block, _match, code) => genericMarketCodes.has(code) ? "" : block);
console.log(`Generated ${generatedGlobalMarkets} additional country and territory market hubs.`);

// Create a crawlable directory linking every selectable country market.
const directoryMarkets = selectorCodes
  .filter(code => code !== "AQ")
  .map(code => ({
    code,
    name: regionNames.of(code) || code,
    currency: currencyByCountry[code] || currencyOverrides[code] || "—",
    url: code === "SE" ? "/" : `/markets/${code.toLowerCase()}/`
  }))
  .sort((a,b) => a.name.localeCompare(b.name, "en"));
const directoryUrl = "https://begavo.se/markets/";
const directoryRows = directoryMarkets.map(market =>
  `<li><a href="${market.url}">${esc(market.name)}</a><span>${market.code} · ${market.currency}</span></li>`
).join("\n");
const directoryHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BEGAVO markets worldwide | Browse countries</title>
<meta name="description" content="Browse BEGAVO's country market pages for used vehicles and second-hand goods around the world.">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${directoryUrl}">
<link rel="alternate" hreflang="en" href="${directoryUrl}"><link rel="alternate" hreflang="x-default" href="${directoryUrl}">
<meta property="og:type" content="website"><meta property="og:site_name" content="BEGAVO">
<meta property="og:title" content="BEGAVO markets worldwide"><meta property="og:url" content="${directoryUrl}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage","name":"BEGAVO markets worldwide","url":directoryUrl,"inLanguage":"en","about":{"@type":"Thing","name":"Country markets for used vehicles and second-hand goods"},"mainEntity":{"@type":"ItemList","name":"BEGAVO country markets","numberOfItems":directoryMarkets.length,"itemListElement":directoryMarkets.map((market,index)=>({"@type":"ListItem","position":index+1,"name":market.name,"url":new URL(market.url,directoryUrl).href}))}})}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:16px/1.6 Arial,sans-serif}header{padding:24px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:white;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:1100px;margin:auto;padding:28px 18px}h1{font-size:clamp(30px,5vw,44px)}p{color:#c0cada}.markets{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;padding:0;list-style:none}.markets li{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 14px;background:#121d30;border:1px solid #29384f;border-radius:9px}.markets a{color:#f4f7fb;text-decoration:none}.markets a:hover{color:#d5aa55}.markets span{color:#a9b6c8;font-size:13px;white-space:nowrap}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#c0cada;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a> <a href="/markets/" style="float:right;font-size:14px;letter-spacing:0">All markets</a></div></header>
<main class="wrap"><h1>BEGAVO markets worldwide</h1><p>Choose a country to open its market page. Local listings appear when sellers publish ads for that country. Prices are displayed in the listing currency; BEGAVO does not convert currencies.</p>
<p><a href="/invite.html" style="display:inline-block;background:#d5aa55;color:#171717;padding:12px 18px;font-weight:bold;border-radius:8px;text-decoration:none">Start selling or invite a seller</a></p>
<ul class="markets">${directoryRows}</ul></main><footer>BEGAVO · Country market directory</footer></body></html>`;
fs.mkdirSync(path.join(out, "markets"), { recursive: true });
fs.writeFileSync(path.join(out, "markets", "index.html"), directoryHtml);
newUrls.push(directoryUrl);

// Practical Swedish seller guide: useful customer content, not a thin country doorway page.
const sellerGuideUrl = "https://begavo.se/salja-begagnat.html";
const sellerGuideHtml = `<!doctype html>
<html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sälj begagnade fordon och prylar – guide | BEGAVO</title>
<meta name="description" content="Så skapar du en tydlig annons på BEGAVO. Tips om bilder, beskrivning, pris, kontakt och tryggare köp och försäljning av begagnat.">
<meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="${sellerGuideUrl}">
<meta property="og:type" content="article"><meta property="og:site_name" content="BEGAVO"><meta property="og:title" content="Så säljer du begagnat på BEGAVO"><meta property="og:description" content="Praktiska tips för en tydlig och trygg annons."><meta property="og:url" content="${sellerGuideUrl}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"Article","headline":"Så säljer du begagnat på BEGAVO","description":"Praktiska råd om annonsbilder, beskrivning, pris och säker kontakt vid försäljning av begagnade fordon och prylar.","inLanguage":"sv-SE","mainEntityOfPage":sellerGuideUrl,"publisher":{"@type":"Organization","name":"BEGAVO","url":"https://begavo.se/"}}).replace(/</g,"\\u003c")}</script>
<style>*{box-sizing:border-box}body{margin:0;background:#0b1220;color:#f4f7fb;font:17px/1.7 Arial,sans-serif}header{padding:22px 18px;background:linear-gradient(115deg,#0d1728,#203b5a);border-bottom:1px solid #d5aa55}header a{color:#fff;text-decoration:none;font-size:27px;font-weight:900;letter-spacing:.13em}.wrap{max-width:860px;margin:auto;padding:26px 18px}h1{font-size:clamp(30px,5vw,44px);line-height:1.2}h2{margin-top:30px;color:#f1ce86}p,li{color:#c8d2df}.intro{font-size:19px;color:#e3eaf2}.panel{margin:18px 0;padding:17px;border:1px solid #34445b;border-radius:12px;background:#121d30}.cta{display:inline-block;background:#d5aa55;color:#171717;padding:13px 18px;border-radius:9px;font-weight:bold;text-decoration:none;margin:12px 0}a{color:#f1ce86}footer{text-align:center;border-top:1px solid #29384f;padding:22px;color:#a9b6c8;font-size:13px}</style>
</head><body><header><div class="wrap"><a href="/">BEGAVO</a></div></header>
<main class="wrap"><h1>Så säljer du begagnat på BEGAVO</h1>
<p class="intro">En bra annons gör det lättare för rätt köpare att förstå vad du säljer. Beskriv varan tydligt, visa dess skick och svara sakligt på frågor.</p>
<div class="panel"><strong>Kom igång</strong><p>Öppna BEGAVO, skapa ett konto eller logga in och välj <strong>Skapa annons</strong>. Fyll i uppgifterna och kontrollera annonsen innan du skickar in den.</p><a class="cta" href="/#newAd">Gå till BEGAVO och välj Skapa annons</a></div>
<h2>1. Ta tydliga bilder</h2><ul><li>Fotografera varan i bra ljus och visa hela objektet.</li><li>Ta närbilder på slitage, skador och viktiga detaljer.</li><li>Använd egna bilder som visar just det du säljer.</li><li>Undvik registreringshandlingar, adresser och andra personuppgifter i bilderna.</li></ul>
<h2>2. Skriv en ärlig och konkret beskrivning</h2><ul><li>Ange märke, modell, årsmodell och relevanta mått eller specifikationer.</li><li>Beskriv funktion, skick, servicehistorik och vad som ingår när det är relevant.</li><li>Berätta öppet om fel, skador eller sådant köparen bör känna till.</li><li>För fordon: ange exempelvis miltal, drivmedel, växellåda och kända anmärkningar.</li></ul>
<h2>3. Sätt ett genomtänkt pris</h2><p>Jämför liknande objekt med hänsyn till ålder, skick, utrustning och efterfrågan. Skriv tydligt om priset är fast eller om du kan diskutera det.</p>
<h2>4. Håll kontakten saklig och säker</h2><ul><li>Dela inte lösenord, engångskoder eller känsliga personuppgifter.</li><li>Var försiktig med länkar, falska betalningsbekräftelser och stressande meddelanden.</li><li>Kontrollera betalningen på ditt eget konto innan du lämnar över varan.</li><li>Vid fordonsaffär: kontrollera identitet, ägande, fordonsuppgifter och eventuella skulder innan affären slutförs.</li></ul>
<h2>5. Gör klart affären tydligt</h2><p>Kom överens skriftligt om pris, betalningssätt, hämtning eller leverans och vad som ingår. Spara relevanta meddelanden och dokumentation.</p>
<div class="panel"><strong>Kom ihåg</strong><p>BEGAVO är en marknadsplats där köpare och säljare hittar varandra. Läs alltid annonsen och användarvillkoren, undersök objektet och gör egna kontroller innan du genomför ett köp.</p><a href="/villkor.html">Läs BEGAVO:s användarvillkor</a></div>
<p><a class="cta" href="/">Till BEGAVO – fordon och prylar</a></p></main><footer>BEGAVO · Fordon och prylar. Ny ägare, nytt liv.</footer></body></html>`;
const sellerGuidePath = path.join(out,"salja-begagnat.html");
if (!fs.existsSync(sellerGuidePath)) {
  fs.writeFileSync(sellerGuidePath,sellerGuideHtml,"utf8");
}
newUrls.push(sellerGuideUrl);
if (fs.existsSync(path.join(out,'care.html'))) newUrls.push('https://begavo.se/care.html');
const buildDate = new Date().toISOString().slice(0,10);
for (const url of newUrls) {
  if (!sitemap.includes(`<loc>${url}</loc>`)) sitemap = sitemap.replace("</urlset>",`  <url><loc>${url}</loc><lastmod>${buildDate}</lastmod></url>\n</urlset>`);
}
fs.writeFileSync(sitemapPath,sitemap);
console.log(`Generated ${newUrls.length} translated category pages and updated sitemap.`);
