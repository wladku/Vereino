import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { describe, it } from 'node:test'
import {
  MAX_STATEMENT_BYTES,
  MAX_STATEMENT_ENTRIES,
  decodeStatement,
  detectStatementFormat,
  foldText,
  mt940Details,
  parseAmount,
  parseCsvStatement,
  parseMt940Statement,
  parseStatement,
  parseStatementDate,
  readCsvRecords,
  resolveColumns,
  transferHash,
} from '../bank-statement.ts'

const bytes = (text) => new TextEncoder().encode(text)

describe('decodeStatement', () => {
  it('reads UTF-8 and drops a byte-order mark', () => {
    assert.equal(decodeStatement(bytes('﻿Data;Kwota')), 'Data;Kwota')
    assert.equal(decodeStatement(bytes('Łódź')), 'Łódź')
  })

  it('falls back to Windows-1250 for bytes that are not UTF-8', () => {
    // "Łódź" in Windows-1250.
    assert.equal(decodeStatement(new Uint8Array([0xa3, 0xf3, 0x64, 0x9f])), 'Łódź')
  })

  it('refuses binary content', () => {
    assert.equal(decodeStatement(new Uint8Array([0x25, 0x00, 0x50])), null)
  })
})

describe('detectStatementFormat', () => {
  it('tells MT940 from CSV', () => {
    assert.equal(detectStatementFormat(':20:STMT\n:25:PL123\n:61:2611031103C150,00NTRF'), 'mt940')
    assert.equal(detectStatementFormat('Data;Kwota\n2026-11-03;150'), 'csv')
    assert.equal(detectStatementFormat(':20:only a reference'), 'csv')
  })
})

describe('foldText', () => {
  it('folds case, diacritics and punctuation', () => {
    assert.equal(foldText('  Tytuł  OPERACJI / Żółć '), 'tytul operacji zolc')
    assert.equal(foldText('ŁUKASZ'), 'lukasz')
  })
})

describe('parseAmount', () => {
  for (const [raw, grosz] of [
    ['150', 15000],
    ['150,5', 15050],
    ['150.05', 15005],
    ['1 234,56', 123456],
    ['1 234,56', 123456],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['1,234', 123400],
    ['1.234.567', 123456700],
    ['-150,00', -15000],
    ['+80 PLN', 8000],
    ['80,00 zł', 8000],
    ['80 zl', 8000],
    ['150,00-', -15000],
    ['150,', 15000],
  ]) {
    it(`reads ${raw}`, () => {
      assert.equal(parseAmount(raw), grosz)
    })
  }

  for (const raw of ['', 'abc', ',50', '12,34,5', '1,2345', '1.23.4', '--5']) {
    it(`refuses ${raw}`, () => {
      assert.equal(parseAmount(raw), null)
    })
  }
})

describe('parseStatementDate', () => {
  for (const [raw, date] of [
    ['2026-11-03', '2026-11-03'],
    ['2026-11-03 12:30', '2026-11-03'],
    ['03.11.2026', '2026-11-03'],
    ['03-11-2026', '2026-11-03'],
    ['03/11/2026', '2026-11-03'],
    ['20261103', '2026-11-03'],
    [' 03.11.2026 ', '2026-11-03'],
  ]) {
    it(`reads ${raw}`, () => {
      assert.equal(parseStatementDate(raw), date)
    })
  }

  for (const raw of ['', 'Saldo', '2026-02-30', '31.02.2026', '2026/11/03']) {
    it(`refuses ${raw}`, () => {
      assert.equal(parseStatementDate(raw), null)
    })
  }
})

