export type Currency = 'CZK' | 'EUR' | 'USD'

export type Account = {
  id: string
  name: string
  number: string
  balance: number
  currency: Currency
  kind: 'current' | 'savings'
}

export type Tx = {
  id: string
  accountId: string
  title: string
  subtitle: string
  amount: number
  currency: Currency
  when: string
  group: string
  letter: string
  badge: 'in' | 'out' | 'card'
  detail?: string
  mark?: 'bank'
}

// Nominal annual rates, ACT/365. A full week is balance × rate × 7 / 365.
// Crediting that each Wednesday is what turns the nominal rate into the APY below.
export const SAVINGS_CAP = 300_000
export const RATE_UP_TO_CAP = 0.032
export const RATE_ABOVE_CAP = 0.02
export const SAVINGS_DEPOSIT = 300_000
export const SAVINGS_TOP_UP = 200_000
export const INTEREST_TAX = 0.15

export function roundMoney(value: number) {
  return Math.round(value * 100 + 1e-8) / 100
}

/** Unrounded ACT/365 interest. The first 300k earns 3.20%, the rest 2.00%. */
function periodInterest(balance: number, days: number) {
  const base = Math.min(balance, SAVINGS_CAP)
  const extra = Math.max(0, balance - SAVINGS_CAP)
  return (base * RATE_UP_TO_CAP + extra * RATE_ABOVE_CAP) * days / 365
}

export function weeklyInterest(balance: number) {
  return roundMoney(periodInterest(balance, 7))
}

// Deposit landed Wednesday 23 Sep 2026. Interest accrues daily (ACT/365) and is
// credited every Wednesday for the seven days from the previous Wednesday through
// Tuesday. Saturday 10 Oct adds 200k after 3 days of that week (7–9 Oct) and those
// 200k earn on the remaining 4 days (10–13 Oct). Friday 23 Oct adds the second 200k.
// November and December each add one 200k incoming transfer (400k in total), on a
// random date, regenerated on every page load. The ledger runs through Saturday
// 26 Dec 2026, so the last posted credit is Wednesday 23 Dec.
export const MONTHLY_TOP_UP = 200_000
const LEDGER_TODAY = '2026-12-26'
const LAST_INTEREST_DAY = '2026-12-22' // Tuesday before the Wednesday 23 Dec credit

const WEEKDAYS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota']
const MONTH_GROUPS: Record<number, string> = { 9: 'Září', 10: 'Říjen', 11: 'Listopad', 12: 'Tento měsíc' }

type Day = { iso: string; when: string; group: string; weekday: number }

function dayInfo(iso: string): Day {
  const date = new Date(`${iso}T00:00:00Z`)
  const weekday = date.getUTCDay()
  const month = date.getUTCMonth() + 1
  return {
    iso,
    weekday,
    when: `${WEEKDAYS[weekday]} ${date.getUTCDate()}. ${month}.`,
    group: MONTH_GROUPS[month] ?? `${month}.`,
  }
}

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function randomInt(max: number) {
  return Math.floor(Math.random() * max)
}

type Deposit = { id: string; iso: string; amount: number; title: string; letter: string }

function randomMonthDeposits(month: number, lastDay: number): Deposit[] {
  const parts = [MONTHLY_TOP_UP]
  const sortedDays = [1 + randomInt(lastDay)]
  const mm = String(month).padStart(2, '0')
  return parts
    .map((amount, i) => ({ amount, day: sortedDays[i] }))
    .sort((a, b) => b.day - a.day)
    .map((part, i) => ({
      id: `s-topup-${month}-${i}`,
      iso: `2026-${mm}-${String(part.day).padStart(2, '0')}`,
      amount: part.amount,
      title: 'Vu Hoang Anh',
      letter: 'V',
    }))
}

const deposits: Deposit[] = [
  { id: 's-deposit', iso: '2026-09-23', amount: SAVINGS_DEPOSIT, title: 'Osobní', letter: 'O' },
  { id: 's-topup-10', iso: '2026-10-10', amount: SAVINGS_TOP_UP, title: 'Vu Hoang Anh', letter: 'V' },
  { id: 's-topup', iso: '2026-10-23', amount: SAVINGS_TOP_UP, title: 'Vu Hoang Anh', letter: 'V' },
  ...randomMonthDeposits(11, 30),
  ...randomMonthDeposits(12, Number(LEDGER_TODAY.slice(8, 10))),
]

type Credit = { iso: string; when: string; group: string; gross: number; tax: number }

