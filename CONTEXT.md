# medival_times

Słownik pojęć gry. W nawiasie nazwa używana w kodzie, a przy „Unikaj” słowa, które zastępuje hasło. Tu trafia tylko znaczenie słów, zasady i liczby zapisuj w [docs/zasady.md](docs/zasady.md).

## Osada i budynki

**zamek** (`Castle`):
Cała osada: budynki, mieszkańcy i kolejka. Gracz może mieć kilka zamków.
_Unikaj_: miasto, baza

**Zamek** (`keep`):
Główny budynek w osadzie. Pisany wielką literą; gdy zdanie może być niejasne, pisz „budynek Zamek”.
_Unikaj_: ratusz, twierdza

**Mury** (`walls`):
Jeden budynek z poziomami, otaczający zamek.

**Chata drwala** (`woodcutter`), **kamieniarz** (`quarry`), **farma** (`farm`):
Budynki produkujące kolejno drewno, kamień i żywność.

**Dom** (`house`):
Budynek, w którym mieszkają mieszkańcy.

**Magazyn** (`storehouse`):
Budynek zwiększający pojemność.

**Budynek podstawowy**:
Jeden z siedmiu powyższych: Zamek, mury, chata drwala, kamieniarz, farma, dom, magazyn.

**Budynek zaawansowany**:
Budynek, który pojawia się dopiero w trakcie gry, np. tartak albo targ.

**Parcela** (`plot`):
Wyznaczone miejsce na jeden budynek. Zamek i mury mają własne stałe miejsca i nie zajmują parcel.
_Unikaj_: slot, pole, działka

**Poziom** (`level`):
Stopień rozbudowy pojedynczego budynku.

## Surowce

**Surowiec** (`Resource`):
Drewno, kamień, żywność albo złoto. Należy do świata, nie do zamku.
_Unikaj_: zasób (to słowo zostaje dla unikalnego zasobu świata)

**Pojemność** (`storageCapacity`):
Ile sztuk każdego surowca mieści się w świecie. Każdy surowiec ma osobno tyle samo miejsca.

**Kupiec**:
Postać obok zamku, u której gracz wymienia jeden surowiec na inny. Nie jest budynkiem i nie zajmuje parceli.

## Budowanie

**Kolejka** (`queue`):
Lista zaplanowanych budów, które jeszcze nie ruszyły.

**Budowa** (`Construction`):
Trwające stawianie albo ulepszanie budynku, już opłacone.

**Równoległe budowy** (`parallelBuilds`):
Liczba budów, które mogą trwać jednocześnie w jednym zamku.
_Unikaj_: budowniczowie

**Burzenie** (`Demolition`):
Trwające usuwanie całego budynku z parceli. To nie budowa i nie pozycja kolejki.
_Unikaj_: rozbiórka, sprzedaż

## Ludność

**Mieszkańcy** (`population`):
Ludzie w domach, którzy jedzą żywność i płacą podatki. Żołnierze to nie mieszkańcy.

**Limit mieszkańców** (`populationLimit`):
Liczba miejsc we wszystkich domach zamku.

**Głód** (`hungry`):
Stan, w którym zapas żywności wynosi zero, a farmy nie nadążają z jedzeniem dla mieszkańców.

**Prognoza żywności** (`timeToHunger`):
Czas do najbliższego głodu, jeśli gracz niczego nie zmieni.

## Czas

**Nieobecność**:
Czas, w którym gracz nie widzi gry: jest zamknięta, w ukrytej karcie albo na uśpionym urządzeniu.
_Unikaj_: offline (w tekstach dla gracza)

**Czas gry** (`GameState.time`):
Czas, który upłynął w świecie gry od jej początku. Nigdy się nie cofa.

**Zegar urządzenia** (`wallTime`):
Data i godzina na laptopie albo telefonie. Może się mylić i różnić między urządzeniami.

**Raport** (`Report`):
Podsumowanie tego, co wydarzyło się od początku nieobecności. Niezamknięty obejmuje też kolejne nieobecności i czas między nimi.

## Zapis

**Zapis** (`Save`):
Przechowana gra: stan, zegar urządzenia i niezamknięty raport.

**Rewizja** (`revision`):
Numer kolejnej zmiany zapisu, której nie da się odtworzyć z upływu czasu: decyzji, nowego raportu albo jego zamknięcia. Mówi, który zapis tej samej gry jest nowszy.

**Decyzja** (`decisions`):
Jedna akcja gracza zmieniająca grę: dodanie do kolejki, przestawienie, przerwanie, burzenie albo przywrócenie kopii. Liczba decyzji rozstrzyga, która gra wygrywa, gdy dwa urządzenia grały osobno.

**Zapis online**:
Zapis na koncie Claude gracza, wspólny dla jego urządzeń.
_Unikaj_: chmura, synchronizacja (w tekstach dla gracza)

**Kopia** (`SaveCopy`):
Wcześniejszy zdrowy zapis odłożony na urządzeniu albo pobrany do pliku, który da się przywrócić.
