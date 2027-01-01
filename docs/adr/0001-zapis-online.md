# 0001: Zapis online w bazie artifactu Claude

Status: przyjęte, 2026-12-31.

## Decyzja
Gra działa jako prywatny artifact na koncie Karola. Zapis trzyma `db` artifactu w dokumencie `data/users/<id>/save`, jako jeden tekst w polu `text` (format z `src/app/save.ts`).

- **Najpierw urządzenie**: kontroler czyta i pisze synchronicznie do `localStorage`, a `src/app/sync.ts` uzgadnia zapis z siecią w tle. Dzięki temu akcje działają od razu i bez internetu.
- **Uzgadnianie trójstronne**: `src/app/reconcile.ts` porównuje oba zapisy z ostatnim zapisem z sieci, który gra na urządzeniu już uwzględnia (znacznik `medival_times.synced`). Znacznik opisuje zapis leżący w `localStorage`: gdy ten odrzuca nowszy, znacznik też zostaje przy starym, inaczej stary zapis wyglądałby na nowszy od sieci. Zapis wysłany bez potwierdzenia jest w nim osobno (`sent`), bo mógł dojść albo nie. Dalszy ciąg gry nie cofa ani rewizji, ani decyzji, więc cofnięty zapis w sieci pochodzi ze spóźnionego urządzenia i sam trafia do kopii. `db` nie ma transakcji i wygrywa w nim ostatni zapis, dlatego przed każdym wysłaniem czytamy, co jest w sieci.
- **Równoczesne decyzje**: dwa urządzenia mogą dojść do tej samej rewizji różnymi decyzjami. Rozróżnia je `decidedAt`, chwila ostatniej decyzji. Starsze wersje gry jej nie zapisują, więc jej brak nie oznacza konfliktu.
- **Bez kopii nie ma podmiany**: gdy gra z sieci ma zastąpić zdrową lokalną, a tej nie da się odłożyć do kopii, uzgadnianie staje. Urządzenie zostaje przy swojej grze, nic nie wysyła i ponawia próbę, a gracz widzi baner. Wstrzymanie żyje w pamięci karty. Nie obejmuje gry z sieci, która przegrywa: ta przepada, gdy jej kopii nie da się zapisać (świadomie, to zbieg dwóch rzadkich awarii).
- **Podbijanie numeru**: otwarta gra przyjmuje tylko zapis z wyższą rewizją, więc zwycięzca z niższą dostaje wyższą i trafia na obie strony.

## Skutki
- Między odczytem a wysłaniem zostaje ułamek sekundy, w którym równoczesna akcja na drugim urządzeniu może przepaść.
- Usunięcie artifactu usuwa zapis online. Zostają kopie na urządzeniach i pobrane pliki.
- Dokument mieści 256 KiB.
- `claude.use()` zwraca `null` i bez sieci, i bez dostępu, więc na stronie w Claude `null` to błąd połączenia. Ktoś bez dostępu do zapisu online nie zacznie gry.
- Poza Claude `window.claude` nie istnieje i gra zapisuje się tylko lokalnie.

## Odrzucone
Dysk Google: wymaga konektora i zgód, a `db` daje prywatne dane gracza bez konfiguracji.