describe('readCsvRecords', () => {
  it('detects the delimiter and reads quoted fields', () => {
    assert.deepEqual(readCsvRecords('a;b;"c;d"\r\n1;"x ""y""";3\n'), [
      { line: 1, cells: ['a', 'b', 'c;d'] },
      { line: 2, cells: ['1', 'x "y"', '3'] },
    ])
    assert.deepEqual(readCsvRecords('a,b\n1,2'), [
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['1', '2'] },
    ])
    assert.deepEqual(readCsvRecords('a\tb\n1\t2')?.[1].cells, ['1', '2'])
  })

  it('keeps line numbers across quoted line breaks and skips blank lines', () => {
    assert.deepEqual(readCsvRecords('\n\na;b\r"multi\nline";2\n;\n3;4'), [
      { line: 3, cells: ['a', 'b'] },
      { line: 4, cells: ['multi\nline', '2'] },
      { line: 7, cells: ['3', '4'] },
    ])
  })

  it('takes the semicolon on a tie and ignores delimiters inside quotes', () => {
    assert.deepEqual(readCsvRecords('"a,b";c,d;e')?.[0].cells, ['a,b', 'c,d', 'e'])
  })

  it('reads a last field that ends with a delimiter', () => {
    assert.deepEqual(readCsvRecords('a;b\n1;'), [
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['1', ''] },
    ])
  })

  it('refuses an unclosed quote', () => {
    assert.equal(readCsvRecords('a;"b\n1;2'), null)
  })
})

describe('resolveColumns', () => {
  it('finds the columns by their known names', () => {
    assert.deepEqual(resolveColumns(['Data operacji', 'Kwota', 'Nadawca', 'Tytuł', 'Numer rachunku']), {
      date: 0,
      amount: 1,
      sender: 2,
      title: 3,
      account: 4,
    })
  })

  it('uses the mapping when given and never takes one column twice', () => {
    assert.deepEqual(
      resolveColumns(['Booked', 'Sum', 'Who', 'What'], { date: 'booked', amount: 'SUM', title: 'What' }),
      {
        date: 0,
        amount: 1,
        sender: -1,
        title: 3,
        account: -1,
      },
    )
    assert.partialDeepStrictEqual(resolveColumns(['Data', 'Data']), { date: 0, amount: -1 })
  })
})

describe('parseCsvStatement', () => {
  const csv = [
    'Rachunek: 12 3456;;;',
    'Data;Kwota;Nadawca;Tytuł;Rachunek',
    '2026-11-03;150,00;Anna Lis;GW-7K2M składka;PL61109010140000071219812874',
    '04.11.2026;-20,00;Sklep;Zakup;',
    'Saldo końcowe;1 000,00;;;',
    '05.11.2026;abc;X;Y;',
  ].join('\n')

  it('skips the preamble, reads the entries and reports unreadable lines', () => {
    const result = parseCsvStatement(csv)
    assert.deepEqual(result, {
      ok: true,
      format: 'csv',
      entries: [
        {
          line: 3,
          bookedOn: '2026-11-03',
          amount: 15000,
          counterpartyName: 'Anna Lis',
          counterpartyAccount: 'PL61109010140000071219812874',
          title: 'GW-7K2M składka',
        },
        {
          line: 4,
          bookedOn: '2026-11-04',
          amount: -2000,
          counterpartyName: 'Sklep',
          counterpartyAccount: '',
          title: 'Zakup',
        },
      ],
      unreadable: [5, 6],
      columnProfile: { date: 'Data', amount: 'Kwota', sender: 'Nadawca', title: 'Tytuł', account: 'Rachunek' },
    })
  })

  it('reads the optional columns as empty when absent and short rows as empty cells', () => {
    const result = parseCsvStatement('date,amount,title\n2026-11-03,10,"a\tb  c"\n2026-11-04,5')
    assert.deepEqual(result.ok && result.entries, [
      { line: 2, bookedOn: '2026-11-03', amount: 1000, counterpartyName: '', counterpartyAccount: '', title: 'a b c' },
      { line: 3, bookedOn: '2026-11-04', amount: 500, counterpartyName: '', counterpartyAccount: '', title: '' },
    ])
  })

  it('names the required columns a file lacks', () => {
    assert.deepEqual(parseCsvStatement('Data;Nadawca;Tytuł\n2026-11-03;A;B'), {
      ok: false,
      problem: 'columns_missing',
      missing: ['amount'],
    })
    assert.deepEqual(parseCsvStatement('x;y\nData;Tytuł\n1;2'), {
      ok: false,
      problem: 'columns_missing',
      missing: ['amount'],
    })
    assert.deepEqual(parseCsvStatement('Kwota\n1'), {
      ok: false,
      problem: 'columns_missing',
      missing: ['date', 'title'],
    })
  })

  it('applies the mapping', () => {
    const result = parseCsvStatement('Booked;Sum;What\n2026-11-03;10;x', {
      date: 'Booked',
      amount: 'Sum',
      title: 'What',
    })
    assert.deepEqual(result.ok && result.columnProfile, { date: 'Booked', amount: 'Sum', title: 'What' })
  })

  it('refuses malformed and empty text', () => {
    assert.deepEqual(parseCsvStatement('a;"b'), { ok: false, problem: 'format_unsupported' })
    assert.deepEqual(parseCsvStatement('\n;;\n'), { ok: false, problem: 'empty' })
  })
})

