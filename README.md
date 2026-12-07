# Garaż

Prosta aplikacja (PWA) do pojazdów: tankowania, spalanie, serwis, wydatki, terminy i kalkulatory.
Działa w telefonie jak zwykła aplikacja, także bez internetu. Dane zostają **tylko w telefonie** – nic nie jest wysyłane na żaden serwer.

## Co potrafi

- **Pojazdy** – marka, model, rok, silnik, paliwo (w tym Benzyna + LPG), obrazek (np. logo marki z telefonu).
  Zmiana pojazdu: dotknij jego nazwy u góry ekranu (tam też ołówek „Edytuj”).
- **Historia** – zakładki Wszystko / Paliwo / Serwis / Wydatki (przełączanie także przesunięciem palcem);
  każda kategoria liczy tylko swoje. Lupa: szukanie po nazwie, warsztacie, miejscu, notatce i dacie, z sumą znalezionych.
  Dotknięcie wpisu otwiera podgląd z przyciskami Edytuj, Powiel (kopia z dzisiejszą datą) i Usuń.
- **Ekran pojazdu** (dotknij przebiegu na Starcie) – przebieg z wykresem, dane od zakupu i koszty osobno:
  serwis łącznie, wydatki na miesiąc, paliwo na 100 km oraz „Rok po roku” (paliwo, serwis, wydatki i km w każdym roku).
- **Zakup** – data, cena i przebieg przy zakupie.
- **Przebieg** – szybka aktualizacja ze Startu i wykres z ostatnich 12 miesięcy z podziałem na miesiące.
  Liczą się też kilometry wpisane przy tankowaniach i serwisie.
- **Tankowania** – litry, cena, kwota (liczy się sama), przebieg (bez niego pyta, bo nie policzy spalania),
  „do pełna” i „poprzednie niezapisane”. Nowy wpis: zakładki Tankowanie / Serwis / Wydatek, też przesunięciem palcem.
  Spalanie liczone od pełnego do pełnego baku; przy LPG osobno dla gazu i benzyny.
- **Serwis** – lista pozycji („co zrobiono”, ceny opcjonalne), robocizna, warsztat albo „zrobione samemu”,
  albo sama kwota za całość z faktury. Pytanie „Czy to był termin z listy?” – zaznaczone terminy
  liczą się od nowa od tego wpisu (kilka naraz też można).
- **Wydatki** – ten sam układ co serwis (kilka pozycji, kwota za całość) plus „Gdzie”, np. OC, myjnia, parking.
- **Cena pozycji** może zawierać mnożenie: `2x85` zapisze 170 zł i zapamięta 2 × 85 zł.
- **Terminy** – Przegląd i OC zawsze na górze, z datą „ważny do” (można je wyłączyć w ustawieniach pojazdu).
  Eksploatacja (olej, płyny, rozrząd…): co X km i/lub co Y miesięcy – co pierwsze nastąpi, z paskiem postępu.
  Gotowe szablony (olej, płyny, rozrząd, zmiana opon…). Nowy termin podpowiada ostatni pasujący wpis z historii.
  Do 60 dni pokazuje „za X dni”, potem „dziś” i „po terminie”. Wpis serwisu/wydatku może przestawić termin;
  OC przedłuża się o 12 mies. od końca polisy, przegląd – o rok od dnia badania.
- **Kalkulatory** – koszt podróży i rzeczywiste spalanie.
- **Kopia danych** – zapis i wczytanie pliku `.json` (Ustawienia). W aplikacji Android także automatyczna kopia
  do Dokumenty/Garaż.
- **Wygląd** – jasny, ciemny albo automatycznie jak w telefonie.

## Aplikacja Android (APK)

Instrukcja budowania pliku APK z powiadomieniami: **[ANDROID.md](ANDROID.md)**.

## Wgranie na GitHub Pages

1. Utwórz nowe repozytorium, np. `garaz`.
2. Wgraj **zawartość** tego folderu (nie sam folder) do głównego katalogu repozytorium:
   `index.html`, `manifest.webmanifest`, `sw.js`, `README.md` oraz foldery `css`, `js`, `icons`, `fonts`.
3. W repozytorium: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   gałąź `main`, folder `/ (root)` → **Save**.
4. Po minucie–dwóch strona będzie pod adresem `https://<twoj-login>.github.io/garaz/`.
5. Otwórz ten adres w Chrome na telefonie → menu ⋮ → **Dodaj do ekranu głównego / Zainstaluj aplikację**.

## Aktualizacje

Po wgraniu nowych plików aplikacja pobierze je sama przy następnym uruchomieniu z internetem
(czasem trzeba ją zamknąć i otworzyć drugi raz). Dane w telefonie zostają nietknięte.

## Ważne o danych

Dane siedzą w pamięci przeglądarki na telefonie. Wyczyszczenie danych Chrome, odinstalowanie
aplikacji albo zmiana telefonu = utrata danych. **Rób co jakiś czas kopię** (Ustawienia → Zapisz kopię)
i trzymaj plik np. na Dysku Google.

## Pliki

```
index.html            szkielet aplikacji
manifest.webmanifest  nazwa, ikony, tryb aplikacji
sw.js                 działanie offline
css/style.css         wygląd (kolory: grafit #2A2E33, pomarańcz #B8520F)
js/app.js             ekrany i nawigacja
js/store.js           zapis danych w telefonie, kopia
js/calc.js            spalanie, koszty, terminy
js/util.js            formatowanie liczb i dat
js/icons.js           ikony (Lucide, licencja ISC)
js/native.js          tylko w aplikacji Android: powiadomienia, kopie, sprawdzanie aktualizacji, przycisk wstecz
package.json, capacitor.config.json, scripts/, assets/, .github/   budowanie APK (patrz ANDROID.md)
icons/                ikona aplikacji
fonts/                czcionka Google Sans (licencja OFL, działa offline)
```
