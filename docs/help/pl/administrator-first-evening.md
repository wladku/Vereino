# Pierwszy wieczór administratora

Jesteś administratorem nowego klubu. W jeden wieczór przygotujesz klub tak, żeby trenerzy mogli prowadzić zajęcia,
a rodziny mogły dołączyć. Wykonaj kroki w tej kolejności: każdy potrzebuje poprzedniego.

Potrzebujesz: komputera, numeru konta bankowego i telefonu klubu oraz arkusza klubu z zawodnikami i ich rodzicami
(CSV lub XLSX).

## 1. Zaloguj się

1. Otwórz e-mail z zaproszeniem i wybierz **Ustaw hasło**. Link jest ważny 48 godzin; jeśli wygasł, poproś osobę,
   która założyła klub, o nowy.
2. Ustaw hasło, a potem zaloguj się nim. Strona **Sprawdź pocztę** poprosi o sześciocyfrowy kod z e-maila: wpisz go
   i wybierz **Zaloguj się**. Otworzy się panel administracyjny z pulpitem.
3. Widżet **Start klubu** na pulpicie pokazuje poniższe kroki, każdy ze stanem **Do zrobienia** albo **Gotowe**.
   Kliknij krok, żeby otworzyć jego stronę. Wróć na pulpit, żeby zobaczyć, co zostało.

## 2. Ustawienia klubu

W **Ustawieniach klubu** (`/backend/club/settings`) wpisz co najmniej nazwę skróconą (np. „KS Victoria”) i numer konta
bankowego (26 cyfr; widzą go płacący). Dodaj własne treści zgód klubu oraz linki do regulaminu i polityki prywatności,
jeśli je masz. Telefon klubu jest na stronie **Publikacja** (`/backend/club/publication`).

## 3. Sekcje i miejsca

Dodaj co najmniej jedną sekcję (`/backend/club/sections`, np. „Piłka nożna”) i jedno miejsce, w którym klub trenuje
(`/backend/club/places`, np. „Stadion Victorii, boisko 2”).

## 4. Sezon i kategorie wiekowe

Dodaj bieżący albo następny sezon (`/backend/groups/seasons`). Sprawdź kategorie wiekowe
(`/backend/groups/age-categories`); klub piłkarski zaczyna od kategorii PZPN.

## 5. Grupy

Załóż jedną grupę na każdą drużynę lub grupę treningową (`/backend/groups/groups`), z jej kategorią wiekową, np.
„U11 Orlik”. Załóż wszystkie grupy **przed** importem: import znajduje grupę dziecka po nazwie.

## 6. Plan treningów

Każdej aktywnej grupie dodaj jej stały trening: **Zajęcia** › **Aktywności** › **Nowa aktywność**
(`/backend/activities/activities/create`), np. „Trening U11 Orlik, co wtorek 17:00–18:30, Stadion Victorii,
boisko 2”. Przed zapisaniem widzisz terminy z najbliższych 16 tygodni i ich kolizje. Jednorazowy turniej czy mecz
się nie liczy. Zrób to **przed** zaproszeniem rodzin: rodzic po zalogowaniu widzi kalendarz klubu, a pusty nie daje
mu powodu, by wrócić. Krok jest zrobiony, gdy każda aktywna grupa ma stałą aktywność.

## 7. Rodziny: import arkusza

Na stronie **Rodziny — import arkusza** (`/backend/people/imports`):

1. Wgraj plik: CSV lub XLSX, najwyżej 5 MB i 1000 wierszy, jeden wiersz na dziecko. Kolumny zawierają dziecko i do
   dwóch opiekunów (imię, nazwisko, data urodzenia, PESEL, własny identyfikator klubu, e-mail, telefon) oraz nazwę
   grupy. Nagłówki kolumn po polsku i po angielsku są rozpoznawane.
2. Sprawdź proponowane przypisanie kolumn.
3. Przeczytaj podgląd. Każdy wiersz ma stan **Nowy**, **Dopasowany** (osoba już istnieje), **Do przejrzenia**
   (zdecyduj: dopasuj, utwórz albo pomiń) albo **Błąd** (kolumna jest wskazana: popraw arkusz i wgraj go ponownie).
4. Zatwierdź. Powstają osoby, ich opiekunowie i przynależności do grup.
5. Sprawdź osoby, zanim zaprosisz rodziny. Zły albo zdublowany arkusz cofniesz przyciskiem **Cofnij import** na
   stronie importu, ale tylko do zaproszenia rodzin: zaproszony opiekun ma konto, także przed pierwszym logowaniem,
   i importu nie da się już cofnąć.

