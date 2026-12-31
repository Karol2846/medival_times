# 0001: Zapis online w bazie artifactu Claude

Status: przyjęte, 2026-12-31.

## Decyzja
Gra działa jako prywatny artifact na koncie Karola. Zapis trzyma `db` artifactu w dokumencie `data/users/<id>/save`, jako jeden tekst w polu `text` (format z `src/app/save.ts`).

- **Najpierw urządzenie**: kontroler czyta i pisze synchronicznie do `localStorage`, a `src/app/sync.ts` uzgadnia zapis z siecią w tle. Dzięki temu akcje działają od razu i bez internetu.
- **Uzgadnianie trójstronne**: `src/app/reconcile.ts` porównuje oba zapisy z ostatnim wspólnym (`medival_times.synced`). `db` nie ma transakcji i wygrywa w nim ostatni zapis, dlatego przed każdym wysłaniem czytamy, co jest w sieci.
- **Podbijanie numeru**: otwarta gra przyjmuje tylko zapis z wyższą rewizją, więc zwycięzca z sieci dostaje wyższą i wraca do sieci.

## Skutki
- Między odczytem a wysłaniem zostaje ułamek sekundy, w którym równoczesna akcja na drugim urządzeniu może przepaść.
- Usunięcie artifactu usuwa zapis online. Zostają kopie na urządzeniach i pobrane pliki.
- Dokument mieści 256 KiB.
- Poza Claude `window.claude` nie istnieje i gra zapisuje się tylko lokalnie.

## Odrzucone
Dysk Google: wymaga konektora i zgód, a `db` daje prywatne dane gracza bez konfiguracji.
