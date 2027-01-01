# Zasady gry

Jedyne źródło obowiązujących zasad i ich powodów. Pojęcia: [CONTEXT.md](../CONTEXT.md).

- ✅ **potwierdzone przez Karola**: tylko Karol nadaje i zmienia ten status, więc zmianę takiej zasady najpierw z nim ustal.
- 🟡 **założenie agenta**: obowiązuje, ale można je zakwestionować. Tak oznaczaj własne założenia.
- ❓ **otwarte pytanie**: zapytaj Karola, zanim zaczniesz to implementować.

Zmieniając zasadę, popraw ją w miejscu i dopisz powód. Liczby działają w `src/game/config.ts`. Tutaj są te, które są częścią zasady, więc obie wersje mają być zgodne.

## Budynki
- ✅ Na początku dostępne są tylko **budynki podstawowe**, zaawansowane pojawiają się z czasem.
  - ✅ Podstawowe to wszystkie siedem z MVP. Zaawansowane odblokuje poziom Zamku.
- ✅ Zamek to główny budynek: jego poziom odblokowuje budynki, ich poziomy i równoległe budowy, a później jednostki.
- ✅ Mury to jeden budynek z poziomami. Obrona dojdzie razem z walką.
- ✅ Może stać kilka takich samych budynków, poza Zamkiem i murami.
- ✅ Poziom budynku nie przekracza poziomu Zamku. Najwyższy poziom to 30, a murów 17.
- ✅ Ulepszany budynek działa w tym czasie na starym poziomie.
- ✅ Budynki da się **burzyć**: trwa to krótko i zwraca część kosztu.
  - ✅ Wraca 50% kosztu wszystkich poziomów.
  - ✅ Zwrot przychodzi po zakończeniu, nawet ponad pojemność. Kwotę ustala start burzenia. Powód: zmiana balansu nie rusza trwającego burzenia.
  - ✅ Trwa 10% czasu budowy obecnego poziomu.
  - ✅ Znika cały budynek, a nie jeden poziom, i parcela jest wolna.
  - ✅ Rusza od razu, poza kolejką i równoległymi budowami. Powód: decyzja o burzeniu nie powinna czekać za budowami.
  - ✅ Do końca burzenia budynek działa, a przerwanie nic nie kosztuje. Powód: nic nie zostało jeszcze zwrócone.
  - ✅ Nie da się zburzyć Zamku, murów ani ostatniej chaty drwala i ostatniego kamieniarza. Budynek w trakcie burzenia nie liczy się jako pozostały.
  - ✅ Ostatnią farmę i ostatni dom można zburzyć, ale pytanie przed burzeniem ostrzega wtedy na czerwono. Powód: gra jest dla Karola, a ryzyko, że bez domu i złota utknie, jest świadome.
  - ✅ Ulepszanego budynku nie da się zburzyć, najpierw trzeba przerwać budowę. Powód: długa budowa nie przepadnie przez przypadek.
  - ✅ Start burzenia usuwa z kolejki dalsze poziomy tego budynku. Nowy budynek można na tej parceli zaplanować od razu. Powód: inaczej kolejka postawiłaby to samo od nowa.
  - ✅ Przerwanie burzenia usuwa z kolejki wszystko, co miało stanąć na tej parceli, także budynek tego samego typu. Powód: stary budynek zostaje, a nowy nie może po cichu stać się jego ulepszeniem.
  - ✅ Po zburzeniu domu mieszkańcy ponad nowy limit od razu odchodzą. Powód: inaczej płaciliby podatki bez domów.
  - ✅ Po zburzeniu magazynu surowce ponad nową pojemność zostają, a nowe nie przybywają, dopóki jest ich za dużo. Powód: nic nie przepada.

## Parcele
- ✅ Budynki stoją na wyznaczonych miejscach, a nie na dowolnej siatce.
  - Powód: prościej, ładniej i wygodniej na telefonie.
- ✅ Mury odblokowują nowe parcele: 8 na start, +1 za poziom murów, najwyżej 24.
  - Powód: trzeba wybierać, co postawić, mury mają sens, a zamek mieści się na ekranie telefonu.
  - Karol może zmienić te liczby w configu.

## Kolejka i budowy
- ✅ Kolejka nie ma limitu długości.
  - Powód: da się zaplanować cały tydzień.
