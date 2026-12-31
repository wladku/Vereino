# Pierwszy tydzień koordynatora

Koordynujesz sekcję klubu, np. sekcję piłki nożnej KS Victoria. W pierwszym tygodniu sprawdzisz grupy i ich trenerów,
zaplanujesz terminy, zaprosisz rodziny i zaczniesz oceniać konspekty treningów. Widzisz tylko grupy swoich sekcji.
Szybkie sprawy załatwiaj w telefonie, planowanie na komputerze.

## Dzień 1: zaloguj się

1. Administrator klubu nadaje Ci rolę koordynatora Twojej sekcji i zakłada Ci konto. Otwórz e-mail z zaproszeniem
   i wybierz **Otwórz zaproszenie**, potem **Ustaw hasło**. Link jest ważny 7 dni; jeśli wygasł, poproś administratora
   klubu, żeby wybrał **Wyślij zaproszenie ponownie**.
2. Zaloguj się pod adresem klubu. W telefonie menu ma **Dziś**, **Kalendarz**, **Wiadomości** i **Więcej**.
   **Więcej** › **Panel administracyjny** otwiera panel administracyjny, w którym planujesz sekcję na komputerze.
3. Jeśli w klubie jesteś też rodzicem, menu ma przełącznik **jako trener / koordynator** / **jako członek / opiekun**.
   Do pracy w sekcji wybierz **jako trener / koordynator**.

## Dzień 2: grupy i trenerzy

**Więcej** › **Grupy** pokazuje grupy Twoich sekcji. Otwórz grupę, żeby zobaczyć jej skład. **Dodaj do składu** dodaje
osobę jako **Uczestnik**, **Trener** albo **Asystent trenera**; **Przenieś do innej grupy** przenosi dzieci między
grupami. W panelu administracyjnym ten sam skład jest na zakładce **Skład** grupy (**Zajęcia** › **Grupy**,
`/backend/groups/groups`), gdzie możesz też dodać brakującą grupę swojej sekcji.

Trener, który nie ma jeszcze konta: poproś administratora klubu o jego założenie. Wyślij każdemu trenerowi
[przewodnik dla trenera](coach-at-training.md).

## Dzień 3: plan zajęć

1. W panelu administracyjnym otwórz **Zajęcia** › **Aktywności** (`/backend/activities/activities`) i wybierz
   **Nowa aktywność** dla każdego stałego treningu grupy. Przed zapisaniem zobaczysz terminy z najbliższych 16 tygodni
   i ich kolizje.
2. **Zajęcia** › **Terminy** (`/backend/activities/occurrences`) pokazuje terminy. Pulpit pokazuje
   **Terminy do obsadzenia** (najbliższe 14 dni) i **Nierozliczone terminy** (zakończone ponad 24 godziny temu bez
   zamkniętej listy obecności).
3. Gdy trener zgłosi nieobecność, dostaniesz powiadomienie „Termin do obsadzenia”. Otwórz termin i wybierz
   **Wskaż zastępcę**; zastępca dostanie powiadomienie.
4. Termin, który się nie odbędzie: w terminie wybierz **Odwołaj termin** i wpisz powód. Gdy termin odwołuje trener,
   dostaniesz powiadomienie.
5. W każdym terminie swoich sekcji możesz sam wybrać **Lista obecności** i prowadzić listę tak jak trener.

## Dzień 4: zaproś rodziny

**Więcej** › **Zaproszenia** pokazuje **Rodziny z kontem** Twoich grup i rodziców, których konto czeka na aktywację.
**Zaproś rodziny (n)** otwiera rodziny, które możesz zaprosić: w polu **Sekcja** wybierz sekcję albo
**Wszystkie moje sekcje**, sprawdź liczby i wybierz **Wyślij zaproszenia (n)**. Opiekuna, którego dziecko jest też
w innej sekcji, który pełni funkcję w klubie albo nie ma e-maila, zaprasza biuro klubu. Żeby zaprosić jednego rodzica
na boisku, dotknij go, aby pokazać kod QR, albo wybierz **Kopiuj link** / **Udostępnij**. Na stronie grupy
**Zaproś rodziny** pokazuje tylko tę grupę.