describe('mt940Details', () => {
  it('reads the Polish structured subfields', () => {
    assert.deepEqual(
      mt940Details('020~00VE02~20GW-7K2M skła~21dka listopad~32ANNA LIS~33 UL. POLNA~38PL61109010140000071219812874'),
      { title: 'GW-7K2M składka listopad', name: 'ANNA LIS UL. POLNA', account: '61109010140000071219812874' },
    )
    assert.deepEqual(mt940Details('<20Tytul<32Nadawca'), { title: 'Tytul', name: 'Nadawca', account: '' })
    assert.deepEqual(mt940Details('?20Title?30x'), { title: 'Title', name: '', account: '' })
  })

  it('takes unstructured details as the title', () => {
    assert.deepEqual(mt940Details('Składka\nlistopad'), { title: 'Składka listopad', name: '', account: '' })
  })
})

describe('parseMt940Statement', () => {
  const mt940 = [
    '{1:F01}',
    ':20:STMT',
    ':25:PL61109010140000071219812874',
    ':60F:C261031PLN1000,00',
    ':61:2611031103C150,00NTRFNONREF',
    ':86:020~20GW-7K2M składka~32ANNA LIS',
    ':61:261104D20,NTRF',
    ':86:Zakup',
    ':61:261105RC5,00NTRF',
    ':61:261106RD7,5NTRF',
    ':86:Zwrot',
    'z bankiem',
    ':61:BROKEN',
    ':62F:C261106PLN1130,00',
    '-',
    '-}',
  ].join('\r\n')

  it('reads every statement line with its details', () => {
    assert.deepEqual(parseMt940Statement(mt940), {
      ok: true,
      format: 'mt940',
      entries: [
        {
          line: 5,
          bookedOn: '2026-11-03',
          amount: 15000,
          counterpartyName: 'ANNA LIS',
          counterpartyAccount: '',
          title: 'GW-7K2M składka',
        },
        {
          line: 7,
          bookedOn: '2026-11-04',
          amount: -2000,
          counterpartyName: '',
          counterpartyAccount: '',
          title: 'Zakup',
        },
        { line: 9, bookedOn: '2026-11-05', amount: -500, counterpartyName: '', counterpartyAccount: '', title: '' },
        {
          line: 10,
          bookedOn: '2026-11-06',
          amount: 750,
          counterpartyName: '',
          counterpartyAccount: '',
          title: 'Zwrot z bankiem',
        },
      ],
      unreadable: [13],
      columnProfile: null,
    })
  })

  it('reports an impossible date as unreadable', () => {
    assert.partialDeepStrictEqual(parseMt940Statement(':20:X\n:61:261302C1,00NTRF'), { entries: [], unreadable: [2] })
  })
})