- ✅ Koszt pobiera się przy starcie budowy, nie przy dodaniu do kolejki.
- ✅ Brak surowców nie blokuje dodania do kolejki, budowa czeka. Nic nie wskakuje przed pierwszą pozycję.
- ✅ Równoległe budowy: 1 na start, 2 od Zamku 3, 3 od 6, 4 od 10, 5 od 15.
  - Zależą tylko od poziomu Zamku, bez osobnego budynku dla budowniczych. Powód: gra nie ma powielać tego pomysłu z innych gier.
- ✅ Budowa kosztuje drewno, kamień i złoto, nigdy żywność.
  - Powód: budowanie nie może wywołać głodu przez sam koszt.
- ✅ Przerwana budowa zwraca 100% surowców, nawet ponad pojemność.
- ✅ Usunięcie pozycji usuwa też te, które bez niej są niemożliwe.
- ✅ Przestawienie, które zablokowałoby kolejkę, jest odrzucane.
  - ✅ Gdy cała grupa poziomów nie może stanąć w wybranym miejscu, każdy poziom idzie tak daleko, jak się da, także między poziomy innego budynku. Powód: „farma na początek” ma działać, nawet gdy farma czeka na Zamek.

## Mieszkańcy i żywność
- ✅ Mieszkańcy jedzą żywność i płacą podatki w złocie.
  - ✅ To dziś jedyne źródło złota. Specjalne budowle, np. targ, dojdą później.
- ✅ Podczas głodu co godzinę ubywa 1% limitu mieszkańców, ale co najmniej 1 osoba. Ubywanie kończy się, gdy farmy wykarmią resztę, najpóźniej przy **50% limitu**.
- ✅ Gdy jest żywność, **co minutę** przybywa 1% limitu mieszkańców.
  - ✅ Warunek: farmy wykarmią nowych albo zapas starczy na 24 godziny.
- ✅ Prognoza żywności uwzględnia kolejkę, więc widzi też głód po nowych domach.
  - ✅ Patrzy 14 dni naprzód. Ostrzega wyraźniej, gdy głód nadejdzie w ciągu 7 dni, a najmocniej w ciągu doby. Powód: gracz wraca zwykle raz w tygodniu.

## Magazyny i tempo
- ✅ Kolejka mieści co najmniej tydzień. Powód: granie raz w tygodniu ma wystarczać.
- ✅ Sam Zamek mieści tydzień produkcji jednego budynku danego typu, np. jednej chaty drwala. Dwie zapełnią go znacznie wcześniej. Powód: magazyny mają sens.
- ✅ Koszt każdej dostępnej budowy mieści się w pojemności samego Zamku.
  - Powód: inaczej kolejka stanęłaby na zawsze.
- ✅ Pierwsze poziomy trwają minuty, po kilku dniach godziny, po miesiącu 1-3 dni.

## Czas i nieobecność
- ✅ Tydzień nieobecności daje taki sam wynik jak tydzień z otwartą grą.
- ✅ Pod nieobecność nie ma najazdów, a armia nie umiera.
  - ✅ Później mogą dojść najwyżej lekkie najazdy.
- ✅ Gdy zegar urządzenia pokazuje wcześniejszą godzinę niż przy ostatnim zapisie, nic nie przepada:
  - do doby różnicy gra stoi, aż zegar nadrobi. Powód: przesiadka między laptopem i telefonem nie dolicza czasu dwa razy,
  - powyżej doby gra uznaje, że zegar był źle ustawiony, i od razu liczy dalej.
  - gdy gra stoi z tego powodu, mówi o tym graczowi.
- ✅ Raport pojawia się po nieobecności trwającej co najmniej 5 minut. Niezamknięty raport czeka i obejmuje też kolejne nieobecności.
  - Powód: krótkie przełączenie karty nie powinno przerywać gry, a nic z dłuższej przerwy nie może umknąć.
  - ✅ Po powrocie do otwartej karty raport czeka na zapis online, ale najwyżej 5 sekund. Zamek widać od razu. Powód: gracz mógł w tym czasie grać na innym urządzeniu, a wtedy nieobecności nie było.
- ✅ Gdy gra jest otwarta w dwóch miejscach, obowiązuje ostatnia akcja gracza, a druga karta przejmuje jej stan.
- ❓ Czy głód i brak złota mają ruszać armię pod nieobecność? Kłóci się to z zasadą, że armia wtedy nie umiera. Do ustalenia razem z armią.

