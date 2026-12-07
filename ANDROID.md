# Garaż jako aplikacja Android (APK)

Ta sama aplikacja co w przeglądarce, spakowana jako plik APK – z powiadomieniami o terminach.
Plik APK buduje automat na GitHubie (GitHub Actions). Nie trzeba instalować Android Studio.

## Jednorazowe przygotowanie

### 1. Pliki w repozytorium
Wgraj do repozytorium nowe i zmienione pliki z paczki.

Foldery zaczynające się od kropki GitHub w przeglądarce czasem pomija, więc dwa pliki dodaj ręcznie:
**Add file → Create new file**, wpisz nazwę i wklej zawartość:

- `.github/workflows/android.yml` (z paczki)
- `.gitignore` (z paczki)

### 2. Sekrety (klucz do podpisywania)
W repozytorium: **Settings → Secrets and variables → Actions → New repository secret**.
Dodaj cztery sekrety – nazwy i wartości są w pliku `SEKRETY-GitHub.txt`:

| Nazwa | Co to jest |
|---|---|
| `KEYSTORE_BASE64` | klucz podpisu zapisany jako tekst |
| `KEYSTORE_PASSWORD` | hasło do klucza |
| `KEY_ALIAS` | `garaz` |
| `KEY_PASSWORD` | to samo hasło co wyżej |

**Ważne:** plik `garaz-release.keystore` i hasło schowaj w bezpiecznym miejscu (np. menedżer haseł, Dysk Google).
Każda kolejna wersja musi być podpisana tym samym kluczem – bez niego nowej wersji nie da się zainstalować
na starą, a odinstalowanie usuwa dane. Nie wgrywaj klucza do repozytorium.

## Budowanie APK

1. Zakładka **Actions → Android APK → Run workflow → Run workflow**.
2. Po ok. 5–10 minutach zielony znaczek = gotowe.
3. Plik jest w zakładce **Releases** (strona główna repozytorium, po prawej) jako `Garaz-1.8.0-N.apk`.

Jeśli coś pójdzie nie tak (czerwony znaczek), otwórz przebieg, kliknij czerwony krok i skopiuj ostatnie linijki błędu.

## Instalacja na telefonie (Samsung)

1. Na telefonie otwórz stronę **Releases** repozytorium i pobierz plik `.apk`.
2. Otwórz pobrany plik. Telefon zapyta o zgodę na instalację z Chrome – zezwól.
3. Jeśli Samsung zablokuje instalację: **Ustawienia → Bezpieczeństwo i prywatność → Blokada automatyczna** – wyłącz na czas instalacji.
4. Jeśli Play Protect ostrzeże o nieznanej aplikacji: **Więcej szczegółów → Zainstaluj mimo to**.
5. Przy pierwszym uruchomieniu zgódź się na powiadomienia.

## Przeniesienie danych z wersji w przeglądarce

Aplikacja ma osobną pamięć niż Chrome, więc dane przenosisz raz:

1. W wersji przeglądarkowej: **Ustawienia → Zapisz kopię** (plik `.json` trafi do Pobranych).
2. W aplikacji: **Ustawienia → Wczytaj kopię** → wybierz ten plik.

Wersja w przeglądarce działa dalej, ale to dwie osobne kopie danych – wpisuj w jednej.

## Powiadomienia

Ustawienia → Powiadomienia. Przychodzi **najwyżej jedno dziennie** (o wybranej godzinie), z listą wszystkich spraw.
Dotknięcie otwiera właściwe miejsce: termin, okienko przebiegu albo Ustawienia.

- **Terminy** – do wyboru: miesiąc przed, tydzień przed, dzień przed, w dniu. Domyślnie miesiąc, tydzień i w dniu.
- **Po terminie** – co tydzień, do 4 razy, aż wpiszesz serwis albo nową datę.
- **Terminy w km** (np. olej) – ok. tydzień przed limitem, wyliczone ze średniego przebiegu;
  im częściej wpisujesz przebieg, tym trafniej. Po przekroczeniu limitu – jak „po terminie”.
- **Przebieg** – gdy przez 2 tygodnie (albo miesiąc) nie było żadnego przebiegu: ani z tankowania,
  ani z serwisu, ani wpisanego ręcznie.
- **Kopia poza telefonem** – gdy przez 30 dni nie było kopii wysłanej na Dysk, mailem itp.
- **Podsumowanie miesiąca** – 1. dnia: koszty z poprzedniego miesiąca. Domyślnie wyłączone.
- Dla jednego pojazdu można wyłączyć wszystko (ustawienia pojazdu → Powiadomienia), np. quad poza sezonem.
- Przypomnienia mogą przyjść kilkanaście minut po ustawionej godzinie – Android grupuje je, żeby oszczędzać baterię.
- Po każdym zapisie i otwarciu aplikacji lista przypomnień układa się od nowa.

## Kopia automatyczna

Przy otwarciu aplikacji, jeśli od poprzedniej minęło 7 dni, zapisuje się plik w **Dokumenty/Garaż**
(4 ostatnie pliki). Ten plik zostaje nawet po odinstalowaniu aplikacji – po ponownej instalacji
wczytasz go przez **Ustawienia → Wczytaj kopię**. Nie chroni przed zgubieniem telefonu – od tego jest
„Zapisz kopię” (Dysk Google, mail).

## Sprawdzanie aktualizacji

Aplikacja raz na 12 godzin sprawdza na GitHubie (zakładka Releases tego repozytorium), czy jest nowszy APK.
Jeśli tak – na Starcie pojawia się „Dostępna wersja…” z przyciskiem Pobierz. Można też sprawdzić ręcznie
na dole Ustawień. Repozytorium musi być publiczne (tak jak przy GitHub Pages).

## Aktualizacja aplikacji

1. Wgraj zmienione pliki do repozytorium.
2. Zmień numer wersji w `package.json` (pole `"version"`) i w `js/app.js` (`VERSION`), np. na `1.9.1`.
3. **Actions → Android APK → Run workflow**.
4. Pobierz nowy APK i zainstaluj na starą wersję – dane zostają.