function accrueSavings() {
  let balance = 0
  let pending = 0
  const credits: Credit[] = []

  for (let iso = '2026-09-23'; iso <= LEDGER_TODAY; iso = addDays(iso, 1)) {
    for (const deposit of deposits) if (deposit.iso === iso) balance = roundMoney(balance + deposit.amount)
    if (iso > LAST_INTEREST_DAY) continue
    pending += periodInterest(balance, 1)
    if (dayInfo(iso).weekday === 2) {
      const gross = roundMoney(pending)
      const tax = roundMoney(gross * INTEREST_TAX)
      const posted = dayInfo(addDays(iso, 1))
      credits.push({ iso: posted.iso, when: posted.when, group: posted.group, gross, tax })
      balance = roundMoney(balance + gross - tax)
      pending = 0
    }
  }

  const gross = roundMoney(credits.reduce((sum, item) => sum + item.gross, 0))
  const tax = roundMoney(credits.reduce((sum, item) => sum + item.tax, 0))
  return { credits, gross, tax, net: roundMoney(gross - tax), balance }
}

export const savingsInterest = accrueSavings()

export function weeklyApy(nominal: number) {
  return (1 + (nominal * 7) / 365) ** (365 / 7) - 1
}

export const savingsBalance = savingsInterest.balance

export const accounts: Account[] = [
  { id: 'osobni', name: 'Osobní', number: '1124433013/3030', balance: 206.12, currency: 'CZK', kind: 'current' },
  { id: 'eur', name: 'EUR', number: '1124433056/3030', balance: 0, currency: 'EUR', kind: 'current' },
  { id: 'usd', name: 'USD', number: '', balance: 0, currency: 'USD', kind: 'current' },
  { id: 'sporeni', name: 'Spořicí účet', number: '1124433048/3030', balance: savingsBalance, currency: 'CZK', kind: 'savings' },
]

export const currentAccounts = accounts.filter((a) => a.kind === 'current')

function interestTxs(credit: (typeof savingsInterest.credits)[number]): Tx[] {
  const key = credit.iso.replaceAll('-', '')
  return [
    {
      id: `s-int-${key}`,
      accountId: 'sporeni',
      title: 'Air Bank',
      subtitle: 'Kreditní úrok',
      detail: 'Peníze získané úročením tohoto účtu',
      amount: credit.gross,
      currency: 'CZK',
      when: credit.when,
      group: credit.group,
      letter: '',
      badge: 'in',
      mark: 'bank',
    },
    {
      id: `s-tax-${key}`,
      accountId: 'sporeni',
      title: 'Air Bank',
      subtitle: 'Daň z úroku',
      detail: 'Daň z peněz získaných úročením tohoto účtu',
      amount: -credit.tax,
      currency: 'CZK',
      when: credit.when,
      group: credit.group,
      letter: '',
      badge: 'out',
      mark: 'bank',
    },
  ]
}

// Newest first. On one day, incoming transfers sit above that day's interest and tax.
const savingsTxs: Tx[] = [
  ...deposits.map((deposit) => ({
    iso: deposit.iso,
    rank: 0,
    txs: [
      {
        id: deposit.id,
        accountId: 'sporeni',
        title: deposit.title,
        subtitle: 'Příchozí úhrada',
        amount: deposit.amount,
        currency: 'CZK',
        when: dayInfo(deposit.iso).when,
        group: dayInfo(deposit.iso).group,
        letter: deposit.letter,
        badge: 'in',
      } satisfies Tx,
    ],
  })),
  ...savingsInterest.credits.map((credit) => ({ iso: credit.iso, rank: 1, txs: interestTxs(credit) })),
]
  .sort((a, b) => (a.iso === b.iso ? a.rank - b.rank : a.iso < b.iso ? 1 : -1))
  .flatMap((entry) => entry.txs)

const savingsLedger = roundMoney(savingsTxs.reduce((sum, tx) => sum + tx.amount, 0))
if (savingsLedger !== savingsBalance) {
  throw new Error(`savings ledger ${savingsLedger} does not match balance ${savingsBalance}`)
}
for (const month of ['2026-11', '2026-12']) {
  const added = deposits.filter((deposit) => deposit.iso.startsWith(month)).reduce((sum, deposit) => sum + deposit.amount, 0)
  if (added !== MONTHLY_TOP_UP) throw new Error(`${month} deposits ${added} do not add up to ${MONTHLY_TOP_UP}`)
}