## Zapis
- ✅ Gra ma jeden zapis online, wspólny dla urządzeń gracza. Poza stroną w Claude zapisuje się tylko na urządzeniu.
- ✅ Gdy dwa urządzenia grały osobno bez sieci, wygrywa to, na którym gracz podjął więcej decyzji, a przy remisie zapis online. Druga gra trafia do kopii, jeśli była w niej choć jedna decyzja.
  - ✅ Decyzja to jedna akcja gracza, także „+5” naraz. Powrót do gry i zamknięcie raportu się nie liczą. Powód: urządzenie, na którym gracz nic nie zrobił, nie może wygrać.
  - ✅ Do kopii trafia też przegrana gra, gdy spóźniony zapis innego urządzenia nadpisał zapis online i przez to przepadłaby decyzja gracza. Powód: opóźnienie jednego urządzenia nie powinno kasować decyzji z drugiego.
  - ✅ Gdy przegrywa gra z urządzenia i powinna trafić do kopii, ustępuje dopiero wtedy, gdy uda się ją odłożyć. Do tego czasu urządzenie gra dalej u siebie, nic nie wysyła, ponawia próbę i mówi o tym graczowi. Powód: dwie różne gry przez chwilę są lepsze niż utrata jednej.
  - ✅ Gdy przegrywa gra z sieci, a jej kopii nie da się zapisać, ta gra przepada. Powód: to zbieg dwóch rzadkich awarii, świadomie zostawiony.
- ✅ Nowe urządzenie bez połączenia czeka na zapis online. Powód: inaczej powstałaby druga gra obok istniejącej.
  - ✅ Na stronie w Claude brak dostępu do zapisu online też jest brakiem połączenia. Powód: strona nie odróżnia jednego od drugiego.
- ✅ Uszkodzony zapis ustępuje zdrowemu zapisowi online. Gdy takiego nie ma, zostaje odłożony i rusza nowa gra. Zapisu z nowszej wersji gry starsza wersja nie nadpisuje.
- ✅ Gra odkłada na urządzeniu jedną zdrową kopię na dobę i trzyma trzy ostatnie obecnej gry oraz trzy ostatnie jednej poprzedniej, bez limitu czasu. Gracz może przywrócić kopię albo wczytać ją z pliku. Powód: uszkodzonego zapisu nie da się przywrócić, potrzebna jest zdrowa kopia sprzed awarii, a nowa gra po awarii nie może jej wypchnąć.
  - ✅ Osobno trzyma po trzy ostatnie gry, które ustąpiły innemu urządzeniu, i trzy sprzed przywrócenia kopii. Powód: seria przywróceń nie wypycha kopii z poprzednich dni.
- ✅ Przywrócona kopia obowiązuje na wszystkich urządzeniach i dolicza czas od chwili jej zapisania.
  - ✅ Gdy obecnej gry nie da się najpierw odłożyć do kopii, przywracanie jest przerwane i nic się nie zmienia. Gra bez żadnej decyzji go nie zatrzymuje. Powód: przywrócenie nie może skasować gry, w którą gracz właśnie gra.

## Cała gra
Zasady dla mechanik, których jeszcze nie ma. Szerszy opis: [koncepcja.md](koncepcja.md).

- ✅ Bez płatności i innych graczy.
- ✅ Gra nie ma końca, a późne poziomy są bardzo wolne.
- ✅ Wygląd jest ciepły i bajkowy, z widokiem lekko z góry.
- ✅ Surowce to drewno, kamień, żywność i złoto, wspólne dla wszystkich zamków w świecie. Powód: wygoda.
  - ✅ Stal pojawia się dopiero przy odkryciu innych światów, do badań i niektórych budowli.
- ✅ Pierwszy świat to klasyczne średniowiecze, inne światy dojdą później.
  - ❓ Jaki unikalny zasób ma świat wikingów?
- ✅ Walka to raport z wynikiem, bez animacji bitwy.
  - ✅ Po przegranej część wojska wraca, a docelowo ranni trafiają do szpitala.
- ✅ Żołnierze kosztują żywność i złoto. Przy braku część ginie, odchodzi albo trafia do szpitala, a ubytek sam się nie uzupełnia.
- ✅ Obcy zamek odbudowuje jeden etap w ok. 2 tygodnie. Powód: odrabianie strat ma być możliwe, ale wolne.
- ✅ Zdobyte zamki mają zarządcę, a gracz może wszystko zmienić ręcznie.
- ✅ Kupiec obok zamku zawsze wymienia surowce, po cenach korzystnych dla siebie.
  - ❓ Jakie ma kursy i limity, kiedy się pojawia i jak ma się do targu? Do ustalenia w osobnym grillingu.
