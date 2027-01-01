# Pierwszy miesiąc skarbnika

Jesteś skarbnikiem klubu. W Vereino prowadzisz cenniki, należności, wyciągi bankowe i gotówkę. Twój panel
administracyjny pokazuje tylko pulpit i **Finanse**; osoby, grupy i ustawienia klubu zostają u administratora klubu.

## Zaloguj się

1. Administrator klubu nadaje Ci rolę **Skarbnik** i zakłada Ci konto. Otwórz e-mail z zaproszeniem i wybierz
   **Otwórz zaproszenie**, potem **Ustaw hasło**. Link jest ważny 7 dni; jeśli wygasł, poproś administratora, żeby
   wybrał **Wyślij zaproszenie ponownie**.
2. Twoja rola loguje się z drugim składnikiem: po haśle strona **Sprawdź pocztę** prosi o sześciocyfrowy kod z e-maila
   (ważny 10 minut). Wpisz go i wybierz **Zaloguj się**; **Wyślij nowy kod**, jeśli nie dotarł.

## Tydzień 1: cenniki i ustawienia

- **Cenniki i zniżki** (`/backend/payments/fees`): **Dodaj cennik** dla każdej opłaty, potem na zakładce **Zniżki**
  **Dodaj zniżkę** (np. dla rodzeństwa).
- Na zakładce **Trenerzy i płatności**, w części **Automatyczne naliczanie i przypomnienia**: **Naliczaj opłaty
  miesiąca automatycznie** z polem **Dzień miesiąca** (1–28; 1., chyba że go zmienisz) oraz **Przypominaj płatnikom
  o zaległościach** (dzień po terminie, potem co 7 dni, najwyżej 4 razy). W nowym klubie oba są włączone. Ta sama
  zakładka ustala, co trenerzy mogą robić ze składkami, i metody płatności online: dopóki nie zapiszesz wyboru,
  płatnicy widzą kartę i BLIK; Przelewy24 dopiero po zaznaczeniu.

## Tydzień 2: należności

**Należności** (`/backend/payments/charges`) pokazują wszystkie należności. Zakładki **Zaległe**, **Bez płatnika**
i **Do zwrotu** pokazują, co czeka na Ciebie.

- **Generuj okres** tworzy ręcznie należności miesiąca. Istniejące należności są pomijane, więc można to powtórzyć
  bezpiecznie. **Naliczenia składek** pokazują każde uruchomienie; **Cofnij** anuluje jego należności, które są
  jeszcze otwarte.
- **Pierwszy miesiąc: przekaż rodzinom ich kod płatnika.** Każda rodzina ma jeden stały kod płatnika; znajdzie go na
  stronie **Płatności** (`/club/payments`) w części **Zapłać przelewem**. Poproś, aby wpisywała go w tytule każdego
  przelewu, a jeśli płaci zleceniem stałym, dodała go do zlecenia i sprawdzała kwotę przy każdej zmianie opłaty.
  Przelewy bez kodu trafiają na zakładkę **Niedopasowane** na stronie **Wyciągi bankowe** i czekają na Ciebie.
- **Dodaj należność** dodaje pojedynczą należność, np. opłatę za turniej.
- Otwórz należność: **Zaksięguj wpłatę** zapisuje wpłatę otrzymaną jako **Gotówka** albo **Przelew**, a **Anuluj
  należność** anuluje ją z podaniem powodu. Płatność online można oddać przyciskiem **Zwróć**.
- **Eksportuj CSV** pobiera listę dla księgowości.

Należności **Bez płatnika** nie da się zapłacić: poproś administratora klubu o dodanie płatnika dziecka.

## Tydzień 3: wyciągi bankowe

Na stronie **Wyciągi bankowe** (`/backend/payments/bank`) wgraj plik z banku w części **Import wyciągu** (CSV lub
MT940, najwyżej 2 MB) i wybierz **Importuj**. Przelewy z kodem płatnika i dokładną kwotą są księgowane od razu, jeśli
włączone jest **Automatycznie księguj pewne dopasowania**. **Do potwierdzenia**: sprawdź dopasowanie i **Potwierdź**.
**Niedopasowane**: **Przypisz** płatnika albo **Pomiń** przelew, który nie jest składką. **Cofnij** odwraca decyzję.

## Tydzień 4: gotówka

Gotówkę przyjmujesz w telefonie z numerowanym pokwitowaniem na stronie **Przyjmij gotówkę** (`/club/cash`). Trenerzy
zbierają gotówkę w swoich grupach; gdy trener ją przekazuje, dostajesz powiadomienie: potwierdź je na stronie
**Przekazania do potwierdzenia** (`/club/cash-handovers`) albo w panelu na stronie **Gotówka do rozliczenia**
(`/backend/payments/cash-custody`) przyciskiem **Przyjmij rozliczenie**. Przelicz gotówkę, potem **Potwierdź** całe
przekazanie albo je **Odrzuć** i wpisz, co się nie zgadza; trener zobaczy powód.

W telefonie **Dziś** pokazuje **Przekazania do potwierdzenia** z liczbą czekających. Gdy przekazanie czeka dłużej niż
3 dni, pojawia się tam „Czeka ponad 3 dni”, a Ty i administrator klubu dostaniecie o nim jedno przypomnienie.

## Również Twoje

- **Zamówienia klubowe** (`/backend/payments/orders`): formularze zamówień strojów, **Nowy formularz zamówienia**,
  **Przypomnij wszystkim**.
- **Płatność online** (`/backend/payments/online`): własne klucze Stripe klubu; strona opisuje kroki, potem
  **Sprawdź i zapisz**.

## Poprawianie pomyłek

- Wpłata zaksięgowana na złą należność albo w złej kwocie, także gotówka przyjęta przez trenera: otwórz należność
  i przy wpłacie wybierz **Storno**. Powstaje zapis storna; sama wpłata zostaje w historii. Potem zaksięguj ją
  ponownie.
- Należność, której nie powinno być: **Anuluj należność** z podaniem powodu. Cały miesiąc naliczony przez pomyłkę:
  **Cofnij** w **Naliczeniach składek** anuluje należności tego uruchomienia, które są jeszcze otwarte.
- Przelew potwierdzony dla złego płatnika: na stronie **Wyciągi bankowe**, zakładka **Zaksięgowane**, wybierz
  **Cofnij**; jego wpłaty zostaną stornowane, a przelew wróci do zakładki **Do potwierdzenia**. Przelew pominięty
  przez pomyłkę: zakładka **Pominięte**, **Przywróć** przenosi go do **Niedopasowane**.
- Zły płatnik albo brak dziecka: poproś administratora klubu.

## Co widzą płacący

Opiekunowie widzą swoje należności na stronie **Płatności** (`/club/payments`): płacą online przyciskiem **Zapłać**
z kwotą (metodami, na które pozwalasz, gdy klucze Stripe są zapisane) albo wybierają **Zapłać przelewem**, gdzie
widzą konto klubu i swój kod płatnika do tytułu przelewu.

[Powrót do spisu](README.md) · [English version](../en/treasurer-first-month.md)