describe('parseStatement', () => {
  it('detects the format from the content', () => {
    assert.partialDeepStrictEqual(parseStatement(bytes('Data;Kwota;Tytuł\n2026-11-03;10;x')), {
      ok: true,
      format: 'csv',
    })
    assert.partialDeepStrictEqual(parseStatement(bytes(':20:X\n:61:261103C1,00NTRF')), { ok: true, format: 'mt940' })
  })

  it('takes the given format and mapping', () => {
    assert.partialDeepStrictEqual(parseStatement(bytes(':20:X\n:61:261103C1,00NTRF'), { format: 'csv' }), {
      ok: false,
      problem: 'columns_missing',
    })
    assert.partialDeepStrictEqual(
      parseStatement(bytes('D;A;T\n2026-11-03;10;x'), { columnProfile: { date: 'D', amount: 'A', title: 'T' } }),
      { ok: true },
    )
  })

  it('refuses empty, oversized, binary, unreadable and too long files', () => {
    assert.deepEqual(parseStatement(new Uint8Array()), { ok: false, problem: 'empty' })
    assert.deepEqual(parseStatement(bytes('  \n ')), { ok: false, problem: 'empty' })
    assert.deepEqual(parseStatement(new Uint8Array(MAX_STATEMENT_BYTES + 1).fill(65)), {
      ok: false,
      problem: 'too_large',
    })
    assert.deepEqual(parseStatement(new Uint8Array([1, 0, 2])), { ok: false, problem: 'format_unsupported' })
    assert.deepEqual(parseStatement(bytes('Data;Kwota;Tytuł\nSaldo;x;y')), { ok: false, problem: 'nothing_readable' })
    const rows = Array.from({ length: MAX_STATEMENT_ENTRIES + 1 }, (_, index) => `2026-11-03;${String(index + 1)};t`)
    assert.deepEqual(parseStatement(bytes(['Data;Kwota;Tytuł', ...rows].join('\n'))), {
      ok: false,
      problem: 'too_many_entries',
    })
  })
})

describe('transferHash', () => {
  const sha256Hex = (text) => createHash('sha256').update(text).digest('hex')
  const entry = (amount, title = 'x', counterpartyName = 'Anna Lis') => ({
    bookedOn: '2026-11-03',
    amount,
    counterpartyName,
    title,
    counterpartyAccount: 'PL 61 1090',
  })

  it('keeps the fingerprints the payments module stored before the move (#1952)', () => {
    assert.equal(
      transferHash('org', entry(100, 'GW-7K2M Składka'), sha256Hex),
      '026031d6e088bbee6a7ed1e01ee594ef5b1336dff237f2e10a8f1e03509cf8aa',
    )
    assert.equal(
      transferHash(
        '7f1c2a9e-0b4d-4c61-9a2e-3d5f8b6c1e70',
        entry(15000, 'Składka listopad – Łucja Żółć', 'Józef Kowalski'),
        sha256Hex,
      ),
      'ca51971e41a435e0e756fe923a608683b042829e459df88f33600fae024cfa93',
    )
  })

  it('digests the scope key and the folded transfer, joined by the unit separator', () => {
    let seen = ''
    const digest = transferHash('org', entry(100, 'GW-7K2M  Składka'), (text) => {
      seen = text
      return 'digest'
    })
    assert.equal(digest, 'digest')
    assert.equal(seen, ['org', '2026-11-03', '100', 'anna lis', 'gw 7k2m skladka', '611090'].join('\u001f'))
  })

  it('is the same for the same transfer and differs by scope and amount', () => {
    const base = transferHash('org', entry(100, 'GW-7K2M Składka'), sha256Hex)
    assert.equal(
      transferHash('org', { ...entry(100, 'gw 7k2m  skladka'), counterpartyAccount: '61-1090' }, sha256Hex),
      base,
    )
    assert.notEqual(transferHash('other', entry(100, 'GW-7K2M Składka'), sha256Hex), base)
    assert.notEqual(transferHash('org', entry(101, 'GW-7K2M Składka'), sha256Hex), base)
  })
})