export const txs: Tx[] = [
  ...savingsTxs,
  { id: 't1', accountId: 'osobni', title: 'Spořicí účet', subtitle: 'Odchozí úhrada', amount: -300000, currency: 'CZK', when: 'Středa 23. 9.', group: 'Středa 23. 9.', letter: 'S', badge: 'out' },
  { id: 't2', accountId: 'osobni', title: 'Vu Hoang Anh', subtitle: 'Příchozí úhrada', amount: 150000, currency: 'CZK', when: 'Středa 23. 9.', group: 'Středa 23. 9.', letter: 'V', badge: 'in' },
  { id: 't3', accountId: 'osobni', title: 'Vu Hoang Anh', subtitle: 'Příchozí úhrada', amount: 150000, currency: 'CZK', when: 'Středa 23. 9.', group: 'Středa 23. 9.', letter: 'V', badge: 'in' },
  { id: 't4', accountId: 'osobni', title: 'GOPAY *IDNES', subtitle: 'Platba kartou', amount: -99, currency: 'CZK', when: 'Sobota 5. 9.', group: 'Sobota 5. 9.', letter: 'G', badge: 'card' },
  { id: 't5', accountId: 'osobni', title: 'Hoang Anh Vu', subtitle: 'Odchozí úhrada', amount: -20000, currency: 'CZK', when: 'Červenec', group: 'Červenec', letter: 'H', badge: 'out' },
  { id: 't6', accountId: 'osobni', title: 'Vu Hoang Anh', subtitle: 'Příchozí úhrada', amount: 20000, currency: 'CZK', when: 'Červenec', group: 'Červenec', letter: 'V', badge: 'in' },
  { id: 't7', accountId: 'osobni', title: 'Hoang Anh Vu', subtitle: 'Odchozí úhrada', amount: -72900, currency: 'CZK', when: 'Pondělí 13. 7.', group: 'Červenec', letter: 'H', badge: 'out' },
  { id: 't8', accountId: 'osobni', title: 'HOANG ANH VU', subtitle: 'Vklad hotovosti', amount: 73000, currency: 'CZK', when: 'Pondělí 13. 7.', group: 'Červenec', letter: 'H', badge: 'in' },
  { id: 't9', accountId: 'osobni', title: 'Spořicí účet', subtitle: 'Odchozí úhrada', amount: -150000, currency: 'CZK', when: 'Úterý 30. 6.', group: 'Červen', letter: 'S', badge: 'out' },
  { id: 't10', accountId: 'osobni', title: 'Vu Hoang Anh', subtitle: 'Příchozí úhrada', amount: 150000, currency: 'CZK', when: 'Úterý 30. 6.', group: 'Červen', letter: 'V', badge: 'in' },
  { id: 'e1', accountId: 'eur', title: 'Osobní', subtitle: 'Převod na Váš účet', amount: -3.13, currency: 'EUR', when: 'Neděle 1. 3.', group: 'Neděle 1. 3.', letter: 'O', badge: 'out' },
  { id: 'e2', accountId: 'eur', title: 'ZEN.COM UAB', subtitle: 'Platba kartou', amount: -1695, currency: 'EUR', when: 'Úterý 13. 2.', group: 'Únor 2024', letter: 'Z', badge: 'card' },
  { id: 'e3', accountId: 'eur', title: 'Andrea Lai', subtitle: 'Příchozí SEPA úhrada', amount: 1697, currency: 'EUR', when: 'Pondělí 12. 2.', group: 'Únor 2024', letter: 'A', badge: 'in' },
]

export function money(amount: number, currency: Currency, digits = 2) {
  const formatted = new Intl.NumberFormat('cs-CZ', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount)
  return `${formatted} ${currency}`
}

export function percent(rate: number, digits = 2) {
  const formatted = new Intl.NumberFormat('cs-CZ', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(rate * 100)
  return `${formatted} %`
}

export function signed(amount: number, currency: Currency) {
  const body = money(Math.abs(amount), currency)
  return amount > 0 ? body : amount < 0 ? `-${body.replace(currency, '').trim()} ${currency}` : body
}

export function groupTxs(list: Tx[]) {
  const groups: { label: string; items: Tx[]; plus: number; minus: number }[] = []
  for (const tx of list) {
    let g = groups.find((item) => item.label === tx.group)
    if (!g) {
      g = { label: tx.group, items: [], plus: 0, minus: 0 }
      groups.push(g)
    }
    g.items.push(tx)
    if (tx.amount >= 0) g.plus = roundMoney(g.plus + tx.amount)
    else g.minus = roundMoney(g.minus + tx.amount)
  }
  return groups
}
