# medival_times

Jednoosobowa, przeglądarkowa gra strategiczna o rozbudowie zamku i podbijaniu mapy. Wszystko w niej jest **oryginalne**: nazwy, teksty, grafikę, mapę, jednostki i balans wymyślamy sami, a z innych strategii bierzemy tylko gatunek.

## Kiedy co czytać
- `docs/zasady.md`: zasady gry ze statusem i powodem. Przeczytaj **przed każdą zmianą mechaniki lub balansu**. Nową decyzję Karola i każde swoje założenie zapisz tam w tej samej zmianie.
- `CONTEXT.md`: słownik pojęć. Przeczytaj, zanim nazwiesz coś w kodzie, interfejsie albo rozmowie. Nowe pojęcie dopisz.
- `docs/koncepcja.md`: kierunek całej gry (mapa, armia, zarządcy, światy). Przeczytaj przed zmianą kształtu stanu gry i przed nową mechaniką.
- `docs/plan-mvp.md`: zakres i etapy MVP z kryteriami ukończenia. Przeczytaj, zanim zaczniesz kolejny etap.

## Sprawdzanie zmian
Zmiana w kodzie jest gotowa, gdy przechodzą oba:
```bash
npm run typecheck   # Vite nie sprawdza typów, a lintera nie ma
npm test
```

## Zasady kodu
- **Determinizm czasu**: stan zależy tylko od przekazanego czasu. Tydzień nieobecności daje dokładnie ten sam stan co tydzień z otwartą grą, niezależnie od liczby odświeżeń.
- **Czysta logika**: `src/game/` działa i testuje się bez przeglądarki.
- **Balans w configu**: każda liczba balansu mieszka w `src/game/config.ts`.
- **Trwały zapis**: gracz używa jednego zapisu na wielu urządzeniach i przez wiele wersji gry. Zmiana kształtu stanu obejmuje wczytanie starszych zapisów.
- **Trzy ekrany**: laptop, tablet i telefon są równorzędne, więc interfejs działa na dotyk i na małym ekranie.
- **Otwarta droga**: buduj tylko bieżący zakres, ale tak, żeby zmieściło się w nim wiele zamków, wiele światów i dłuższa lista surowców. Surowce należą do świata, wspólnie dla jego zamków.

## Konwencje repo
- Interfejs gry i dokumentacja są po polsku.
- Pliki grilling i handoff commituj osobno jako „ai notes”, na bieżącym feature branchu.
- Pliki dla agentów (`CLAUDE.md`, `CONTEXT.md`, `docs/zasady.md` i podobne) pisz i zmieniaj ze skillem `writing-for-agents`.
- Gdy dochodzi duża mechanika (np. armia, mapa) albo `docs/zasady.md` przekracza ok. 150 linii, podziel go na `docs/zasady/<mechanika>.md` ze spisem w `docs/zasady/README.md` i popraw wszystkie odnośniki.
- Decyzje techniczne trudne do odwrócenia zapisuj w `docs/adr/`, a decyzje o rozgrywce w zasadach.