Ponowne wgranie tego samego arkusza z kolumną identyfikatora dopasowuje osoby zamiast tworzyć je drugi raz. Dziecko
możesz też dodać ręcznie w **Osobach**. Gdy klub może już mieć tę osobę (to samo imię, nazwisko i data urodzenia, ten
sam e-mail albo ten sam telefon), formularz pokazuje „Ta osoba może już być w klubie” z pasującymi kartotekami:
otwórz je i sprawdź przed zapisaniem. To tylko ostrzeżenie: jeśli to ktoś inny, zapisz.

## 8. Zaproś rodziny

Po imporcie **Zaproś rodziny** (`/backend/people/invitations`) wysyła jednym krokiem e-mail z zaproszeniem klubu do
opiekunów dzieci w grupach. Wybierz cały klub, sekcje albo grupy, sprawdź zakładki (bez e-maila, bez daty urodzenia,
wspólny e-mail, już zaproszeni) i wyślij. Opiekunowie już zaproszeni albo już zalogowani nie dostaną nic. Wyślij
rodzinom [przewodnik dla opiekuna](guardian-first-sign-in.md).

## 9. Składki i płatność online (opcjonalnie)

Jeśli klub pobiera składki przez Vereino, dodaj cenniki i zniżki (`/backend/payments/fees`). Pierwsze należności
powstają w dniu naliczania (1. dnia miesiąca, chyba że go zmienisz). Płatności kartą i BLIK wymagają własnego konta
Stripe klubu (`/backend/payments/online`); strona wyjaśnia, które klucze skopiować.

## 10. Trenerzy

Dla każdego trenera:

1. Otwórz kartę osoby trenera (z importu albo **Osoby** › nowa osoba).
2. Dodaj trenera do jego grupy: na zakładce **Skład** grupy wybierz **Dodaj do składu** z rolą **Trener** albo
   **Asystent trenera**.
3. Na zakładce **Konto** osoby wpisz **E-mail do zaproszenia** i wybierz **Utwórz konto**. Trener dostanie e-mail
   z zaproszeniem.

Jeśli trener nie dostał e-maila albo link wygasł, **Wyślij zaproszenie ponownie** na tej samej zakładce wysyła nowy
osobisty link, ważny 7 dni. Wyślij trenerom [przewodnik dla trenera](coach-at-training.md).

## 11. Opublikuj stronę klubu

Na stronie **Publikacja** (`/backend/club/publication`) włącz **Publikuj stronę klubu** i wybrane bloki, potem
**Zapisz publikację**. Strona jest wtedy pod adresem klubu i rodziny mogą znaleźć klub.

## Poprawianie pomyłek

- Zły plik w imporcie: przed zatwierdzeniem wybierz **Anuluj import**; nic nie zostanie zapisane. Po zatwierdzeniu,
  a przed zaproszeniem rodzin, **Cofnij import** na stronie importu usuwa to, co import utworzył. Po zaproszeniu
  rodzin cofnięcie jest odrzucane z powodem „Osoba ma konto”: popraw tę osobę ręcznie albo użyj **Odejścia z klubu**
  na jej zakładce **Odejście**.
- Osoba dodana przez pomyłkę: na zakładce **Odejście** osoby, w części **Dodana przez pomyłkę?**, wybierz
  **Usuń osobę**. Usunąć można tylko osobę bez żadnej historii w klubie; w przeciwnym razie panel pokazuje, co
  trzyma osobę, każdą rzecz z linkiem **Otwórz**. Usunięcie możesz cofnąć w historii zmian.
- Zły e-mail logowania: na zakładce **Konto** osoby wybierz **Zmień e-mail logowania**. Konto, które nie jest jeszcze
  aktywne, dostanie zaproszenie na nowy adres, a stary link przestanie działać.
- Konto, które trzeba od razu zatrzymać: **Zablokuj** na zakładce **Konto** wylogowuje osobę; **Odblokuj** ją
  przywraca.
- Osoba, która nie może przejść drugiego składnika (Google albo kod z e-maila): po potwierdzeniu jej tożsamości, np.
  oddzwaniając na numer z jej karty, wybierz **Zresetuj drugi składnik** na zakładce **Konto**.
- Termin odwołany przez pomyłkę: otwórz go w panelu administracyjnym i wybierz **Przywróć termin** (przed godziną
  zakończenia). Termin zamknięty za wcześnie: **Otwórz ponownie**. Oba wymagają podania powodu. Może to zrobić tylko
  administrator, nie trener ani koordynator.

## Gotowe

Gdy pierwszy trener się zaloguje, każdy wymagany krok ma stan **Gotowe**, a widżet zwija się do jednej linii („KS
Victoria jest gotowy do pracy.”). **Pokaż kroki** otwiera listę ponownie.

[Powrót do spisu](README.md) · [English version](../en/administrator-first-evening.md)
