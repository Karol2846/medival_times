# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Czym jest projekt
Jednoosobowa, przeglądarkowa gra strategiczna o rozbudowie zamku i podbijaniu mapy. Bez końca, bez innych graczy i bez płatności. Przed zmianą mechaniki przeczytaj:
- `CONTEXT.md`: słownik pojęć. Używaj tych nazw w kodzie, interfejsie i rozmowie, a nowe pojęcia dopisuj.
- `docs/zasady.md`: obowiązujące zasady ze statusem i powodem. Tu zapisuj każdą nową decyzję Karola i każde swoje założenie.
- `docs/koncepcja.md`: kierunek całej gry.

To **oryginalna gra**. Gatunek jest wspólny z istniejącymi strategiami, ale nazwy, teksty, grafika, mapa, jednostki i balans mają być własne.

## Komendy
```bash
npm install                      # zależności (Node 24, patrz .nvmrc)
npm run dev                      # lokalny serwer
npm run typecheck                # same typy
npm run build                    # typy + build do dist/
npm test                         # wszystkie testy, jednorazowo
npx vitest run src/plik.test.ts  # jeden plik
npx vitest run -t "nazwa testu"  # jeden test po nazwie
```
Lintera nie ma. Vite nie sprawdza typów, robi to `tsc`.

## Zasady, które kształtują kod
- **Czas offline to rdzeń gry.** Stan po tygodniu nieobecności musi być taki sam jak po tygodniu z otwartą grą. Logika zależy więc od przekazanego czasu, a nie od liczby odświeżeń ekranu.
- **Logika oddzielona od wyglądu**, żeby dało się ją testować bez przeglądarki.
- **Balans w configu**: tempo, koszty i produkcja nie są wpisane na sztywno w logikę.
- **Granie raz w tygodniu musi wystarczać.** Magazyny i kolejka mieszczą co najmniej tydzień. Pod nieobecność gracza nie ma najazdów, a armia nie umiera.
- **Zapis przeżywa rozwój gry i jest wspólny dla urządzeń.** Zmiana kształtu stanu wymaga obsługi starszych zapisów.
- **Laptop, tablet i telefon** są równorzędne: interfejs działa na dotyk i na małym ekranie.

## Dokąd to zmierza
Nie buduj tych rzeczy na zapas, ale nie zamykaj im drogi:
- **Wiele zamków**: główny jest nie do stracenia, a zdobyte prowadzi zarządca z możliwością ręcznych zmian. Nie zakładaj, że zamek jest jeden.
- **Wiele światów** (średniowieczny, azjatycki, arabski, wikingowie), każdy z unikalnym zasobem. Magazyn jest wspólny dla zamków w jednym świecie, więc surowce należą do świata, nie do zamku. Lista surowców będzie rosła.
- **Mapa** rosnąca pierścieniami, z posterunkami i obcymi zamkami przejmowanymi etapami.
- **Armia**: walka rozstrzygana obliczeniem i pokazywana jako raport, ranni w szpitalu.
- **Utrzymanie**: mieszkańcy i żołnierze zużywają zasoby, a braki zmniejszają ich liczbę. Mieszkańcy odrastają sami, żołnierze nie.

Otwarte pytanie: czy braki mają ruszać armię pod nieobecność gracza. Kłóci się to z zasadą, że armia wtedy nie umiera, więc zapytaj Karola, zanim to zaimplementujesz.

## Konwencje repo
- Interfejs gry i dokumentacja po polsku.
- Pliki grilling i handoff trafiają do osobnych commitów „ai notes” na bieżącym feature branchu, nie na osobny branch.
