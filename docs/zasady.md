# Zasady gry

Jedyne źródło obowiązujących zasad i ich powodów. Pojęcia: [CONTEXT.md](../CONTEXT.md).

- ✅ **potwierdzone przez Karola**: tylko Karol nadaje i zmienia ten status, więc zmianę takiej zasady najpierw z nim ustal.
- 🟡 **założenie agenta**: obowiązuje, ale można je zakwestionować. Tak oznaczaj własne założenia.
- ❓ **otwarte pytanie**: zapytaj Karola, zanim zaczniesz to implementować.

Zmieniając zasadę, popraw ją w miejscu i dopisz powód. Liczby działają w `src/game/config.ts`. Tutaj są te, które są częścią zasady, więc obie wersje mają być zgodne.

## Budynki
- ✅ Na początku dostępne są tylko **budynki podstawowe**, zaawansowane pojawiają się z czasem.
  - 🟡 Podstawowe to wszystkie siedem z MVP. Zaawansowane odblokuje poziom Zamku.
- ✅ Może stać kilka takich samych budynków, poza Zamkiem i murami.
- ✅ Poziom budynku nie przekracza poziomu Zamku. Najwyższy poziom to 30, a murów 17.
- 🟡 Ulepszany budynek działa w tym czasie na starym poziomie.
- 🟡 Budynków nie da się burzyć.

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
- ✅ Gdy brakuje surowców, kolejka czeka. Nic nie wskakuje przed pierwszą pozycję.
- ✅ Równoległe budowy: 1 na start, 2 od Zamku 3, 3 od 6, 4 od 10, 5 od 15.
- ✅ Budowa kosztuje drewno, kamień i złoto, nigdy żywność.
  - Powód: budowanie nie może wywołać głodu przez sam koszt.
- ✅ Przerwana budowa zwraca 100% surowców, nawet ponad pojemność.
- ✅ Usunięcie pozycji usuwa też te, które bez niej są niemożliwe.
- ✅ Przestawienie, które zablokowałoby kolejkę, jest odrzucane.

## Mieszkańcy i żywność
- ✅ Mieszkańcy jedzą żywność i płacą podatki w złocie.
- ✅ Podczas głodu co godzinę ubywa 1% limitu mieszkańców. Ubywanie kończy się, gdy farmy wykarmią resztę, najpóźniej przy **50% limitu**.
- ✅ Gdy jest żywność, **co minutę** przybywa 1% limitu mieszkańców.
  - 🟡 Warunek: farmy wykarmią nowych albo zapas starczy na 24 godziny.
- ✅ Prognoza żywności uwzględnia kolejkę, więc widzi też głód po nowych domach.

## Magazyny i tempo
- ✅ Magazyny i kolejka mieszczą co najmniej tydzień.
  - Powód: granie raz w tygodniu ma wystarczać.
- ✅ Koszt każdej dostępnej budowy mieści się w pojemności samego Zamku.
  - Powód: inaczej kolejka stanęłaby na zawsze.
- ✅ Pierwsze poziomy trwają minuty, po kilku dniach godziny, po miesiącu 1-3 dni.

## Czas i nieobecność
- ✅ Tydzień nieobecności daje taki sam wynik jak tydzień z otwartą grą.
- ✅ Pod nieobecność nie ma najazdów, a armia nie umiera.
- 🟡 Gdy zegar urządzenia pokazuje wcześniejszą godzinę niż przy ostatnim zapisie, nic nie przepada:
  - do doby różnicy gra stoi, aż zegar nadrobi. Powód: przesiadka między laptopem i telefonem nie dolicza czasu dwa razy,
  - powyżej doby gra uznaje, że zegar był źle ustawiony, i od razu liczy dalej.
- ❓ Czy głód i brak złota mają ruszać armię pod nieobecność? Kłóci się to z zasadą, że armia wtedy nie umiera. Do ustalenia razem z armią.