## Dzień 5: wiadomości i nieobecności

**Wiadomości** › **Nowe ogłoszenie** pisze do Twoich sekcji, grup lub terminów; odbiorcy dostaną je w aplikacji
i e-mailem. Na stronie grupy **Nieobecności (otwarte: n)** pokazuje otwarte zgłoszenia nieobecności, najpierw urazy.

## Zgłoszenia przez formularz

Jeśli klub przyjmuje zgłoszenia przez internet, nowe zgłoszenia do Twoich sekcji pojawiają się na stronie **Dziś**
w części **Zgłoszenia**, a Ty dostajesz powiadomienie „Nowe zgłoszenie”. **Wszystkie** otwiera **Zgłoszenia**
(`/club/applications`) z zakładkami **Nowe**, **Trening próbny**, **Lista oczekujących** i **Zamknięte**; zgłoszenie
pojawia się, gdy zgłaszający potwierdzi adres e-mail. Otwórz je i zdecyduj: **Przyjmij** (dziecko albo dorosły
dołącza do grupy od dnia rozpoczęcia, a rodzina dostaje e-mail), **Trening próbny**, **Lista oczekujących** albo
**Odrzuć** z powodem, który zgłaszający zobaczy. Przed przyjęciem sprawdź **Możliwe duplikaty**.

## Dzień 6: konspekty treningów i plan sezonu

Trener przekazuje konspekt przyciskiem **Przekaż do oceny**. **Więcej** › **Konspekty treningów** ›
**Konspekty do oceny** pokazuje przekazane konspekty Twoich sekcji, najdłużej czekające na początku. Wybierz
**Zatwierdź** albo wpisz uwagę i wybierz **Zwróć z uwagą** (do 1000 znaków, bez imion i nazwisk dzieci). Ocena nigdy
nie blokuje terminu.

**Konspekty treningów** › **Plan sezonu** › **Przegląd planów** pokazuje drużyny Twoich sekcji na ten tydzień i cztery
kolejne: **Zaplanowany** albo **Bez planu** oraz ile terminów ma konspekt. Otwórz **Plan sezonu** drużyny, żeby go
przeczytać. Piszą go jej trenerzy, chyba że administrator klubu wybrał **Koordynator sekcji** w polu
**Kto pisze plan sezonu**: wtedy piszesz go sam przyciskami **Dodaj tydzień** i **Zapisz tydzień**.

**Konspekty treningów** › **Na kontrolę** pokazuje każdy termin grupy Twoich sekcji w miesiącu z jego konspektem albo
z informacją **Brak konspektu**. Wybierz **Grupę** i **Miesiąc**, potem **Drukuj / PDF**, żeby pokazać listę podczas
kontroli.

## Poprawianie pomyłek

- Dziecko dodane do złej grupy: **Przenieś do innej grupy**. Wpis w składzie dodany przez pomyłkę: w panelu
  administracyjnym, na zakładce **Skład** grupy, wybierz **Usuń**; dziecku, które naprawdę odeszło, wybierz
  **Zakończ członkostwo**.
- Termin odwołany przez pomyłkę albo zamknięty za wcześnie: poprawi to tylko administrator klubu, przyciskiem
  **Przywróć termin** (przed zakończeniem terminu) albo **Otwórz ponownie** w panelu administracyjnym.
- Zaproszenie wysłane na zły adres e-mail: poproś administratora klubu, żeby na zakładce **Konto** rodzica wybrał
  **Zmień e-mail logowania**. Zaproszenie trafi na nowy adres, a stary link przestanie działać.

## Poproś administratora klubu

Konta i role, ustawienia klubu, sekcje i miejsca oraz składki pozostają u administratora klubu.

[Powrót do spisu](README.md) · [English version](../en/coordinator-launch-week.md)
