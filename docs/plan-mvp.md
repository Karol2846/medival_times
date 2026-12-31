# Plan MVP

Status: wszystkie etapy zrobione. Karol potwierdził grę na laptopie i telefonie oraz pobieranie kopii (2026-12-31).
Pełny opis gry: `koncepcja.md`, szczegółowe zasady: `zasady.md`, pojęcia: `../CONTEXT.md`

## Co wchodzi?
- **Zamek (osada)**: Zamek, mury, chaty drwala, kamieniarze, farmy, domy i magazyny.
  - Wyznaczone miejsca na budynki.
  - Kilka takich samych budynków dozwolone, poza Zamkiem i murami.
- **Surowce**: drewno, kamień, żywność, złoto.
- **Rozwój**: Zamek odblokowuje poziomy i więcej budów naraz, mury nowe miejsca.
- **Kolejka**: bez limitu, koszt pobierany przy starcie budowy.
  - Przy braku surowców czeka, bez przeskakiwania.
  - Można przestawiać i usuwać. Przerwana budowa zwraca 100% surowców.
- **Mieszkańcy**: jedzą żywność i płacą podatki w złocie.
  - Brak żywności ──> mniej ludzi ──> mniej złota.
  - Gdy żywność wraca, ludność sama rośnie do limitu.
- **Prognoza żywności**: ostrzega, zanim jej zabraknie.
- **Czas offline**: gra dolicza wszystko i pokazuje raport.
- **Wygląd**: ciepły, bajkowy, własny styl. Laptop, tablet i telefon.

## Co nie wchodzi?
Armia, walka, szpital, mapa, posterunki, obce zamki, zarządcy, stal, tartak, targ, badania, inne światy.

## Technologia
- TypeScript, HTML/CSS, grafika SVG, w przeglądarce.
- Tempo, koszty i produkcja w jednym configu.
- Prywatna strona na koncie Claude z zapisem online.

## Etapy
1. **Config i silnik**: surowce, ludność, kolejka, czas offline.
   - Gotowe, gdy testy potwierdzą, że tydzień offline daje ten sam wynik co tydzień z otwartą grą.
2. **Ekran zamku**: budynki, kolejka, raport, prognoza żywności.
   - Gotowe, gdy da się wygodnie grać na laptopie i na ekranie wielkości telefonu.
3. **Strona i zapis online**.
   - Gotowe, gdy gra zaczęta na laptopie da się kontynuować na telefonie.
   - Do tego przycisk „pobierz kopię zapisu”.

## Tempo na start (do strojenia w configu)
- Pierwsze poziomy: minuty.
- Po kilku dniach: godziny.
- Po miesiącu: 1-3 dni na budynek.
- Magazyny i kolejka mieszczą co najmniej tydzień.
