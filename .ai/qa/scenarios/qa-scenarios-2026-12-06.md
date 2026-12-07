# Scenariusze QA — od 2026-12-02

Okno raportu: **2026-12-02 → 2026-12-06** (trasy dla gałęzi `main`). Zgłoszenie: [#1211](https://github.com/wladku/Vereino/issues/1211). Poprzedni raport: `qa-scenarios-2026-12-02` ([#1031](https://github.com/wladku/Vereino/issues/1031)).

## Podsumowanie

- Przejrzano **106 scalonych PR**, wszystkie do `main`, żaden do innej gałęzi. 1 wykluczony (poprzednie wydanie tego raportu, #1047). 14 PR scalonych 2 grudnia opisał już poprzedni raport; 3 z nich (#1025, #1026, #1029) były tam kartami „jeszcze niescalony” i dostają tu krótkie karty po scaleniu. Pozostałe **91** są nowe.
- **51 scenariuszy** (16 P0, 25 P1, 10 P2), w tym **31 na telefonie**: obejmują 48 nowych PR i 3 wcześniej niescalone. **43 PR** nie wymagają ręcznego sprawdzenia (dokumentacja, specyfikacje, testy, CI, aktualizacje zależności).
- Najbardziej ryzykowny temat: **jedno konto opiekuna w kilku klubach** — łączenie klubów z zaproszenia, wspólne hasło i logowanie Google, scalanie i odłączanie kont, przełącznik klubów w panelu. Każdy błąd może pokazać dane jednego klubu w drugim, dlatego te karty są P0 i zawierają próby z adresu innego klubu.
- Dalej P0: zaproszenia i zapisy (kto może przyjąć link, unieważnienie linku kończy rozpoczęte ustawianie hasła, nowy opiekun przy przyjęciu wniosku), limit błędnych kodów drugiego składnika, wylogowanie po zmianie roli, wpisowe na turnieje (gotówka i przelew) oraz klucze Stripe klubu w Finansach.
- Nowe dla trenerów i rodziców na telefonie: **dyżury wolontariuszy** (zapis jednym dotknięciem, zamiany, przydziały, kafelek na „Dziś”), **powiadomienia push** w zainstalowanej aplikacji, **turnieje i obozy otwarte** z zapisami osób spoza klubu, wybór wyglądu (jasny, ciemny) oraz nowe polskie nazwy w menu i na ekranach po przeglądzie właściciela.
- 29 spraw nie dało się rozstrzygnąć z kodu (głównie: co jest włączone na stagingu — push, połączone kluby, drugi klub, poczta); są w sekcji „Nierozstrzygnięte”.

## Jak korzystać z raportu

- **Trenerzy-testerzy** testują na **stagingu** w klubie pilotażowym założonym przez `club_core seed-pilot` (profil `docs/ops/pilot-club.example.json`, wyłącznie fikcyjne osoby, adresy `.example`). Każdą rolę poza administratorem klubu i stronami zaplecza (`/backend`) sprawdzaj na telefonie albo w oknie przeglądarki o szerokości 375 px. Karty na telefon są w każdym priorytecie pierwsze.
- Używaj tylko fikcyjnych danych przykładowego klubu. Nigdy nie wpisuj na stagingu prawdziwego imienia, nazwiska, e-maila ani telefonu dziecka, opiekuna czy trenera.
- Interfejs jest **po polsku**. Każda etykieta w cudzysłowie („…”) to tekst z polskiego katalogu (`pl.json`) na `main` po przeglądzie nazewnictwa (#1196). „…”, N albo `<…>` oznacza wartość, która się zmienia.
- Scenariusze operatora (powłoka, GitHub Actions) wykonuje właściciel na stagingu albo na jednorazowej bazie, nigdy na produkcji; nigdy nie wypisuj sekretów. Klucze Stripe tylko testowe.
- Zaznacz każdy punkt „Co sprawdzić”, a wszystko z „Co może pójść nie tak”, co zobaczysz, zgłoś jako nowe zgłoszenie. Numery scenariuszy (S01 …) obowiązują tylko w tym raporcie.

## Zalecana kolejność

| Id | Priorytet | Urządzenie | Rola | Scenariusz | PR |
|---|---|---|---|---|---|
| S01 | P0 | telefon 375 px (trener) + komputer lub druga przeglądarka (administrator) | Trener z pilotażowego klubu (`trener@pilot.example`) na telefonie oraz administrator klubu na drugim urządzeniu | Wylogowanie po zmianie roli mówi, dlaczego (i nagłówek z nazwą klubu) | [#1161](https://github.com/wladku/Vereino/pull/1161) |
| S02 | P0 | telefon 375 px | Opiekun: rodzic@pilot.example w klubie pilotażowym „Orły Testowo” oraz konto opiekuna w drugim klubie (patrz „Zanim zaczniesz”) | Połączenie drugiego klubu z zaproszenia i przełączanie klubów | [#1146](https://github.com/wladku/Vereino/pull/1146) |
| S03 | P0 | telefon 375 px | Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i drugi klub) | „Wszystkie kluby”: wspólny kalendarz i lista „Do zrobienia” bez wycieku danych | [#1168](https://github.com/wladku/Vereino/pull/1168) |
| S04 | P0 | telefon 375 px | Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i drugi klub) | To samo hasło w połączonych klubach i logowanie przez Google | [#1167](https://github.com/wladku/Vereino/pull/1167) |
| S05 | P0 | telefon 375 px | Opiekun mający osobne konta w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i konto w drugim klubie) | Dołączanie istniejącego drugiego konta (kody z e-maila) i odłączanie klubu | [#1169](https://github.com/wladku/Vereino/pull/1169) |
| S06 | P0 | telefon 375 px | Trener: trener@pilot.example (rola trenera w „Orły Testowo”) połączony z kontem opiekuna w drugim klubie; drugi tester: właściciel lub administrator klubu | Połączenie z klubem, w którym ta sama osoba ma ostrzejszą rolę, kończy sesje od razu | [#1185](https://github.com/wladku/Vereino/pull/1185) |
| S07 | P0 | telefon 375 px, okno prywatne (bez logowania) | Osoba z zewnątrz, niezalogowana (własny adres e-mail testera, np. skrzynka testowa); drugi tester jako organizator | Zapis osoby z zewnątrz: formularz, e-mail potwierdzający, status i wycofanie | [#1121](https://github.com/wladku/Vereino/pull/1121), [#1116](https://github.com/wladku/Vereino/pull/1116) |
| S08 | P0 | telefon 375 px, okno prywatne | Osoba z zewnątrz (niezalogowana); trener jako organizator do sprawdzenia skrzynki zgłoszeń | Podwójne wysłanie, ponowne wysłanie linku i zgłoszenie po terminie lub z błędnymi linkami | [#1159](https://github.com/wladku/Vereino/pull/1159), [#1121](https://github.com/wladku/Vereino/pull/1121) |
| S09 | P0 | telefon 375 px dla trenera; komputer do kontroli płatności | Trener-organizator (trener@pilot.example, imprezę wskazuje administrator) oraz osoba z zewnątrz zgłaszająca się; skarbnik/administrator do kontroli należności na komputerze | Wpisowe jako należność: przyjęcie zgłoszenia, wpłata gotówką i przelewem, anulowanie | [#1151](https://github.com/wladku/Vereino/pull/1151) |
| S10 | P0 | telefon 375 px | Trener `trener@pilot.example` (grupa Żaki); administrator klubu do przygotowania danych | Trener widzi i bierze link zaproszenia tylko rodzica w pełnym zasięgu | [#1190](https://github.com/wladku/Vereino/pull/1190) |
| S11 | P0 | komputer do wygenerowania linków, telefon 375 px do otwarcia ich | Administrator klubu (komputer) i rodzic z kontem jeszcze nieaktywnym (telefon, np. `rodzic@pilot.example` przed pierwszym logowaniem) | Nowy link zaproszenia unieważnia ustawianie hasła zaczęte ze starego | [#1073](https://github.com/wladku/Vereino/pull/1073) |
| S12 | P0 | komputer, wspólna przeglądarka (dwie osoby po kolei) | Pracownik panelu: administrator klubu lub trener z uprawnieniem do push (pilotażowe konta `*.example`) | Push w panelu: strona, pozycja w menu i wylogowanie usuwające subskrypcję tej przeglądarki | [#1166](https://github.com/wladku/Vereino/pull/1166), [#1175](https://github.com/wladku/Vereino/pull/1175), [#1176](https://github.com/wladku/Vereino/pull/1176) |
| S13 | P0 | komputer | Pracownik klubu (trener lub administrator, np. trener@pilot.example) z kontami w dwóch połączonych klubach, plus drugi tester jako zwykły członek | Przełącznik klubów w panelu administracyjnym dla pracownika z kilku klubów | [#1187](https://github.com/wladku/Vereino/pull/1187) |
| S14 | P0 | komputer (formularz zgłoszeniowy można wypełnić na telefonie) | Koordynator lub administrator klubu; zgłaszający z formularza publicznego (adres `*.example`) | Przyjęcie zgłoszenia: istniejąca osoba dostaje zaproszenie tylko na zapisany adres, nowy opiekun wymaga potwierdzenia | [#1084](https://github.com/wladku/Vereino/pull/1084) |
| S15 | P0 | komputer (te same kroki działają na telefonie) | Konto personelu klubu, które loguje się hasłem i kodem z e-maila (np. administrator klubu); osobne konto testowe, nie wspólne | Limit błędnych kodów drugiego składnika (10 na konto na 24 godziny) i e-mail z nazwą klubu | [#1104](https://github.com/wladku/Vereino/pull/1104), [#1199](https://github.com/wladku/Vereino/pull/1199) |
| S16 | P0 | komputer, język polski | Administrator klubu (i skarbnik); konto „Orły Testowo”. Tylko klucze testowe Stripe (`pk_test_`, `sk_test_`), nigdy produkcyjne. | Klub wpisuje własne klucze Stripe (Finanse › Płatność online), tylko tryb testowy | [#1149](https://github.com/wladku/Vereino/pull/1149) |
| S17 | P1 | telefon 375 px | Rodzic (rodzic@pilot.example); dodatkowo trener (trener@pilot.example) do dodania dyżuru | Rodzic zapisuje się na dyżur jednym dotknięciem i z niego rezygnuje | [#1135](https://github.com/wladku/Vereino/pull/1135) |
| S18 | P1 | telefon 375 px | Trener (trener@pilot.example) i rodzic (rodzic@pilot.example) | Strona „Dyżury”, kafelek na „Dziś” i szablony dyżurów | [#1138](https://github.com/wladku/Vereino/pull/1138) |
| S19 | P1 | telefon 375 px | Trener (trener@pilot.example) i rodzic (rodzic@pilot.example) | Dyżur na całe wydarzenie klubowe i „Szukają chętnych” | [#1163](https://github.com/wladku/Vereino/pull/1163), [#1173](https://github.com/wladku/Vereino/pull/1173) |
| S20 | P1 | telefon 375 px | Rodzic (rodzic@pilot.example) i trener (trener@pilot.example) | Prośba o zastępstwo, przejęcie dyżuru, „Do obsadzenia” i prośba o pomoc | [#1165](https://github.com/wladku/Vereino/pull/1165), [#1180](https://github.com/wladku/Vereino/pull/1180) |
| S21 | P1 | telefon 375 px | Trener-koordynator sekcji (trener@pilot.example) i rodzic (rodzic@pilot.example) | Przypisanie dyżuru z akceptacją i widok „Dyżury rodzin” | [#1179](https://github.com/wladku/Vereino/pull/1179) |
| S22 | P1 | telefon 375 px | Rodzic (rodzic@pilot.example) | Pozycja „Dyżury” w menu „Więcej” tylko przy włączonych dyżurach | [#1182](https://github.com/wladku/Vereino/pull/1182) |
| S23 | P1 | telefon 375 px, najlepiej Android Chrome oraz zainstalowana aplikacja (iPhone: tylko po „Do ekranu początkowego”) | Rodzic (`rodzic@pilot.example`) lub trener (`trener@pilot.example`) pilotażowego klubu | Włączanie powiadomień push w profilu: zgoda, urządzenia, ustawienia, próbne | [#1134](https://github.com/wladku/Vereino/pull/1134), [#1160](https://github.com/wladku/Vereino/pull/1160) |
| S24 | P1 | telefon 375 px z włączonym push (najlepiej zainstalowana aplikacja) oraz komputer lub druga przeglądarka do wykonania zmian | Trener (nadawca zmian) oraz rodzic lub trener z włączonym push na telefonie (odbiorca), grupa „Żaki” lub „Orliki” | Powiadomienia push o odwołanym lub przeniesionym treningu, wiadomościach, obecności i podwózkach | [#1134](https://github.com/wladku/Vereino/pull/1134), [#1137](https://github.com/wladku/Vereino/pull/1137), [#1160](https://github.com/wladku/Vereino/pull/1160) |
| S25 | P1 | telefon 375 px z włączonym push | Rodzic lub trener pilotażowego klubu z włączonym push | Cisza nocna i przypomnienia push | [#1166](https://github.com/wladku/Vereino/pull/1166) |
| S26 | P1 | telefon 375 px, adres instancji (nie adres klubu), także w aplikacji z Google Play jeśli jest | Dowolny rodzic lub trener, także niezalogowany (strony są publiczne) | Wyszukiwarka klubów, polityka prywatności i usuwanie konta (wymagania Google Play) | [#1198](https://github.com/wladku/Vereino/pull/1198) |
| S27 | P1 | telefon 375 px | Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example) i drugi opiekun z jednym klubem bez połączenia | Powiadomienia w aplikacji z nazwą klubu dla osób z połączonymi kontami | [#1172](https://github.com/wladku/Vereino/pull/1172) |
| S28 | P1 | telefon 375 px | Trener-organizator (trener@pilot.example); drugi tester jako osoba spoza imprezy | Skrzynka zgłoszeń organizatora: przyjęcie, odrzucenie, lista oczekujących, dodanie ręczne | [#1121](https://github.com/wladku/Vereino/pull/1121) |
| S29 | P1 | telefon 375 px | Organizator: trener-koordynator (trener@pilot.example) lub administrator klubu | Ustawienia zapisów i kategorie imprezy otwartej | [#1116](https://github.com/wladku/Vereino/pull/1116) |
| S30 | P1 | telefon 375 px (na boisku, w słońcu) | Trener-organizator (trener@pilot.example) | Dzień imprezy: odprawa zawodników i gotówka jednym dotknięciem | [#1200](https://github.com/wladku/Vereino/pull/1200) |
| S31 | P1 | telefon 375 px | Trener-organizator; osoba z zewnątrz do widoku publicznego | Klasyfikacja końcowa: wpisanie miejsc, publikacja i widok publiczny | [#1200](https://github.com/wladku/Vereino/pull/1200) |
| S32 | P1 | telefon 375 px | Trener `trener@pilot.example` i rodzic `rodzic@pilot.example`; administrator klubu dla porównania | Strona „Pilotaż klubu zakończył się” dla trenera i rodzica po wygaśnięciu pilotażu | [#1068](https://github.com/wladku/Vereino/pull/1068) |
| S33 | P1 | telefon 375 px, język polski | Trener (`trener@pilot.example`) i opiekun (`rodzic@pilot.example`) klubu „Orły Testowo” | Nowe polskie nazwy w menu i na głównych ekranach (trener i opiekun) | [#1196](https://github.com/wladku/Vereino/pull/1196) |
| S34 | P1 | telefon 375 px; słownik na komputerze | Trener (`trener@pilot.example`) i koordynator; administrator klubu do słownika (desktop) | Typ i podtyp SZSP na terminie (po scaleniu), z ostrzeżeniami | [#1029](https://github.com/wladku/Vereino/pull/1029) |
| S35 | P1 | telefon 375 px | Trener i koordynator klubu „Orły Testowo”; trener innej drużyny do próby negatywnej | Obecność w terminach SZSP i znacznik „przepisana” (po scaleniu) | [#1025](https://github.com/wladku/Vereino/pull/1025) |
| S36 | P1 | komputer | Właściciel klubu (administrator) | Przełącznik „Dyżury wolontariuszy” i termin rezygnacji w panelu | [#1135](https://github.com/wladku/Vereino/pull/1135) |
| S37 | P1 | komputer (druk lub „Zapisz jako PDF”) | Trener-organizator lub administrator klubu | Lista startowa: wydruk A4 i plik CSV | [#1200](https://github.com/wladku/Vereino/pull/1200) |
| S38 | P1 | komputer + powłoka na stagingu | Operator (konto operatora, nie superadministrator); właściciel z dostępem do powłoki | Operator: etapy wygaśnięcia klubu po pilotażu i powrót dostępu | [#1068](https://github.com/wladku/Vereino/pull/1068) |
| S39 | P1 | komputer, język polski | Administrator klubu „Orły Testowo” | Nowe polskie nazwy w panelu administracyjnym (menu, tytuły, zakładki, statusy) | [#1196](https://github.com/wladku/Vereino/pull/1196) |
| S40 | P1 | powłoka na hoście stagingowym (nie produkcyjnym) | Właściciel (operator) z dostępem do powłoki hosta stagingowego przez tailnet | Zapieczętowany Vault na stagingu: alert hosta i raport wdrożenia | [#1107](https://github.com/wladku/Vereino/pull/1107), [#1096](https://github.com/wladku/Vereino/pull/1096) |
| S41 | P1 | GitHub Actions i powłoka na stagingu (Railway lub VPS), nie produkcja | Właściciel (operator) z dostępem do GitHub Actions oraz do hosta stagingowego | Wdrożenie stagingu: przypięta atestacja z `main` i budowa bez montowania sekretu | [#1086](https://github.com/wladku/Vereino/pull/1086), [#1072](https://github.com/wladku/Vereino/pull/1072), [#1120](https://github.com/wladku/Vereino/pull/1120) |
| S42 | P2 | telefon 375 px | Rodzic lub trener pilotażowego klubu | Wybór wyglądu aplikacji (systemowy, jasny, ciemny) w profilu | [#1154](https://github.com/wladku/Vereino/pull/1154) |
| S43 | P2 | komputer | Administrator klubu | Panel administratora: tabela zgłoszeń na wydarzenia | [#1121](https://github.com/wladku/Vereino/pull/1121) |
| S44 | P2 | komputer | Dowolna osoba, komputer z klawiaturą | Klawisz Tab na ekranie logowania: e-mail, hasło, a dopiero potem Google | [#1150](https://github.com/wladku/Vereino/pull/1150) |
| S45 | P2 | komputer, potem telefon 375 px | Administrator klubu lub planista cyklu; konto „Orły Testowo” | Typ i podtyp SZSP w formularzu nowej aktywności (cykl) | [#1109](https://github.com/wladku/Vereino/pull/1109) |
| S46 | P2 | powłoka na stagingu | Właściciel (powłoka na stagingu) | Przypomnienia o dyżurach i wygasanie przypisań (polecenie `duties tick`) | [#1165](https://github.com/wladku/Vereino/pull/1165), [#1179](https://github.com/wladku/Vereino/pull/1179) |
| S47 | P2 | komputer, powłoka i GitHub Actions | Właściciel (operator): komputer i powłoka w repozytorium; konsola Google Play poza testem | Pakiet Androida dla Google Play: kontrola list adresów i budowa paczki | [#1206](https://github.com/wladku/Vereino/pull/1206) |
| S48 | P2 | komputer, zakładka Sieć w przeglądarce albo `curl -I` | Właściciel (powłoka lub narzędzia deweloperskie przeglądarki) | Strona linku zaproszenia nie wycieka tokenu: nagłówki no-referrer i no-store | [#1094](https://github.com/wladku/Vereino/pull/1094) |
| S49 | P2 | powłoka na stagingu | Właściciel (powłoka) | `club_core seed-pilot` odmawia w powłoce bez znacznika środowiska | [#1070](https://github.com/wladku/Vereino/pull/1070) |
| S50 | P2 | powłoka na stagingu, potem telefon 375 px | Operator (powłoka na stagingu); trener i koordynator odbierają powiadomienia | Przypomnienia SZSP o blokadzie i o konspekcie (po scaleniu) | [#1026](https://github.com/wladku/Vereino/pull/1026) |
| S51 | P2 | powłoka na stagingu (VPS) lub panel Railway dla stagingu | Właściciel (operator) z dostępem do stagingu | Zatrzymanie platformy kończy skrypt startowy kodem 0 | [#1204](https://github.com/wladku/Vereino/pull/1204) |

## Scenariusze

### P0 — Telefon

#### S01 · P0 — Wylogowanie po zmianie roli mówi, dlaczego (i nagłówek z nazwą klubu)

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Trener z pilotażowego klubu (`trener@pilot.example`) na telefonie oraz administrator klubu na drugim urządzeniu · **Urządzenie:** telefon 375 px (trener) + komputer lub druga przeglądarka (administrator) · **Dlaczego P0:** Etykiety: needs-qa, risk-medium, enhancement. Dotyczy sesji i logowania: zmiana roli na skarbnika lub administratora kończy sesje, a strona logowania ma to wyjaśnić, nie dając nikomu dostępu bez ponownego logowania.
**PR:** [#1161](https://github.com/wladku/Vereino/pull/1161) · **Zgłoszenia:** [#1152](https://github.com/wladku/Vereino/issues/1152)
**Trasa:** `/login` (strona logowania), `/club` — „Dziś”, w panelu `/backend` zmiana ról użytkownika
**Zanim zaczniesz:** Potrzebne konto trenera bez roli skarbnika i konto administratora klubu. Przypadek dwóch połączonych klubów (konto opiekuna w kilku klubach) nie jest do sprawdzenia w tym PR; wymaga osobnego testu po #1146. Nagłówek z nazwą klubu widać tylko w klubie bez logo i bez skrótu nazwy; jeśli pilotażowy klub ma logo lub skrót, zapisz to jako nietestowalne.

**Kroki**

1. Zaloguj się jako trener na telefonie i zostaw otwartą stronę „Dziś”.
2. Spójrz na nagłówek po lewej: zapisz, co w nim stoi (nazwa klubu, skrót, logo albo ogólne słowo).
3. Na drugim urządzeniu zaloguj się jako administrator klubu i nadaj temu trenerowi rolę skarbnika (lub administratora klubu).
4. Na telefonie trenera odśwież stronę lub przejdź do innej zakładki aplikacji.
5. Sprawdź komunikat na stronie logowania i zaloguj się ponownie jako trener (wymagany będzie dodatkowy krok logowania).
6. Dla porównania: wyloguj się sam, wróć na `/login` i zobacz, czy pojawia się ten sam komunikat.

**Co sprawdzić**

- [ ] Odświeżenie po zmianie roli → telefon ląduje na `/login` i pokazuje zdanie „Twoja rola w klubie się zmieniła i wymaga teraz dodatkowego kroku logowania, dlatego nastąpiło wylogowanie. Zaloguj się ponownie.”
- [ ] Zwykłe, własne wylogowanie → na `/login` nie ma tego zdania.
- [ ] Po ponownym zalogowaniu trener przechodzi dodatkowy krok logowania i wchodzi do klubu.
- [ ] Klub bez logo i bez skrótu nazwy → w nagłówku strefy członka widać nazwę klubu, a nie ogólne słowo „Klub”.
- [ ] Komunikat jest czytelny na 375 px, bez przewijania w bok.

**Co może pójść nie tak**

- Po zmianie roli telefon pokazuje zwykły ekran logowania bez żadnego wyjaśnienia.
- Komunikat o zmianie roli pojawia się po zwykłym wylogowaniu albo po wygaśnięciu sesji.
- Trener po zmianie roli nadal działa w starej sesji, bez dodatkowego kroku logowania.
- W nagłówku przez cały czas stoi ogólne słowo zamiast nazwy klubu.

#### S02 · P0 — Połączenie drugiego klubu z zaproszenia i przełączanie klubów

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Opiekun: rodzic@pilot.example w klubie pilotażowym „Orły Testowo” oraz konto opiekuna w drugim klubie (patrz „Zanim zaczniesz”) · **Urządzenie:** telefon 375 px · **Dlaczego P0:** Etykiety: feature, risk-high, needs-qa, qa. Ryzyko: wyciek danych między klubami i przejęcie cudzego konta przez link lub kod z niewłaściwego adresu; łączenie sesji i haseł.
**PR:** [#1146](https://github.com/wladku/Vereino/pull/1146) · **Zgłoszenia:** [#1139](https://github.com/wladku/Vereino/issues/1139)
**Trasa:** `/club/i/<token>` — „Zaproszenie” (strona zaproszenia), `/club/link/<kod>` — „Połączone kluby”, nagłówek strefy członka: „Zmień klub”
**Zanim zaczniesz:** Moduł jest domyślnie wyłączony: na stagingu musi być ustawione `VEREINO_ACCOUNT_LINKS=on` i domena klubów (adresy `<klub>.<domena>`), inaczej przycisk „Mam już konto w innym klubie Vereino” się nie pokaże (do ustalenia z właścicielem). Potrzebne dwa kluby na stagingu: pilotażowy „Orły Testowo” i drugi klub, w którym opiekun ma konto z tym samym adresem e-mail. Seed pilota tworzy tylko jeden klub, więc drugi trzeba założyć osobno (zob. „unresolved”). Zaproszenie rodzica (link osobisty) z klubu A i konto tego samego rodzica w klubie B.

**Kroki**

1. Otwórz na telefonie link zaproszenia z klubu A (`/club/i/<token>`), będąc niezalogowanym.
2. Dotknij „Mam już konto w innym klubie Vereino”, wpisz adres klubu B (sam skrót, np. „mojklub”, albo cały adres) i dotknij „Dalej”.
3. Na adresie klubu B zaloguj się („Zaloguj się i połącz”), potem na ekranie potwierdzenia przeczytaj tekst i dotknij „Połącz konta”.
4. Wróć do klubu A: sprawdź, że w nagłówku jest „Zmień klub”, otwórz go i wybierz klub B, a następnie wróć do A.
5. Powtórz krok 4 szybko dwa razy z rzędu oraz użyj przycisku „wstecz” w przeglądarce po potwierdzeniu.
6. Spróbuj otworzyć ten sam link `/club/link/<kod>` jeszcze raz i po ponad minucie od jego wygenerowania.

**Co sprawdzić**

- [ ] Wpisanie adresu → „Dalej” przenosi na adres klubu B, nie na żadną inną domenę.
- [ ] Ekran potwierdzenia pokazuje „Połączyć konto w klubie {host} z klubem {club}?” z nazwami obu klubów oraz tekst, że klub widzi tylko dane, które mu podasz.
- [ ] Po „Połącz konta” klub A nie prosi o drugie hasło: w klubie A obowiązuje to samo hasło co w klubie B.
- [ ] „Zmień klub” → „Twoje kluby” pokazuje oba kluby, bieżący jest oznaczony „Bieżący klub”; wybór klubu B otwiera go bez ponownego logowania.
- [ ] Ponowne otwarcie zużytego lub starego linku pokazuje „Ten link wygasł” z opisem „Link wygasł albo został już użyty.”
- [ ] Ponowne łączenie tej samej pary klubów pokazuje „To konto jest już połączone”.

**Co może pójść nie tak**

- Link z adresu klubu A otwarty pod adresem klubu C lub bez zalogowania daje dostęp zamiast „Ten link tu nie działa”.
- Zaproszenie na inny adres e-mail łączy konta zamiast pokazać „To zaproszenie jest na inny adres e-mail”.
- Wpisanie nieistniejącego adresu daje błąd techniczny zamiast „Nie znamy takiego adresu klubu. Sprawdź go i spróbuj ponownie.”
- Klub B zobaczył dane klubu A (lub odwrotnie) po połączeniu albo w podglądzie linku.
- Podwójne dotknięcie „Połącz konta” tworzy dwa połączenia lub błąd 500.

#### S03 · P0 — „Wszystkie kluby”: wspólny kalendarz i lista „Do zrobienia” bez wycieku danych

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i drugi klub) · **Urządzenie:** telefon 375 px · **Dlaczego P0:** Etykiety: feature, risk-medium, needs-qa. Ryzyko: widok łączy dane kilku klubów (obecności, opłaty, zgody, wiadomości); każdy klub ma pokazywać tylko dane własnych dzieci tego opiekuna, nigdy cudze.
**PR:** [#1168](https://github.com/wladku/Vereino/pull/1168) · **Zgłoszenia:** [#1141](https://github.com/wladku/Vereino/issues/1141)
**Trasa:** `/club` — „Dziś” (kafelek „Inne kluby”), `/club/all` — „Wszystkie kluby”
**Zanim zaczniesz:** Dwa połączone kluby (karta o połączeniu klubów) i w każdym coś do zrobienia: np. niezgłoszona obecność dziecka, otwarta opłata, brak zgody na regulamin, nieprzeczytana wiadomość. Dzieci w drugim klubie bez zgody na regulamin. Kafelek „Inne kluby” pokazuje się tylko przy połączonym koncie.

**Kroki**

1. Zaloguj się do klubu „Orły Testowo” i na „Dziś” znajdź kafelek „Inne kluby”.
2. Dotknij „Zobacz wszystkie kluby”, przejdź do `/club/all`.
3. Przejrzyj sekcję „Najbliższe 14 dni” i sekcję „Do zrobienia”, sprawdź podpisy „Dla: …” i nazwy klubów.
4. Dotknij wiersza z drugiego klubu: „Otwiera się w klubie {club}”, poczekaj na „Otwieranie…”.
5. Wróć i wyłącz sieć (tryb samolotowy), odśwież stronę, potem włącz sieć i użyj „Spróbuj ponownie”.
6. Odłącz drugi klub (karta o odłączeniu) i wróć na `/club/all`.

**Co sprawdzić**

- [ ] Na „Dziś” kafelek „Inne kluby” pokazuje „Do zrobienia: {count}” albo „Nic do zrobienia w innych klubach”.
- [ ] „Wszystkie kluby” zawiera terminy z obu klubów w „Najbliższe 14 dni”, odwołane oznaczone „Odwołane”, z linkiem „Otwórz kalendarz”.
- [ ] Pozycje typu „Opłaty do zapłaty: {count}”, „Obecności do zgłoszenia: {count}”, „Dzieci bez zgody na regulamin: {count}”, „Nieprzeczytane wiadomości: {count}” zgadzają się z tym, co widać wewnątrz każdego klubu.
- [ ] Dotknięcie pozycji otwiera właściwy klub na właściwej stronie, bez ponownego hasła.
- [ ] Bez sieci strona pokazuje „Brak połączenia. Strona pokazuje ostatnio wczytane dane.”
- [ ] Po odłączeniu klubu nie ma w widoku żadnych jego pozycji, a przy awarii jednego klubu pojawia się „Nie udało się wczytać danych klubu {club}.” zamiast pustej strony.

**Co może pójść nie tak**

- W jednym klubie widać dziecko, termin lub opłatę, które należą do innej rodziny albo do klubu, którego opiekun nie ma połączonego.
- Dziecko z klubu A pojawia się w danych klubu B.
- Licznik „Do zrobienia” nie zgadza się z zawartością klubów lub nie znika po załatwieniu sprawy.
- Kafelek „Inne kluby” widzi opiekun z jednym klubem.
- Jeden uszkodzony klub blokuje cały widok (biała strona) zamiast komunikatu o tym klubie.

#### S04 · P0 — To samo hasło w połączonych klubach i logowanie przez Google

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i drugi klub) · **Urządzenie:** telefon 375 px · **Dlaczego P0:** Etykiety: feature, risk-high, needs-qa, qa. Ryzyko: logowanie i hasła; zmiana hasła musi dotrzeć do wszystkich połączonych klubów, a logowanie przez Google nie może wpuścić do klubu, który nie jest połączony.
**PR:** [#1167](https://github.com/wladku/Vereino/pull/1167) · **Zgłoszenia:** [#1140](https://github.com/wladku/Vereino/issues/1140)
**Trasa:** `/club/profile` — „Profil i podopieczni” (sekcja „Konta w innych klubach” i „Hasło”), `/login`
**Zanim zaczniesz:** Dwa połączone kluby. Logowanie przez Google działa tylko, jeśli dostawca jest skonfigurowany na stagingu (do potwierdzenia z właścicielem); jeśli nie, tę część pomiń. Użyj hasła testowego, nie prawdziwego.

**Kroki**

1. Zaloguj się do klubu „Orły Testowo”, otwórz `/club/profile` i znajdź „Konta w innych klubach”.
2. W sekcji „Hasło” dotknij „Zmień hasło” i ustaw nowe hasło.
3. Wróć do „Konta w innych klubach” i sprawdź status przy drugim klubie.
4. Wyloguj się, zaloguj do drugiego klubu NOWYM hasłem, potem spróbuj STARYM hasłem.
5. Zmień hasło w drugim klubie i sprawdź logowanie w pierwszym.
6. Jeśli Google jest skonfigurowane: na `/login` drugiego klubu użyj „Zaloguj przez Google” kontem o tym samym adresie e-mail.

**Co sprawdzić**

- [ ] Po zmianie hasła przy klubie pojawia się „To samo hasło co tutaj, ostatnio zmienione {date}” albo „To samo hasło co tutaj”.
- [ ] Nowe hasło działa w obu klubach, stare w żadnym.
- [ ] Przy chwilowej awarii kopiowania widać „Hasło w klubie {club} nie zostało jeszcze zmienione. Zmień hasło jeszcze raz, aby wszędzie było takie samo.” i po ponownej zmianie komunikat znika.
- [ ] Zmiana hasła w jednym klubie nie zmienia hasła niepołączonego klubu ani cudzego konta o podobnym adresie.
- [ ] Logowanie przez Google na adresie klubu wchodzi do konta tego klubu, nie do innego.

**Co może pójść nie tak**

- Hasło zmienia się w klubie, który nie jest połączony, lub w koncie innej osoby.
- Stare hasło nadal działa w którymś z połączonych klubów.
- Zmiana hasła kończy się błędem, a lista nie pokazuje, że kopiowanie czeka.
- Logowanie przez Google na adresie klubu A otwiera konto z klubu B.
- Po zmianie hasła sesje na innych urządzeniach nie wygasają, choć powinny.

#### S05 · P0 — Dołączanie istniejącego drugiego konta (kody z e-maila) i odłączanie klubu

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Opiekun mający osobne konta w dwóch klubach (rodzic@pilot.example w „Orły Testowo” i konto w drugim klubie) · **Urządzenie:** telefon 375 px · **Dlaczego P0:** Etykiety: feature, risk-high, needs-qa, qa. Ryzyko: łączenie dwóch istniejących kont (przejęcie konta, brute force kodów, utrata dostępu), a odłączenie ma zachować dane każdego klubu.
**PR:** [#1169](https://github.com/wladku/Vereino/pull/1169) · **Zgłoszenia:** [#1142](https://github.com/wladku/Vereino/issues/1142)
**Trasa:** `/club/profile` — „Profil i podopieczni” (sekcja „Połącz z kontem w innym klubie” i „Konta w innych klubach”), potwierdzenie na adresie drugiego klubu (strona „Połączone kluby”)
**Zanim zaczniesz:** Dwa kluby z osobnymi kontami i osobnymi hasłami, oba z dostępną skrzynką e-mail testową (adresy `*.example` nie odbierają poczty, więc kody trzeba odczytać ze skrzynki testowej lub dziennika wysyłki stagingu; do ustalenia z właścicielem). Konta nie mogą być jeszcze połączone.

**Kroki**

1. W profilu klubu „Orły Testowo” w sekcji „Połącz z kontem w innym klubie” wpisz adres drugiego klubu i dotknij „Dalej”.
2. Na adresie drugiego klubu zaloguj się, na ekranie „Połączyć konto w klubie {club} z kontem w klubie {host}?” dotknij „Wyślij kody”.
3. Wpisz kod z e-maila pierwszego konta i kod z e-maila drugiego, dotknij „Połącz konta”.
4. Wpisz celowo błędny kod i obserwuj licznik prób; po piątej błędnej próbie spróbuj zacząć od nowa.
5. Po udanym połączeniu zaloguj się do obu klubów jednym hasłem (hasło klubu „{club}”), sprawdź e-mail „Twoje konta Vereino są połączone”.
6. W profilu przy drugim klubie dotknij „Odłącz”, w oknie „Odłączyć klub {club}?” dotknij „Odłącz” i spróbuj zalogować się do obu klubów osobno.

**Co sprawdzić**

- [ ] Po „Wyślij kody” w obu skrzynkach jest wiadomość „Twój kod Vereino do połączenia kont: {code}” z ważnością 15 minut.
- [ ] Błędny kod pokazuje „Jeden z kodów jest błędny. Pozostałe próby: {remaining}.”, a po piątej „Zbyt wiele błędnych kodów” z prośbą o ponowienie za 15 minut.
- [ ] Po udanym połączeniu ekran „Konta połączone” mówi, że oba konta używają hasła konta w klubie „{club}”.
- [ ] Po „Odłącz” pojawia się „Klub nie jest już połączony z Twoim kontem.”, a w e-mailu „Twoje konto Vereino nie jest już połączone”.
- [ ] Po odłączeniu każdy klub zachowuje swoje dane i obecne hasło, a logowanie wymaga osobnego logowania do każdego klubu.
- [ ] Próba połączenia już połączonego konta pokazuje „To konto jest już połączone — najpierw je odłącz.”

**Co może pójść nie tak**

- Kod z jednego klubu pasuje do drugiego, albo wystarczy jeden kod zamiast obu.
- Po wygaśnięciu kody nadal działają (zamiast „Kody wygasły. Zacznij od nowa w profilu.”).
- Blokada po błędnych kodach nie działa lub nie wygasa po 15 minutach.
- Po odłączeniu dane dziecka lub historia znikają z któregoś klubu.
- Link łączenia otwarty z adresu innego klubu lub bez sesji daje dostęp zamiast „Ten link tu nie działa”.
- Podwójne dotknięcie „Odłącz” lub „Połącz konta” kończy się błędem 500.

#### S06 · P0 — Połączenie z klubem, w którym ta sama osoba ma ostrzejszą rolę, kończy sesje od razu

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Trener: trener@pilot.example (rola trenera w „Orły Testowo”) połączony z kontem opiekuna w drugim klubie; drugi tester: właściciel lub administrator klubu · **Urządzenie:** telefon 375 px · **Dlaczego P0:** Etykiety: bug, security, skip-qa, risk-medium (zakres: sesje). Ryzyko: po połączeniu kont obowiązuje najostrzejsza reguła z roli w dowolnym klubie (drugi składnik, sesja pracownika); stare sesje nie mogą działać dalej na słabszych zasadach.
**PR:** [#1185](https://github.com/wladku/Vereino/pull/1185) · **Zgłoszenia:** [#1183](https://github.com/wladku/Vereino/issues/1183)
**Trasa:** `/club` — „Dziś” (sesja, wylogowanie), `/login`; połączenie i odłączenie: `/club/profile` — „Profil i podopieczni”
**Zanim zaczniesz:** Wymaga dwóch połączonych klubów, z których w jednym osoba ma rolę ostrzejszą (np. administracyjną z wymaganym drugim składnikiem), a w drugim tylko rolę członka lub opiekuna. Ustawienia drugiego składnika w klubie, który go wymaga, muszą być włączone. Jeśli nie da się tego ustawić na stagingu, zostaw jako niesprawdzone.

**Kroki**

1. Zaloguj się na telefonie jako członek-opiekun w klubie A i zostaw sesję otwartą.
2. Na drugim urządzeniu połącz to konto z kontem, które w klubie B ma ostrzejszą rolę (karta o dołączaniu konta).
3. Wróć na telefon i dotknij dowolnego elementu „Dziś”.
4. Zaloguj się ponownie i sprawdź, czy klub A żąda teraz tego, co klub B wymaga od tej osoby.
5. Odłącz klub B i sprawdź, jak zachowuje się sesja w klubie A.

**Co sprawdzić**

- [ ] Zaraz po połączeniu stara sesja w klubie A przestaje działać i następuje wylogowanie na `/login`.
- [ ] Przy ponownym logowaniu klub A stosuje ostrzejszą regułę (np. kod drugiego składnika), jak klub B.
- [ ] Po odłączeniu klub A wraca do reguł własnej roli i nie ma w nim „wiszących” sesji klubu B.
- [ ] Konta innych osób w klubie A pozostają zalogowane.

**Co może pójść nie tak**

- Po połączeniu stara sesja dalej działa bez dodatkowego składnika.
- Wylogowane zostają sesje osób, których zmiana nie dotyczy.
- Rola z klubu B daje uprawnienia w klubie A (np. dostęp do panelu administracyjnego klubu A).
- Ostrzejsza reguła zostaje po odłączeniu klubu na zawsze.

#### S07 · P0 — Zapis osoby z zewnątrz: formularz, e-mail potwierdzający, status i wycofanie

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Osoba z zewnątrz, niezalogowana (własny adres e-mail testera, np. skrzynka testowa); drugi tester jako organizator · **Urządzenie:** telefon 375 px, okno prywatne (bez logowania) · **Dlaczego P0:** PR 1121 (risk-high, priority-medium): publiczny formularz bez logowania zbiera dane dziecka, telefon i e-mail; linki z tokenem dają dostęp do cudzego zgłoszenia. Ryzyko: wyciek danych, zgłoszenie bez potwierdzenia e-mail, działający stary link.
**PR:** [#1121](https://github.com/wladku/Vereino/pull/1121), [#1116](https://github.com/wladku/Vereino/pull/1116) · **Zgłoszenia:** [#1112](https://github.com/wladku/Vereino/issues/1112), [#1111](https://github.com/wladku/Vereino/issues/1111)
**Trasa:** `/p/<slug-klubu>/events/<slug-imprezy>` (blok zapisów na stronie imprezy) → `/p/<slug-klubu>/events/<slug-imprezy>/signup` — „Zapisy”; `/p/<slug-klubu>/entries/confirm/<token>` — „Potwierdzenie zgłoszenia”; `/p/<slug-klubu>/entries/status/<token>` — „Twoje zgłoszenie”
**Zanim zaczniesz:** Organizator musi wcześniej ustawić publiczną imprezę klubową z włączonymi zapisami, terminem w przyszłości i co najmniej jedną kategorią (karta o ustawieniach zapisów). Na instancji produkcyjnej zapisy włącza się tylko z flagą OPEN_EVENTS_SIGNUP_PRODUCTION; na stagingu sprawdź, czy przełącznik „Zapisy włączone” da się zapisać. Potrzebna skrzynka e-mail, do której tester ma dostęp (wysyłka z stagingu: patrz „unresolved”). Użyj fikcyjnych danych, np. „dziecko z rocznika 2017”.

**Kroki**

1. W oknie prywatnym telefonu otwórz publiczną stronę imprezy klubu Orły Testowo i znajdź blok zapisów z przyciskiem „Zapisz się”.
2. Naciśnij „Zapisz się”, w kroku 1 wybierz kategorię i naciśnij „Dalej”.
3. W kroku 2 uzupełnij dane zgłoszenia (imię i nazwisko dziecka, rok urodzenia z zakresu kategorii, rodzic/opiekun, e-mail, telefon), zaznacz zgody („Akceptuję regulamin wydarzenia”, „Zapoznałem(-am) się z informacją o przetwarzaniu danych”) i naciśnij „Wyślij zgłoszenie”.
4. Na ekranie „Sprawdź skrzynkę e-mail” sprawdź komunikat, następnie otwórz e-mail i naciśnij link potwierdzający.
5. Na stronie „Potwierdź zgłoszenie” naciśnij „Potwierdzam zgłoszenie”.
6. Otwórz link do statusu z e-maila, sprawdź stan i wpisowe, następnie naciśnij „Wycofaj zgłoszenie” i potwierdź „Wycofaj”.

**Co sprawdzić**

- [ ] Po „Wyślij zgłoszenie” → ekran „Sprawdź skrzynkę e-mail” z adresem, bez zgłoszenia u organizatora (zakładka „Nowe” jest jeszcze pusta).
- [ ] Link potwierdzający → „Zgłoszenie wysłane”; dopiero teraz organizator widzi zgłoszenie w zakładce „Nowe”.
- [ ] Ponowne otwarcie tego samego linku → „Zgłoszenie już potwierdzone”, bez drugiego zgłoszenia.
- [ ] Strona statusu pokazuje „Czeka na decyzję klubu”, kategorię i wpisowe „do zapłaty”/„Bez wpisowego”, bez podawania liczby zajętych miejsc na stronie imprezy.
- [ ] Po „Wycofaj” → „Zgłoszenie zostało wycofane.” i stan „Wycofane”; organizator dostaje powiadomienie.
- [ ] Kategoria z limitem miejsc wypełniona do końca pokazuje „brak miejsc — lista oczekujących”, a zgłoszenie dostaje numer na liście oczekujących.
- [ ] Układ na 375 px: brak poziomego przewijania, przyciski „Dalej”/„Wstecz” dostępne kciukiem.

**Co może pójść nie tak**

- Zgłoszenie trafia do organizatora bez kliknięcia w link z e-maila.
- Link potwierdzający działa po godzinie lub po wysłaniu nowszego (powinno być „Link wygasł” / „Link już nie działa”).
- Rok urodzenia spoza zakresu kategorii przechodzi bez błędu.
- Strona publiczna pokazuje liczbę zajętych miejsc, imię dziecka albo kontakt innej osoby.
- Link do statusu jednego zgłoszenia pokazuje dane innego albo link z innego klubu otwiera się na adresie tego klubu.

#### S08 · P0 — Podwójne wysłanie, ponowne wysłanie linku i zgłoszenie po terminie lub z błędnymi linkami

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Osoba z zewnątrz (niezalogowana); trener jako organizator do sprawdzenia skrzynki zgłoszeń · **Urządzenie:** telefon 375 px, okno prywatne · **Dlaczego P0:** PR 1159 (bug, risk-high) i PR 1121 (risk-high): wyścig przy podwójnym kliknięciu mógł tworzyć dwa zgłoszenia; dotyczy też limitu miejsc. Ryzyko: duplikaty, przekroczony limit, link działający po terminie.
**PR:** [#1159](https://github.com/wladku/Vereino/pull/1159), [#1121](https://github.com/wladku/Vereino/pull/1121) · **Zgłoszenia:** [#1133](https://github.com/wladku/Vereino/issues/1133), [#1112](https://github.com/wladku/Vereino/issues/1112)
**Trasa:** `/p/<slug-klubu>/events/<slug-imprezy>/signup` — „Zapisy”; `/p/<slug-klubu>/entries/confirm/<token>` — „Potwierdzenie zgłoszenia”; `/club/open-events/<id>/entries` — „Zgłoszenia”
**Zanim zaczniesz:** Wydarzenie z zapisami włączonymi (karta o ustawieniach). Do próby terminu potrzebna druga impreza z terminem zapisów w najbliższych minutach albo zmiana terminu w ustawieniach (uwaga: ostatni sprawdzian jest trudny na stagingu). Kategoria z limitem 1 miejsca ułatwia sprawdzenie limitu.

**Kroki**

1. W kroku 2 formularza uzupełnij dane i naciśnij „Wyślij zgłoszenie” szybko dwa razy (albo dotknij dwoma palcami).
2. Na ekranie „Sprawdź skrzynkę e-mail” naciśnij „Wyślij ponownie” i sprawdź skrzynkę.
3. Otwórz starszy link potwierdzający (z pierwszego e-maila) i nowszy; naciśnij „Potwierdzam zgłoszenie” na tym, który działa.
4. Naciśnij dwa razy szybko „Potwierdzam zgłoszenie”.
5. Jako organizator otwórz „Zgłoszenia” imprezy i policz zgłoszenia osoby testującej.
6. Zgłoś drugą osobę (inny e-mail) do kategorii z jednym miejscem i potwierdź; sprawdź listę oczekujących.

**Co sprawdzić**

- [ ] Podwójne „Wyślij zgłoszenie” → jedna wiadomość e-mail i jedno zgłoszenie, bez komunikatu o błędzie 500.
- [ ] „Wyślij ponownie” → „Wysłano. Użyj linku z najnowszej wiadomości.”; starszy link przestaje działać („Link wygasł”).
- [ ] Podwójne potwierdzenie → w zakładce „Nowe” jest dokładnie jedno zgłoszenie.
- [ ] Po kliknięciu „wstecz” w przeglądarce po wysłaniu formularz nie wysyła zgłoszenia drugi raz bez ponownego kliknięcia.
- [ ] Po zamknięciu zapisów link potwierdzający daje „Zapisy zostały zamknięte” i zgłoszenie nie trafia do organizatora.
- [ ] Drugie zgłoszenie do pełnej kategorii dostaje numer na liście oczekujących (w „Lista oczekujących”), a nie miejsce ponad limit.

**Co może pójść nie tak**

- Dwa zgłoszenia o tych samych danych po podwójnym kliknięciu.
- Dwa e-maile z różnymi linkami, oba działające.
- Przekroczony limit miejsc mimo dwóch jednoczesnych potwierdzeń.
- Błąd 500 lub biała strona zamiast czytelnego komunikatu.
- Zgłoszenie po terminie trafia do organizatora.

#### S09 · P0 — Wpisowe jako należność: przyjęcie zgłoszenia, wpłata gotówką i przelewem, anulowanie

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Trener-organizator (trener@pilot.example, imprezę wskazuje administrator) oraz osoba z zewnątrz zgłaszająca się; skarbnik/administrator do kontroli należności na komputerze · **Urządzenie:** telefon 375 px dla trenera; komputer do kontroli płatności · **Dlaczego P0:** PR 1151 (risk-high): pieniądze. Wpisowe tworzy należność w księgach klubu; wpłata gotówką liczy się jako gotówka u organizatora. Ryzyko: podwójna wpłata, zły kwota/stawka, anulowanie opłaconego wpisowego, zła osoba płacąca.
**PR:** [#1151](https://github.com/wladku/Vereino/pull/1151) · **Zgłoszenia:** [#1113](https://github.com/wladku/Vereino/issues/1113)
**Trasa:** `/club/open-events/<id>/entries` — „Zgłoszenia”; `/club/open-events/entries/<id>` — „Zgłoszenie” (sekcja „Wpisowe”); `/p/<slug-klubu>/entries/status/<token>` — „Twoje zgłoszenie”; płatności klubu w panelu administratora
**Zanim zaczniesz:** Moduł płatności musi działać na stagingu. Impreza z kategoriami mającymi „Opłata”, opcjonalnie „Opłata dla członków klubu” i „Opłata dla klubów partnerskich” oraz klub partnerski. Co najmniej dwa zgłoszenia potwierdzone e-mailem w zakładce „Nowe”. Nic nie jest płacone online.

**Kroki**

1. Otwórz zgłoszenie z zakładki „Nowe”, naciśnij „Przyjmij”, sprawdź zaznaczoną „Stawka wpisowego” i naciśnij „Przyjmij” w arkuszu.
2. Na zgłoszeniu w sekcji „Wpisowe” sprawdź kwotę i płatność „Do zapłaty”.
3. Naciśnij „Zapłacono gotówką”, sprawdź kwotę i „Dzień wpłaty”, naciśnij „Zapisz gotówkę”.
4. Przy drugim zgłoszeniu naciśnij „Zapłacono przelewem” i „Zapisz przelew”.
5. Wycofaj trzecie, przyjęte zgłoszenie przed terminem zapisów, a czwarte po terminie; przy czwartym naciśnij „Anuluj wpisowe”.
6. Otwórz link statusu osoby zgłaszającej i sprawdź wiersz „Wpisowe”.
7. Jako administrator sprawdź na komputerze należności z opisem „Wpisowe: <impreza> — <kategoria>” i gotówkę u organizatora.

**Co sprawdzić**

- [ ] Po „Przyjmij” → „Zgłoszenie zostało przyjęte. Zgłaszający dostał e-mail.” i płatność „Do zapłaty” z poprawną kwotą potwierdzonej stawki.
- [ ] Po „Zapisz gotówkę” → „Wpisowe zapisano jako opłacone.”, stan „Opłacone”, a w księgach jedna wpłata gotówką na całą kwotę.
- [ ] Po „Zapisz przelew” → „Opłacone”, wpłata przelewem; drugi raz tej samej akcji nie da się wykonać („Wpisowe jest już opłacone.”).
- [ ] Dzień wpłaty w przyszłości jest odrzucony („Dzień wpłaty nie może być w przyszłości.”).
- [ ] Wycofanie przed terminem anuluje należność; po terminie wpisowe zostaje „Do zapłaty”, a „Anuluj wpisowe” zmienia je na „Wpisowe anulowane” i nie da się go już opłacić („Tego wpisowego nie można już opłacić…”).
- [ ] Wycofane zgłoszenie z opłaconym wpisowym zostaje w sekcji „Opłacone wpisowe zamkniętych zgłoszeń” z adnotacją o zwrocie przez skarbnika.
- [ ] Strona statusu zgłaszającego pokazuje „… — do zapłaty (gotówką lub przelewem…; nic nie płacisz online)”, potem „opłacone”.

**Co może pójść nie tak**

- Kwota należności różni się od potwierdzonej stawki (np. standardowa zamiast stawki dla członka).
- Dwa kliknięcia „Zapisz gotówkę” tworzą dwie wpłaty.
- Wpłata za wpisowe pojawia się w księgach klubu bez należności albo należność bez wpłaty.
- Opłaconego wpisowego da się anulować, albo anulowane da się opłacić.
- Płatnikiem jest dziecko zamiast opiekuna lub klubu zgłaszającego drużynę.
- Organizator innej imprezy lub osoba bez uprawnień widzi albo zapisuje wpłatę (powinien być komunikat „Nie masz dostępu do zgłoszeń tego wydarzenia.” lub „Nie znaleziono”).

#### S10 · P0 — Trener widzi i bierze link zaproszenia tylko rodzica w pełnym zasięgu

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Trener `trener@pilot.example` (grupa Żaki); administrator klubu do przygotowania danych · **Urządzenie:** telefon 375 px · **Dlaczego P0:** PR #1190: priority-high, security, risk-medium. Link aktywuje całe konto, więc trener nie może dostać linku rodzica, który ma też dziecko w innej grupie albo rolę personelu.
**PR:** [#1190](https://github.com/wladku/Vereino/pull/1190) · **Zgłoszenia:** [#1048](https://github.com/wladku/Vereino/issues/1048)
**Trasa:** `/club/invitations` — „Zaproszenia”
**Zanim zaczniesz:** Administrator zakłada konta (konto jeszcze nieaktywne) trzem rodzicom: (a) rodzic jednego dziecka z grupy Żaki, (b) rodzic dziecka z Żaków i drugiego dziecka z Orlików, (c) rodzic z grupy Żaki, który ma też rolę personelu klubu. Trener ma być trenerem tylko Żaków. Jeśli konta (b) i (c) nie da się założyć na stagingu, test ogranicz do (a).

**Kroki**

1. Zaloguj się na telefonie jako trener i otwórz „Zaproszenia” (menu klubu).
2. Sprawdź listę rodzin „Zaproś rodziny”: poszukaj rodzica (a), (b) i (c).
3. Dotknij rodzica (a) i pokaż kod QR albo skopiuj link („Kopiuj link”).
4. Jeśli (b) lub (c) są widoczne, spróbuj dla nich to samo.
5. Zaloguj się jako administrator klubu i dla (b) i (c) otwórz osobę, zakładkę „Konto”, „Link z zaproszeniem”.
6. Odśwież listę trenera po kilku minutach.

**Co sprawdzić**

- [ ] Rodzic (a) → jest na liście, a „Link z zaproszeniem dla: …” pokazuje QR i „Kopiuj link”.
- [ ] Rodzic (b) z dzieckiem poza grupami trenera → nie ma go na liście trenera.
- [ ] Rodzic (c) z rolą personelu → nie ma go na liście trenera.
- [ ] Próba wzięcia linku dla (b) lub (c) przez trenera (np. ze starej karty) → błąd, jak dla nieznanej osoby, bez danych rodzica.
- [ ] Administrator → dostaje link dla (a), (b) i (c).

**Co może pójść nie tak**

- Trener widzi na liście rodzica, którego dziecko jest w innej grupie.
- Trener dostaje link dla rodzica z rolą personelu i może aktywować jego konto.
- Administrator nie może wziąć linku dla rodzica (b) lub (c).
- Pusta lista „Wszystkie rodziny z Twoich grup aktywowały konto.” mimo rodzica (a) z kontem jeszcze nieaktywnym.

#### S11 · P0 — Nowy link zaproszenia unieważnia ustawianie hasła zaczęte ze starego

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Administrator klubu (komputer) i rodzic z kontem jeszcze nieaktywnym (telefon, np. `rodzic@pilot.example` przed pierwszym logowaniem) · **Urządzenie:** komputer do wygenerowania linków, telefon 375 px do otwarcia ich · **Dlaczego P0:** PR #1073: security, risk-high. Stary link do ustawienia hasła (48 h) mógł przeżyć wzięcie nowego linku zaproszenia.
**PR:** [#1073](https://github.com/wladku/Vereino/pull/1073) · **Zgłoszenia:** [#1054](https://github.com/wladku/Vereino/issues/1054)
**Trasa:** `/backend/people` → osoba, zakładka „Konto”, „Link z zaproszeniem”; `/club/i/<token>` — „Zaproszenie”
**Zanim zaczniesz:** Potrzebne konto z kontem jeszcze nieaktywnym, które jeszcze nie ustawiło hasła. Jeśli konto pilotażowe już się logowało, załóż nowe konto rodzica na adres `*.example`.

**Kroki**

1. Jako administrator weź „Link z zaproszeniem” (link A) i wyślij go na telefon.
2. Na telefonie otwórz link A i dotknij „Ustaw hasło”; zostaw stronę ustawiania hasła otwartą (nie zapisuj hasła).
3. Jako administrator weź nowy „Link z zaproszeniem” (link B).
4. Na telefonie wróć do strony ustawiania hasła z linku A i spróbuj zapisać hasło.
5. Otwórz link A jeszcze raz.
6. Otwórz link B, dotknij „Ustaw hasło” i ustaw hasło.

**Co sprawdzić**

- [ ] Zapis hasła ze strony zaczętej z linku A → odmowa, hasło nie zostaje ustawione.
- [ ] Link A po otwarciu → „To zaproszenie jest już nieważne”.
- [ ] Konto po tych próbach → nadal nieaktywne (hasło nieustawione).
- [ ] Link B → „Twoje zaproszenie do: …” i hasło da się ustawić, potem logowanie działa.
- [ ] Link nigdy niezaczęty (A bez „Ustaw hasło”) po wzięciu B → A też jest nieważny, ale e-mail z zaproszeniem wysłany wcześniej nadal działa do czasu aktywacji (wg opisu PR).

**Co może pójść nie tak**

- Zapis hasła ze starej strony po wzięciu nowego linku się udaje.
- Link B nie działa po tej serii prób.
- Konto przechodzi w stan aktywny bez ustawienia hasła z linku B.
- Wzięcie nowego linku niczego nie zmienia dla linku A (nadal „Ustaw hasło” prowadzi dalej).

### P0 — Komputer

#### S12 · P0 — Push w panelu: strona, pozycja w menu i wylogowanie usuwające subskrypcję tej przeglądarki

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Pracownik panelu: administrator klubu lub trener z uprawnieniem do push (pilotażowe konta `*.example`) · **Urządzenie:** komputer, wspólna przeglądarka (dwie osoby po kolei) · **Dlaczego P0:** Etykiety: bug, security, needs-qa, risk-medium (#1176); #1166, #1175 (accessibility, refactor). Wspólny komputer biurowy: po wylogowaniu następna osoba nie może dostawać powiadomień poprzedniej, a nowa osoba nie przejmuje cudzej subskrypcji.
**PR:** [#1166](https://github.com/wladku/Vereino/pull/1166), [#1175](https://github.com/wladku/Vereino/pull/1175), [#1176](https://github.com/wladku/Vereino/pull/1176) · **Zgłoszenia:** [#1125](https://github.com/wladku/Vereino/issues/1125), [#1170](https://github.com/wladku/Vereino/issues/1170), [#1171](https://github.com/wladku/Vereino/issues/1171)
**Trasa:** `/backend/profile/push` — „Powiadomienia push”, menu użytkownika w panelu (pozycja „Powiadomienia push”)
**Zanim zaczniesz:** Push na stagingu musi być włączony (`VEREINO_WEB_PUSH=on`). Tester musi zezwolić przeglądarce na powiadomienia dla adresu stagingu. Dwa konta panelu na jednej przeglądarce. Wygaśnięcie sesji innym sposobem niż wylogowanie z menu zostawia subskrypcję do 60 dni; tego nie sprawdzamy ręcznie.

**Kroki**

1. Zaloguj się do panelu jako pierwsza osoba, otwórz menu użytkownika i wybierz „Powiadomienia push”.
2. Przyjrzyj się pozycji w menu (ikona i miejsce pod „Preferencjami powiadomień”) i stronie „Powiadomienia push”.
3. Włącz push w tej przeglądarce („Powiadomienia push w tej przeglądarce”), zezwól, wyślij próbne.
4. Nie odświeżając strony, wyloguj się z menu użytkownika.
5. Zaloguj się drugim kontem panelu na tej samej przeglądarce i otwórz „Powiadomienia push”.
6. Wróć na pierwsze konto: sprawdź listę urządzeń i wyślij próbne na starą przeglądarkę.
7. Zaloguj się kontem bez uprawnienia do push i sprawdź menu.

**Co sprawdzić**

- [ ] Pozycja „Powiadomienia push” jest widoczna tylko dla kont z uprawnieniem; konto bez niego nie widzi pozycji, a adres bezpośredni pokazuje „Nie masz dostępu do powiadomień push.”
- [ ] Po wylogowaniu z menu wyszukanie urządzenia pierwszej osoby na jej koncie → przeglądarka nie jest już na liście „Twoje urządzenia”.
- [ ] Drugie konto na tej samej przeglądarce widzi „Wyłączone — włącz, a przeglądarka poprosi o zgodę.” i nie dziedziczy subskrypcji pierwszego.
- [ ] Wylogowanie kończy na stronie logowania, nawet gdy usunięcie subskrypcji by się nie powiodło.
- [ ] Strona i menu są obsługiwane klawiaturą, a ikona w menu rysuje się poprawnie (nie pusty kwadrat).

**Co może pójść nie tak**

- Po wylogowaniu przeglądarka nadal dostaje powiadomienia poprzedniej osoby.
- Druga osoba na tej samej przeglądarce widzi push jako już włączony albo dostaje powiadomienia pierwszej.
- Wylogowanie z panelu zawiesza się lub nie kończy na stronie logowania.
- Pozycja menu prowadzi do pustej strony lub pokazuje się kontu bez uprawnienia.
- Ikona pozycji menu jest zastąpiona pustym znakiem zastępczym.

#### S13 · P0 — Przełącznik klubów w panelu administracyjnym dla pracownika z kilku klubów

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Pracownik klubu (trener lub administrator, np. trener@pilot.example) z kontami w dwóch połączonych klubach, plus drugi tester jako zwykły członek · **Urządzenie:** komputer · **Dlaczego P0:** Etykiety: feature, risk-medium, needs-qa, qa. Ryzyko: przejście do panelu innego klubu bez uprawnień; rola z jednego klubu nie może dawać dostępu do panelu drugiego.
**PR:** [#1187](https://github.com/wladku/Vereino/pull/1187) · **Zgłoszenia:** [#1148](https://github.com/wladku/Vereino/issues/1148)
**Trasa:** `/backend` — panel administracyjny (górny pasek: „Zmień klub”), po przełączeniu powrót na tę samą stronę `/backend/...`
**Zanim zaczniesz:** Dwa połączone kluby; w jednym osoba jest pracownikiem z dostępem do panelu, w drugim tylko członkiem (do testu przypadku bez panelu). Przełącznik pojawia się tylko przy połączonych klubach.

**Kroki**

1. Zaloguj się w panelu `/backend` klubu, w którym masz rolę pracownika, i znajdź w górnym pasku „Zmień klub”.
2. Otwórz listę „Twoje kluby” i wybierz klub, w którym też jesteś pracownikiem.
3. Wróć i wybierz klub, w którym jesteś tylko członkiem.
4. Sprawdź przełącznik na koncie pracownika bez połączeń z innymi klubami.
5. Użyj „wstecz” w przeglądarce po przełączeniu.

**Co sprawdzić**

- [ ] Przełącznik pokazuje „Twoje kluby” z „Bieżący klub” i możliwością „Wszystkie kluby”.
- [ ] Wybór klubu, w którym jesteś pracownikiem, otwiera panel tego klubu (strona `/backend/...` zachowana, jeśli to możliwe).
- [ ] Wybór klubu, w którym jesteś tylko członkiem, otwiera strefę członka `/club`, nie panel.
- [ ] Konto bez połączeń nie widzi przełącznika wcale.
- [ ] Błąd przełączenia pokazuje „Nie udało się otworzyć klubu. Spróbuj ponownie.”

**Co może pójść nie tak**

- Członek klubu B trafia do panelu administracyjnego klubu B dzięki roli z klubu A.
- Przełącznik widzi osoba bez połączonych klubów.
- Panel pokazuje dane klubu A po przełączeniu na B (dane poprzedniego klubu widoczne w tabelach).
- Link przełączenia działa drugi raz lub po minucie.

#### S14 · P0 — Przyjęcie zgłoszenia: istniejąca osoba dostaje zaproszenie tylko na zapisany adres, nowy opiekun wymaga potwierdzenia

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Koordynator lub administrator klubu; zgłaszający z formularza publicznego (adres `*.example`) · **Urządzenie:** komputer (formularz zgłoszeniowy można wypełnić na telefonie) · **Dlaczego P0:** PR #1084: priority-high, security, risk-high. Osoba, która zna imię i datę urodzenia dziecka, mogła dostać konto lub opiekuństwo istniejącego dziecka jednym kliknięciem.
**PR:** [#1084](https://github.com/wladku/Vereino/pull/1084) · **Zgłoszenia:** [#1053](https://github.com/wladku/Vereino/issues/1053)
**Trasa:** `/club/applications` i `/club/applications/<id>` — zgłoszenia; publiczny formularz `/p/<klub>/sections/<sekcja>/apply`
**Zanim zaczniesz:** W klubie jest dziecko z grupy Żaki z opiekunem z zapisanym adresem e-mail (np. `rodzic@pilot.example`). Zgłoszenie składasz na to samo dziecko (to samo imię i data urodzenia), ale z innym adresem `*.example` i innym opiekunem. Druga próba: istniejące dziecko, opiekun bez zapisanego adresu (może nie dać się przygotować na stagingu).

**Kroki**

1. Wypełnij publiczny formularz zapisu na dziecko, które już jest w klubie, z innym adresem e-mail opiekuna, i potwierdź adres z e-maila.
2. Jako koordynator otwórz zgłoszenie i wybierz „Użyj istniejącej osoby”.
3. Otwórz formularz przyjęcia bez zaznaczania „Dodaj tego opiekuna do dziecka” i przyjmij zgłoszenie.
4. Zaznacz „Dodaj tego opiekuna do dziecka” i przyjmij ponownie.
5. Sprawdź komunikat po przyjęciu oraz skrzynki: adresu ze zgłoszenia i adresu zapisanego w klubie.
6. Powtórz z kliknięciem „przyjmij” dwa razy szybko i z cofnięciem przeglądarki po przyjęciu.

**Co sprawdzić**

- [ ] Bez zaznaczenia → błąd „To dziecko ma już kartotekę w klubie. Zaznacz „Dodaj tego opiekuna do dziecka”, aby potwierdzić nowego opiekuna.”, nic nie zostaje zapisane.
- [ ] Arkusz przyjęcia pokazuje ostrzeżenie „To dziecko jest już w klubie, a ta osoba nie jest jeszcze jego opiekunem. …”.
- [ ] Po zaznaczeniu → zgłoszenie przyjęte, nowy opiekun widoczny przy dziecku.
- [ ] Zaproszenie do konta dla istniejącego opiekuna trafia na adres zapisany w klubie, a komunikat mówi „Zaproszenie do konta poszło na adres e-mail, który klub ma już dla tej osoby, a nie na adres ze zgłoszenia.”
- [ ] Brak zapisanego adresu → komunikat „Nie wysłano zaproszenia do konta: klub nie ma adresu e-mail tej osoby, …” i brak zaproszenia.
- [ ] Nowa osoba (nieznana klubowi) → zaproszenie nadal idzie na adres wpisany w zgłoszeniu.

**Co może pójść nie tak**

- Zaproszenie dla istniejącego opiekuna trafia na adres ze zgłoszenia, nie na zapisany.
- Dziecko dostaje nowego opiekuna bez zaznaczonego potwierdzenia.
- Podwójne kliknięcie dodaje opiekuna dwa razy albo tworzy duplikat osoby.
- E-mail do zgłaszającego obiecuje zaproszenie, które poszło na inny adres.

#### S15 · P0 — Limit błędnych kodów drugiego składnika (10 na konto na 24 godziny) i e-mail z nazwą klubu

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Konto personelu klubu, które loguje się hasłem i kodem z e-maila (np. administrator klubu); osobne konto testowe, nie wspólne · **Urządzenie:** komputer (te same kroki działają na telefonie) · **Dlaczego P0:** PR #1104: security, risk-low, wymaga QA. Bez limitu ktoś znający hasło mógł zgadywać kody bez końca. PR #1199 (skip-qa) dodaje nazwę klubu w e-mailu z kodem, więc sprawdzamy to przy okazji.
**PR:** [#1104](https://github.com/wladku/Vereino/pull/1104), [#1199](https://github.com/wladku/Vereino/pull/1199) · **Zgłoszenia:** [#1055](https://github.com/wladku/Vereino/issues/1055), [#1195](https://github.com/wladku/Vereino/issues/1195)
**Trasa:** `/login` — logowanie; strona kodu „Sprawdź pocztę”
**Zanim zaczniesz:** UWAGA: po 10 błędnych kodach konto jest zablokowane do 24 godzin. Użyj konta tylko do tego testu i nie rób tego na koncie, którego potrzebuje reszta testerów. Klub ma mieć ustawioną krótką nazwę, żeby e-mail ją zawierał. Konto z drugim składnikiem trzeba wskazać (patrz „unresolved”).

**Kroki**

1. Zaloguj się hasłem i zaczekaj na e-mail z kodem. Sprawdź temat i treść e-maila.
2. Wpisz kilka błędnych kodów, aż zobaczysz „Pozostałe próby”; poproś o nowy kod („Wyślij nowy kod”) i dalej wpisuj błędne kody, razem 10.
3. Po dziesiątym błędnym kodzie spróbuj zalogować się hasłem jeszcze raz.
4. Sprawdź skrzynkę konta po limicie.
5. Jako administrator klubu otwórz historię zdarzeń konta i sprawdź wpis.
6. Spróbuj wpisać poprawny kod ze starej wiadomości.

**Co sprawdzić**

- [ ] E-mail z kodem → temat „Kod logowania do <krótka nazwa klubu>: 123 456”, a treść „Użyj tego kodu, aby dokończyć logowanie do klubu …:”.
- [ ] Błędny kod → „Nieprawidłowy kod. Pozostałe próby: …”.
- [ ] Dziesiąty błędny kod → „Dla tego konta wpisano zbyt wiele błędnych kodów logowania. Logowanie jest wstrzymane na maksymalnie 24 godziny; administrator klubu widzi to zdarzenie.”
- [ ] Ponowne logowanie hasłem → ten sam komunikat, bez nowego kodu i bez wejścia do panelu.
- [ ] Skrzynka konta → e-mail „Logowanie do Vereino wstrzymane dla Twojego konta”.
- [ ] Historia zdarzeń → wpis „Logowanie wstrzymane po błędnych kodach”.
- [ ] Poprawny kod po limicie → nadal odmowa.

**Co może pójść nie tak**

- Da się wpisać więcej niż 10 błędnych kodów w ciągu doby (np. przez „Wyślij nowy kod”).
- Po limicie hasło nadal wysyła nowy kod.
- Brak e-maila o wstrzymaniu albo brak wpisu w historii.
- E-mail z kodem nie ma nazwy klubu mimo ustawionej krótkiej nazwy, albo kod nie jest na końcu tematu.

#### S16 · P0 — Klub wpisuje własne klucze Stripe (Finanse › Płatność online), tylko tryb testowy

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Administrator klubu (i skarbnik); konto „Orły Testowo”. Tylko klucze testowe Stripe (`pk_test_`, `sk_test_`), nigdy produkcyjne. · **Urządzenie:** komputer, język polski · **Dlaczego P0:** #1149: priority-high, risk-medium, needs-qa. Tajne klucze płatności: mają być tylko do zapisu, nie mogą wyciec na stronę, do logu ani do innego klubu.
**PR:** [#1149](https://github.com/wladku/Vereino/pull/1149) · **Zgłoszenia:** [#1147](https://github.com/wladku/Vereino/issues/1147)
**Trasa:** `/backend/payments/online` — „Płatność online”, menu: „Finanse”
**Zanim zaczniesz:** Staging, konto administratora klubu (lub skarbnika) oraz własne konto testowe Stripe z trzema wartościami trybu testowego: klucz publiczny, klucz tajny i sekret podpisu webhooka. Użytkownik bez uprawnień (np. trener bez roli skarbnika) do negatywnej próby. Nie wpisuj kluczy produkcyjnych. Nie testuj prawdziwej płatności; to tylko wpisanie kluczy.

**Kroki**

1. Zaloguj się jako administrator i wejdź w Finanse › „Płatność online”. Przeczytaj stan w „Zapisane klucze” i listę „W panelu Stripe” (adres webhooka, wersja API, zdarzenia).
2. Wpisz kolejno: klucz publiczny z prefiksem produkcyjnym przy testowym kluczu tajnym (sprawdź błąd), potem śmieciową wartość (błąd), potem poprawne trzy klucze testowe i „Sprawdź i zapisz”.
3. Odśwież stronę i obejrzyj pola oraz „Zapisane klucze”.
4. Wymień klucze (sekcja „Wymień klucze Stripe”) na drugą trójkę testową, przycisk „Sprawdź i wymień”.
5. Otwórz dziennik zmian/audyt i kod źródłowy strony (narzędzia przeglądarki, zakładka Sieć): poszukaj pełnych kluczy.
6. Zaloguj się jako użytkownik bez uprawnienia konfiguracji i spróbuj otworzyć ten sam adres.
7. Zrób podwójny klik w „Sprawdź i zapisz” przy poprawnych kluczach.

**Co sprawdzić**

- [ ] Klucz publiczny i tajny z różnych trybów → komunikat „Klucz publiczny i klucz tajny muszą być oba testowe albo oba produkcyjne.”
- [ ] Zły kształt klucza → „To nie jest klucz Stripe tego rodzaju. Skopiuj go ponownie z panelu Stripe.”
- [ ] Klucz odrzucony przez Stripe → „Stripe nie przyjął klucza tajnego albo nie odpowiada. Sprawdź klucz i spróbuj ponownie.”, nic nie zapisano.
- [ ] Poprawne klucze → „Klucze Stripe zostały sprawdzone i zapisane.”; stan „Połączono (tryb testowy)”.
- [ ] Po odświeżeniu pola „Klucz publiczny”, „Klucz tajny”, „Sekret podpisu webhooka” są puste, a w „Zapisane klucze” widać tylko cztery ostatnie znaki (••••xxxx), nigdy cały klucz.
- [ ] Pole klucza tajnego jest zamaskowane (hasło); odpowiedź sieci GET nie zawiera pełnych kluczy.
- [ ] Wpis w dzienniku „Zapisanie kluczy Stripe klubu” nie zawiera wartości kluczy; wycofanie (undo) tej zmiany nie przywraca ani nie ujawnia klucza.
- [ ] Użytkownik bez uprawnienia nie widzi pozycji w menu, a adres odpowiada brakiem dostępu.

**Co może pójść nie tak**

- Pełny klucz tajny widoczny na stronie, w odpowiedzi API, w dzienniku zmian lub w ostrzeżeniu o błędzie.
- Zapis przechodzi mimo odrzucenia klucza przez Stripe, albo zapisuje tylko część kluczy.
- Klucze zapisane przez jeden klub widać lub używa się ich w innym klubie.
- Podwójny klik zapisuje dwa razy lub daje błąd bez komunikatu.
- Użytkownik bez roli administratora lub skarbnika może zapisać klucze.

### P1 — Telefon

#### S17 · P1 — Rodzic zapisuje się na dyżur jednym dotknięciem i z niego rezygnuje

**Obszar:** Dyżury wolontariuszy · **Rola:** Rodzic (rodzic@pilot.example); dodatkowo trener (trener@pilot.example) do dodania dyżuru · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1135: priority-medium, risk-medium. Zapis i rezygnacja zmieniają stan współdzielony (limit miejsc, termin rezygnacji, nakładanie się dyżurów); ryzyko podwójnego zapisu i przekroczenia limitu.
**PR:** [#1135](https://github.com/wladku/Vereino/pull/1135) · **Zgłoszenia:** [#1126](https://github.com/wladku/Vereino/issues/1126)
**Trasa:** `/club/occurrences/<id>` — strona terminu, sekcja „Dyżury”
**Zanim zaczniesz:** Włącz „Dyżury wolontariuszy” w `/backend/duties/settings` (patrz osobna karta). Trener dodaje na terminie grupy Żaki dyżur np. „Bufet” na 2 osoby (przycisk „Dodaj dyżur”). Dziecko z grupy Żaki musi być powiązane z kontem rodzica. Nie da się przetestować zapisu przez samo dziecko: dyżury są dla dorosłych.

**Kroki**

1. Zaloguj się jako rodzic i otwórz termin grupy Żaki z dodanym dyżurem.
2. W sekcji „Dyżury” przeczytaj informację „Kto zobaczy Twój zapis” i dotknij „Zapisuję się”.
3. Odśwież stronę i sprawdź, że zapis został.
4. Dotknij „Rezygnuję” i w oknie „Zrezygnować z dyżuru?” potwierdź.
5. Zapisz się ponownie, a potem zaloguj się jako trener na drugim urządzeniu, otwórz ten sam termin i dotknij „Zwolnij” przy wolontariuszu.
6. Jako trener dotknij „Odwołaj” przy dyżurze i potwierdź w oknie „Odwołać ten dyżur?”.

**Co sprawdzić**

- [ ] „Zapisuję się” → przycisk zmienia się na „Jesteś zapisany”, a licznik pokazuje mniej wolnych miejsc („Wolne: {n} z 2”).
- [ ] Rodzic widzi siebie jako „… (Ty)”, a inne rodziny widzą imię i pierwszą literę nazwiska.
- [ ] „Rezygnuję” + potwierdzenie → komunikat „Zrezygnowałeś z dyżuru” i miejsce znów wolne.
- [ ] Trener: „Zwolnij” → komunikat „Zwolniono: …”, a wolontariusz dostaje powiadomienie.
- [ ] Trener: po „Odwołaj” dyżur ma stan „Odwołany”, rodzic nie może się już zapisać.
- [ ] Gdy dyżur jest pełny, stan to „Pełne” i nie ma przycisku „Zapisuję się”.

**Co może pójść nie tak**

- Jedno dotknięcie zapisuje dwa razy (podwójny wpis albo błąd „Jesteś już zapisany na ten dyżur.”).
- Zapis możliwy ponad limit miejsc.
- Po „Rezygnuję” miejsce nie wraca do puli albo zapis zostaje po odświeżeniu.
- Rodzic z innej grupy lub klubu widzi albo zmienia ten dyżur.
- Telefon wolontariusza widoczny dla rodziców (powinien go widzieć tylko koordynator po „Pokaż telefony”).

#### S18 · P1 — Strona „Dyżury”, kafelek na „Dziś” i szablony dyżurów

**Obszar:** Dyżury wolontariuszy · **Rola:** Trener (trener@pilot.example) i rodzic (rodzic@pilot.example) · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1138: priority-medium, risk-low. Nowy ekran członka, kafelek strony głównej i tworzenie szablonów; ryzyko pustych lub błędnych list.
**PR:** [#1138](https://github.com/wladku/Vereino/pull/1138) · **Zgłoszenia:** [#1127](https://github.com/wladku/Vereino/issues/1127)
**Trasa:** `/club/duties` — „Dyżury”; `/club/duties/templates` — „Szablony dyżurów”; `/club` — „Dziś” (kafelek „Dyżury”)
**Zanim zaczniesz:** Dyżury włączone w klubie. Trener koordynuje sekcję Piłka nożna (inaczej strona szablonów pokaże „Szablony dyżurów przygotowują koordynatorzy sekcji.”).

**Kroki**

1. Jako trener otwórz `/club/duties/templates` i dotknij „Dodaj szablon”.
2. Nazwij szablon (np. „Mecz domowy”), dodaj dwa dyżury przyciskiem „Dodaj dyżur” z czasem „Początek (min)” i „Czas trwania (min)” i zapisz.
3. Otwórz termin grupy Żaki, dotknij „Z szablonu”, wybierz szablon i dotknij „Dodaj”.
4. Zaloguj się jako rodzic i otwórz `/club`: sprawdź kafelek „Dyżury”.
5. Dotknij „Wszystkie dyżury” i sprawdź `/club/duties`: listy „Moje dyżury” i „Szukają chętnych”.
6. Wróć do szablonów, usuń szablon („Usuń” + potwierdzenie).

**Co sprawdzić**

- [ ] Po zapisie pojawia się komunikat „Zapisano szablon …” i szablon jest na liście z podsumowaniem „dyżury: … · osoby: …”.
- [ ] „Dodaj” w terminie → komunikat „Dodano dyżury z szablonu …”, a dyżury są osobnymi pozycjami terminu.
- [ ] Kafelek na „Dziś” pokazuje „Twój dyżur: …” albo „Szukają chętnych: {n}”.
- [ ] `/club/duties` bez dyżurów pokazuje „Nie masz zaplanowanych dyżurów.”.
- [ ] Usunięcie szablonu nie usuwa dyżurów już dodanych z niego.

**Co może pójść nie tak**

- Kafelek „Dyżury” widoczny, gdy dyżury są wyłączone.
- Szablon z dyżurem zaczynającym się w przeszłości dodaje się bez błędu „zaczynałby się w przeszłości”.
- Rodzic (bez roli koordynatora) może otworzyć lub zapisać szablon.
- Dwa kliknięcia „Dodaj” dodają dyżury podwójnie bez ostrzeżenia.

#### S19 · P1 — Dyżur na całe wydarzenie klubowe i „Szukają chętnych”

**Obszar:** Dyżury wolontariuszy · **Rola:** Trener (trener@pilot.example) i rodzic (rodzic@pilot.example) · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1163 i 1173: priority-medium/low, risk-medium. Dyżur obejmuje wszystkie części wydarzenia i wiele grup; ryzyko wycieku do niewłaściwej grupy i zdublowania miejsc.
**PR:** [#1163](https://github.com/wladku/Vereino/pull/1163), [#1173](https://github.com/wladku/Vereino/pull/1173) · **Zgłoszenia:** [#1130](https://github.com/wladku/Vereino/issues/1130), [#1164](https://github.com/wladku/Vereino/issues/1164)
**Trasa:** `/club/club-events/<id>` (wydarzenie z częściami); `/club/occurrences/<id>` (każda część); `/club/duties` — „Dyżury”, lista „Szukają chętnych”
**Zanim zaczniesz:** Dyżury włączone. Wydarzenie klubowe z co najmniej dwiema częściami dla różnych grup (Żaki, Orliki). Z kodu nie wynika wprost, gdzie w interfejsie trener dodaje dyżur na całe wydarzenie; patrz `unresolved`.

**Kroki**

1. Jako trener otwórz część wydarzenia i dodaj dyżur z polem „Kto może się zapisać” ustawionym na „Całe wydarzenie (wszystkie części)”.
2. Otwórz drugą część wydarzenia (inna grupa) i sprawdź sekcję „Dyżury”.
3. Jako rodzic zapisz się z jednej części: „Zapisuję się”.
4. Otwórz drugą część i `/club/duties`.
5. Sprawdź listę „Szukają chętnych” na `/club/duties`.
6. Wypełnij wszystkie miejsca i sprawdź listę ponownie.

**Co sprawdzić**

- [ ] Dyżur ma opis „Na całe wydarzenie — wszystkie części” i jest widoczny na każdej części.
- [ ] Zapis z jednej części liczy się raz: na drugiej części miejsca są wspólne („Wolne: … z …”).
- [ ] Dyżur na całe wydarzenie jest na liście „Szukają chętnych ({n})”, dopóki ma wolne miejsca.
- [ ] Gdy dyżur się zapełni, znika z „Szukają chętnych”.
- [ ] Rodzic spoza grup wydarzenia nie widzi dyżuru.

**Co może pójść nie tak**

- Dyżur na całe wydarzenie pokazuje się tylko na jednej części.
- Zapis z dwóch części zajmuje dwa miejsca albo wolne miejsca liczą się osobno.
- Dyżur zapełniony nadal na liście „Szukają chętnych”.
- Rodzic z obcego klubu widzi dyżur.

#### S20 · P1 — Prośba o zastępstwo, przejęcie dyżuru, „Do obsadzenia” i prośba o pomoc

**Obszar:** Dyżury wolontariuszy · **Rola:** Rodzic (rodzic@pilot.example) i trener (trener@pilot.example) · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1165 i 1180: priority-medium/low, risk-medium; 1180 to poprawki bezpieczeństwa liczników i listy. Zmiana osoby na dyżurze, powiadomienia i dane widoczne dla innych rodzin.
**PR:** [#1165](https://github.com/wladku/Vereino/pull/1165), [#1180](https://github.com/wladku/Vereino/pull/1180) · **Zgłoszenia:** [#1128](https://github.com/wladku/Vereino/issues/1128), [#1174](https://github.com/wladku/Vereino/issues/1174)
**Trasa:** `/club/duties/open` — „Do obsadzenia”; `/club/occurrences/<id>` — sekcja „Dyżury”; `/club/sessions` (plakietka „Dyżury: … wolnych miejsc”)
**Zanim zaczniesz:** Dyżury włączone. Potrzebny dyżur po terminie rezygnacji (zmień „Rezygnacja możliwa do (godzin przed dyżurem)” w ustawieniach albo użyj bliskiego terminu). Powiadomienia przypomnień: powłoka `yarn mercato duties tick --tenant <id> --org <id>` na stagingu (tylko właściciel).

**Kroki**

1. Jako rodzic zapisz się na dyżur, którego termin rezygnacji już minął; sprawdź, że zamiast „Rezygnuję” jest „Poproś o zastępstwo”, i dotknij go.
2. Potwierdź w oknie „Poprosić o zastępstwo?”.
3. Zaloguj się jako drugi dorosły z grupy (jeśli brak, patrz `unresolved`) i dotknij „Zastąpię” oraz potwierdź.
4. Jako trener otwórz `/club/duties/open` i sprawdź listę „Do obsadzenia”.
5. Przy dyżurze z wolnymi miejscami dotknij „Poproś o pomoc”, a potem spróbuj drugi raz od razu.
6. Dotknij „Kopiuj tekst do grupy” i sprawdź skopiowany tekst.

**Co sprawdzić**

- [ ] Po prośbie o zastępstwo dyżur pokazuje „Szuka zastępstwa”, a rodzic nadal jest wolontariuszem do czasu przejęcia.
- [ ] Po „Zastąpię” komunikat „Dyżur jest teraz Twój.”, a poprzednia osoba jest zwolniona.
- [ ] „Poproś o pomoc” → „Prośba o pomoc przy … wysłana do {n} osób.”; druga próba → „Prośba o pomoc poszła mniej niż 6 godzin temu. …”.
- [ ] Wyświetlany tekst do grupy zawiera tylko dyżury i wolne miejsca, bez nazwisk i telefonów.
- [ ] Plakietka „Dyżury: {n} wolnych miejsc” na liście terminów zgadza się z liczbą wolnych miejsc.

**Co może pójść nie tak**

- Przed terminem rezygnacji widać „Poproś o zastępstwo” zamiast „Rezygnuję” (albo odwrotnie).
- Drugi „Poproś o pomoc” w ciągu 6 godzin przechodzi.
- Rodzic niepowiązany z sekcją widzi `/club/duties/open` zamiast „Ta strona jest dla trenerów i koordynatorów.”.
- Tekst do grupy zawiera nazwisko lub telefon.
- Licznik wolnych miejsc na plakietce różni się od listy po przejęciu dyżuru.

#### S21 · P1 — Przypisanie dyżuru z akceptacją i widok „Dyżury rodzin”

**Obszar:** Dyżury wolontariuszy · **Rola:** Trener-koordynator sekcji (trener@pilot.example) i rodzic (rodzic@pilot.example) · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1179: priority-medium, risk-medium. Przypisanie wysyła powiadomienie i zajmuje miejsce do odpowiedzi; widok rodzin to dane osobowe dostępne tylko koordynatorowi.
**PR:** [#1179](https://github.com/wladku/Vereino/pull/1179) · **Zgłoszenia:** [#1129](https://github.com/wladku/Vereino/issues/1129)
**Trasa:** `/club/occurrences/<id>` — „Przypisz”; `/club/duties/fairness` — „Dyżury rodzin”
**Zanim zaczniesz:** Dyżury włączone; dyżur z wolnym miejscem na terminie grupy Żaki; trener jest koordynatorem sekcji.

**Kroki**

1. Jako trener dotknij „Przypisz” przy dyżurze, wpisz fragment nazwiska w „Szukaj po nazwisku” i wybierz osobę z listy „Osoby, które mogą wziąć dyżur”.
2. Jako rodzic otwórz termin: sprawdź komunikat o przypisaniu i dotknij „Akceptuję”.
3. Przypisz drugą osobę i jako ona dotknij „Odrzucam”, potem potwierdź „Odrzucić dyżur?”.
4. Przypisz osobę i nie odpowiadaj; sprawdź, że miejsce wraca do puli po terminie odpowiedzi (`duties tick` na stagingu).
5. Jako trener otwórz `/club/duties/fairness` i zmień „Kolejność” oraz „Sekcja i okres”, dotknij „Pokaż”.
6. Jako rodzic spróbuj otworzyć `/club/duties/fairness`.

**Co sprawdzić**

- [ ] Po przypisaniu trener widzi „… — przypisano do „…”, czeka na przyjęcie.”.
- [ ] Rodzic widzi „Czeka na odpowiedź” i komunikat z godziną odpowiedzi.
- [ ] „Akceptuję” → „Przyjęto dyżur.”; „Odrzucam” → „Odrzucono dyżur.” i miejsce wolne.
- [ ] Osoba z innym dyżurem w tym czasie ma przy sobie „Ma w tym czasie inny dyżur”.
- [ ] „Dyżury rodzin” pokazuje liczby „Zrobione”, „Zaplanowane”, „Zwolnione”, „Oddane”; rodzic widzi „Ta strona jest dla koordynatorów sekcji.”.

**Co może pójść nie tak**

- Przypisanie bez powiadomienia albo bez możliwości odrzucenia.
- Przypisane miejsce nie zwalnia się mimo braku odpowiedzi.
- Ten sam dorosły może zaakceptować dwa nakładające się dyżury.
- Rodzic lub trener spoza sekcji widzi widok rodzin.
- Widok rodzin wygląda jak publiczny ranking.

#### S22 · P1 — Pozycja „Dyżury” w menu „Więcej” tylko przy włączonych dyżurach

**Obszar:** Dyżury wolontariuszy · **Rola:** Rodzic (rodzic@pilot.example) · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1182: priority-low, risk-medium. Zmiana wspólnego paska członka we wszystkich modułach; ryzyko, że pozycja pokaże się przy wyłączonej funkcji lub zniknie inna.
**PR:** [#1182](https://github.com/wladku/Vereino/pull/1182) · **Zgłoszenia:** [#1181](https://github.com/wladku/Vereino/issues/1181)
**Trasa:** pasek dolny strefy członka, menu „Więcej” na `/club`
**Zanim zaczniesz:** Dostęp do przełącznika „Dyżury wolontariuszy” w `/backend/duties/settings` (właściciel). Sprawdzaj dwa stany: dyżury wyłączone i włączone.

**Kroki**

1. Przy wyłączonych dyżurach zaloguj się jako rodzic i otwórz „Więcej”.
2. Zanotuj pozycje menu.
3. Włącz dyżury w panelu (patrz karta o ustawieniach) i odśwież `/club`.
4. Otwórz „Więcej” ponownie i dotknij „Dyżury”.
5. Wyłącz dyżury i odśwież; sprawdź menu jeszcze raz.
6. Sprawdź też menu w języku angielskim.

**Co sprawdzić**

- [ ] Dyżury wyłączone → w „Więcej” nie ma „Dyżury”.
- [ ] Dyżury włączone → „Dyżury” jest w „Więcej” i prowadzi do `/club/duties` („Dyżury”).
- [ ] Pozostałe pozycje („Grupy”, „Płatności”, „Wiadomości” itd.) są na swoich miejscach w obu stanach.
- [ ] Po wyłączeniu pozycja znika po odświeżeniu.

**Co może pójść nie tak**

- „Dyżury” widoczne przy wyłączonej funkcji (klik prowadzi do błędu „Dyżury wolontariuszy są w tym klubie wyłączone.”).
- Zniknęła inna pozycja menu przy zmianie wspólnego paska.
- Pozycja pojawia się dopiero po wylogowaniu.

#### S23 · P1 — Włączanie powiadomień push w profilu: zgoda, urządzenia, ustawienia, próbne

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Rodzic (`rodzic@pilot.example`) lub trener (`trener@pilot.example`) pilotażowego klubu · **Urządzenie:** telefon 375 px, najlepiej Android Chrome oraz zainstalowana aplikacja (iPhone: tylko po „Do ekranu początkowego”) · **Dlaczego P1:** Etykiety: feature, risk-high, needs-qa, priority-medium (#1134); bugfix #1160 (wyścigi zapisu, etykieta urządzenia, klucze VAPID). Ryzyko: zbieranie subskrypcji urządzeń, dane innej osoby, podwójne zapisy.
**PR:** [#1134](https://github.com/wladku/Vereino/pull/1134), [#1160](https://github.com/wladku/Vereino/pull/1160) · **Zgłoszenia:** [#1123](https://github.com/wladku/Vereino/issues/1123), [#1136](https://github.com/wladku/Vereino/issues/1136)
**Trasa:** `/club/profile` — „Profil i podopieczni”, sekcja „Powiadomienia”
**Zanim zaczniesz:** Push działa na stagingu tylko gdy ustawiono `VEREINO_WEB_PUSH=on` i klucze VAPID (`yarn mercato web_push vapid status`); jeśli sekcja mówi „Powiadomienia push nie są jeszcze dostępne”, powiadom właściciela. Tester musi pozwolić stronie na powiadomienia, gdy przeglądarka o to zapyta (w Chrome: „Zezwalaj”; na iPhonie najpierw zainstalować aplikację z ekranu początkowego). Nie testuj w trybie incognito.

**Kroki**

1. Zaloguj się na telefonie i otwórz „Profil i podopieczni”; przewiń do sekcji „Powiadomienia”.
2. Dotknij przełącznika „Powiadomienia push na tym urządzeniu” i w oknie przeglądarki wybierz zezwolenie.
3. Dotknij „Wyślij próbne”, a potem od razu jeszcze raz.
4. Wyłącz i włącz kategorie w części „Co wysyłać” (np. „Wiadomości”, „Podwózki”), odśwież stronę i sprawdź, czy ustawienia zostały.
5. Na drugim telefonie lub w drugiej przeglądarce włącz push na tym samym koncie; wróć na pierwszy telefon i zobacz listę „Twoje urządzenia”.
6. Usuń drugie urządzenie przyciskiem „Usuń”.
7. Na osobnym profilu przeglądarki odmów zgody i zobacz komunikat.

**Co sprawdzić**

- [ ] Po zezwoleniu przełącznik pokazuje „Włączone”, a urządzenie jest na liście „Twoje urządzenia” z oznaczeniem „To urządzenie”.
- [ ] „Wyślij próbne” → komunikat „Wysłano. Powiadomienie powinno pojawić się za chwilę.” i po chwili na telefonie powiadomienie „Vereino” z tekstem „Powiadomienia działają”.
- [ ] Drugie dotknięcie „Wyślij próbne” w ciągu minuty → „Poczekaj minutę przed kolejną próbą.”
- [ ] Zmiana kategorii jest zachowana po odświeżeniu; wyłączona kategoria przestaje wysyłać powiadomienia.
- [ ] „Usuń” → urządzenie znika z listy i przestaje dostawać powiadomienia.
- [ ] Po odmowie zgody → komunikat „Powiadomienia są zablokowane w ustawieniach przeglądarki…” z poleceniem zmiany ustawień; na iPhonie w zwykłej przeglądarce komunikat o instalacji aplikacji.
- [ ] Powiadomienia nie ujawniają treści wiadomości ani nazwisk, tylko stały tekst kategorii.

**Co może pójść nie tak**

- Przełącznik wraca do „Wyłączone” po zezwoleniu albo urządzenie pojawia się na liście dwa razy.
- Zapis ustawień kończy się komunikatem „Nie udało się zapisać ustawień. Spróbuj ponownie.” bez powodu, albo dwa urządzenia nadpisują sobie ustawienia bez komunikatu o konflikcie.
- Lista „Twoje urządzenia” pokazuje urządzenia innej osoby lub innego klubu.
- Nazwa urządzenia jest pusta lub brzydka (powinna być „Przeglądarka” dla nieznanej przeglądarki).
- Powiadomienie pokazuje treść wiadomości lub nazwisko na ekranie blokady.

#### S24 · P1 — Powiadomienia push o odwołanym lub przeniesionym treningu, wiadomościach, obecności i podwózkach

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Trener (nadawca zmian) oraz rodzic lub trener z włączonym push na telefonie (odbiorca), grupa „Żaki” lub „Orliki” · **Urządzenie:** telefon 375 px z włączonym push (najlepiej zainstalowana aplikacja) oraz komputer lub druga przeglądarka do wykonania zmian · **Dlaczego P1:** Etykiety: feature, risk-medium, needs-qa (#1137), risk-high (#1134), bugfix #1160. Ryzyko: powiadomienie trafia do niewłaściwej osoby lub klubu, wyciek miejsca lub treści, zalew powiadomień (limit 6 na godzinę na urządzenie).
**PR:** [#1134](https://github.com/wladku/Vereino/pull/1134), [#1137](https://github.com/wladku/Vereino/pull/1137), [#1160](https://github.com/wladku/Vereino/pull/1160) · **Zgłoszenia:** [#1123](https://github.com/wladku/Vereino/issues/1123), [#1124](https://github.com/wladku/Vereino/issues/1124), [#1136](https://github.com/wladku/Vereino/issues/1136)
**Trasa:** `/club` — „Dziś” (karta „Powiadomienia na tym urządzeniu”), `/club/profile` — „Profil i podopieczni”
**Zanim zaczniesz:** Włącz push na telefonie odbiorcy (zob. kartę „Włączanie powiadomień push w profilu”) i pozwól przeglądarce na powiadomienia. Karta na „Dziś” pokazuje się tylko w zainstalowanej aplikacji i tylko jeśli push jest jeszcze wyłączony. Kategoria „Podwózki” jest dostępna tylko gdy klub ma włączone podwózki. Odbiorca nie może być autorem zmiany.

**Kroki**

1. Na telefonie odbiorcy, w zainstalowanej aplikacji, otwórz „Dziś”: dotknij „Nie teraz” na karcie, odśwież i sprawdź, że znika; w drugim profilu powtórz i wybierz „Włącz”.
2. Jako trener (komputer) odwołaj jeden trening grupy odbiorcy; po kilku sekundach sprawdź telefon odbiorcy.
3. Jako trener przywróć odwołany trening, potem przenieś inny na inne miejsce lub godzinę.
4. Jako trener wyślij wiadomość w wątku grupy i, jeśli to możliwe, prośbę o potwierdzenie obecności.
5. Dotknij powiadomienia na telefonie z zablokowanym i odblokowanym ekranem.
6. Jako konto z innego klubu lub spoza grupy sprawdź, że nie dostaje żadnego z tych powiadomień (jeśli drugi klub jest dostępny).

**Co sprawdzić**

- [ ] Odwołanie → powiadomienie „Trening odwołany” z nazwą zajęć, datą i godziną.
- [ ] Przywrócenie → powiadomienie „Trening jednak się odbędzie” z nazwą zajęć i datą, bez miejsca treningu.
- [ ] Przeniesienie → powiadomienie „Trening przeniesiony” z nową godziną.
- [ ] Wiadomość → „Nowa wiadomość” z tekstem „Masz nową wiadomość w Vereino”; prośba o obecność → „Prośba o odpowiedź”; podwózka → „Podwózki”.
- [ ] Dotknięcie powiadomienia otwiera Vereino w odpowiednim miejscu, także gdy aplikacja była zamknięta.
- [ ] Po więcej niż 6 niepilnych powiadomieniach w godzinie kolejne łączą się w jedno z tekstem „Masz nowe powiadomienia w Vereino”.
- [ ] Karta „Powiadomienia na tym urządzeniu”: „Włącz” włącza push, „Nie teraz” ukrywa kartę.

**Co może pójść nie tak**

- Przywrócony trening pokazuje komunikat „przeniesiony” albo ujawnia wpisane przez trenera miejsce.
- Osoba spoza grupy lub z innego klubu dostaje powiadomienie.
- Powiadomienie przychodzi do osoby, która wyłączyła daną kategorię.
- Dotknięcie powiadomienia otwiera stronę logowania mimo aktywnej sesji lub puste okno.
- Karta na „Dziś” pokazuje się wciąż po włączeniu push albo w zwykłej przeglądarce (nie zainstalowanej).

#### S25 · P1 — Cisza nocna i przypomnienia push

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Rodzic lub trener pilotażowego klubu z włączonym push · **Urządzenie:** telefon 375 px z włączonym push · **Dlaczego P1:** Etykiety: feature, risk-low, needs-qa, priority-medium. Ryzyko: powiadomienie w nocy mimo ciszy, albo pilna zmiana treningu zagubiona.
**PR:** [#1166](https://github.com/wladku/Vereino/pull/1166) · **Zgłoszenia:** [#1125](https://github.com/wladku/Vereino/issues/1125)
**Trasa:** `/club/profile` — „Profil i podopieczni”, sekcja „Powiadomienia”, część „Cisza nocna”
**Zanim zaczniesz:** Push włączony na telefonie (zob. kartę o włączaniu). Przypomnienia (orzeczenie lekarskie, planowanie SZSP, koniec pilotażu) zależą od dat w danych klubu; jeśli nie ma przypomnienia do wywołania, tester sprawdza tylko ustawienia ciszy i zapis. Test ciszy wymaga ustawienia zakresu godzin obejmującego bieżącą godzinę.

**Kroki**

1. Otwórz sekcję „Powiadomienia” i znajdź „Cisza nocna” z polami „od” i „do”.
2. Ustaw zakres obejmujący teraz (np. od godziny temu do godziny w przód) i zapisz.
3. Odśwież stronę i sprawdź, że wartości zostały.
4. Poproś trenera o odwołanie lub przeniesienie treningu za więcej niż 12 godzin i obserwuj telefon w ciszy.
5. Poproś o odwołanie treningu za mniej niż 12 godzin i obserwuj telefon.
6. Po końcu zakresu ciszy sprawdź, czy wstrzymane powiadomienie dochodzi (do kilku minut).

**Co sprawdzić**

- [ ] Zapisany zakres „od” i „do” wraca po odświeżeniu.
- [ ] Podpowiedź pod polami mówi: „Odwołanie lub przeniesienie treningu albo meczu w ciągu 12 godzin przyjdzie także w ciszy nocnej. E-maile bez zmian.”
- [ ] Odwołanie treningu za mniej niż 12 godzin dochodzi w ciszy nocnej.
- [ ] Zwykłe, niepilne powiadomienie w ciszy zostaje wstrzymane i dochodzi po jej zakończeniu.
- [ ] Przypomnienie („Przypomnienie”) ma stały tekst „Masz przypomnienie — otwórz Vereino”, bez nazwiska i rodzaju badania.

**Co może pójść nie tak**

- W ciszy nocnej przychodzą niepilne powiadomienia, albo pilne odwołanie za mniej niż 12 godzin nie dochodzi.
- Powiadomienia wstrzymane w ciszy nigdy nie dochodzą po jej końcu.
- Przypomnienie o dokumentach ujawnia, o kogo i o jakie badanie chodzi.
- Zakres ciszy znika po odświeżeniu lub zapisuje się z godzinami zamienionymi.

#### S26 · P1 — Wyszukiwarka klubów, polityka prywatności i usuwanie konta (wymagania Google Play)

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Dowolny rodzic lub trener, także niezalogowany (strony są publiczne) · **Urządzenie:** telefon 375 px, adres instancji (nie adres klubu), także w aplikacji z Google Play jeśli jest · **Dlaczego P1:** Etykiety: feature, risk-medium, needs-qa, priority-medium. Publiczne strony sklepu: wyszukiwarka klubów nie może ujawniać nic poza adresem istniejącego klubu, linki powrotne muszą zostać w klubie.
**PR:** [#1198](https://github.com/wladku/Vereino/pull/1198) · **Zgłoszenia:** [#1191](https://github.com/wladku/Vereino/issues/1191)
**Trasa:** `/find-club` — „Wybierz klub”, `/privacy` — „Polityka prywatności Vereino”, `/account-deletion` — „Usuwanie konta w aplikacji Vereino”, `/login` klubu
**Zanim zaczniesz:** Wszystkie trzy strony działają na adresie instancji (np. głównej domenie stagingu), nie na adresie klubu. Wymagany jest istniejący klub (pilotażowy). Wydawca i adres kontaktowy pochodzą ze zmiennych `VEREINO_STORE_PUBLISHER_NAME` i `VEREINO_OPERATOR_CONTACT_EMAIL`; brak ustawień może dać tekst zastępczy. Treści prawne czekają na prawnika i nie są jeszcze zatwierdzone. Znacznik aplikacji (TWA) da się sprawdzić tylko w paczce z Google Play.

**Kroki**

1. Otwórz `/find-club`, wpisz pierwszą część adresu pilotażowego klubu i dotknij „Dalej”.
2. Wróć do `/find-club` i sprawdź podpowiedź „Ostatni klub: …”.
3. Wpisz nieistniejący adres, potem adres ze znakami specjalnymi, potem kilka razy szybko ten sam błędny adres.
4. Otwórz linki „Polityka prywatności” i „Usuwanie konta” z wyszukiwarki i przeczytaj obie strony.
5. Na stronie usuwania konta dotknij „Zaloguj się i usuń konto”, wskaż klub i sprawdź, dokąd prowadzi.
6. Na stronie logowania klubu sprawdź linki do dokumentów i, w aplikacji, „Inny klub?”.
7. Otwórz stronę główną instancji i znajdź link „Znajdź swój klub”.

**Co sprawdzić**

- [ ] Poprawny adres → przejście na adres klubu; nieistniejący → „Nie znaleźliśmy takiego klubu. Sprawdź adres w wiadomości od klubu.”
- [ ] Znaki specjalne → „Wpisz tylko pierwszą część adresu: litery, cyfry i myślniki.”; wiele prób → „Za dużo prób. Spróbuj za chwilę.”
- [ ] Podpowiedź „Ostatni klub: …” pokazuje się tylko po udanym wyszukaniu i prowadzi do istniejącego klubu.
- [ ] Strony prywatności i usuwania konta otwierają się bez logowania, są po polsku i bez przewijania w bok; lista „Co zostanie usunięte” i „Co zachowa Twój klub” jest widoczna.
- [ ] „Zaloguj się i usuń konto” → wyszukiwarka klubów, a po zalogowaniu strona „Odejście z klubu”.
- [ ] Bez błędów w konsoli, a język strony zgodny z ustawieniem przeglądarki.

**Co może pójść nie tak**

- Wyszukiwarka zwraca coś innego niż adres klubu (np. nazwę, dane członków) albo przyjmuje adres nieistniejącego klubu.
- Po wpisaniu cudzego adresu w parametrze `next` przeglądarka jedzie na obcą stronę.
- Strony publiczne każą się zalogować.
- Brak limitu prób: setki zapytań pod rząd nadal dostają odpowiedź.
- Instancja otwiera `/club` zamiast `/find-club` jako stronę startową aplikacji.

#### S27 · P1 — Powiadomienia w aplikacji z nazwą klubu dla osób z połączonymi kontami

**Obszar:** Jedno konto opiekuna w kilku klubach („Połączone kluby”) · **Rola:** Opiekun z połączonymi kontami w dwóch klubach (rodzic@pilot.example) i drugi opiekun z jednym klubem bez połączenia · **Urządzenie:** telefon 375 px · **Dlaczego P1:** Etykiety: feature, risk-medium, needs-qa. Ryzyko: błędny prefiks klubu lub nazwa innego klubu w tytule powiadomienia; osoby bez połączeń mają mieć tytuły bez zmian.
**PR:** [#1172](https://github.com/wladku/Vereino/pull/1172) · **Zgłoszenia:** [#1143](https://github.com/wladku/Vereino/issues/1143)
**Trasa:** `/club/messages` — „Wiadomości” oraz dzwonek powiadomień w nagłówku strefy członka
**Zanim zaczniesz:** Dwa połączone kluby. Konto trenera lub administratora, który wyśle ogłoszenie albo odpowiedź w rozmowie w klubie „Orły Testowo”. Powiadomienia wysyłane z innych modułów (płatności, zajęcia, zapisy) można sprawdzić tak, jak się nadarzy.

**Kroki**

1. Jako trener lub administrator wyślij w klubie „Orły Testowo” ogłoszenie do grupy „Żaki”, do której należy dziecko opiekuna.
2. Zaloguj się jako opiekun z połączonymi kontami na telefonie i otwórz dzwonek powiadomień.
3. Napisz odpowiedź w rozmowie i sprawdź powiadomienie u drugiej strony.
4. To samo sprawdź u opiekuna bez połączenia.
5. Powtórz wysłanie z drugiego klubu i sprawdź, że prefiks pokazuje nazwę właściwego klubu.

**Co sprawdzić**

- [ ] U opiekuna z połączonymi kontami tytuł zaczyna się od nazwy klubu, np. „{club}: Nowa wiadomość z klubu” lub „{club}: Nowa odpowiedź w rozmowie”.
- [ ] U opiekuna z jednym klubem tytuł pozostaje bez nazwy klubu.
- [ ] Nazwa w prefiksie to klub, który wysłał powiadomienie, a nie bieżący klub sesji.
- [ ] Push (jeśli włączony) ma ten sam tytuł z prefiksem co powiadomienie w aplikacji.

**Co może pójść nie tak**

- Prefiks pojawia się u osoby bez połączonych kont.
- Prefiks zawiera nazwę innego klubu niż nadawca.
- Tytuł pokazuje surowy klucz (np. „…titleWithClub”) albo „{club}” w nawiasach klamrowych.
- Powiadomienie zniknęło lub zdublowało się po zmianie tytułu.

#### S28 · P1 — Skrzynka zgłoszeń organizatora: przyjęcie, odrzucenie, lista oczekujących, dodanie ręczne

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Trener-organizator (trener@pilot.example); drugi tester jako osoba spoza imprezy · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1121 (risk-high): decyzje o zgłoszeniach wysyłają e-maile do zgłaszających i dotykają danych osobowych. Ryzyko: cudze zgłoszenia widoczne dla niewłaściwego trenera, decyzja na nieaktualnych danych, brak e-maila.
**PR:** [#1121](https://github.com/wladku/Vereino/pull/1121) · **Zgłoszenia:** [#1112](https://github.com/wladku/Vereino/issues/1112)
**Trasa:** `/club/open-events` — „Wydarzenia otwarte”; `/club/open-events/<id>/entries` — „Zgłoszenia”; `/club/open-events/entries/<id>` — „Zgłoszenie”
**Zanim zaczniesz:** Co najmniej trzy potwierdzone zgłoszenia (osoby z zewnątrz) w różnych kategoriach, w tym jedna z limitem miejsc. Konto trenera musi być organizatorem imprezy; drugi tester loguje się trenerem, który nie jest organizatorem.

**Kroki**

1. Zaloguj się jako organizator i otwórz „Wydarzenia otwarte”, naciśnij „Zgłoszenia” przy imprezie.
2. Przejrzyj zakładki „Nowe”, „Lista oczekujących”, „Przyjęte”, „Zamknięte” oraz pole „Szukaj po nazwie”.
3. Otwórz zgłoszenie, naciśnij „Pokaż uwagi”, a potem „Przyjmij”; na pełnej kategorii sprawdź ostrzeżenie „Brak miejsc” i opcję „Przyjmij ponad limit miejsc”.
4. Drugie zgłoszenie „Odrzuć” z powodem, trzecie przenieś przez „Lista oczekujących”.
5. Naciśnij „Dodaj zgłoszenie”, wybierz „Drużyna” lub „Dziecko”, zaznacz zgodę udzieloną telefonicznie i „Dodaj zgłoszenie”.
6. Otwórz to samo zgłoszenie w drugim oknie, zmień je w pierwszym i spróbuj zdecydować w drugim.
7. Zaloguj się drugim trenerem (nie organizatorem) i spróbuj otworzyć adres skrzynki tej imprezy.

**Co sprawdzić**

- [ ] „Przyjmij” → „Zgłoszenie zostało przyjęte. Zgłaszający dostał e-mail.” i wpis trafia do zakładki „Przyjęte”.
- [ ] „Odrzuć” bez powodu → „Podaj powód odrzucenia.”; z powodem → zgłaszający widzi powód w e-mailu i na stronie statusu.
- [ ] „Lista oczekujących” → komunikat z numerem na liście oczekujących, e-mail do zgłaszającego.
- [ ] Zgłoszenie dodane ręcznie ma źródło „Dodane przez organizatora”, od razu jest przyjęte i nie wysyła e-maila potwierdzającego.
- [ ] Zmiana w drugim oknie → „Zmienione przez kogoś innego” z przyciskiem „Wczytaj ponownie”, decyzja nie zapisuje się na starych danych.
- [ ] Trener nie będący organizatorem dostaje „Nie znaleziono” jak dla nieistniejącej imprezy, nie 403 ani lista zgłoszeń.
- [ ] Po zwolnieniu miejsca (wycofanie) organizator dostaje powiadomienie „Zwolniło się miejsce”.

**Co może pójść nie tak**

- Trener z innej sekcji lub inny klub widzi zgłoszenia cudzej imprezy.
- Przyjęcie ponad limit bez ostrzeżenia „Brak miejsc”.
- Decyzja na zmienionym zgłoszeniu nadpisuje cudzą zmianę bez komunikatu.
- Zgłaszający nie dostaje e-maila o przyjęciu, odrzuceniu lub liście oczekujących.
- Dwa kliknięcia „Przyjmij” tworzą dwie należności lub dwa e-maile.
- Ręcznie dodane zgłoszenie bez zaznaczonej zgody telefonicznej da się zapisać.

#### S29 · P1 — Ustawienia zapisów i kategorie imprezy otwartej

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Organizator: trener-koordynator (trener@pilot.example) lub administrator klubu · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1116 (priority-medium, risk-medium): tworzy publiczną ofertę klubu. Ryzyko: zapisy włączone bez terminu lub kategorii, publikacja imprezy niepublicznej, nadpisanie cudzej zmiany.
**PR:** [#1116](https://github.com/wladku/Vereino/pull/1116) · **Zgłoszenia:** [#1111](https://github.com/wladku/Vereino/issues/1111)
**Trasa:** `/club/open-events` — „Wydarzenia otwarte”; `/club/open-events/<id>/setup` — „Ustawienia zapisów”
**Zanim zaczniesz:** W module imprez klubowych musi istnieć publiczna, zaplanowana impreza klubowa (osobna niepubliczna do próby ostrzeżenia). Na instancji produkcyjnej zapisy włącza flaga OPEN_EVENTS_SIGNUP_PRODUCTION; na stagingu sprawdź, czy włączenie działa (patrz „unresolved”).

**Kroki**

1. Otwórz „Wydarzenia otwarte” i naciśnij „Ustaw zapisy” przy imprezie.
2. Dodaj dwie kategorie przyciskiem „Dodaj kategorię”: drużynową i indywidualną (nazwa, rodzaj, rocznik od/do, liczba miejsc, opłaty); zmień kolejność „Wyżej”/„Niżej”.
3. Ustaw „Termin zapisów” (data i godzina), uzupełnij „Kontakt dla zgłaszających” i „Informacje dla zgłaszających”, dodaj klub partnerski i organizatora.
4. Spróbuj włączyć „Zapisy włączone” bez terminu, potem bez kategorii, na końcu poprawnie; naciśnij „Zapisz”.
5. Otwórz stronę publiczną imprezy i sprawdź blok zapisów oraz przycisk „Zapisz się”.
6. Wyłącz zapisy i odśwież stronę publiczną; na niepublicznej imprezie otwórz „Ustawienia zapisów”.

**Co sprawdzić**

- [ ] Zapis poprawny → „Ustawienia zapisów zostały zapisane.”, a na liście „Zapisy włączone” i „Zapisy do <data>”.
- [ ] Brak terminu → „Ustaw termin zapisów, aby włączyć zapisy.”; brak kategorii → „Dodaj co najmniej jedną kategorię, aby włączyć zapisy.”
- [ ] Termin po rozpoczęciu imprezy → „Termin zapisów musi przypadać przed rozpoczęciem imprezy.”; rocznik od późniejszy niż do → „Pierwszy rocznik nie może być późniejszy niż ostatni.”
- [ ] Na stronie publicznej widać kategorie, opłaty i „Zapisz się”, ale bez liczb zajętych miejsc; po wyłączeniu zapisów blok znika lub pokazuje „Zapisy zamknięte”.
- [ ] Niepubliczna impreza → „Niepubliczna” i komunikat o publikacji imprezy; włączenie zapisów niemożliwe.
- [ ] Usunięcie kategorii mającej zgłoszenia → „Nie można usunąć kategorii, która ma zgłoszenia.”
- [ ] Zmiana tych samych ustawień w dwóch oknach → komunikat o zmianie przez kogoś innego i potrzeba ponownego wczytania.

**Co może pójść nie tak**

- Zapisy włączają się bez terminu lub kategorii.
- Publiczna strona pokazuje zapisy do imprezy niepublicznej lub odwołanej.
- Trener spoza organizatorów ustawia zapisy cudzej imprezy.
- Druga zmiana po cichu nadpisuje pierwszą.
- Na stronie publicznej widać dane organizatorów wykraczające poza podany kontakt.

#### S30 · P1 — Dzień imprezy: odprawa zawodników i gotówka jednym dotknięciem

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Trener-organizator (trener@pilot.example) · **Urządzenie:** telefon 375 px (na boisku, w słońcu) · **Dlaczego P1:** PR 1200 (priority-medium, risk-medium): odprawa przyjmuje gotówkę (pieniądze) i zapisuje liczbę zawodników; dotyka dziecka. Ryzyko: podwójne oznaczenie, wpłata dwukrotnie, odprawa poza oknem czasowym.
**PR:** [#1200](https://github.com/wladku/Vereino/pull/1200) · **Zgłoszenia:** [#1114](https://github.com/wladku/Vereino/issues/1114)
**Trasa:** `/club/open-events/<id>/check-in` — „Odprawa”; wejście z `/club/open-events/<id>/entries` przyciskiem „Odprawa”
**Zanim zaczniesz:** Impreza z kilkoma przyjętymi zgłoszeniami (drużyny i dzieci), część z wpisowym „Do zapłaty”. Odprawa działa od dnia przed wydarzeniem do dnia po jego zakończeniu; poza tym oknem zobaczysz „Odprawa jest możliwa od … do …” (to też warto sprawdzić).

**Kroki**

1. Otwórz „Zgłoszenia” imprezy i naciśnij „Odprawa”.
2. Znajdź zespół przez filtr kategorii i naciśnij „Oznacz przybycie”, podaj liczbę zawodników.
3. Przy zgłoszeniu z wpisowym „Do zapłaty” naciśnij „Zapłacono gotówką”.
4. Odśwież listę przyciskiem „Odśwież”; sprawdź licznik „Przybyło”.
5. Otwórz stronę w drugim oknie i oznacz to samo zgłoszenie jednocześnie w obu.
6. Spróbuj odprawić po zakończeniu okna (impreza z datą z przeszłości).

**Co sprawdzić**

- [ ] Po „Oznacz przybycie” licznik rośnie („Przybyło: X / Y”), wiersz jest oznaczony jako przybyły z liczbą zawodników.
- [ ] „Zapłacono gotówką” zapisuje wpłatę jak na zgłoszeniu (wpisowe „Opłacone”), a drugiego dotknięcia nie da się wykonać drugi raz.
- [ ] Zmiana zgłoszenia przez kogoś innego → „Zmienione przez kogoś innego — odśwież”, bez zapisu.
- [ ] Poza oknem czasowym → „Odprawa jest zamknięta” / „Odprawa jest możliwa od … do …”.
- [ ] Błąd sieci → „Nie zapisano” z przyciskiem „Spróbuj ponownie”, a nie fałszywy stan przybycia.
- [ ] Lista nie pokazuje zgłoszeń odrzuconych, wycofanych ani oczekujących; „Nie ma jeszcze przyjętych zgłoszeń.” gdy pusto.

**Co może pójść nie tak**

- Przybycie zapisuje się bez internetu i potem znika po odświeżeniu.
- Dwa urządzenia dają dwie wpłaty gotówką za jedno wpisowe.
- Odprawa działa tygodnie przed imprezą albo po jej zakończeniu.
- Na liście widać zgłoszenia, które nie są przyjęte.
- Przyciski są zbyt małe lub nakładają się na 375 px.

#### S31 · P1 — Klasyfikacja końcowa: wpisanie miejsc, publikacja i widok publiczny

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Trener-organizator; osoba z zewnątrz do widoku publicznego · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR 1200 (priority-medium): publikuje wyniki na publicznej stronie. Ryzyko: publiczny widok ujawnia dane osobowe lub nieopublikowane miejsca, nadpisanie cudzej zmiany.
**PR:** [#1200](https://github.com/wladku/Vereino/pull/1200) · **Zgłoszenia:** [#1114](https://github.com/wladku/Vereino/issues/1114)
**Trasa:** `/club/open-events/<id>/standings` — „Klasyfikacja końcowa”; publiczna strona imprezy `/p/<slug-klubu>/events/<slug-imprezy>` — „Klasyfikacja końcowa”
**Zanim zaczniesz:** Impreza z co najmniej jedną kategorią drużynową i kilkoma przyjętymi drużynami; kategorie indywidualne nie mają klasyfikacji.

**Kroki**

1. Otwórz „Zgłoszenia” imprezy i naciśnij „Klasyfikacja końcowa”.
2. W kategorii drużynowej wpisz miejsca (dwie drużyny mogą mieć to samo miejsce) i naciśnij „Zapisz”.
3. Wpisz miejsce 0 lub wyższe niż liczba drużyn i spróbuj zapisać.
4. Zaznacz „Opublikowana na stronie wydarzenia” i „Zapisz”, otwórz publiczną stronę imprezy w oknie prywatnym.
5. Ukryj klasyfikację i odśwież stronę publiczną.
6. Edytuj tę samą klasyfikację w dwóch oknach i zapisz z drugiego.

**Co sprawdzić**

- [ ] Poprawny zapis → „Zapisano.” i miejsca widać po odświeżeniu.
- [ ] Nieprawidłowe miejsca → „Sprawdź miejsca: liczby całkowite od 1 do liczby drużyn; publikuj tylko z co najmniej jednym miejscem.”
- [ ] Strona publiczna po publikacji pokazuje „Klasyfikacja końcowa”: nazwy drużyn i klubów z miejscami, a bez nazwisk osób i kontaktów.
- [ ] Po ukryciu („Ukryta”) klasyfikacja znika ze strony publicznej.
- [ ] Konflikt → „Ktoś inny zmienił tę klasyfikację. Wczytaj ją ponownie.”
- [ ] Wydarzenie bez kategorii drużynowych → komunikat „To wydarzenie nie ma kategorii drużynowych; kategorie indywidualne nie mają klasyfikacji.”

**Co może pójść nie tak**

- Publiczna strona pokazuje imiona lub nazwiska dzieci albo telefon.
- Nieopublikowane miejsca są widoczne publicznie.
- Klasyfikacja przyjmuje miejsca poza zakresem.
- Zapis z nieaktualnego widoku po cichu nadpisuje cudzą zmianę.
- Drużyna odrzucona lub wycofana trafia do klasyfikacji.

#### S32 · P1 — Strona „Pilotaż klubu zakończył się” dla trenera i rodzica po wygaśnięciu pilotażu

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Trener `trener@pilot.example` i rodzic `rodzic@pilot.example`; administrator klubu dla porównania · **Urządzenie:** telefon 375 px · **Dlaczego P1:** PR #1068: priority-medium, feature, risk-high, wyłączone domyślnie. Po etapie „Tylko do odczytu” trener i rodzic tracą dostęp, administrator może tylko czytać i eksportować.
**PR:** [#1068](https://github.com/wladku/Vereino/pull/1068) · **Zgłoszenia:** [#1027](https://github.com/wladku/Vereino/issues/1027)
**Trasa:** `/club/lapsed` — „Dostęp do klubu wstrzymany”; `/club` — „Klub”
**Zanim zaczniesz:** Przełącznik `VEREINO_PILOT_LAPSE_RULE=on` ustawia operator, nigdy na produkcji; działa tylko na produkcji albo z flagą pozwalającą w teście integracyjnym, więc na stagingu testuje go operator (patrz karta operatora). Klub musi być w etapie „Tylko do odczytu”. Bez tego karta jest nietestowalna.

**Kroki**

1. Operator doprowadza klub do etapu „Tylko do odczytu” (karta operatora).
2. Zaloguj się jako trener na telefonie i otwórz `/club`.
3. Spróbuj zapisać cokolwiek (np. obecność) albo otwórz `/backend`.
4. Powtórz jako rodzic.
5. Zaloguj się jako administrator klubu i spróbuj zapisać dowolną zmianę oraz wyeksportować dane.
6. Operator oznacza klub jako płatny, a trener odświeża stronę.

**Co sprawdzić**

- [ ] Trener i rodzic → przekierowanie na stronę „Pilotaż klubu zakończył się” z tekstem „Dostęp do klubu w Vereino jest wstrzymany. Skontaktuj się z administratorem klubu — może go przywrócić.” i przyciskiem „Wyloguj się”.
- [ ] Zapis przez trenera przez API → odmowa „Pilotaż klubu zakończył się — skontaktuj się z administratorem klubu.”
- [ ] Administrator → widzi baner „Klub jest w trybie tylko do odczytu”, może czytać i eksportować, każdy zapis jest odrzucony.
- [ ] Po „Oznacz jako płatny” → trener i rodzic od razu wracają do `/club`.
- [ ] Strona mieści się na 375 px bez przewijania poziomego.

**Co może pójść nie tak**

- Trener lub rodzic nadal może zapisywać dane w klubie po wygaśnięciu.
- Administrator nie może wyeksportować danych w etapie tylko do odczytu.
- Dostęp nie wraca po oznaczeniu klubu jako płatny.
- Przy wyłączonym przełączniku klub zachowuje się, jakby wygasł.

#### S33 · P1 — Nowe polskie nazwy w menu i na głównych ekranach (trener i opiekun)

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Trener (`trener@pilot.example`) i opiekun (`rodzic@pilot.example`) klubu „Orły Testowo” · **Urządzenie:** telefon 375 px, język polski · **Dlaczego P1:** #1196: priority-medium, risk-low, needs-qa; zmiana tekstów w 15 modułach naraz. Ryzyko: obcięty lub niespójny tekst na wąskim ekranie albo stara nazwa w jednym miejscu.
**PR:** [#1196](https://github.com/wladku/Vereino/pull/1196) · **Zgłoszenia:** [#603](https://github.com/wladku/Vereino/issues/603)
**Trasa:** `/club` — „Dziś”, „Kalendarz”, `/club/coach/units` — „Moje jednostki treningowe”, `/club/reports/declaration-share` — „Deklaracje obecności w aplikacji”, `/club/occurrences/[id]/edit` — „Edytuj termin”
**Zanim zaczniesz:** Staging, konta pilotażowe z seeda `club_core seed-pilot`. Język interfejsu polski. Trener powinien mieć co najmniej jeden termin grupy „Żaki”; opiekun dziecko w grupie „Żaki”. Nazwy angielskie nie są testowane.

**Kroki**

1. Zaloguj się jako opiekun na telefonie, otwórz „Dziś” i pasek menu strefy członka (też „Więcej”). Przeczytaj etykiety paska i selektora dziecka.
2. Otwórz kalendarz i kartę terminu, który już się odbył; przeczytaj jego stan.
3. Zaloguj się jako trener, otwórz menu: sprawdź przełącznik roli i pozycję z jednostkami.
4. Wejdź w „Moje jednostki treningowe”, potem w raport deklaracji obecności.
5. Otwórz termin do edycji i przeczytaj tytuł strony.
6. Przejdź ekrany Profil, Płatności, Dyżury, Obiekty: poszukaj starych nazw („Kontekst”, „Pokazuję”, „Moje jednostki”, „Deklaracje w Vereino”).
7. Powtórz kluczowe ekrany w szerokości 375 px: żaden tekst nie wychodzi poza ekran.

**Co sprawdzić**

- [ ] Selektor roli w menu → etykieta „Działam jako” (dawniej „Kontekst”), wartości „jako trener” i „jako członek / opiekun”.
- [ ] Selektor dziecka → „Pokaż:” (dawniej „Pokazuję”).
- [ ] Pozycja menu i tytuł strony → „Moje jednostki treningowe” (dawniej „Moje jednostki”); raport → „Raport jednostek treningowych”.
- [ ] Raport/pozycja menu → „Deklaracje obecności w aplikacji” (dawniej „Deklaracje w Vereino”).
- [ ] Stan odbytego terminu → „Odbył się” (dawniej „Odbyty”).
- [ ] Tytuł edycji terminu → „Edytuj termin” (dawniej „Edycja terminu”).
- [ ] Zapis dziecka czekający na decyzję (strona stanu zgłoszenia) → „Czeka na decyzję klubu”.
- [ ] Podwózki (jeśli włączone) → nazwa „Podwózki” w menu i na „Dziś”, nie „Przewozy”.

**Co może pójść nie tak**

- Stara nazwa („Kontekst”, „Pokazuję”, „Deklaracje w Vereino”) zostaje w jednym module, bo ma osobny katalog tekstów.
- Dłuższy tekst „Moje jednostki treningowe” obcięty lub łamiący pasek menu na 375 px.
- Zamiast tekstu widać klucz (np. `activities.club.nav.myUnits`).
- Ta sama pozycja ma różną nazwę w różnych miejscach menu.

#### S34 · P1 — Typ i podtyp SZSP na terminie (po scaleniu), z ostrzeżeniami

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Trener (`trener@pilot.example`) i koordynator; administrator klubu do słownika (desktop) · **Urządzenie:** telefon 375 px; słownik na komputerze · **Dlaczego P1:** #1029: priority-medium, risk-medium, needs-qa; PR scalony (wcześniej opisany jako karta Q1 w raporcie z 2026-12-02, jeszcze nie scalony). Zmiana: nowe kolumny i słownik typów.
**PR:** [#1029](https://github.com/wladku/Vereino/pull/1029) · **Zgłoszenia:** [#1021](https://github.com/wladku/Vereino/issues/1021)
**Trasa:** `/backend/club/settings` — „Ustawienia klubu”, sekcja „Typy wydarzeń SZSP”; `/club/occurrences/[id]/edit` — „Edytuj termin”, grupa „PZPN (SZSP)”; `/club/reports/pzpn` — „Eksport do PZPN”, lista „Do SZSP”
**Zanim zaczniesz:** Staging. Klub ma poziom certyfikacji (np. brązowy) i jego drużyna „Orliki” lub „Żaki” jest szkółką certyfikowaną; bez poziomu sekcja słownika i grupa „PZPN (SZSP)” nie pojawiają się (to też sprawdzenie). Uwaga: tytuł edycji terminu brzmi teraz „Edytuj termin” (zmiana z #1196).

**Kroki**

1. Jako administrator na komputerze otwórz ustawienia klubu i sekcję „Typy wydarzeń SZSP”; przeczytaj uwagę o zestawie tymczasowym.
2. Użyj „Dodaj typ lub podtyp”: kod z wielką literą lub spacją (błąd), potem poprawny; uzupełnij „Nazwa jak w SZSP”, „SZSP traktuje go jako” i zapisz. Dodaj podtyp przez „Należy do”.
3. Wyłącz wpis („Wyłącz”), potem „Włącz”.
4. Jako trener na telefonie otwórz „Edytuj termin” dla terminu drużyny; w grupie „PZPN (SZSP)” wybierz typ meczu i zapisz.
5. Wydłuż termin ponad 2 godziny, zapisz i otwórz „Do SZSP”.
6. Spróbuj tego samego jako rodzic i jako trener innej drużyny.

**Co sprawdzić**

- [ ] Zły kod → „Kod może zawierać małe litery, cyfry i _ (najwyżej 40 znaków).”; powtórzony → „Ten kod jest już w słowniku SZSP klubu.”
- [ ] Zapis wpisu → „Zapisano typy wydarzeń SZSP.”; wyłączony wpis ma znacznik „Nieaktywny” i nie jest proponowany; wpisu nie można usunąć.
- [ ] Formularz terminu pokazuje „Typ wydarzenia w SZSP” i „Podtyp wydarzenia w SZSP”, wartość odziedziczoną („Jak w cyklu: …” lub „Proponowany dla rodzaju: …”), po zapisie „W SZSP: …” i „Zapisano typ SZSP.”
- [ ] Termin dłuższy niż 2 godziny → „SZSP odrzuca terminy dłuższe niż 2 godziny.”, a w liście „z ostrzeżeniami SZSP: …”.
- [ ] Mecz ligowy wpisany jako trening → ostrzeżenie „SZSP odrzuca mecz ligowy lub mistrzowski wpisany jako trening …”.
- [ ] Typ, który nie liczy się do dofinansowania → „Nie liczy się do dofinansowania”.
- [ ] Trener nie widzi słownika; klub bez poziomu nie widzi sekcji ani grupy „PZPN (SZSP)”.

**Co może pójść nie tak**

- Słownik widoczny dla trenera lub klubu bez certyfikacji.
- Typ cyklu nie przechodzi na jego terminy albo proponowany typ meczu jest zły.
- Trener cudzej drużyny może zmienić typ terminu.
- Formularz lub lista wychodzi poza ekran 375 px.

#### S35 · P1 — Obecność w terminach SZSP i znacznik „przepisana” (po scaleniu)

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Trener i koordynator klubu „Orły Testowo”; trener innej drużyny do próby negatywnej · **Urządzenie:** telefon 375 px · **Dlaczego P1:** #1025: priority-medium, risk-medium, needs-qa; PR scalony (wcześniej karta Q2). Dane osobowe dzieci i blokada po terminie SZSP.
**PR:** [#1025](https://github.com/wladku/Vereino/pull/1025) · **Zgłoszenia:** [#1022](https://github.com/wladku/Vereino/issues/1022)
**Trasa:** `/club/reports/pzpn` — „Eksport do PZPN”, lista „Do SZSP”
**Zanim zaczniesz:** Staging. Odbyty termin „Orlików” z obecnością oznaczoną dla części dzieci (część bez oznaczenia); najlepiej też jeden termin tuż przed blokadą SZSP (24 godziny). Poziom certyfikacji ustawiony; bez niego strona nie pokazuje listy.

**Kroki**

1. Otwórz listę „Do SZSP” dla „Orliki” i okresu z odbytym terminem; rozwiń „Obecność (…)”.
2. Przeczytaj wiersze: „Jak w Vereino (…)” lub „bez oznaczenia”; zmień jeden „Status w SZSP: <zawodnik>”.
3. Zwróć uwagę na „Zawodnicy bez oznaczonej obecności: …”.
4. Zaznacz obecność jako przepisaną („Obecność przepisana do SZSP”).
5. W Vereino zmień obecność jednego dziecka i odśwież listę.
6. Jako trener innej drużyny otwórz ten sam adres.

**Co sprawdzić**

- [ ] Nadpisany status → „zmienione przez koordynatora”; zapis → „Zapisano status w SZSP.”
- [ ] Znacznik przepisania → „Zaznaczono jako przepisane do SZSP.” i „Obecność przepisana do SZSP — <kto>, <kiedy>”.
- [ ] Zmiana obecności po przepisaniu → „Obecność zmieniła się po zaznaczeniu”.
- [ ] Blisko blokady → „SZSP zablokuje ją …”; po blokadzie „Zablokowane w SZSP”.
- [ ] Termin bez zawodników → „W tym terminie nie ma zawodników.”
- [ ] Status dziecka bez obecności → „Ten zawodnik nie ma jeszcze obecności w tym terminie. Najpierw oznacz obecność.”
- [ ] Trener innej drużyny nie czyta ani nie zmienia obecności.

**Co może pójść nie tak**

- Znacznik przepisania zostaje mimo późniejszej zmiany obecności.
- Nadpisanie statusu bez wcześniejszej obecności zapisuje się po cichu.
- Dwie jednoczesne zmiany tego samego dziecka nie dają komunikatu o konflikcie.
- Imiona dzieci widzi osoba spoza drużyny.
- Szerokie wiersze wychodzą poza ekran 375 px.

### P1 — Komputer

#### S36 · P1 — Przełącznik „Dyżury wolontariuszy” i termin rezygnacji w panelu

**Obszar:** Dyżury wolontariuszy · **Rola:** Właściciel klubu (administrator) · **Urządzenie:** komputer · **Dlaczego P1:** PR 1135: risk-medium. Wyłączenie odwołuje przyszłe dyżury i powiadamia wolontariuszy; ryzyko utraty zapisów i konfliktu wersji.
**PR:** [#1135](https://github.com/wladku/Vereino/pull/1135) · **Zgłoszenia:** [#1126](https://github.com/wladku/Vereino/issues/1126)
**Trasa:** `/backend/duties/settings` — „Dyżury wolontariuszy” (menu Klub → „Dyżury”)
**Zanim zaczniesz:** Konto administratora klubu; najlepiej jeden dyżur z zapisanym rodzicem. Informacja prawna na stronie („Przed rzeczywistym użyciem prawnik klubu…”) jest przypomnieniem, nie błędem.

**Kroki**

1. Otwórz stronę ustawień i włącz „Dyżury wolontariuszy”.
2. Ustaw „Rezygnacja możliwa do (godzin przed dyżurem)” poza zakresem i zapisz.
3. Ustaw poprawną wartość i zapisz.
4. W drugiej karcie otwórz tę samą stronę, zmień wartość i zapisz; wróć do pierwszej karty i zapisz inną wartość.
5. Wyłącz przełącznik przy istniejącym dyżurze z zapisanym wolontariuszem.
6. W oknie „Wyłączyć dyżury?” przeczytaj liczby i potwierdź „Wyłącz”.

**Co sprawdzić**

- [ ] Poprawny zapis → „Zapisano ustawienia dyżurów.”.
- [ ] Wartość spoza zakresu → błąd „Podaj pełną liczbę godzin od … do ….”.
- [ ] Zapis na nieaktualnej wersji → „Ktoś w międzyczasie zmienił ustawienia. …” z przyciskiem „Wczytaj ponownie”.
- [ ] Okno wyłączenia podaje liczbę przyszłych dyżurów i wolontariuszy do powiadomienia.
- [ ] Po wyłączeniu rodzic na `/club/duties` widzi „Dyżury wolontariuszy nie są włączone w Twoim klubie.”.

**Co może pójść nie tak**

- Wyłączenie bez okna potwierdzenia.
- Po wyłączeniu przyszłe dyżury nadal da się zajmować.
- Konflikt wersji nadpisuje cudzą zmianę po cichu.
- Strona dostępna dla roli bez uprawnienia do ustawień dyżurów.

#### S37 · P1 — Lista startowa: wydruk A4 i plik CSV

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Trener-organizator lub administrator klubu · **Urządzenie:** komputer (druk lub „Zapisz jako PDF”) · **Dlaczego P1:** PR 1200 (priority-medium): lista startowa zawiera telefony i opiekunów, tylko dla organizatora. Ryzyko: wyciek kontaktów do osoby bez uprawnień, błędny CSV w Excelu.
**PR:** [#1200](https://github.com/wladku/Vereino/pull/1200) · **Zgłoszenia:** [#1114](https://github.com/wladku/Vereino/issues/1114)
**Trasa:** `/club/open-events/<id>/start-list/print` — „Lista startowa”; przycisk „Lista startowa” na `/club/open-events/<id>/entries`; plik przez „Pobierz CSV”
**Zanim zaczniesz:** Impreza z przyjętymi zgłoszeniami w co najmniej dwóch kategoriach.

**Kroki**

1. Na „Zgłoszenia” naciśnij „Lista startowa”.
2. Naciśnij „Drukuj / zapisz jako PDF” i w oknie drukowania wybierz „Zapisz jako PDF”.
3. Przejrzyj kolumny („Nr”, „Drużyna”, „Klub”, „Osoba kontaktowa”, „Telefon”, „Opłata”, „Opłacono”).
4. Naciśnij „Pobierz CSV” i otwórz plik w arkuszu kalkulacyjnym.
5. Wyloguj się i otwórz ten sam adres bez uprawnień organizatora; spróbuj też adresu API listy startowej.

**Co sprawdzić**

- [ ] Każda kategoria zaczyna się na nowej stronie A4; kategoria bez zgłoszeń ma „Brak przyjętych zgłoszeń.”
- [ ] Kolejność = kolejność przyjęcia zgłoszeń, kolumna „Opłacono” pokazuje „tak”/„nie” zgodnie z wpisowym.
- [ ] CSV otwiera się z polskimi znakami (średnik, jeden blok na kategorię), bez błędów kodowania.
- [ ] Bez logowania lub jako osoba bez uprawnień lista nie jest dostępna (przekierowanie do logowania albo „Nie znaleziono”).
- [ ] Na liście są tylko zgłoszenia przyjęte.

**Co może pójść nie tak**

- Polskie znaki w CSV są zniekształcone.
- Kategorie nie rozdzielają się na stronach wydruku.
- Lista pokazuje telefony osobie bez uprawnień organizatora albo użytkownikowi z innego klubu.
- Lista zawiera zgłoszenia odrzucone lub wycofane.

#### S38 · P1 — Operator: etapy wygaśnięcia klubu po pilotażu i powrót dostępu

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Operator (konto operatora, nie superadministrator); właściciel z dostępem do powłoki · **Urządzenie:** komputer + powłoka na stagingu · **Dlaczego P1:** PR #1068: risk-high, wymaga QA; przełącznik `VEREINO_PILOT_LAPSE_RULE`. Nic nie jest usuwane automatycznie, ale odcina dostęp trenerom i rodzicom.
**PR:** [#1068](https://github.com/wladku/Vereino/pull/1068) · **Zgłoszenia:** [#1027](https://github.com/wladku/Vereino/issues/1027)
**Trasa:** `/backend/operator/pilots` — „Pilotaże” (filtr „Do usunięcia”); `/backend/operator/pilots/<id>` — „Pilotaż klubu”
**Zanim zaczniesz:** Tylko staging, nigdy produkcja. Ustaw `VEREINO_PILOT_LAPSE_RULE=on` i zrestartuj aplikację; klub testowy musi mieć status „Brak decyzji” i liczyć się do pilotażu. Zmiana etapów wymaga uruchomienia codziennego zadania (`pilot_register daily --tenant --org`) i prawdopodobnie przesunięcia dat; szczegóły w `docs/ops/clubs.md` (sekcja o regule wygaśnięcia).

**Kroki**

1. Z wyłączonym przełącznikiem uruchom `yarn mercato pilot_register lapse-status` i zobacz, że reguła jest wyłączona; klub „Brak decyzji” nie traci dostępu.
2. Włącz przełącznik, zrestartuj, uruchom codzienne zadanie dla klubu i otwórz stronę „Pilotaż klubu”.
3. Przejdź kolejno etapy „Okres przejściowy”, „Tylko do odczytu”, „Do usunięcia” (przesuwając daty tak, jak opisuje `docs/ops/clubs.md`).
4. Na liście „Pilotaże” użyj filtra „Do usunięcia”.
5. Na stronie klubu wykonaj „Oznacz jako płatny” (albo „Przedłuż”).
6. Wyłącz przełącznik, zrestartuj i sprawdź, że trener ma dostęp.

**Co sprawdzić**

- [ ] Okres przejściowy → administrator klubu dostaje baner „Bezpłatny pilotaż zakończył się” i e-mail, nic nie jest ograniczone.
- [ ] Tylko do odczytu → administrator dostaje „Klub jest w trybie tylko do odczytu”, trener dostaje stronę wstrzymania.
- [ ] Do usunięcia → klub jest na liście z filtrem „Do usunięcia”; strona pokazuje „Do usunięcia od” i polecenia `delete-club` (najpierw próba).
- [ ] Nic nie zostaje usunięte automatycznie.
- [ ] „Oznacz jako płatny” → etap znika, dostęp wraca od razu, ogłoszenie o odejściu klubu wycofane.
- [ ] Konto superadministratora → nie widzi rejestru (403).

**Co może pójść nie tak**

- Przy wyłączonym przełączniku klub przechodzi etapy wygaśnięcia.
- Powiadomienie o tym samym etapie przychodzi wielokrotnie.
- Klub zostaje usunięty bez polecenia operatora.
- Po „Oznacz jako płatny” trener nadal jest odcięty.

#### S39 · P1 — Nowe polskie nazwy w panelu administracyjnym (menu, tytuły, zakładki, statusy)

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Administrator klubu „Orły Testowo” · **Urządzenie:** komputer, język polski · **Dlaczego P1:** #1196: priority-medium, risk-low, needs-qa; zmiana nazw stron, grup menu, zakładek i statusów w całym panelu.
**PR:** [#1196](https://github.com/wladku/Vereino/pull/1196)
**Trasa:** `/backend/club/settings` — „Ustawienia klubu”, `/backend/activities/policies` — „Zasady deklaracji obecności”, `/backend/payments/generations` — „Naliczenia składek”, zamówienia klubowe w Finansach, „Dostęp dla kadry”, „Prośby o dane (RODO)”, „Zgłoszenia na wydarzenia”
**Zanim zaczniesz:** Staging, konto administratora klubu. Część ekranów (podwózki, zamówienia klubowe, najem obiektów) wymaga włączonego przełącznika modułu w ustawieniach klubu; pozycji niedostępnych nie da się sprawdzić.

**Kroki**

1. Zaloguj się jako administrator i rozwiń całe menu panelu; spisz pozycje i grupy.
2. Otwórz „Zasady deklaracji obecności”, dodaj nowy wpis i przeczytaj tytuły okien „Nowe zasady deklaracji obecności” i „Edytuj zasady deklaracji obecności”.
3. Otwórz zamówienia w Finansach i przeczytaj nazwę grupy i etykietę zakładek.
4. Otwórz „Naliczenia składek”, „Dostęp dla kadry” i „Prośby o dane (RODO)”.
5. Otwórz edycję sekcji, miejsca i umowy w ustawieniach klubu: przeczytaj tytuły.
6. Jeśli to możliwe, sprawdź statusy: wynajem „Najemca nie stawił się”, import „Zaimportowany”, rozliczenie gotówki „Rozliczone przez skarbnika”.

**Co sprawdzić**

- [ ] Pozycja menu i tytuł → „Zasady deklaracji obecności” (dawniej „Polityki deklaracji”).
- [ ] Tytuły edycji → forma „Edytuj …” („Edytuj sekcję”, „Edytuj miejsce”, „Edytuj umowę”), nie „Edycja …”.
- [ ] Zamówienia klubowe → nazwa „Zamówienia klubowe” zamiast „Zbiórka”, zakładki „Widoki zamówienia klubowego”.
- [ ] Zakładka konserwacji obiektów → „Konserwatorzy” (dawniej „Opiekunowie”).
- [ ] Pilotaż klubu (jeśli widoczny) → status „Czas na decyzję” (dawniej „Decyzja”).
- [ ] Statusy → „Zaimportowany”, „Najemca nie stawił się”, „Rozliczone przez skarbnika”.
- [ ] Okno dodania miejsca zewnętrznego → „Dodaj miejsce” (dawniej „Dodaj obiekt”).

**Co może pójść nie tak**

- Stara nazwa w menu, ale nowa w tytule strony (lub odwrotnie).
- Zamiast tekstu widać klucz tłumaczenia.
- Okruszki (breadcrumb) mają starą nazwę strony.
- Kolumna lub zakładka nie mieści się w tabeli po wydłużeniu tekstu.

### P1 — Powłoka i GitHub

#### S40 · P1 — Zapieczętowany Vault na stagingu: alert hosta i raport wdrożenia

**Obszar:** Operacje, CI i zależności · **Rola:** Właściciel (operator) z dostępem do powłoki hosta stagingowego przez tailnet · **Urządzenie:** powłoka na hoście stagingowym (nie produkcyjnym) · **Dlaczego P1:** Etykiety: priority-medium, risk-low. Zapieczętowany Vault po restarcie hosta oznacza, że aplikacja nie odczyta kluczy po wygaśnięciu 15-minutowego cache; alert musi zadziałać, a nie milczeć.
**PR:** [#1107](https://github.com/wladku/Vereino/pull/1107), [#1096](https://github.com/wladku/Vereino/pull/1096) · **Zgłoszenia:** [#1089](https://github.com/wladku/Vereino/issues/1089), [#1063](https://github.com/wladku/Vereino/issues/1063)
**Trasa:** `vereino-deploy host-check`, `vereino-deploy status`, `docs/ops/key-store.md` — „Unseal after a start”
**Zanim zaczniesz:** Host stagingowy z już zainicjowanym Vaultem i ustawionym `VEREINO_OPS_HOST_HEARTBEAT_URL`. Nie wykonuj kroków na produkcji. Nie wypisuj udziałów odpieczętowania (shares) do terminala ani do logów.

**Kroki**

1. Na hoście stagingowym uruchom `vereino-deploy host-check` przy odpieczętowanym Vaulcie i odczytaj wynik.
2. Zrestartuj kontener Vault (`docker restart` usługi `vault`), tak aby wstał zapieczętowany, i poczekaj na kolejne uruchomienie `vereino-host-check.timer` albo uruchom `host-check` ręcznie.
3. Sprawdź log hosta pod kątem zdarzenia `vereino.ops.host.vault.sealed` oraz to, czy heartbeat dostał sygnał `/fail`.
4. Odpieczętuj Vault dwoma udziałami według `docs/ops/key-store.md` (udziały wpisuj z bezpiecznego miejsca, nie kopiuj ich do historii powłoki).
5. Uruchom `host-check` ponownie i sprawdź, że alert ustał.
6. Wykonaj zwykłe wdrożenie lub `rollback` na stagingu i przeczytaj jedną linię JSON na końcu.

**Co sprawdzić**

- [ ] Odpieczętowany Vault → `host-check` kończy się bez alertu o Vaulcie.
- [ ] Zapieczętowany, ale zainicjowany Vault → w logu jest `vereino.ops.host.vault.sealed` i heartbeat dostaje `/fail`.
- [ ] Po odpieczętowaniu → kolejny `host-check` nie zgłasza już zapieczętowania.
- [ ] W logu startowym Vaulta jest komunikat `no unseal shares set: Vault stays sealed until it is unsealed by hand`.
- [ ] Linia JSON z `deploy` lub `rollback` zawiera klucz `vault` o wartości `unsealed` albo `sealed`.

**Co może pójść nie tak**

- Vault stoi zapieczętowany po restarcie, a nie ma żadnego alertu ani `/fail`.
- Alert zgłasza się także dla niezainicjowanego Vaulta na świeżym hoście.
- Linia JSON z wdrożenia nie ma klucza `vault` albo wdrożenie kończy się błędem z powodu stanu Vaulta.
- W logach lub w wyniku pojawiają się wartości udziałów odpieczętowania.

#### S41 · P1 — Wdrożenie stagingu: przypięta atestacja z `main` i budowa bez montowania sekretu

**Obszar:** Operacje, CI i zależności · **Rola:** Właściciel (operator) z dostępem do GitHub Actions oraz do hosta stagingowego · **Urządzenie:** GitHub Actions i powłoka na stagingu (Railway lub VPS), nie produkcja · **Dlaczego P1:** Etykiety: #1072 risk-high i security, #1120 priority-high, #1086 security. Błąd w budowie lub w weryfikacji atestacji zatrzymuje każde wdrożenie stagingu, a zbyt luźna atestacja przepuściłaby obraz zbudowany z innej gałęzi.
**PR:** [#1086](https://github.com/wladku/Vereino/pull/1086), [#1072](https://github.com/wladku/Vereino/pull/1072), [#1120](https://github.com/wladku/Vereino/pull/1120) · **Zgłoszenia:** [#1058](https://github.com/wladku/Vereino/issues/1058), [#1056](https://github.com/wladku/Vereino/issues/1056)
**Trasa:** GitHub Actions — workflow `deploy.yml` (zadania `image`, `deploy-staging`), `vereino-deploy deploy <digest>` na stagingu
**Zanim zaczniesz:** Dostęp do repozytorium i do środowiska `staging`. Sekret tokena nakładki enterprise ustawiony w środowisku builda. Nie uruchamiaj `deploy-production`. Nie wypisuj tokenów ani zawartości sekretów.

**Kroki**

1. Wywołaj `deploy.yml` na `main` (lub poczekaj na zwykłe uruchomienie po scaleniu) i obserwuj zadanie `image`.
2. Sprawdź, że budowa obrazu przechodzi także na Railway dla stagingu i że kroki Dockerfile nie wypisują tokena.
3. Po zadaniu `deploy-staging` otwórz na stagingu stronę logowania i wykonaj `scripts/smoke.mjs <adres stagingu>`.
4. Na hoście stagingowym uruchom `vereino-deploy status` i porównaj digest z wdrożonym.
5. Opcjonalnie uruchom `vereino-deploy deploy` dla digestu zbudowanego z innej gałęzi niż `main` i sprawdź, że jest odrzucony.

**Co sprawdzić**

- [ ] Zadanie `image` kończy się sukcesem, a budowa na Railway dla stagingu też.
- [ ] Logi builda nie zawierają wartości tokena enterprise.
- [ ] Wdrożenie stagingu kończy się linią JSON ze `"status":"deployed"`.
- [ ] `scripts/smoke.mjs` kończy się kodem 0.
- [ ] Digest spoza `main` → `{"status":"failed","step":"verify"}` z powodem o braku ważnej atestacji.

**Co może pójść nie tak**

- Budowa na Railway pada na kroku z montowaniem sekretu.
- Token enterprise widać w logu builda lub w warstwach obrazu.
- Atestacja z gałęzi innej niż `main` zostaje przyjęta.
- Wdrożenie stagingu kończy się `failed` na kroku `verify` mimo obrazu z `main`.

### P2 — Telefon

#### S42 · P2 — Wybór wyglądu aplikacji (systemowy, jasny, ciemny) w profilu

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Rodzic lub trener pilotażowego klubu · **Urządzenie:** telefon 375 px · **Dlaczego P2:** Etykiety: feature, needs-qa, priority-low, risk-low. Zmiana wyłącznie wizualna, zapisana w przeglądarce.
**PR:** [#1154](https://github.com/wladku/Vereino/pull/1154) · **Zgłoszenia:** [#1153](https://github.com/wladku/Vereino/issues/1153)
**Trasa:** `/club/profile` — „Profil i podopieczni”, sekcja „Wygląd”
**Zanim zaczniesz:** Zmień na telefonie tryb jasny/ciemny w ustawieniach systemu, aby sprawdzić wybór „Systemowy”. Wybór zapisuje się w przeglądarce (nie na koncie), więc na drugim urządzeniu trzeba go ustawić osobno.

**Kroki**

1. Otwórz „Profil i podopieczni” i przewiń do sekcji „Wygląd”.
2. Wybierz „Ciemny”, potem „Jasny”, każdy raz dotykając opcji.
3. Odśwież stronę i wejdź na „Dziś”.
4. Wybierz „Systemowy” i zmień tryb w ustawieniach telefonu.
5. Spróbuj wybrać opcję samą klawiaturą (strzałki i spacja), jeśli telefon ma klawiaturę.
6. Zaloguj się do panelu na komputerze (administrator) i zobacz przełącznik wyglądu w menu.

**Co sprawdzić**

- [ ] „Ciemny” i „Jasny” zmieniają wygląd od razu, bez przeładowania, i zostają po odświeżeniu.
- [ ] „Systemowy” podąża za trybem telefonu, także po jego zmianie.
- [ ] Opis „Działa od razu na tym urządzeniu. „Systemowy” przyjmuje tryb jasny lub ciemny ustawiony w telefonie.” jest widoczny.
- [ ] Pola wyboru mają wygodne cele dotykowe, a strona nie przewija się w bok w żadnym trybie.
- [ ] Przełącznik wyglądu w panelu na tym samym urządzeniu pokazuje ten sam wybór.

**Co może pójść nie tak**

- Wybór wraca do poprzedniego po odświeżeniu.
- „Systemowy” zostaje na jednym trybie mimo zmiany w telefonie.
- Tekst jest nieczytelny (zbyt niski kontrast) w ciemnym lub jasnym trybie.
- Opcje są za małe, by trafić palcem, albo strona przewija się w bok.

### P2 — Komputer

#### S43 · P2 — Panel administratora: tabela zgłoszeń na wydarzenia

**Obszar:** Turnieje i obozy otwarte (zapisy zewnętrzne) · **Rola:** Administrator klubu · **Urządzenie:** komputer · **Dlaczego P2:** PR 1121 (risk-high, ale widok administracyjny tylko do odczytu zgłoszeń): filtry i szczegóły pokazują dane osobowe, więc trzeba sprawdzić dostęp.
**PR:** [#1121](https://github.com/wladku/Vereino/pull/1121) · **Zgłoszenia:** [#1112](https://github.com/wladku/Vereino/issues/1112)
**Trasa:** `/backend/open_events/entries` — „Zgłoszenia na wydarzenia”; szczegóły `/backend/open_events/entries/<id>`
**Zanim zaczniesz:** Kilka zgłoszeń o różnych stanach i stawkach wpisowego (po wcześniejszych kartach).

**Kroki**

1. Zaloguj się jako administrator klubu i otwórz „Zgłoszenia na wydarzenia”.
2. Użyj filtrów „Wydarzenie”, „Kategoria”, „Stan” i „Stawka wpisowego”.
3. Otwórz szczegóły zgłoszenia i porównaj z widokiem trenera.
4. Zaloguj się trenerem bez uprawnienia administracyjnego i spróbuj tego samego adresu.

**Co sprawdzić**

- [ ] Tabela ma kolumny „Zgłoszenie”, „Wydarzenie”, „Kategoria”, „Stawka”, „Stan”, „Potwierdzone”.
- [ ] Filtry zawężają listę; brak wyników pokazuje stan pusty „Nie ma jeszcze zgłoszeń.”
- [ ] Szczegóły zgadzają się ze skrzynką trenera.
- [ ] Konto bez uprawnienia nie widzi tej strony.

**Co może pójść nie tak**

- Tabela pokazuje zgłoszenia innego klubu.
- Filtr nie zmienia wyników lub liczba w stopce się nie zgadza.
- Trener bez uprawnień otwiera panel.

#### S44 · P2 — Klawisz Tab na ekranie logowania: e-mail, hasło, a dopiero potem Google

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Dowolna osoba, komputer z klawiaturą · **Urządzenie:** komputer · **Dlaczego P2:** PR #1150: priority-medium, risk-medium. Kolejność fokusu (WCAG 2.4.3) różniła się od wyglądu strony.
**PR:** [#1150](https://github.com/wladku/Vereino/pull/1150)
**Trasa:** `/login` — „Logowanie”
**Zanim zaczniesz:** Wyloguj się. Na stagingu muszą być włączone przyciski „Zaloguj przez Google”, inaczej sprawdzasz tylko kolejność pól.

**Kroki**

1. Otwórz `/login` i poczekaj, aż formularz się załaduje.
2. Kliknij pole e-mail i naciskaj Tab, zapisując kolejność.
3. Naciskaj Tab dalej do końca formularza.
4. Powtórz z Shift+Tab od przycisku Google.
5. Zmniejsz okno do ok. 375 px i sprawdź wygląd.

**Co sprawdzić**

- [ ] Tab z pola e-mail → pole hasła.
- [ ] Dalej: „Zapamiętaj mnie”, „Zaloguj”, „Nie pamiętasz hasła?”.
- [ ] Dopiero potem przyciski „Zaloguj przez Google” (i Facebook, jeśli są).
- [ ] Przyciski dostawców nadal są pod formularzem, strona wygląda jak wcześniej.

**Co może pójść nie tak**

- Tab z e-maila trafia na przycisk Google.
- Przyciski dostawców zniknęły albo są nad formularzem.
- Logowanie hasłem przestało działać.

#### S45 · P2 — Typ i podtyp SZSP w formularzu nowej aktywności (cykl)

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Administrator klubu lub planista cyklu; konto „Orły Testowo” · **Urządzenie:** komputer, potem telefon 375 px · **Dlaczego P2:** #1109: priority-low, risk-low, qa-self-verified; uzupełnienie #1029 o formularz tworzenia cyklu.
**PR:** [#1109](https://github.com/wladku/Vereino/pull/1109) · **Zgłoszenia:** [#1108](https://github.com/wladku/Vereino/issues/1108)
**Trasa:** `/backend/activities/activities/create` — „Nowa aktywność”
**Zanim zaczniesz:** Staging. Klub z poziomem certyfikacji; grupa „Żaki” lub „Orliki” jako drużyna szkółki certyfikowanej oraz druga grupa niebędąca drużyną szkółki (jeśli jest).

**Kroki**

1. Otwórz „Nowa aktywność”; przed wyborem grupy poszukaj karty „PZPN (SZSP)”.
2. Wybierz „Grupa” z drużyną szkółki; pojawia się karta z „Typ wydarzenia w SZSP” i „Podtyp wydarzenia w SZSP”.
3. Wybierz typ i podtyp, ustaw czas dłuższy niż 2 godziny i obejrzyj ostrzeżenie.
4. Zmień grupę na inną: karta znika, wybór czyszczony.
5. Wróć do drużyny szkółki, wybierz typ, zapisz cykl i otwórz jeden z jego terminów.
6. Powtórz formularz w szerokości 375 px.

**Co sprawdzić**

- [ ] Karta „PZPN (SZSP)” widoczna tylko dla drużyny szkółki certyfikowanej.
- [ ] Ostrzeżenie „SZSP odrzuca terminy dłuższe niż 2 godziny.” pojawia się od razu, jeszcze przed zapisem.
- [ ] Po zmianie grupy poprzedni wybór typu jest wyczyszczony.
- [ ] Zapisany cykl i jego terminy pokazują wybrany typ („W SZSP: …” lub „Jak w cyklu: …”).
- [ ] Bez wybranego typu obowiązuje typ domyślny dla rodzaju, jak dotąd.

**Co może pójść nie tak**

- Karta widoczna dla grupy spoza szkółki certyfikowanej.
- Typ wybrany dla jednej grupy zostaje wysłany dla innej.
- Formularz poziomo przewija się na 375 px.

### P2 — Powłoka i GitHub

#### S46 · P2 — Przypomnienia o dyżurach i wygasanie przypisań (polecenie `duties tick`)

**Obszar:** Dyżury wolontariuszy · **Rola:** Właściciel (powłoka na stagingu) · **Urządzenie:** powłoka na stagingu · **Dlaczego P2:** PR 1165 i 1179: narzędzie operatora; PR 1165 priority-medium. Uruchamia przypomnienia i zwalnianie niepotwierdzonych przypisań.
**PR:** [#1165](https://github.com/wladku/Vereino/pull/1165), [#1179](https://github.com/wladku/Vereino/pull/1179) · **Zgłoszenia:** [#1128](https://github.com/wladku/Vereino/issues/1128), [#1129](https://github.com/wladku/Vereino/issues/1129)
**Trasa:** `yarn mercato duties tick --tenant <id> --org <id> [--now <ISO>]`
**Zanim zaczniesz:** Staging z dyżurami włączonymi, dyżur z zapisanym wolontariuszem startującym wkrótce i przypisanie bez odpowiedzi. Id najemcy i organizacji z konfiguracji stagingu.

**Kroki**

1. Uruchom `duties tick` bez opcji, ze złym `--tenant`, i sprawdź komunikat użycia.
2. Uruchom z poprawnym `--tenant` i `--org`.
3. Powtórz z `--now` ustawionym na czas po terminie odpowiedzi przypisania.
4. Powtórz z `--now` na chwilę przed dyżurem (przypomnienie).
5. Uruchom to samo polecenie drugi raz.
6. Sprawdź powiadomienia rodzica i trenera.

**Co sprawdzić**

- [ ] Brak opcji → komunikat „Usage: mercato duties tick --tenant … --org …” i kod wyjścia ≠ 0.
- [ ] Przypisanie bez odpowiedzi po terminie traci miejsce.
- [ ] Wolontariusz dostaje przypomnienie o dyżurze.
- [ ] Drugie uruchomienie nie wysyła tego samego przypomnienia ponownie.

**Co może pójść nie tak**

- Przypomnienie wysłane dwa razy.
- Niepotwierdzone przypisanie nadal zajmuje miejsce.
- Polecenie obejmuje dyżury innego klubu.

#### S47 · P2 — Pakiet Androida dla Google Play: kontrola list adresów i budowa paczki

**Obszar:** Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka · **Rola:** Właściciel (operator): komputer i powłoka w repozytorium; konsola Google Play poza testem · **Urządzenie:** komputer, powłoka i GitHub Actions · **Dlaczego P2:** Etykiety: feature, risk-medium, skip-qa, priority-medium. Narzędzie operatora: żadna ścieżka członka; ryzyko dotyczy podpisywania paczki i listy zaufanych adresów (nie wolno ujawnić kluczy, a lista nie może zawierać obcych adresów).
**PR:** [#1206](https://github.com/wladku/Vereino/pull/1206) · **Zgłoszenia:** [#1193](https://github.com/wladku/Vereino/issues/1193)
**Trasa:** brak strony; `yarn android:check`, `yarn mercato club_core list-origins`, workflow „Android” w GitHub Actions, `docs/ops/android-release.md`
**Zanim zaczniesz:** Wymagane: klucz wysyłkowy i środowiska `google-play` oraz `google-play-staging` w GitHub, konto wydawcy i aplikacja `org.vereino.app` w Play Console, zmienne `VEREINO_ANDROID_PACKAGE` i `VEREINO_ANDROID_CERT_SHA256` na stagingu. Bez nich sprawdź tylko pierwsze trzy kroki. Test na urządzeniu (otwarcie aplikacji w trybie TWA, brak paska adresu) jest poza zakresem tej karty.

**Kroki**

1. W repozytorium uruchom `yarn android:check` i zapisz wynik.
2. Na stagingu uruchom `yarn mercato club_core list-origins` i porównaj wynik z plikiem `android/trusted-origins.staging.json`.
3. Otwórz PR zmieniający wejścia Androida (np. dopisek w `android/trusted-origins.staging.json` zepsuty celowo) i sprawdź, że kontrola się nie powiedzie.
4. Uruchom workflow „Android” ręcznie z `main` dla wariantu staging i zatwierdź środowisko jako właściciel.
5. Pobierz wynikowy pakiet i sprawdź nazwę pakietu oraz podpis.
6. Sprawdź, że w logu workflow nie ma haseł ani klucza.

**Co sprawdzić**

- [ ] `yarn android:check` kończy się powodzeniem dla poprawnych list, a zepsuty adres (ścieżka, port, brak https, duplikat) jest odrzucany.
- [ ] `list-origins` wypisuje tylko adresy działających klubów, bez identyfikatorów dzierżaw.
- [ ] Dla PR z samą zmianą wejść workflow buduje nieprzypisane paczki produkcyjną i stagingową.
- [ ] Uruchomienie ręczne bez zatwierdzenia przez właściciela nie startuje.
- [ ] Pakiet ma identyfikator `org.vereino.app`, a kod wersji jest większy niż w `android/released-versions.json`.

**Co może pójść nie tak**

- `android:check` przepuszcza adres ze ścieżką, portem lub bez https.
- Workflow ręczny uruchamia się z gałęzi innej niż `main` albo bez zatwierdzenia właściciela.
- W logu workflow widać hasło lub zdekodowany plik klucza.
- Kod wersji nie rośnie względem ostatniego wydanego.

#### S48 · P2 — Strona linku zaproszenia nie wycieka tokenu: nagłówki no-referrer i no-store

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Właściciel (powłoka lub narzędzia deweloperskie przeglądarki) · **Urządzenie:** komputer, zakładka Sieć w przeglądarce albo `curl -I` · **Dlaczego P2:** PR #1094: security, risk-low, skip-qa. Zmiana niewidoczna dla użytkownika; sprawdzamy tylko nagłówki.
**PR:** [#1094](https://github.com/wladku/Vereino/pull/1094) · **Zgłoszenia:** [#1064](https://github.com/wladku/Vereino/issues/1064)
**Trasa:** `/club/i/<token>` — „Zaproszenie”
**Zanim zaczniesz:** Potrzebny świeży link z zaproszenia (administrator: osoba → „Konto” → „Link z zaproszeniem”).

**Kroki**

1. Weź link zaproszenia dla konta z kontem jeszcze nieaktywnym.
2. Otwórz go w przeglądarce z włączoną zakładką Sieć albo wykonaj `curl -sI <link>`.
3. Zapisz nagłówki odpowiedzi dokumentu.
4. Powtórz dla nieznanego tokenu (zmień kilka znaków).

**Co sprawdzić**

- [ ] Nagłówek `Referrer-Policy: no-referrer` jest obecny.
- [ ] Nagłówek `Cache-Control` zawiera `no-store`.
- [ ] Nieznany token → strona „To zaproszenie jest już nieważne” z tymi samymi nagłówkami.

**Co może pójść nie tak**

- Brak `Referrer-Policy` na stronie linku.
- `Cache-Control` bez `no-store` (strona może wylądować w pamięci podręcznej).
- Nagłówki są tylko dla poprawnego tokenu.

#### S49 · P2 — `club_core seed-pilot` odmawia w powłoce bez znacznika środowiska

**Obszar:** Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu · **Rola:** Właściciel (powłoka) · **Urządzenie:** powłoka na stagingu · **Dlaczego P2:** PR #1070: security, risk-low, skip-qa. Zapobiega zasianiu danych pilotażowych w bazie produkcyjnej z powłoki bez zmiennych środowiska.
**PR:** [#1070](https://github.com/wladku/Vereino/pull/1070) · **Zgłoszenia:** [#1050](https://github.com/wladku/Vereino/issues/1050)
**Trasa:** polecenie `yarn mercato club_core seed-pilot` (bez strony)
**Zanim zaczniesz:** Nie uruchamiaj na produkcji. Użyj kopii lub pustego środowiska stagingu; nie podawaj prawdziwych danych. Polecenia podawaj zgodnie z `docs/ops/clubs.md`.

**Kroki**

1. W powłoce bez `VEREINO_ENVIRONMENT`, `RAILWAY_ENVIRONMENT_NAME` i `OM_INTEGRATION_TEST` uruchom `club_core seed-pilot` w trybie podglądu.
2. Ustaw `VEREINO_ENVIRONMENT=production` i powtórz.
3. Ustaw `VEREINO_ENVIRONMENT=staging` i powtórz.

**Co sprawdzić**

- [ ] Bez żadnego znacznika → odmowa z nazwą zmiennej i widzianą wartością, nic nie zapisane.
- [ ] Z `production` → odmowa.
- [ ] Ze `staging` → polecenie rusza (w trybie podglądu bez zapisu).
- [ ] Nie ma flagi, która omija odmowę.

**Co może pójść nie tak**

- Polecenie rusza w powłoce bez znacznika środowiska.
- Odmowa bez wskazania zmiennej.
- Odmowa również na stagingu.

#### S50 · P2 — Przypomnienia SZSP o blokadzie i o konspekcie (po scaleniu)

**Obszar:** Finanse klubu, polskie nazewnictwo i SZSP · **Rola:** Operator (powłoka na stagingu); trener i koordynator odbierają powiadomienia · **Urządzenie:** powłoka na stagingu, potem telefon 375 px · **Dlaczego P2:** #1025 i #1026: priority-medium, risk-medium, zadania w tle (przypomnienia); PR scalone (wcześniej karta Q3). #1026 miał skip-qa.
**PR:** [#1026](https://github.com/wladku/Vereino/pull/1026) · **Zgłoszenia:** [#1023](https://github.com/wladku/Vereino/issues/1023)
**Trasa:** powłoka `yarn mercato activities szsp-deadline-reminders --tenant <id> --org <id> [--dry-run] [--now <ISO>]`; dzwonek i e-mail; `/club/reports/pzpn` — „Eksport do PZPN”
**Zanim zaczniesz:** Staging lub jednorazowa baza. Klub na poziomie srebrnym (konspekt dotyczy poziomu brązowego i wyżej); termin zaczynający się za ok. 24 godziny bez znacznika przepisania oraz termin za 3–27 godzin bez konspektu. Skrzynki pilotażowe `*.example` nie odbierają poczty, więc e-mail sprawdź w podglądzie wysyłki.

**Kroki**

1. Uruchom polecenie z `--dry-run`, potem bez niego; `--now` odtwarza wskazaną chwilę.
2. Obejrzyj e-mail i dzwonek trenera.
3. Uruchom polecenie drugi raz.
4. Zaznacz obecność jako przepisaną (karta Q2 wyżej), dopisz konspekt do drugiego terminu i uruchom ponownie.
5. Zmień poziom klubu na zielony i uruchom ponownie.

**Co sprawdzić**

- [ ] E-mail blokady → temat „Obecność z terminów do SZSP: … — blokada w ciągu 24 h”, dzwonek „Obecność do przepisania do SZSP”.
- [ ] E-mail konspektu → „Terminy bez konspektu do SZSP: …”, wiersz na termin i przycisk „Otwórz termin”; dzwonek „Konspekt potrzebny do SZSP”.
- [ ] Powtórne uruchomienie nic nie wysyła (jedno przypomnienie na termin).
- [ ] Po przepisaniu obecności lub dopisaniu konspektu termin znika z przypomnienia.
- [ ] Poziom zielony → brak przypomnienia o konspekcie.
- [ ] Treść mówi, że Vereino niczego nie wypełnia w SZSP.

**Co może pójść nie tak**

- Ten sam termin przypominany wielokrotnie.
- Termin z konspektem dostaje przypomnienie o konspekcie.
- Przypomnienie dla terminu, który został już przepisany.
- Przypomnienie trafia do klubu innego niż wskazany parametrami.

#### S51 · P2 — Zatrzymanie platformy kończy skrypt startowy kodem 0

**Obszar:** Operacje, CI i zależności · **Rola:** Właściciel (operator) z dostępem do stagingu · **Urządzenie:** powłoka na stagingu (VPS) lub panel Railway dla stagingu · **Dlaczego P2:** Etykiety: priority-high, risk-low. Każde zastąpienie wydania było raportowane jako awaria; przy tym samym kodzie prawdziwy błąd nadal ma kończyć się niezerowo i restartować.
**PR:** [#1204](https://github.com/wladku/Vereino/pull/1204)
**Trasa:** `scripts/vereino-start.sh` (usługa aplikacji na stagingu)
**Zanim zaczniesz:** Staging, na którym działa slot aplikacji. Nie rób tego na produkcji.

**Kroki**

1. Na hoście stagingowym zatrzymaj nieaktywny lub testowy slot aplikacji poleceniem `docker compose stop` dla tej usługi (albo zastąp wydanie na Railway).
2. Odczytaj ostatnie linie logu zatrzymywanego kontenera.
3. Sprawdź kod wyjścia kontenera (`docker inspect`, pole `ExitCode`).
4. Uruchom aplikację ponownie i sprawdź stan zdrowia oraz stronę logowania.

**Co sprawdzić**

- [ ] W logu jest linia `[vereino] Stopped on request (SIGTERM); exiting with 0.`
- [ ] Kod wyjścia zatrzymanego kontenera to 0.
- [ ] Na Railway zastąpione wdrożenie nie jest oznaczone jako awaria.
- [ ] Po ponownym starcie aplikacja odpowiada i strona logowania się ładuje.

**Co może pójść nie tak**

- Kontener kończy się kodem 143 albo w logu jest „exited unexpectedly”.
- Zatrzymanie trwa dużo dłużej niż zwykle albo serwer jest ubijany bez zamknięcia.
- Po ponownym starcie aplikacja się nie podnosi.

## Bez ręcznego sprawdzenia

Dokumentacja, specyfikacje, decyzje, dzienniki uruchomień, testy, CI, narzędzia budowania i aktualizacje zależności. Po najbliższym wdrożeniu stagingu wystarczy szybki przegląd (logowanie, „Dziś”, jeden zapis).

- [#1205](https://github.com/wladku/Vereino/pull/1205) docs(specs): record owner decisions Q-GP06, Q-GP07, Q-GP09 (#1193) — tylko dokumentacja: decyzje właściciela Q-GP06, Q-GP07, Q-GP09 w specyfikacji
- [#1202](https://github.com/wladku/Vereino/pull/1202) docs(runs): close out the Google Play spec story (#1119) — tylko dokumentacja: dziennik zamknięcia historii specyfikacji Google Play
- [#1201](https://github.com/wladku/Vereino/pull/1201) docs(ops): phase E4 exit gate on staging and first restore drill (#855) — tylko dokumentacja (bramka wyjścia fazy E4)
- [#1197](https://github.com/wladku/Vereino/pull/1197) docs(compliance): record the staging default account check for V6.3.2 (#747) — tylko dokumentacja zgodności
- [#1189](https://github.com/wladku/Vereino/pull/1189) docs(i18n): Polish wording review sheet for the owner (#603) — tylko dokumentacja: arkusz przeglądu polskiego nazewnictwa dla właściciela
- [#1188](https://github.com/wladku/Vereino/pull/1188) fix(ci): runner-side job guard and a fresh slot for every self-hosted job — zabezpieczenia runnerów CI, bez widocznego zachowania aplikacji
- [#1186](https://github.com/wladku/Vereino/pull/1186) feat(ops): dockerfiles:check flags a COPY without a mode into a non-root stage (#1184) — tylko kontrola `dockerfiles:check` w CI
- [#1178](https://github.com/wladku/Vereino/pull/1178) fix(foundation): narrow the second-factor session inside the verify transaction (#1177) — Węższa sesja drugiego składnika wewnątrz transakcji; zmiana wewnętrzna bez widocznego efektu, pokryta testem integracyjnym (skip-qa).
- [#1162](https://github.com/wladku/Vereino/pull/1162) docs(runs): re-check #1040 — cross-spawn 7.1.0 already merged (#1145) — tylko zapis w dzienniku uruchomień
- [#1158](https://github.com/wladku/Vereino/pull/1158) fix(ops): give the Vault image's copied files an explicit mode (#1110) — tylko tryb plików w obrazie Vault, pokryte testem budowy w CI
- [#1157](https://github.com/wladku/Vereino/pull/1157) fix(ci): refresh the integration shard duration plan (#1156) — plan czasów shardów w CI
- [#1155](https://github.com/wladku/Vereino/pull/1155) fix(ci): integration shard timeout 90 minutes — limit czasu shardów w CI
- [#1145](https://github.com/wladku/Vereino/pull/1145) chore(deps): update dependency cross-spawn to v7.1.0 [security] — aktualizacja zależności cross-spawn, pokryta CI
- [#1144](https://github.com/wladku/Vereino/pull/1144) docs(backlog): file the guardian account phase stories E39-S02…S06 (#1082) — tylko dokumentacja (backlog historyjek fazowych)
- [#1132](https://github.com/wladku/Vereino/pull/1132) docs(backlog): file the web push phase stories E38-S02…S04 (#1081) — tylko dokumentacja: backlog historyjek push w specyfikacji
- [#1131](https://github.com/wladku/Vereino/pull/1131) docs(backlog): file the volunteer duty phase stories E36-S02…S06 (#1079) — tylko dokumentacja (historyjki backlogu E36-S02…S06)
- [#1122](https://github.com/wladku/Vereino/pull/1122) docs(specs): Vereino on Google Play as a packaged Android app (D-055, #1119) — tylko dokumentacja: specyfikacja aplikacji Android w Google Play
- [#1117](https://github.com/wladku/Vereino/pull/1117) docs(decisions): D-055 Vereino on Google Play as a packaged Android app, no App Store (confirmed) — tylko dokumentacja: decyzja D-055 o aplikacji w Google Play
- [#1115](https://github.com/wladku/Vereino/pull/1115) docs(backlog): file the open tournaments phase stories E37-S02…S05 (#1080) — tylko dokumentacja: historyjki backlogu wydarzeń otwartych
- [#1106](https://github.com/wladku/Vereino/pull/1106) fix(ci): batch max age from MERGE_TRAIN_BATCH_MAX_AGE_MINUTES — konfiguracja CI pociągu scalania, brak interfejsu
- [#1105](https://github.com/wladku/Vereino/pull/1105) docs(ci): size cezar-ws runners at 12 slots from the queue measurement (#1039) — tylko dokumentacja wielkości runnerów
- [#1103](https://github.com/wladku/Vereino/pull/1103) docs(specs): one guardian account across several clubs (D-054, #1082) — tylko dokumentacja (specyfikacja jednego konta opiekuna w kilku klubach)
- [#1102](https://github.com/wladku/Vereino/pull/1102) docs(specs): push notifications in the installed web app (E38-S01, D-053) — tylko dokumentacja: specyfikacja powiadomień push i decyzja D-053
- [#1101](https://github.com/wladku/Vereino/pull/1101) fix(ci): only the owner creates v* release tags; release-please stops tagging (#1057) — proces tagowania wydań w CI
- [#1100](https://github.com/wladku/Vereino/pull/1100) docs(specs): volunteer duty sign-up spec and D-051 (#1079) — tylko dokumentacja (specyfikacja dyżurów i decyzja D-051)
- [#1099](https://github.com/wladku/Vereino/pull/1099) docs(specs): open tournaments and camps with external sign-up (D-052, #1080) — tylko dokumentacja: specyfikacja wydarzeń otwartych i decyzje właściciela
- [#1098](https://github.com/wladku/Vereino/pull/1098) test(foundation): cross-club probes for the platform translations routes (#1061) — Tylko testy izolacji tras tłumaczeń między klubami; brak zmiany zachowania (skip-qa).
- [#1095](https://github.com/wladku/Vereino/pull/1095) fix(deps): triage yarn npm audit advisories (#1062) — triage zależności, pokryte testami CI
- [#1093](https://github.com/wladku/Vereino/pull/1093) docs(runs): dismiss tar 7.x advisories only tar 8 fixes (#1041) — tylko zapis w dzienniku uruchomień
- [#1092](https://github.com/wladku/Vereino/pull/1092) docs(runs): record the minimatch advisory triage, alert #93 dismissed (#1042) — tylko zapis w dzienniku uruchomień
- [#1091](https://github.com/wladku/Vereino/pull/1091) docs(runs): draft upstream report for firebase-admin 14 in channel-fcm (#1044) — tylko zapis w dzienniku uruchomień
- [#1090](https://github.com/wladku/Vereino/pull/1090) docs(specs): drop Google activation from the invitation link, spec implemented (#1036) — tylko dokumentacja specyfikacji
- [#1088](https://github.com/wladku/Vereino/pull/1088) docs(runs): record glob advisory dismissal (#1043) — tylko zapis w dzienniku uruchomień
- [#1087](https://github.com/wladku/Vereino/pull/1087) fix(club_core): cache the public slug lookup of the web app routes (#1060) — Pamięć podręczna wyszukiwania publicznego slugu; zmiana wydajnościowa bez widocznego efektu (skip-qa).
- [#1085](https://github.com/wladku/Vereino/pull/1085) fix(setup): keep OM_TEST_MODE off in .env.example (#1059) — Tylko `.env.example` i skrypt setup (OM_TEST_MODE wyłączony); nie dotyczy stagingu (skip-qa).
- [#1083](https://github.com/wladku/Vereino/pull/1083) docs(club_core): privacy notice states the medical certificate validity date (#1069) — zmiana tylko w tekście informacji o prywatności (data ważności zaświadczenia lekarskiego); oznaczony skip-qa, dokumentacja
- [#1078](https://github.com/wladku/Vereino/pull/1078) fix(activities): retry releasing event picture files after a failed release (#1052) — naprawa zadania w tle (ponowne zwalnianie plików zdjęć po błędzie); brak ekranu, pokryte testem integracyjnym
- [#1071](https://github.com/wladku/Vereino/pull/1071) fix(foundation): audit entry for accounts created without the platform command (#1051) — Wpis audytu dla kont zakładanych bez polecenia platformy; efekt tylko w dzienniku zdarzeń, sprawdza go test (skip-qa).
- [#1067](https://github.com/wladku/Vereino/pull/1067) test(lifts): light/dark axe scans for the Today tile, consent switch and club switch (#1035) — tylko testy axe (jasny i ciemny motyw), bez zmiany zachowania; skip-qa
- [#1066](https://github.com/wladku/Vereino/pull/1066) test(enrolment): browser coverage of the confirmation, status and back-office application pages (#1034) — tylko testy przeglądarkowe (strony zgłoszeń); zmiana kodu to link w wierszu tabeli, oznaczony skip-qa
- [#1065](https://github.com/wladku/Vereino/pull/1065) docs(analysis): add security report for merges since 27 November (#1032) — tylko raport dokumentacyjny
- [#1046](https://github.com/wladku/Vereino/pull/1046) fix(deps): clear in-range dependency advisories (December audit) — aktualizacje zależności w zakresie, pokryte testami CI
- [#1045](https://github.com/wladku/Vereino/pull/1045) docs(specs): spec close-out VI — tick built criteria since 27 November, link every gap (#1030) — tylko dokumentacja specyfikacji

## Nierozstrzygnięte

Tego nie dało się ustalić z kodu; uzupełnij przed sesją albo w jej trakcie.

- **Dyżury wolontariuszy:** Z kodu nie wynika, w którym miejscu interfejsu trener ustawia „Całe wydarzenie (wszystkie części)”: pole „Kto może się zapisać” jest w formularzu dyżuru (widget `session-duties-staff`), ale warunek jego pojawienia się na części wydarzenia trzeba sprawdzić na stagingu.
- **Dyżury wolontariuszy:** Konta pilotażowe to tylko trener@pilot.example i rodzic@pilot.example; nie wiadomo, czy trener ma rolę koordynatora sekcji ani czy jest drugi dorosły z grupy do testu „Zastąpię” i przypisań. Sprawdź `docs/ops/pilot-club.example.json` i role w panelu.
- **Dyżury wolontariuszy:** Dokładna ścieżka listy terminów dla plakietki „Dyżury: … wolnych miejsc” (`vereino:club:sessions:row-badges`) nie została sprawdzona; zweryfikuj trasę na stagingu.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Czy staging ma ustawione `VEREINO_WEB_PUSH=on` i klucze VAPID: sprawdź `yarn mercato web_push vapid status` na stagingu; bez tego karty o push dadzą tylko komunikat „Powiadomienia push nie są jeszcze dostępne”.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Dokładna etykieta przycisku wylogowania w menu panelu pochodzi z platformy (`ui.userMenu.logout` — „Wyloguj”); nie jest to tekst Vereino, więc może się różnić w menu.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Czy pilotażowy klub ma logo lub skrót nazwy: od tego zależy, czy część „nagłówek z nazwą klubu” (#1161) da się zobaczyć na stagingu.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Czy karta „Powiadomienia na tym urządzeniu” na „Dziś” da się wywołać poza zainstalowaną aplikacją: kod ogranicza ją do trybu aplikacji (standalone); sprawdź w `packages/app/src/modules/web_push/lib`.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Skąd bierze się odwołanie lub przeniesienie treningu u trenera (dokładna trasa i etykiety strony zajęć nie wchodzą w zakres tych PR-ów): uzupełnić w karcie z plikami modułu `activities`.
- **Powiadomienia push, wymagania Google Play w aplikacji internetowej, profil i nagłówek członka:** Przypomnienia push (#1166): brak ustalonego, szybkiego sposobu wywołania przypomnienia na stagingu; wymaga dat orzeczeń lub zadania klubowego `web_push:sweep` (co 5 minut).
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** Drugi klub na stagingu: seed pilota (`club_core seed-pilot`, `docs/ops/pilot-club.example.json`) zakłada tylko jeden klub „Orły Testowo”; wszystkie karty tej sekcji wymagają drugiego klubu z kontem tej samej osoby. Trzeba założyć go osobno (sprawdź `packages/app/src/modules/club_core/cli.ts`) albo uruchomić seed drugi raz z innym `--slug`; nie ustalono tego z kodu.
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** Moduł `account_links` jest domyślnie wyłączony (`VEREINO_ACCOUNT_LINKS` i domena klubów, `packages/app/src/modules/account_links/lib/rules.ts`); wg specyfikacji produkcja czeka na Q-GA02. Sprawdź, czy staging ma włączony przełącznik, zanim ktokolwiek zacznie testy.
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** Kody łączenia i e-maile na adresy `*.example` nie dochodzą do żadnej skrzynki; trzeba ustalić, skąd testerzy odczytają kody (skrzynka testowa, dziennik wysyłki stagingu).
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** Logowanie przez Google na stagingu: nie ustalono, czy dostawca jest skonfigurowany (`packages/app/src/modules/foundation`, lekcja D-027).
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** PR 1185 (`skip-qa`): scenariusz sesji zależy od konfiguracji drugiego składnika w klubie z ostrzejszą rolą; nie ustalono z kodu, czy staging ma ją włączoną.
- **Jedno konto opiekuna w kilku klubach („Połączone kluby”):** Dokładne miejsce „Konta w innych klubach” i sekcji łączenia na `/club/profile` oraz kolejność sekcji nie zostały sprawdzone w przeglądarce, tylko w tabeli wstrzykiwań.
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Nie wiadomo, czy staging wysyła prawdziwe e-maile (linki potwierdzające i statusu); sprawdź konfigurację poczty stagingu lub skrzynkę testową przed kartami o zapisie.
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Flaga OPEN_EVENTS_SIGNUP_PRODUCTION: kod `commands/events.ts` blokuje włączenie zapisów na instancji produkcyjnej bez niej; trzeba ustalić, czy staging liczy się jako produkcyjny (wtedy „Zapisy włączone” zwróci „Na tej instancji nie można jeszcze włączyć zapisów.”).
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Dokładny adres publicznej strony imprezy (`/p/<slug-klubu>/events/<slug-imprezy>`) i slug pilota nie wynikają z docs/ops/pilot-club.example.json; weź je z listy imprez klubu.
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Komunikat zapisu klasyfikacji w katalogu brzmi „Zapisano.” (open_events.standings.notice.saved); sprawdź dosłowne brzmienie na ekranie.
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Moduł płatności i widok należności/gotówki u organizatora w panelu administratora nie zostały sprawdzone w tej karcie pod względem dokładnych nazw; zajrzyj do kart modułu płatności.
- **Turnieje i obozy otwarte (zapisy zewnętrzne):** Test zamknięcia zapisów po upływie terminu wymaga imprezy z terminem w najbliższych minutach lub zmiany terminu; nie ustalono, czy ustawienia pozwalają na termin tak bliski.
- **Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu:** Które role mają drugi składnik (kod z e-maila) na stagingu i czy konto pilotażowe trenera go ma — sprawdź ustawienia drugiego składnika w module foundation oraz spec drugiego składnika.
- **Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu:** Jak na stagingu wymusić etapy wygaśnięcia (`VEREINO_PILOT_LAPSE_RULE` działa tylko na produkcji lub z flagą runnera testów); właściciel decyduje, czy test wykona operator na osobnym środowisku.
- **Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu:** Czy na stagingu da się założyć rodziców (b) i (c) z karty o linku zaproszenia (dziecko poza grupą, rola personelu); jeśli nie, karta ogranicza się do rodzica (a).
- **Logowanie, zaproszenia i poprawki bezpieczeństwa, wygaśnięcie po pilotażu:** Dokładna nazwa przycisku „Zaloguj przez Google” i widoczność Facebooka zależą od konfiguracji stagingu.
- **Finanse klubu, polskie nazewnictwo i SZSP:** Nie ustalono, które z przełączników modułów (zamówienia klubowe, obiekty, podwózki) są włączone w klubie pilotażowym; sprawdź w „Ustawienia klubu”.
- **Finanse klubu, polskie nazewnictwo i SZSP:** Nie sprawdzono, czy skrzynki `*.example` pilotażu odbierają e-maile przypomnień SZSP; do ustalenia na stagingu (podgląd wysyłki).
- **Finanse klubu, polskie nazewnictwo i SZSP:** Nie ustalono, czy wymiana kluczy Stripe (#1149) jest odwracalna przez „cofnij” w dzienniku zmian; patrz `.ai/lessons/command-input-with-secrets-is-not-replayable.md`.
- **Operacje, CI i zależności:** Nie sprawdzono, czy staging pilota działa na VPS czy jeszcze na Railway; karta wdrożenia obejmuje oba warianty.

## Dodatek: pełna lista PR

Każdy PR scalony do `main` w oknie (żaden nie trafił do innej gałęzi), od najnowszego. QA pokazuje etykiety QA PR w chwili pisania raportu; tytuły PR są w oryginale (po angielsku).

### 2026-12-06

- [#1206](https://github.com/wladku/Vereino/pull/1206) feat(ops): Android package and release flow for Google Play (#1193) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1193](https://github.com/wladku/Vereino/issues/1193) (zamyka) · Tutaj: S47
- [#1204](https://github.com/wladku/Vereino/pull/1204) fix(ops): a platform stop ends the start script with 0, not a crash — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: S51
- [#1205](https://github.com/wladku/Vereino/pull/1205) docs(specs): record owner decisions Q-GP06, Q-GP07, Q-GP09 (#1193) — gałąź `main` · QA: brak · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1200](https://github.com/wladku/Vereino/pull/1200) feat(open_events): start list, check-in and final standings (#1114) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1114](https://github.com/wladku/Vereino/issues/1114) (zamyka) · Tutaj: S30, S31, S37
- [#1202](https://github.com/wladku/Vereino/pull/1202) docs(runs): close out the Google Play spec story (#1119) — gałąź `main` · QA: brak · Zgłoszenia: [#1119](https://github.com/wladku/Vereino/issues/1119) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1201](https://github.com/wladku/Vereino/pull/1201) docs(ops): phase E4 exit gate on staging and first restore drill (#855) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1199](https://github.com/wladku/Vereino/pull/1199) fix(foundation): the sign-in code e-mail names the club it is for (#1195) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1195](https://github.com/wladku/Vereino/issues/1195) (zamyka) · Tutaj: S15
- [#1198](https://github.com/wladku/Vereino/pull/1198) feat(club_core): store requirements in the web app for Google Play (#1191) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1191](https://github.com/wladku/Vereino/issues/1191) (zamyka) · Tutaj: S26
- [#1196](https://github.com/wladku/Vereino/pull/1196) fix(i18n): apply the owner's Polish wording review (#603) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#603](https://github.com/wladku/Vereino/issues/603) (zamyka) · Tutaj: S33, S39
- [#1189](https://github.com/wladku/Vereino/pull/1189) docs(i18n): Polish wording review sheet for the owner (#603) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1197](https://github.com/wladku/Vereino/pull/1197) docs(compliance): record the staging default account check for V6.3.2 (#747) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1190](https://github.com/wladku/Vereino/pull/1190) fix(people): narrow who may take an invitation link to guardians fully in reach — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1048](https://github.com/wladku/Vereino/issues/1048) (zamyka) · Tutaj: S10
- [#1188](https://github.com/wladku/Vereino/pull/1188) fix(ci): runner-side job guard and a fresh slot for every self-hosted job — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1049](https://github.com/wladku/Vereino/issues/1049) (zamyka) · Tutaj: bez ręcznego sprawdzenia

### 2026-12-05

- [#1187](https://github.com/wladku/Vereino/pull/1187) feat(account_links): club switcher in the admin panel for staff linked to several clubs (#1148) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1148](https://github.com/wladku/Vereino/issues/1148) (zamyka) · Tutaj: S13
- [#1151](https://github.com/wladku/Vereino/pull/1151) feat(open_events): entry fees as payments charges, cash and transfer recorded by the organiser (#1113) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1113](https://github.com/wladku/Vereino/issues/1113) (zamyka) · Tutaj: S09
- [#1122](https://github.com/wladku/Vereino/pull/1122) docs(specs): Vereino on Google Play as a packaged Android app (D-055, #1119) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1186](https://github.com/wladku/Vereino/pull/1186) feat(ops): dockerfiles:check flags a COPY without a mode into a non-root stage (#1184) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1184](https://github.com/wladku/Vereino/issues/1184) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1185](https://github.com/wladku/Vereino/pull/1185) fix(account_links): end sessions at once when a merge raises the strictest role (#1183) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1183](https://github.com/wladku/Vereino/issues/1183) (zamyka) · Tutaj: S06
- [#1182](https://github.com/wladku/Vereino/pull/1182) feat(duties): show Duties in the member bar's More menu only while duties are on (#1181) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1181](https://github.com/wladku/Vereino/issues/1181) (zamyka) · Tutaj: S22
- [#1169](https://github.com/wladku/Vereino/pull/1169) feat(account_links): merge an existing second account, and unlink (#1142) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1142](https://github.com/wladku/Vereino/issues/1142) (zamyka) · Tutaj: S05
- [#1180](https://github.com/wladku/Vereino/pull/1180) fix(duties): merge-review follow-ups of phase 3 and phase 5 (#1174) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1174](https://github.com/wladku/Vereino/issues/1174) (zamyka) · Tutaj: S20
- [#1179](https://github.com/wladku/Vereino/pull/1179) feat(duties): assignments with acceptance and the fairness view (#1129) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1129](https://github.com/wladku/Vereino/issues/1129) (zamyka) · Tutaj: S21, S46
- [#1167](https://github.com/wladku/Vereino/pull/1167) feat(account_links): one password kept in sync and social sign-in across linked clubs (#1140) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1140](https://github.com/wladku/Vereino/issues/1140) (zamyka) · Tutaj: S04
- [#1178](https://github.com/wladku/Vereino/pull/1178) fix(foundation): narrow the second-factor session inside the verify transaction (#1177) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1177](https://github.com/wladku/Vereino/issues/1177) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1175](https://github.com/wladku/Vereino/pull/1175) fix(web_push): panel push page review nits from #1166 (#1171) — gałąź `main` · QA: qa-self-verified · Zgłoszenia: [#1171](https://github.com/wladku/Vereino/issues/1171) (zamyka) · Tutaj: S12
- [#1176](https://github.com/wladku/Vereino/pull/1176) fix(web_push): panel sign-out removes this browser's push subscription (#1170) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1170](https://github.com/wladku/Vereino/issues/1170) (zamyka) · Tutaj: S12
- [#1165](https://github.com/wladku/Vereino/pull/1165) feat(duties): swap requests, reminders, unfilled view and help requests (#1128) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1128](https://github.com/wladku/Vereino/issues/1128) (zamyka) · Tutaj: S20, S46
- [#1166](https://github.com/wladku/Vereino/pull/1166) feat(web_push): reminder pushes and the panel push page (phase 3, #1125) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1125](https://github.com/wladku/Vereino/issues/1125) (zamyka) · Tutaj: S12, S25
- [#1173](https://github.com/wladku/Vereino/pull/1173) feat(duties): open slots on a club event as a whole in Looking for volunteers (#1164) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1164](https://github.com/wladku/Vereino/issues/1164) (zamyka) · Tutaj: S19
- [#1172](https://github.com/wladku/Vereino/pull/1172) feat(foundation): club names in linked people's notification titles (#1143) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1143](https://github.com/wladku/Vereino/issues/1143) (zamyka) · Tutaj: S27

### 2026-12-04

- [#1168](https://github.com/wladku/Vereino/pull/1168) feat(account_links): All clubs — combined agenda and what needs action (#1141) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1141](https://github.com/wladku/Vereino/issues/1141) (zamyka) · Tutaj: S03
- [#1163](https://github.com/wladku/Vereino/pull/1163) feat(duties): duty slots on a club event as a whole (phase 5, #1130) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1130](https://github.com/wladku/Vereino/issues/1130) (zamyka) · Tutaj: S19
- [#1160](https://github.com/wladku/Vereino/pull/1160) fix(web_push): phase 1 review follow-ups (#1136) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1136](https://github.com/wladku/Vereino/issues/1136) (zamyka) · Tutaj: S23, S24
- [#1146](https://github.com/wladku/Vereino/pull/1146) feat(account_links): link a second club by its invitation and switch clubs (#1139) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1139](https://github.com/wladku/Vereino/issues/1139) (zamyka) · Tutaj: S02
- [#1162](https://github.com/wladku/Vereino/pull/1162) docs(runs): re-check #1040 — cross-spawn 7.1.0 already merged (#1145) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1040](https://github.com/wladku/Vereino/issues/1040) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1161](https://github.com/wladku/Vereino/pull/1161) feat(foundation): say why a role change ended the session; club name in the member header (#1152) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1152](https://github.com/wladku/Vereino/issues/1152) (zamyka) · Tutaj: S01
- [#1158](https://github.com/wladku/Vereino/pull/1158) fix(ops): give the Vault image's copied files an explicit mode (#1110) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1110](https://github.com/wladku/Vereino/issues/1110) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1138](https://github.com/wladku/Vereino/pull/1138) feat(duties): duty templates, /club/duties and the Today tile (#1127) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1127](https://github.com/wladku/Vereino/issues/1127) (zamyka) · Tutaj: S18
- [#1154](https://github.com/wladku/Vereino/pull/1154) feat(people): theme choice (system, light, dark) in the member profile (#1153) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1153](https://github.com/wladku/Vereino/issues/1153) (zamyka) · Tutaj: S42
- [#1144](https://github.com/wladku/Vereino/pull/1144) docs(backlog): file the guardian account phase stories E39-S02…S06 (#1082) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1082](https://github.com/wladku/Vereino/issues/1082) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1159](https://github.com/wladku/Vereino/pull/1159) fix(open_events): duplicate-submit race, trusted subscriber scope, list paging in SQL (#1133) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1133](https://github.com/wladku/Vereino/issues/1133) (zamyka) · Tutaj: S08
- [#1137](https://github.com/wladku/Vereino/pull/1137) feat(web_push): push messages, attendance requests and lifts; per-person cap and Today card (phase 2, #1124) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1124](https://github.com/wladku/Vereino/issues/1124) (zamyka) · Tutaj: S24
- [#1135](https://github.com/wladku/Vereino/pull/1135) feat(duties): volunteer duties phase 1 — switch, slots, one-tap sign-up and withdrawal (#1126) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1126](https://github.com/wladku/Vereino/issues/1126) (zamyka) · Tutaj: S17, S36
- [#1157](https://github.com/wladku/Vereino/pull/1157) fix(ci): refresh the integration shard duration plan (#1156) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1156](https://github.com/wladku/Vereino/issues/1156) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1155](https://github.com/wladku/Vereino/pull/1155) fix(ci): integration shard timeout 90 minutes — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1145](https://github.com/wladku/Vereino/pull/1145) chore(deps): update dependency cross-spawn to v7.1.0 [security] — gałąź `main` · QA: brak · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1132](https://github.com/wladku/Vereino/pull/1132) docs(backlog): file the web push phase stories E38-S02…S04 (#1081) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1081](https://github.com/wladku/Vereino/issues/1081) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1131](https://github.com/wladku/Vereino/pull/1131) docs(backlog): file the volunteer duty phase stories E36-S02…S06 (#1079) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1079](https://github.com/wladku/Vereino/issues/1079) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1150](https://github.com/wladku/Vereino/pull/1150) fix(foundation): keyboard reaches the password before the Google button on /login — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: S44
- [#1134](https://github.com/wladku/Vereino/pull/1134) feat(web_push): push subscriptions, preferences, delivery and session changes (phase 1, #1123) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1123](https://github.com/wladku/Vereino/issues/1123) (zamyka) · Tutaj: S23, S24
- [#1149](https://github.com/wladku/Vereino/pull/1149) feat(payments): the club enters its own Stripe keys on Finance › Online payment (#1147) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1147](https://github.com/wladku/Vereino/issues/1147) (zamyka) · Tutaj: S16
- [#1115](https://github.com/wladku/Vereino/pull/1115) docs(backlog): file the open tournaments phase stories E37-S02…S05 (#1080) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1080](https://github.com/wladku/Vereino/issues/1080) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1109](https://github.com/wladku/Vereino/pull/1109) feat(activities): SZSP event type and subtype on the series create form (#1108) — gałąź `main` · QA: qa-self-verified · Zgłoszenia: [#1108](https://github.com/wladku/Vereino/issues/1108) (zamyka) · Tutaj: S45

### 2026-12-03

- [#1092](https://github.com/wladku/Vereino/pull/1092) docs(runs): record the minimatch advisory triage, alert #93 dismissed (#1042) — gałąź `main` · QA: brak · Zgłoszenia: [#1042](https://github.com/wladku/Vereino/issues/1042) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1121](https://github.com/wladku/Vereino/pull/1121) feat(open_events): public sign-up with e-mail confirmation and the organiser's inbox (#1112) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1112](https://github.com/wladku/Vereino/issues/1112) (zamyka) · Tutaj: S07, S08, S28, S43
- [#1117](https://github.com/wladku/Vereino/pull/1117) docs(decisions): D-055 Vereino on Google Play as a packaged Android app, no App Store (confirmed) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1120](https://github.com/wladku/Vereino/pull/1120) fix(build): no secret mount in the Dockerfile, so Railway builds staging again — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: S41
- [#1091](https://github.com/wladku/Vereino/pull/1091) docs(runs): draft upstream report for firebase-admin 14 in channel-fcm (#1044) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1090](https://github.com/wladku/Vereino/pull/1090) docs(specs): drop Google activation from the invitation link, spec implemented (#1036) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1036](https://github.com/wladku/Vereino/issues/1036) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1088](https://github.com/wladku/Vereino/pull/1088) docs(runs): record glob advisory dismissal (#1043) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1043](https://github.com/wladku/Vereino/issues/1043) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1067](https://github.com/wladku/Vereino/pull/1067) test(lifts): light/dark axe scans for the Today tile, consent switch and club switch (#1035) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1035](https://github.com/wladku/Vereino/issues/1035) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1116](https://github.com/wladku/Vereino/pull/1116) feat(open_events): open event set-up, categories and the public sign-up block (#1111) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1111](https://github.com/wladku/Vereino/issues/1111) (zamyka) · Tutaj: S07, S29
- [#1103](https://github.com/wladku/Vereino/pull/1103) docs(specs): one guardian account across several clubs (D-054, #1082) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1107](https://github.com/wladku/Vereino/pull/1107) feat(ops): alert on a sealed Vault on the VPS (#1089) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1089](https://github.com/wladku/Vereino/issues/1089) (zamyka) · Tutaj: S40
- [#1105](https://github.com/wladku/Vereino/pull/1105) docs(ci): size cezar-ws runners at 12 slots from the queue measurement (#1039) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1104](https://github.com/wladku/Vereino/pull/1104) fix(foundation): cap wrong second-factor codes at 10 per account per 24 hours (#1055) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1055](https://github.com/wladku/Vereino/issues/1055) (zamyka) · Tutaj: S15
- [#1102](https://github.com/wladku/Vereino/pull/1102) docs(specs): push notifications in the installed web app (E38-S01, D-053) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1100](https://github.com/wladku/Vereino/pull/1100) docs(specs): volunteer duty sign-up spec and D-051 (#1079) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1086](https://github.com/wladku/Vereino/pull/1086) fix(ops): vereino-deploy pins the attestation's source ref to main (#1058) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1058](https://github.com/wladku/Vereino/issues/1058) (zamyka) · Tutaj: S41
- [#1101](https://github.com/wladku/Vereino/pull/1101) fix(ci): only the owner creates v* release tags; release-please stops tagging (#1057) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1057](https://github.com/wladku/Vereino/issues/1057) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1099](https://github.com/wladku/Vereino/pull/1099) docs(specs): open tournaments and camps with external sign-up (D-052, #1080) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1098](https://github.com/wladku/Vereino/pull/1098) test(foundation): cross-club probes for the platform translations routes (#1061) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1061](https://github.com/wladku/Vereino/issues/1061) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1073](https://github.com/wladku/Vereino/pull/1073) fix(people): revoking an invitation link ends the password setup started from it (#1054) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1054](https://github.com/wladku/Vereino/issues/1054) (zamyka) · Tutaj: S11
- [#1084](https://github.com/wladku/Vereino/pull/1084) fix(enrolment): invite a reused person only at the stored address and confirm a new guardian (#1053) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1053](https://github.com/wladku/Vereino/issues/1053) (zamyka) · Tutaj: S14
- [#1096](https://github.com/wladku/Vereino/pull/1096) docs(ops): record manual Vault unseal at boot on the VPS (#1063) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1063](https://github.com/wladku/Vereino/issues/1063) (zamyka) · Tutaj: S40
- [#1095](https://github.com/wladku/Vereino/pull/1095) fix(deps): triage yarn npm audit advisories (#1062) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1062](https://github.com/wladku/Vereino/issues/1062) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1094](https://github.com/wladku/Vereino/pull/1094) fix(people): no-referrer and no-store headers on the invitation link page (#1064) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1064](https://github.com/wladku/Vereino/issues/1064) (zamyka) · Tutaj: S48
- [#1093](https://github.com/wladku/Vereino/pull/1093) docs(runs): dismiss tar 7.x advisories only tar 8 fixes (#1041) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1041](https://github.com/wladku/Vereino/issues/1041) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1087](https://github.com/wladku/Vereino/pull/1087) fix(club_core): cache the public slug lookup of the web app routes (#1060) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1060](https://github.com/wladku/Vereino/issues/1060) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1085](https://github.com/wladku/Vereino/pull/1085) fix(setup): keep OM_TEST_MODE off in .env.example (#1059) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1059](https://github.com/wladku/Vereino/issues/1059) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1083](https://github.com/wladku/Vereino/pull/1083) docs(club_core): privacy notice states the medical certificate validity date (#1069) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1069](https://github.com/wladku/Vereino/issues/1069) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1078](https://github.com/wladku/Vereino/pull/1078) fix(activities): retry releasing event picture files after a failed release (#1052) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1052](https://github.com/wladku/Vereino/issues/1052) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1072](https://github.com/wladku/Vereino/pull/1072) fix(build)!: pass ENTERPRISE_TOKEN as a BuildKit secret, pin the overlay by SHA (#1056) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1056](https://github.com/wladku/Vereino/issues/1056) (zamyka) · Tutaj: S41
- [#1029](https://github.com/wladku/Vereino/pull/1029) feat(activities): SZSP event type and subtype, club dictionary, rejection warnings (#1021) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1021](https://github.com/wladku/Vereino/issues/1021) (zamyka) · Tutaj: S34 (wcześniej karta „jeszcze niescalony” w poprzednim raporcie)
- [#1068](https://github.com/wladku/Vereino/pull/1068) feat(pilot_register): lapse rule behind an operator switch (#1027) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1027](https://github.com/wladku/Vereino/issues/1027) (zamyka) · Tutaj: S32, S38
- [#1066](https://github.com/wladku/Vereino/pull/1066) test(enrolment): browser coverage of the confirmation, status and back-office application pages (#1034) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1034](https://github.com/wladku/Vereino/issues/1034) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1071](https://github.com/wladku/Vereino/pull/1071) fix(foundation): audit entry for accounts created without the platform command (#1051) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1051](https://github.com/wladku/Vereino/issues/1051) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1026](https://github.com/wladku/Vereino/pull/1026) feat(activities): SZSP copy view phase 4 — outline reminder for higher levels (#1023) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1023](https://github.com/wladku/Vereino/issues/1023) (zamyka) · Tutaj: S50 (wcześniej karta „jeszcze niescalony” w poprzednim raporcie)
- [#1070](https://github.com/wladku/Vereino/pull/1070) fix(club_core): seed-pilot refuses a shell without an environment marker (#1050) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1050](https://github.com/wladku/Vereino/issues/1050) (zamyka) · Tutaj: S49
- [#1046](https://github.com/wladku/Vereino/pull/1046) fix(deps): clear in-range dependency advisories (December audit) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1033](https://github.com/wladku/Vereino/issues/1033) (zamyka) · Tutaj: bez ręcznego sprawdzenia

### 2026-12-02

- [#1045](https://github.com/wladku/Vereino/pull/1045) docs(specs): spec close-out VI — tick built criteria since 27 November, link every gap (#1030) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1030](https://github.com/wladku/Vereino/issues/1030) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1025](https://github.com/wladku/Vereino/pull/1025) feat(activities): SZSP copy view phase 3 — attendance in SZSP terms, copied mark, lock reminders (#1022) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#1022](https://github.com/wladku/Vereino/issues/1022) (zamyka) · Tutaj: S35 (wcześniej karta „jeszcze niescalony” w poprzednim raporcie)
- [#1065](https://github.com/wladku/Vereino/pull/1065) docs(analysis): add security report for merges since 27 November (#1032) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1032](https://github.com/wladku/Vereino/issues/1032) (zamyka) · Tutaj: bez ręcznego sprawdzenia
- [#1047](https://github.com/wladku/Vereino/pull/1047) docs(qa): manual QA scenarios for everything merged since 27 November (#1031) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1031](https://github.com/wladku/Vereino/issues/1031) (zamyka) · Tutaj: wykluczony (poprzedni raport)
- [#1106](https://github.com/wladku/Vereino/pull/1106) fix(ci): batch max age from MERGE_TRAIN_BATCH_MAX_AGE_MINUTES — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: bez ręcznego sprawdzenia
- [#1028](https://github.com/wladku/Vereino/pull/1028) docs(specs): record owner decisions of 2026-12-02 (Q-SZ01, Q-PR09, lawyer batch) — gałąź `main` · QA: brak · Zgłoszenia: brak · Tutaj: opisany w poprzednim raporcie
- [#1024](https://github.com/wladku/Vereino/pull/1024) feat(activities): SZSP copy view phase 1 — certification setting, Do SZSP list, planned mark, planning reminders (#1020) — gałąź `main` · QA: needs-qa · Zgłoszenia: [#1020](https://github.com/wladku/Vereino/issues/1020) (zamyka) · Tutaj: opisany w poprzednim raporcie
- [#1013](https://github.com/wladku/Vereino/pull/1013) fix(pilot_register): operator landing, mark-paid tier error, localized operator invite (#999) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#999](https://github.com/wladku/Vereino/issues/999) (zamyka) · Tutaj: opisany w poprzednim raporcie
- [#1012](https://github.com/wladku/Vereino/pull/1012) feat(club_core): pilot club seed, phase 3 — fees and messages (#968) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#968](https://github.com/wladku/Vereino/issues/968) (zamyka) · Tutaj: opisany w poprzednim raporcie
- [#1019](https://github.com/wladku/Vereino/pull/1019) chore(deps): update dependency node-forge to v1.4.4 [security] — gałąź `main` · QA: brak · Zgłoszenia: brak · Tutaj: opisany w poprzednim raporcie
- [#1014](https://github.com/wladku/Vereino/pull/1014) docs: README status (pilot), Polish one-liner and link to vereino.org — gałąź `main` · QA: brak · Zgłoszenia: brak · Tutaj: opisany w poprzednim raporcie
- [#1018](https://github.com/wladku/Vereino/pull/1018) docs(specs): copy view and deadline reminders for PZPN's SZSP (#1017) — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: opisany w poprzednim raporcie
- [#1015](https://github.com/wladku/Vereino/pull/1015) docs(decisions): D-050 copy into PZPN's SZSP and its deadlines — gałąź `main` · QA: skip-qa · Zgłoszenia: brak · Tutaj: opisany w poprzednim raporcie
- [#1007](https://github.com/wladku/Vereino/pull/1007) fix(communication): head a moved-session notice as a schedule change, not a cancellation (#1006) — gałąź `main` · QA: brak · Zgłoszenia: [#1006](https://github.com/wladku/Vereino/issues/1006) (zamyka) · Tutaj: opisany w poprzednim raporcie
- [#1002](https://github.com/wladku/Vereino/pull/1002) feat(pilot_register): reminders, deciding status and the club administrator's view (#995) — gałąź `main` · QA: qa, needs-qa · Zgłoszenia: [#995](https://github.com/wladku/Vereino/issues/995) (zamyka) · Tutaj: opisany w poprzednim raporcie
- [#1010](https://github.com/wladku/Vereino/pull/1010) fix(ci): balance integration shards by measured time, nine shards (#1009) — gałąź `main` · QA: skip-qa · Zgłoszenia: [#1009](https://github.com/wladku/Vereino/issues/1009) (zamyka) · Tutaj: opisany w poprzednim raporcie
