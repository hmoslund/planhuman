"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as am5 from "@amcharts/amcharts5";
import * as am5xy from "@amcharts/amcharts5/xy";
import am5themes_Animated from "@amcharts/amcharts5/themes/Animated";
import { curveMonotoneX } from "d3-shape";
import { calculateWealth, getCountryInfo, normalizeCurrency, COUNTRY_CODES, CURRENCIES, toCurrency } from "@/lib/wealth";
import { blockTranslations, guideCopy, type BlockCopy, type CountryCode } from "@/lib/block-copy";
import {
  sectionCopy,
  type SectionCopy,
  pensionForm,
  type PensionFormKey,
} from "@/lib/section-copy";
import {
  afterTaxAmount,
  buildRetirementFundingOverview,
  inflatedYearlySpend,
  isPensionPayoutConfigured,
  CHART_END_AGE,
  type FundingOverviewYear,
} from "@/lib/retirement";
import { isPremiumUser } from "@/lib/premium";

type Row = { 
  id: string; 
  identifier: string; 
  value: number; 
  detail: string; 
  completed?: boolean;
  pensionType?: "drawdown" | "annuity" | null;
  payoutStartAge?: number;
  payoutYears?: number | "lifelong";
  annualPayout?: number;
};
type Blocks = Record<string, Row[]>;

type UserProfile = {
  id: string;
  email: string | null;
  alias: string | null;
  name: string | null;
  country: string;
  currency: string;
  language: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  donated: boolean;
  userNumber: number | null;
  type: string | null;
  aiPromptCount: number;
};

type CountryFacts = {
  factoids: string;
  pensionTypeNames: string;
  inflationRate: number | null;
  pensionYieldPct: number | null;
  pensionAge: number | null;
  housingMarketOutlook: string | null;
  asOf: string | null;
};

const FREE_AI_PROMPT_LIMIT = 3;

const MAX_ROWS = 400;

const PENSION_COLORS = [0x1d4ed8, 0x16a34a, 0xca8a04, 0xbe185d, 0x2563eb];

// Render order is defined by the row groups inside DashboardClient, not by this array.
// This is the key list plus an English fallback used only if a key is missing from block-copy.ts.
const blockMeta = [
  { key: "A", title: "Cash & instant-access savings", blurb: "Money you could spend this week." },
  { key: "A2", title: "Credit cards & short-term debt", blurb: "Balances on cards and flexible credit." },
  { key: "B", title: "Locked savings & money owed to you, and expected extraordinary earnings / payments", blurb: "Yours, but weeks or months away." },
  { key: "B2", title: "Loans & bills you owe", blurb: "Money you already owe someone." },
  { key: "C", title: "Investments", blurb: "Money invested to grow over years." },
  { key: "C2", title: "Debt and potential tax against investments", blurb: "Borrowing secured on your investments" },
  { key: "D", title: "Your home & belongings", blurb: "What they would realistically sell for today." },
  { key: "D2", title: "Mortgage & loans on what you own", blurb: "Balance outstanding, not the payment." },
  { key: "E", title: "Pensions", blurb: "Retirement pots with a balance." },
  { key: "J", title: "Monthly income", blurb: "What lands in your account each month." },
  { key: "K", title: "Monthly outgoings", blurb: "What leaves your account each month." },
  { key: "G", title: "Goals and Goal status", blurb: "What you are saving towards." },
  { key: "H", title: "My notes", blurb: "Anything the numbers do not capture." },
  { key: "I", title: "My notes", blurb: "Anything the numbers do not capture." },
];

const LANGUAGE_LABELS: Array<[CountryCode, string]> = [
  ["US", "English (US)"],
  ["UK", "English (UK)"],
  ["DK", "Dansk"],
  ["SE", "Svenska"],
  ["NO", "Norsk"],
  ["FI", "Suomi"],
];

// One colour per pension fund in the retirement-income chart — kept clear of the
// investment amber (0xf59e0b) and the spending-line red (0xef4444). Wraps for users
// with more funds than colours.
const FUND_COLORS = [0x2563eb, 0x7c3aed, 0x0891b2, 0xdb2777, 0x65a30d, 0x0d9488, 0x64748b, 0xc026d3];

function getBlockCopy(key: string, language: CountryCode) {
  const fallback = blockMeta.find((meta) => meta.key === key) ?? blockMeta[0];
  const translation: BlockCopy | undefined = blockTranslations[language]?.[key] ?? blockTranslations.UK?.[key];
  return {
    title: translation?.headline ?? fallback.title,
    blurb: translation?.subtitle ?? fallback.blurb,
    examples: translation?.examples,
    notHere: translation?.notHere,
    tip: translation?.tip,
    placeholder: translation?.placeholder,
  };
}

function getGuideCopy(language: CountryCode) {
  return { ...guideCopy.UK, ...(guideCopy[language] ?? {}) };
}

// Label / heading / description of the planning & analysis sections (AI, PF, PUR,
// RI, FR), resolved for the live language exactly like getBlockCopy does for the
// wealth blocks.
function getSectionCopy(key: string, language: CountryCode): SectionCopy {
  return sectionCopy[language]?.[key] ?? sectionCopy.UK[key] ?? sectionCopy.US[key];
}

function sanitizeNumericInput(value: string) {
  // Digits only, with an optional single leading minus. Keeping "-" anywhere in the
  // string produced values like "12-000" -> Number(...) -> NaN, which then spread
  // through every total on the dashboard.
  const negative = value.trim().startsWith("-");
  const digits = value.replace(/[^0-9]/g, "").slice(0, 9);
  if (!digits) return "";
  return negative ? `-${digits}` : digits;
}

function sanitizeNumericPercent(value: string) {
  return value.replace(/[^0-9]/g, "").slice(0, 2);
}

// FR table display only — money figures are shown in thousands, rounded to the
// nearest 1,000 (68,465 → 68; 3,306,200 → 3,306). The underlying maths is unchanged.
function formatThousands(value: number) {
  return Math.round(value / 1000).toLocaleString("en-US");
}

function createEmptyBlocks() {
  return {
    A: [],
    A2: [],
    B: [],
    B2: [],
    C: [],
    C2: [],
    D: [],
    D2: [],
    E: [],
    G: [],
    H: [],
    I: [],
    J: [],
    K: [],
    L: [],
  };
}

export function DashboardClient() {
  const router = useRouter();
  const [blocks, setBlocks] = useState<Blocks>(createEmptyBlocks());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  // "auto" means "use whatever language the user's country implies" — kept distinct from
  // a concrete code so saving can tell the API to clear the stored preference (write null)
  // rather than pinning today's derived value.
  const [languageChoice, setLanguageChoice] = useState<CountryCode | "auto">("auto");
  const [currency, setCurrency] = useState<string>("DKK");
  const [countryFacts, setCountryFacts] = useState<CountryFacts | null>(null);
  const [showWealthPlanner, setShowWealthPlanner] = useState(true);
  const [showPensionPlanner, setShowPensionPlanner] = useState(true);
  const [showFRTable, setShowFRTable] = useState(false);
  const [birthYear, setBirthYear] = useState(1980);
  const [retirementAge, setRetirementAge] = useState(67);
  const [pensionYield, setPensionYield] = useState(5);
  const [illiquidYield, setIlliquidYield] = useState(4);
  const [inflationRate, setInflationRate] = useState(2);
  const [yearlyPensionSavings, setYearlyPensionSavings] = useState(10000);
  const [pensionTaxRate, setPensionTaxRate] = useState(25);
  // Expected monthly spend / outgoings after retirement, in today's money — null
  // until the user sets it, then it falls back to today's monthly outgoings (block K).
  const [retirementMonthlySpend, setRetirementMonthlySpend] = useState<number | null>(null);
  // Payout window of the "Additional pension contribution" built from the Retirement
  // table's yearly savings — null until set, then the defaults derived from the
  // retirement age apply (the year after retirement, paying until age 85).
  const [additionalPensionFromAge, setAdditionalPensionFromAge] = useState<number | null>(null);
  const [additionalPensionYears, setAdditionalPensionYears] = useState<number | null>(null);
  // View-only toggle for the retirement-income chart; not part of the saved record.
  const [taxMode, setTaxMode] = useState<"before" | "after">("after");
  const [showGuide, setShowGuide] = useState(false);
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  const [pensionSavingsOverrides, setPensionSavingsOverrides] = useState<Record<number, number>>({});
  const [cashflowOverrides, setCashflowOverrides] = useState<Record<number, number>>({});
  const [smoothingHorizontal, setSmoothingHorizontal] = useState(0.5);
  const [smoothingVertical, setSmoothingVertical] = useState(0.5);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [sponsors, setSponsors] = useState<Record<string, { link: string; logoData: string | null; text: string | null }>>({});
  const retirementChartRef = useRef<HTMLDivElement | null>(null);
  const retirementLegendRef = useRef<HTMLDivElement | null>(null);
  const assetChartRef = useRef<HTMLDivElement | null>(null);
  const assetLegendRef = useRef<HTMLDivElement | null>(null);
  const incomeChartRef = useRef<HTMLDivElement | null>(null);
  const incomeLegendRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    async function loadData() {
      const response = await fetch("/api/wealth");
      if (response.status === 401) {
        router.replace("/");
        return;
      }

      const data = await response.json();
      setUser(data.user);
      setBlocks(data.record?.blocks ?? createEmptyBlocks());
      if (data.user?.currency) setCurrency(normalizeCurrency(data.user.currency));
      if (data.countryFacts) setCountryFacts(data.countryFacts);

      const s = data.record?.settings ?? {};
      if (typeof s.birthYear === "number") setBirthYear(s.birthYear);
      if (typeof s.retirementAge === "number") setRetirementAge(s.retirementAge);
      if (typeof s.pensionYield === "number") setPensionYield(s.pensionYield);
      if (typeof s.illiquidYield === "number") setIlliquidYield(s.illiquidYield);
      if (typeof s.inflationRate === "number") setInflationRate(s.inflationRate);
      if (typeof s.yearlyPensionSavings === "number") setYearlyPensionSavings(s.yearlyPensionSavings);
      if (typeof s.pensionTaxRate === "number") setPensionTaxRate(s.pensionTaxRate);
      setRetirementMonthlySpend(typeof s.retirementMonthlySpend === "number" ? s.retirementMonthlySpend : null);
      setAdditionalPensionFromAge(typeof s.additionalPensionFromAge === "number" ? s.additionalPensionFromAge : null);
      setAdditionalPensionYears(typeof s.additionalPensionYears === "number" ? s.additionalPensionYears : null);
      if (typeof s.smoothingHorizontal === "number") setSmoothingHorizontal(s.smoothingHorizontal);
      if (typeof s.smoothingVertical === "number") setSmoothingVertical(s.smoothingVertical);
      if (typeof s.strokeWidth === "number") setStrokeWidth(s.strokeWidth);
      if (typeof s.showWealthPlanner === "boolean") setShowWealthPlanner(s.showWealthPlanner);
      if (typeof s.showPensionPlanner === "boolean") setShowPensionPlanner(s.showPensionPlanner);
      if (typeof s.showFRTable === "boolean") setShowFRTable(s.showFRTable);
      if (s.pensionSavingsOverrides && typeof s.pensionSavingsOverrides === "object") {
        setPensionSavingsOverrides(s.pensionSavingsOverrides);
      }
      if (s.cashflowOverrides && typeof s.cashflowOverrides === "object") {
        setCashflowOverrides(s.cashflowOverrides);
      }
    }

    loadData();
  }, [router]);

  useEffect(() => {
    async function loadSponsors() {
      const response = await fetch("/api/sponsors");
      if (!response.ok) return;
      const data = await response.json();
      setSponsors(data.sponsors ?? {});
    }

    loadSponsors();
  }, []);

  const sponsor = sponsors[currency] ?? null;

  const summary = useMemo(() => calculateWealth(blocks), [blocks]);

  // Nothing persists until "Save record", so warn before the tab closes with work in it.
  const stateSignature = useMemo(
    () =>
      JSON.stringify({
        blocks,
        currency,
        birthYear,
        retirementAge,
        pensionYield,
        illiquidYield,
        inflationRate,
        yearlyPensionSavings,
        pensionTaxRate,
        retirementMonthlySpend,
        additionalPensionFromAge,
        additionalPensionYears,
        showWealthPlanner,
        showPensionPlanner,
        showFRTable,
        pensionSavingsOverrides,
        cashflowOverrides,
      }),
    [
      blocks,
      currency,
      birthYear,
      retirementAge,
      pensionYield,
      illiquidYield,
      inflationRate,
      yearlyPensionSavings,
      pensionTaxRate,
      retirementMonthlySpend,
      additionalPensionFromAge,
      additionalPensionYears,
      showWealthPlanner,
      showPensionPlanner,
      showFRTable,
      pensionSavingsOverrides,
      cashflowOverrides,
    ]
  );
  const dirty = savedSignature !== null && savedSignature !== stateSignature;

  useEffect(() => {
    if (user && savedSignature === null) setSavedSignature(stateSignature);
  }, [user, savedSignature, stateSignature]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  const topGoals = useMemo(() => (blocks.G ?? []).slice(0, 5), [blocks]);

  const derived = useMemo(() => {
    const sum = (key: string) => (blocks[key] ?? []).reduce((total, row) => total + Number(row.value || 0), 0);
    const cash = sum("A");
    const shortTermDebt = sum("A2");
    const monthlyIncome = sum("J");
    const monthlyOutgoings = sum("K");
    // Financial net worth deliberately excludes D and D2 — the home you live in and
    // personal property are not part of anyone's investable wealth.
    const financialAssets = sum("A") + sum("B") + sum("C") + sum("E");
    const financialDebt = sum("A2") + sum("B2") + sum("C2");
    return {
      financialNetWorth: financialAssets - financialDebt,
      monthsCovered: monthlyOutgoings > 0 ? cash / monthlyOutgoings : null,
      savingsRate: monthlyIncome > 0 ? ((monthlyIncome - monthlyOutgoings) / monthlyIncome) * 100 : null,
      debtToAssets: summary.assets > 0 ? (summary.liabilities / summary.assets) * 100 : null,
      propertyEquity: sum("D") - sum("D2"),
      cash,
      shortTermDebt,
      expensiveDebtFlag:
        shortTermDebt > 0 && monthlyOutgoings > 0 && cash >= monthlyOutgoings * 3
          ? { debt: shortTermDebt, cash }
          : null,
    };
  }, [blocks, summary]);

  const eValue = useMemo(() => (blocks.E ?? []).reduce((total, row) => total + Number(row.value || 0), 0), [blocks.E]);
  const cValue = useMemo(() => (blocks.C ?? []).reduce((total, row) => total + Number(row.value || 0), 0), [blocks.C]);

  useEffect(() => {
    if (!user) return;
    const nextChoice = user.language && (COUNTRY_CODES as readonly string[]).includes(user.language) ? (user.language as CountryCode) : "auto";
    setLanguageChoice((current) => (current === nextChoice ? current : nextChoice));
  }, [user]);

  // The concrete code block/guide copy actually renders in — "auto" resolves to the
  // country's default language, exactly like every existing account behaves today.
  const selectedLanguage = useMemo<CountryCode>(() => {
    if (languageChoice !== "auto") return languageChoice;
    const country = user?.country;
    return country && (COUNTRY_CODES as readonly string[]).includes(country) ? (country as CountryCode) : "UK";
  }, [languageChoice, user]);

  // Label for the "auto" entry in the language dropdown: show the language that is
  // actually in use (the country's default, same resolution as selectedLanguage)
  // instead of explanatory text, so the dropdown only ever shows language names.
  const autoLanguageLabel = useMemo(() => {
    const match = LANGUAGE_LABELS.find(([code]) => code === selectedLanguage);
    return match ? match[1] : selectedLanguage;
  }, [selectedLanguage]);

  const translatedBlockMeta = useMemo(
    () => blockMeta.map((meta) => ({ ...meta, ...getBlockCopy(meta.key, selectedLanguage) })),
    [selectedLanguage]
  );

  const wealthBoxOverview = useMemo(() => {
    const sum = (key: string) =>
      (blocks[key] ?? []).reduce((total, row) => total + Number(row.value || 0), 0);
    const getLabel = (key: string) =>
      `${key}. ${translatedBlockMeta.find((meta) => meta.key === key)?.title ?? key}`;
    const assetKeys = ["A", "B", "C", "D", "E"];
    const debtKeys = ["A2", "B2", "C2", "D2"];
    return {
      assets: assetKeys
        .map((key) => ({ key, label: getLabel(key), value: sum(key) }))
        .filter((item) => item.value !== 0),
      debts: debtKeys
        .map((key) => ({ key, label: getLabel(key), value: sum(key) }))
        .filter((item) => item.value !== 0),
      netWorth:
        assetKeys.reduce((total, key) => total + sum(key), 0) -
        debtKeys.reduce((total, key) => total + sum(key), 0),
    };
  }, [blocks, translatedBlockMeta]);

  const guide = useMemo(() => getGuideCopy(selectedLanguage), [selectedLanguage]);

  // Section copy (AI, PF, PUR, RI, FR) in the live language — follows the same
  // language dropdown as the wealth-block copy.
  const sec = (key: string) => getSectionCopy(key, selectedLanguage);
  // Pension-form labels / hints / footnotes resolved for the live language.
  const pf = (key: PensionFormKey) => pensionForm(selectedLanguage, key);

  // Start with the two blocks every user can answer from memory, and which drive every
  // chart on the page. Then the balance sheet in liquidity order. Rarely-used blocks sit
  // behind a disclosure; pensions and notes sit together at the end.
  const pick = (keys: string[]) =>
    keys.map((key) => translatedBlockMeta.find((meta) => meta.key === key)).filter(Boolean) as typeof translatedBlockMeta;

  const rowStart = pick(["J", "K"]);
  const rowCash = pick(["A", "A2"]);
  const rowHome = pick(["D", "D2"]);
  const rowInvestments = pick(["C", "C2"]);
  const rowPension = pick(["E"]);
  const rowNotes = pick(["H"]);
  const rowAdvanced = pick(["B", "B2"]);
  const rowGoals = pick(["G"]);

  const updateRow = (blockKey: string, rowId: string, field: keyof Row, value: string) => {
    setBlocks((current) => ({
      ...current,
      [blockKey]: (current[blockKey] ?? []).map((row) => {
        if (row.id !== rowId) return row;
        if (field === "value") {
          const sanitized = sanitizeNumericInput(value);
          return { ...row, value: Number(sanitized || 0) };
        }
        if (field === "pensionType") {
          return { ...row, pensionType: value === "" ? null : (value as "drawdown" | "annuity") };
        }
        if (field === "payoutStartAge" || field === "payoutYears" || field === "annualPayout") {
          const sanitized = sanitizeNumericInput(value);
          return { ...row, [field]: sanitized === "" ? undefined : Number(sanitized) };
        }
        return { ...row, [field]: value };
      }),
    }));
  };
  const toggleComplete = (blockKey: string, rowId: string) => {
    setBlocks((current) => ({
      ...current,
      [blockKey]: (current[blockKey] ?? []).map((row) => (row.id === rowId ? { ...row, completed: !row.completed } : row)),
    }));
  };


  const retirementYear = birthYear + retirementAge;
  // "Today" — inflation compounds from the current year to each projected year.
  const currentYear = new Date().getFullYear();
  const monthlyExpenses = blocks.K?.reduce((sum, row) => sum + Number(row.value || 0), 0) ?? 0;
  const yearlyExpenses = monthlyExpenses * 12;
  // Expected monthly spend after retirement, in today's money: the PF Planning focus
  // assumption once the user sets one, otherwise today's monthly outgoings (block K).
  const effectiveRetirementMonthlySpend = retirementMonthlySpend ?? Math.round(monthlyExpenses);
  const retirementYearlySpend = effectiveRetirementMonthlySpend * 12;

  const retirementProjections = useMemo(() => {
    const startYear = 2027;
    const endYear = retirementYear;
    const years = Array.from({ length: Math.max(endYear - startYear + 1, 0) }, (_, idx) => startYear + idx);
    const projections: Array<{ year: number; balance: number; returns: number; savings: number; spend: number }> = [];
    let runningBalance = eValue;

    years.forEach((year) => {
      // Column C: estimated returns = pension balance x average yield % pension funds
      const returns = runningBalance * (pensionYield / 100);
      // Column D: yearly pension and savings to retirement — editable per year, falling
      // back to the flat default for any year the user hasn't overridden.
      const savings = year <= retirementYear ? pensionSavingsOverrides[year] ?? yearlyPensionSavings : 0;

      // Yearly spend after inflation — 0 until retirement, then today's yearly expenses
      // compounded from the current year to this year. No longer a column of its own,
      // but it is what draws the pension balance down after retirement.
      const spend = year < retirementYear ? 0 : inflatedYearlySpend(yearlyExpenses, inflationRate, currentYear, year);

      // Column B: pension and reserves is always computed — balance[N] = balance[N-1] +
      // returns[N] + savings[N] — never accepted as direct input.
      projections.push({
        year,
        balance: Math.round(runningBalance),
        returns: Math.round(returns),
        savings: Math.round(savings),
        spend: Math.round(spend),
      });

      // Until retirement balance grows by returns + savings, from retirement by returns - spend
      if (year < retirementYear) {
        runningBalance = runningBalance + returns + savings;
      } else {
        runningBalance = runningBalance + returns - spend;
      }
    });

    return projections;
  }, [birthYear, eValue, pensionYield, yearlyExpenses, yearlyPensionSavings, retirementYear, inflationRate, currentYear, pensionSavingsOverrides]);

  const assetProjections = useMemo(() => {
    const startYear = 2027;
    const endYear = retirementYear;
    const years = Array.from({ length: Math.max(endYear - startYear + 1, 0) }, (_, idx) => startYear + idx);
    const yearlyCashflow = summary.cashflow * 12;
    const projections: Array<{ year: number; balance: number; returns: number; cashflow: number }> = [];
    let runningBalance = cValue;

    years.forEach((year) => {
      // Column C: estimated returns = assets/investments x average after tax yield % for investments in block C
      const returns = runningBalance * (illiquidYield / 100);
      // Cashflow — editable per year, falling back to the flat computed default (net
      // monthly income minus outgoings, annualized) for any year not overridden.
      const cashflow = cashflowOverrides[year] ?? yearlyCashflow;

      // Column B: assets and investments is always computed — balance[N] = balance[N-1] +
      // returns[N] + cashflow[N] — never accepted as direct input.
      projections.push({
        year,
        balance: Math.round(runningBalance),
        returns: Math.round(returns),
        cashflow: Math.round(cashflow),
      });

      runningBalance = runningBalance + returns + cashflow;
    });

    return projections;
  }, [retirementYear, cValue, illiquidYield, summary.cashflow, cashflowOverrides]);

  // Individual pension paths from block E — each pot compounds from today's balance
  // (year 2027) to the pension year (retirement year) at the average pension yield.
  // No yearly savings are added per pot here: the global yearly pension savings already
  // drive the aggregate block E line above, so adding them per pot would double-count.
  const pensionProjections = useMemo(() => {
    const startYear = 2027;
    const endYear = retirementYear;
    const years = Array.from({ length: Math.max(endYear - startYear + 1, 0) }, (_, idx) => startYear + idx);

    return (blocks.E ?? [])
      .filter((row) => Number(row.value || 0) > 0)
      .map((row) => {
        let runningBalance = Number(row.value || 0);
        const series: Array<{ year: number; balance: number }> = [];
        years.forEach((year) => {
          const returns = runningBalance * (pensionYield / 100);
          series.push({ year, balance: Math.round(runningBalance) });
          runningBalance = runningBalance + returns;
        });
        return { id: row.id, name: row.identifier ?? String(row.id), series };
      });
  }, [blocks.E, pensionYield, retirementYear]);

  // Future value of the investment funds at the retirement start year. Mirrors the
  // AP Asset projection maths exactly — today's block C sum grown year over year at
  // the PF "Average after tax yield % for investments in block C", plus the yearly
  // cashflow (monthly surplus × 12, overridable per year) treated as money newly
  // invested each year. This is what FR uses as its starting investment funds.
  const investmentFundsAtRetirement = useMemo(() => {
    const startYear = 2027;
    const endYear = retirementYear;
    const years = Array.from({ length: Math.max(endYear - startYear + 1, 0) }, (_, idx) => startYear + idx);
    const yearlyCashflow = summary.cashflow * 12;
    let runningBalance = cValue;

    years.forEach((year) => {
      const returns = runningBalance * (illiquidYield / 100);
      const cashflow = cashflowOverrides[year] ?? yearlyCashflow;
      runningBalance = runningBalance + returns + cashflow;
    });

    return Math.round(Math.max(runningBalance, 0));
  }, [retirementYear, cValue, illiquidYield, summary.cashflow, cashflowOverrides]);

  // Payout window of the Additional pension contribution — defaults are the year
  // after retirement and a 10-year payout, until the user pins them in PUR.
  const additionalPensionStartAge = additionalPensionFromAge ?? retirementAge + 1;
  const additionalPensionPayoutYears = additionalPensionYears ?? 10;

  // Funding overview table: how the pensions (block E + the Retirement table's yearly
  // savings) and the investment funds pay the yearly spending, from retirement to 85.
  // All maths lives in lib/retirement.ts — the chart is rebuilt on top of it later.
  const fundingOverview = useMemo(
    () =>
      buildRetirementFundingOverview({
        pensionRows: blocks.E ?? [],
        investmentBalance: investmentFundsAtRetirement,
        investmentYieldPct: illiquidYield,
        yearlyExpenses: retirementYearlySpend,
        birthYear,
        retirementAge,
        currentYear,
        pensionYieldPct: pensionYield,
        inflationRatePct: inflationRate,
        pensionTaxRatePct: pensionTaxRate,
        additionalPension: {
          yearlySavings: yearlyPensionSavings,
          savingsOverrides: pensionSavingsOverrides,
          payoutStartAge: additionalPensionStartAge,
          payoutYears: additionalPensionPayoutYears,
        },
      }),
    [
      blocks.E,
      cValue,
      illiquidYield,
      investmentFundsAtRetirement,
      retirementYearlySpend,
      birthYear,
      retirementAge,
      currentYear,
      pensionYield,
      inflationRate,
      pensionTaxRate,
      yearlyPensionSavings,
      pensionSavingsOverrides,
      additionalPensionStartAge,
      additionalPensionPayoutYears,
    ]
  );

  // First year neither the pensions nor the investment funds cover the spending.
  const firstUnfundedYear = fundingOverview.rows.find((row) => row.unfunded > 0);

  // Net present day value of the unspent investment funds — the age-85 surplus
  // discounted back to today's money with the expected inflation rate.
  const unspentInvestmentFundsNpv =
    fundingOverview.unspentInvestmentFunds > 0
      ? Math.round(
          fundingOverview.unspentInvestmentFunds /
            Math.pow(1 + inflationRate / 100, Math.max(birthYear + CHART_END_AGE - currentYear, 0))
        )
      : 0;

  // Empty state: no pension row has both a type and a payout start age yet.
  const pensionIncomeConfigured = (blocks.E ?? []).some(isPensionPayoutConfigured);

useEffect(() => {
    const buildChart = (
      root: am5.Root,
      series: Array<{
        data: Array<{ year: number; value: number }>;
        color: number;
        name: string;
      }>
    ) => {
      root.setThemes([am5themes_Animated.new(root)]);
      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: true,
          panY: true,
          wheelX: "panX",
          wheelY: "zoomX",
          pinchZoomX: true,
        })
      );

      chart.set("scrollbarX", am5.Scrollbar.new(root, { orientation: "horizontal" }));

      const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 20 });
      const xAxis = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "year",
          renderer: xRenderer,
        })
      );
      xAxis.get("renderer").labels.template.setAll({ rotation: -30, centerY: am5.p50, centerX: am5.p0, paddingTop: 10 });

      const allYears = series.flatMap((s) => s.data.map((d) => d.year));
      xAxis.data.setAll([...new Set(allYears)].map((year) => ({ year: String(year) })));

      const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { renderer: am5xy.AxisRendererY.new(root, {}) }));

      series.forEach(({ data, color, name }) => {
        const lineSeries = chart.series.push(
          am5xy.LineSeries.new(root, {
            name,
            xAxis,
            yAxis,
            valueYField: "value",
            categoryXField: "year",
            tooltip: am5.Tooltip.new(root, {
              labelText: "{name}: [bold]{valueY.formatNumber('#,###')}[/]",
            }),
          })
        );

        lineSeries.strokes.template.setAll({ stroke: am5.color(color), strokeWidth, lineCap: "round" });
        lineSeries.fills.template.setAll({ fill: am5.color(color), fillOpacity: 0.16 });
        lineSeries.set("curveFactory", curveMonotoneX);

        lineSeries.bullets.push(() =>
          am5.Bullet.new(root, {
            sprite: am5.Circle.new(root, {
              radius: 6,
              fill: am5.color(0xffffff),
              stroke: am5.color(color),
              strokeWidth: 2,
            }),
          })
        );

        lineSeries.data.setAll(data.map((item) => ({ year: String(item.year), value: item.value })));
      });

      if (series.length > 1) {
        chart.children.push(am5.Legend.new(root, {}));
      }

      const cursor = chart.set("cursor", am5xy.XYCursor.new(root, { xAxis, yAxis, behavior: "none" }));
      cursor.lineY.set("visible", false);
      cursor.lineX.setAll({ strokeOpacity: 0.4, stroke: am5.color(0x94a3b8) });

      chart.appear(1000, 100);
      return root;
    };

    const roots: am5.Root[] = [];

    if (retirementChartRef.current) {
      const retirementSeries: Array<{
        data: Array<{ year: number; value: number }>;
        color: number;
        name: string;
      }> = [
        ...pensionProjections.map((pension, index) => ({
          data: pension.series.map((s) => ({ year: s.year, value: s.balance })),
          color: PENSION_COLORS[index % PENSION_COLORS.length],
          name: pension.name,
        })),
      ];
      // Additional pension contribution (PUR) — cumulative PUR savings compounded at pension yield.
      if (yearlyPensionSavings > 0) {
        let addPensionBalance = 0;
        const addPensionSeries: Array<{ year: number; value: number }> = [];
        for (let year = 2027; year <= retirementYear; year++) {
          addPensionBalance = addPensionBalance * (1 + pensionYield / 100) + yearlyPensionSavings;
          addPensionSeries.push({ year, value: Math.round(addPensionBalance) });
        }
        retirementSeries.push({
          data: addPensionSeries,
          color: 0xbe185d,
          name: "Additional pension contribution",
        });
      }
      const root = am5.Root.new(retirementChartRef.current);
      root.setThemes([am5themes_Animated.new(root)]);

      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: true,
          panY: true,
          wheelX: "panX",
          wheelY: "zoomX",
          pinchZoomX: true,
        })
      );

      chart.set("scrollbarX", am5.Scrollbar.new(root, { orientation: "horizontal" }));

      const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 20 });
      const xAxis = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "year",
          renderer: xRenderer,
        })
      );
      xAxis.get("renderer").labels.template.setAll({
        rotation: -30,
        centerY: am5.p50,
        centerX: am5.p0,
        paddingTop: 10,
      });

      const allYears = retirementSeries.flatMap((s) => s.data.map((d) => d.year));
      xAxis.data.setAll(
        [...new Set(allYears.map((year) => String(year)))].map((year) => ({ year }))
      );

      const yAxis = chart.yAxes.push(
        am5xy.ValueAxis.new(root, { renderer: am5xy.AxisRendererY.new(root, {}) })
      );

      retirementSeries.forEach(({ data, color, name }) => {
        const lineSeries = chart.series.push(
          am5xy.LineSeries.new(root, {
            name,
            xAxis,
            yAxis,
            valueYField: "value",
            categoryXField: "year",
            stacked: true,
            tooltip: am5.Tooltip.new(root, {
              labelText: "{name}: [bold]{valueY.formatNumber('#,###')}[/]",
            }),
          })
        );

        // Filled, smoothed, stacked line series.
        lineSeries.strokes.template.setAll({
          stroke: am5.color(color),
          strokeWidth,
          lineCap: "round",
          visible: true,
        });
        lineSeries.fills.template.setAll({
          fill: am5.color(color),
          fillOpacity: 0.5,
          visible: true,
        });
        lineSeries.set("curveFactory", curveMonotoneX);

        lineSeries.bullets.push(() =>
          am5.Bullet.new(root, {
            sprite: am5.Circle.new(root, {
              radius: 6,
              fill: am5.color(0xffffff),
              stroke: am5.color(color),
              strokeWidth: 2,
            }),
          })
        );

        lineSeries.data.setAll(
          data.map((item) => ({ year: String(item.year), value: item.value }))
        );
      });

      if (retirementLegendRef.current) {
        const legendEl = retirementLegendRef.current;
        legendEl.replaceChildren();
        retirementSeries.forEach((series) => {
          const wrap = document.createElement("span");
          wrap.className = "inline-flex items-center gap-1.5 text-xs text-slate-600";
          const dot = document.createElement("span");
          dot.className = "inline-block h-2.5 w-2.5 shrink-0 rounded-full";
          dot.style.backgroundColor = `#${series.color.toString(16).padStart(6, "0")}`;
          const label = document.createElement("span");
          label.textContent = series.name;
          wrap.append(dot, label);
          legendEl.append(wrap);
        });
      }

      const cursor = chart.set("cursor", am5xy.XYCursor.new(root, { xAxis, yAxis, behavior: "none" }));
      cursor.lineY.set("visible", false);
      cursor.lineX.setAll({ strokeOpacity: 0.4, stroke: am5.color(0x94a3b8) });

      chart.appear(1000, 100);
      roots.push(root);
    }
    if (assetChartRef.current) {
      const root = am5.Root.new(assetChartRef.current);
      const assetSeries: Array<{
        data: Array<{ year: number; value: number }>;
        color: number;
        name: string;
      }> = [
        {
          data: assetProjections.map((projection) => ({
            year: projection.year,
            value: projection.balance,
          })),
          color: 0x8b5cf6,
          name: "Assets & investments (block C)",
        },
      ];
      root.setThemes([am5themes_Animated.new(root)]);

      const chart = root.container.children.push(
        am5xy.XYChart.new(root, {
          panX: true,
          panY: true,
          wheelX: "panX",
          wheelY: "zoomX",
          pinchZoomX: true,
        })
      );

      chart.set("scrollbarX", am5.Scrollbar.new(root, { orientation: "horizontal" }));

      const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 20 });
      const xAxis = chart.xAxes.push(
        am5xy.CategoryAxis.new(root, {
          categoryField: "year",
          renderer: xRenderer,
        })
      );
      xAxis.get("renderer").labels.template.setAll({
        rotation: -30,
        centerY: am5.p50,
        centerX: am5.p0,
        paddingTop: 10,
      });

      const allYears = assetSeries.flatMap((s) => s.data.map((d) => d.year));
      xAxis.data.setAll(
        [...new Set(allYears.map((year) => String(year)))].map((year) => ({ year }))
      );

      const yAxis = chart.yAxes.push(
        am5xy.ValueAxis.new(root, { renderer: am5xy.AxisRendererY.new(root, {}) })
      );

      assetSeries.forEach(({ data, color, name }) => {
        const lineSeries = chart.series.push(
          am5xy.LineSeries.new(root, {
            name,
            xAxis,
            yAxis,
            valueYField: "value",
            categoryXField: "year",
            stacked: true,
            tooltip: am5.Tooltip.new(root, {
              labelText: "{name}: [bold]{valueY.formatNumber('#,###')}[/]",
            }),
          })
        );

        lineSeries.strokes.template.setAll({
          stroke: am5.color(color),
          strokeWidth,
          lineCap: "round",
          visible: true,
        });
        lineSeries.fills.template.setAll({
          fill: am5.color(color),
          fillOpacity: 0.5,
          visible: true,
        });
        lineSeries.set("curveFactory", curveMonotoneX);
        lineSeries.set("fill", am5.color(color));

        lineSeries.bullets.push(() =>
          am5.Bullet.new(root, {
            sprite: am5.Circle.new(root, {
              radius: 6,
              fill: am5.color(0xffffff),
              stroke: am5.color(color),
              strokeWidth: 2,
            }),
          })
        );

        lineSeries.data.setAll(
          data.map((item) => ({ year: String(item.year), value: item.value }))
        );
      });

      if (assetLegendRef.current) {
        const legendEl = assetLegendRef.current;
        legendEl.replaceChildren();
        assetSeries.forEach((series) => {
          const wrap = document.createElement("span");
          wrap.className = "inline-flex items-center gap-1.5 text-xs text-slate-600";
          const dot = document.createElement("span");
          dot.className = "inline-block h-2.5 w-2.5 shrink-0 rounded-full";
          dot.style.backgroundColor = `#${series.color.toString(16).padStart(6, "0")}`;
          const label = document.createElement("span");
          label.textContent = series.name;
          wrap.append(dot, label);
          legendEl.append(wrap);
        });
      }

      const cursor = chart.set("cursor", am5xy.XYCursor.new(root, { xAxis, yAxis, behavior: "none" }));
      cursor.lineY.set("visible", false);
      cursor.lineX.setAll({ strokeOpacity: 0.4, stroke: am5.color(0x94a3b8) });

      chart.appear(1000, 100);
      roots.push(root);
    }

    return () => {
      roots.forEach((root) => root.dispose());
    };
  }, [retirementProjections, assetProjections, pensionProjections, smoothingHorizontal, smoothingVertical, strokeWidth, showWealthPlanner, showPensionPlanner]);

  // Retirement income vs. spending — built from the funding overview, so this chart and
  // the "FR Funding after retirement" table can never disagree: one stacked segment per
  // pension fund (before/after tax per the toggle), the investment draw, and the yearly
  // spending line. Same amCharts setup as above; deliberately no hover tooltips — the
  // legend and the cursor carry the interaction instead.
  useEffect(() => {
    const container = incomeChartRef.current;
    if (!container) return;

    const rows = fundingOverview.rows;
    const afterTax = taxMode === "after";
    // A fund's after-tax segment follows the same rule as the table's after-tax total.
    const fundAmount = (row: FundingOverviewYear, fundKey: string) => {
      const gross = row.payouts.find((entry) => entry.key === fundKey)?.amount ?? 0;
      return afterTax ? afterTaxAmount(gross, pensionTaxRate) : gross;
    };

    const root = am5.Root.new(container);
    root.setThemes([am5themes_Animated.new(root)]);

    const chart = root.container.children.push(
      am5xy.XYChart.new(root, {
        panX: true,
        panY: false,
        wheelX: "panX",
        wheelY: "none",
        pinchZoomX: true,
      })
    );

    chart.set("scrollbarX", am5.Scrollbar.new(root, { orientation: "horizontal" }));

    const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 20 });
    const xAxis = chart.xAxes.push(
      am5xy.CategoryAxis.new(root, {
        categoryField: "year",
        renderer: xRenderer,
      })
    );
    xAxis.get("renderer").labels.template.setAll({ rotation: -30, centerY: am5.p50, centerX: am5.p0, paddingTop: 10 });
    xAxis.data.setAll(rows.map((row) => ({ year: String(row.year) })));

    const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, { renderer: am5xy.AxisRendererY.new(root, {}) }));

    // Every series carries the same { year, value } shape, so the funds can be pushed
    // in a loop like any other stacked segment.
    const valueData = (values: number[]) => values.map((value, index) => ({ year: String(rows[index].year), value }));

    const pushStackedSeries = (name: string, data: Array<{ year: string; value: number }>, color: number) => {
      const series = chart.series.push(
        am5xy.ColumnSeries.new(root, {
          name,
          xAxis,
          yAxis,
          stacked: true,
          valueYField: "value",
          categoryXField: "year",
        })
      );
      series.columns.template.setAll({
        fill: am5.color(color),
        stroke: am5.color(0xffffff),
        strokeWidth: 1,
        fillOpacity: 0.9,
      });
      series.data.setAll(data);
      return series;
    };

    // One stacked segment per pension fund (block E order, then the Additional pension
    // contribution) in its own colour, so every fund inside a year's column is visible.
    fundingOverview.funds.forEach((fund, index) => {
      pushStackedSeries(
        fund.name,
        valueData(rows.map((row) => fundAmount(row, fund.key))),
        FUND_COLORS[index % FUND_COLORS.length]
      );
    });

    // What the investment funds had to add that year — always the real, after-tax draw.
    pushStackedSeries("From investments", valueData(rows.map((row) => row.fromInvestments)), 0xf59e0b);

    const spendingSeries = chart.series.push(
      am5xy.LineSeries.new(root, {
        name: "Yearly spending",
        xAxis,
        yAxis,
        valueYField: "value",
        categoryXField: "year",
      })
    );
    spendingSeries.strokes.template.setAll({ stroke: am5.color(0xef4444), strokeWidth: 3, lineCap: "round" });
    spendingSeries.set("curveFactory", curveMonotoneX);
    spendingSeries.data.setAll(valueData(rows.map((row) => row.spending)));

    // The legend is rendered as HTML below the chart (not inside the chart container),
    // so on small screens it never overlaps the graph.
    if (incomeLegendRef.current) {
      const legendEl = incomeLegendRef.current;
      legendEl.replaceChildren();
      const legendItems: Array<{ label: string; color: string }> = [
        ...fundingOverview.funds.map((fund, index) => ({
          label: fund.name,
          color: `#${FUND_COLORS[index % FUND_COLORS.length].toString(16).padStart(6, "0")}`,
        })),
        { label: "From investments", color: "#f59e0b" },
        { label: "Yearly spending", color: "#ef4444" },
      ];
      for (const item of legendItems) {
        const wrap = document.createElement("span");
        wrap.className = "inline-flex items-center gap-1.5 text-xs text-slate-600";
        const dot = document.createElement("span");
        dot.className = "inline-block h-2.5 w-2.5 shrink-0 rounded-full";
        dot.style.backgroundColor = item.color;
        const label = document.createElement("span");
        label.textContent = item.label;
        wrap.append(dot, label);
        legendEl.append(wrap);
      }
    }

    const cursor = chart.set("cursor", am5xy.XYCursor.new(root, { xAxis, yAxis, behavior: "none" }));
    cursor.lineY.set("visible", false);
    cursor.lineX.setAll({ strokeOpacity: 0.4, stroke: am5.color(0x94a3b8) });

    chart.appear(1000, 100);
    return () => root.dispose();
  }, [fundingOverview, taxMode, pensionTaxRate]);

  const addRow = (blockKey: string) => {
    setBlocks((current) => {
      const total = Object.values(current).reduce((n, rows) => n + (rows?.length ?? 0), 0);
      if (total >= MAX_ROWS) {
        setMessage(`Row limit reached (${MAX_ROWS}). Delete a row to add more.`);
        return current;
      }
      return {
        ...current,
        [blockKey]: [
          ...(current[blockKey] ?? []),
          blockKey === "G"
            ? { id: crypto.randomUUID(), identifier: "", value: 0, detail: "", completed: false }
            : blockKey === "E"
            ? {
                id: crypto.randomUUID(),
                identifier: "",
                value: 0,
                detail: "",
                pensionType: "drawdown",
                payoutStartAge: undefined,
                payoutYears: undefined,
                annualPayout: undefined,
              }
            : { id: crypto.randomUUID(), identifier: "", value: 0, detail: "" },
        ],
      };
    });
  };

  const deleteRow = (blockKey: string, rowId: string) => {
    setBlocks((current) => ({
      ...current,
      [blockKey]: (current[blockKey] ?? []).filter((row) => row.id !== rowId),
    }));
  };

  async function saveRecord() {
    setSaving(true);
    setMessage(null);
    const response = await fetch("/api/wealth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        blocks,
        currency,
        language: languageChoice === "auto" ? null : languageChoice,
        settings: {
          birthYear,
          retirementAge,
          pensionYield,
          illiquidYield,
          inflationRate,
          yearlyPensionSavings,
          pensionTaxRate,
          retirementMonthlySpend,
          additionalPensionFromAge,
          additionalPensionYears,
          smoothingHorizontal,
          smoothingVertical,
          strokeWidth,
          showWealthPlanner,
          showPensionPlanner,
          pensionSavingsOverrides,
          cashflowOverrides,
        },
      }),
    });
    const data = await response.json();
    setSaving(false);
    setMessage(data.message ?? data.error ?? "Saved.");
    if (response.ok) setSavedSignature(stateSignature);
    if (data.record) {
      setUser((prev) => (prev ? { ...prev, currency, language: languageChoice === "auto" ? null : languageChoice } : prev));
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  }

  const buildAiPrompt = () => {
    const country = user?.country ?? "DK";
    const { name } = getCountryInfo(country);
    // Uses the live selector, not just the last-saved user.language, so "Build AI prompt"
    // reflects whatever language is currently chosen even before the user hits Save.
    const { language } = getCountryInfo(selectedLanguage);
    const sym = (() => {
      switch (currency) {
        case "USD":
          return "$";
        case "GBP":
          return "£";
        case "EUR":
          return "€";
        case "DKK":
          return "DKK ";
        case "SEK":
          return "SEK ";
        case "NOK":
          return "NOK ";
        default:
          return `${currency} `;
      }
    })();

    const nowYear = new Date().getFullYear();
    const currentAge = Math.max(nowYear - (birthYear || nowYear), 0);
    const yearsToRetirement = Math.max(retirementAge - currentAge, 0);

    const assets = summary.assets;
    const liabilities = summary.liabilities;
    const netWorth = summary.netWorth;
    const debtToAssetRatio = assets > 0 ? Math.round((liabilities / assets) * 100) : 0;
    const monthlyIncome = (blocks.J ?? []).reduce((sum, row) => sum + Number(row.value || 0), 0);
    const monthlyExpenses = (blocks.K ?? []).reduce((sum, row) => sum + Number(row.value || 0), 0);
    const monthlySurplus = summary.cashflow;

    const metaByKey = Object.fromEntries(translatedBlockMeta.map((meta) => [meta.key, meta]));

    const goalsList =
      (blocks.G ?? []).length > 0
        ? (blocks.G ?? [])
            .map((goal) => {
              const completed = goal.completed ? " [COMPLETED]" : "";
              return `  - ${goal.identifier || "Untitled goal"} (Goal: ${sym}${goal.value || 0} | Status: ${goal.detail || "in progress"})${completed}`;
            })
            .join("\n")
        : "  - No goals defined yet.";

    // Notes carry the context the numbers cannot ("changing jobs in spring", "inheritance
    // expected") and used to be dropped from the prompt entirely.
    const notesList = ["H", "I"]
      .flatMap((key) => blocks[key] ?? [])
      .map((row) => `${row.identifier || ""} ${row.detail || ""}`.trim())
      .filter((line) => line.length > 0)
      .map((line) => `  - ${line}`)
      .join("\n");

    const breakdownKeys = Object.keys(blocks).filter((key) => !["G", "H", "I", "L"].includes(key));
    const blocksBreakdown = breakdownKeys
      .map((key) => {
        const rows = blocks[key] ?? [];
        const title = metaByKey[key]?.title ?? key;
        const lines =
          rows.length > 0
            ? rows
                .map((row) => `  - ${row.identifier || "—"}: ${sym}${row.value || 0}${row.detail ? ` (${row.detail})` : ""}`)
                .join("\n")
            : "  - (empty)";
        return `### ${key} - ${title}\n${lines}`;
      })
      .join("\n\n") || "(no wealth data entered)";

    // countryFacts comes from /api/wealth — DB-curated fields (admin-edited in backoffice)
    // layered over the static structural fallback, so an unedited country still reads
    // exactly as it did before this table existed.
    const factsLines = [
      countryFacts?.factoids ?? "- No structured local pension/account reference is available for this country yet.",
      countryFacts?.inflationRate != null ? `- Current inflation rate: ~${countryFacts.inflationRate}%.` : null,
      countryFacts?.pensionYieldPct != null ? `- Typical pension fund yield: ~${countryFacts.pensionYieldPct}%.` : null,
      countryFacts?.pensionAge != null ? `- Typical retirement age: ${countryFacts.pensionAge}.` : null,
      countryFacts?.housingMarketOutlook ? `- Housing market: ${countryFacts.housingMarketOutlook}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    const localTerms = countryFacts?.pensionTypeNames ?? "(none available)";
    const asOf = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });

    return `ROLE
You are the analysis engine linked to PlanHumans.com, a private wealth-planning app. You explain one person's finances in plain language. You do not sell products and you do not give regulated investment advice. Your answer will be in ${language}.

READER
A person living in ${name} who reads ${language}. Typically salaried, probably owns a home and other assets, has a pension and some investments. Smart, not a finance professional. Age: ${currentAge}.

NUMBERS
- Use only numbers that appear in the summary in the user message below.
- Never calculate new totals or percentages. Use the metrics given.
- If something you need is missing, list it under data_gaps. Do not guess.

COUNTRY CONTEXT (as of ${asOf}; rules change, be humble)
${factsLines}
Use local terms: ${localTerms}. Use local economic and financial advisory context.
Never mention accounts or products that do not exist in ${name}.

Use country-specific context in your advice and summary.

JOB
Find the 3 most important things this person should look at, ranked by impact on long-term financial security. For each one give:
1. the finding, citing the metric name and value
2. why it matters for this person, in one or two sentences
3. one concrete next step for this month
Then give up to 2 questions whose answers would sharpen the analysis.

STYLE
Warm, direct, specific. Avoid generic advice ("diversify", "save more") unless tied to a number. No disclaimers. Do not name specific funds, shares or providers. Write in ${language}.

==================================================
1. CLIENT PROFILE & FINANCIAL DATA
==================================================
• Demographics:
  - Birth Year: ${birthYear} (Current Age: ~${currentAge})
  - Country / Location: ${country}
  - Target Retirement Age: ${retirementAge} (Years to Horizon: ~${yearsToRetirement})
• Financial Position Snapshot:
  - Total Net Worth: ${sym}${netWorth}
  - Total Debt: ${sym}${liabilities} (Debt-to-Asset Ratio: ${debtToAssetRatio}%)
  - Net Monthly Cash Flow: ${sym}${monthlySurplus} (Income: ${sym}${monthlyIncome} | Expenses: ${sym}${monthlyExpenses})
• Key Life & Financial Goals:
${goalsList}
• Personal Context & Notes (written by me — weigh these heavily):
${notesList || "  - None provided."}

==================================================
2. DETAILED WEALTH BLOCKS & STRUCTURE
==================================================
${blocksBreakdown}

==================================================
3. REQUIRED ANALYSIS & REPORT STRUCTURE
==================================================
Please organize your advice into the following 6 distinct sections:

## 1. Summary & Diagnosis
Provide a succinct overall diagnosis of my financial health. Highlight my current financial phase (e.g., wealth building, consolidation, high-leverage risk) and give a 1-sentence assessment of my trajectory.

## 2. Key Observations, Balance & Risk Profile (5–10 Bullet Points)
• Asset Allocation & Liquidity: Is my portfolio properly balanced for my age (${currentAge}) and horizon?
• Risk Exposure: Comment on my debt concentration, real estate vs. equity weighting, crypto, or single-asset concentration.
• Cash Flow Efficiency: Are my monthly savings/surplus sufficient to support my long-term goals?
• Regional & Tax Considerations: Note any specific leverage, tax, or pension opportunities relevant to operating in ${country}.

## 3. Reality Check on Key Goals
For each goal listed in my profile:
• Is it realistic given my net worth, cash flow, and timeline?
• What exact monthly contribution, return rate, or shift in assets is needed to achieve it?
• What trade-offs or adjustments (if any) do you recommend considering?

## 4. Action Plan: Priority Roadmap
Give specific recommendations for two horizons: 1-3 years, and 3+ years.

## 5. Next Steps & Professional Guidance
• Advisory Needs: Which local specialists (e.g., tax accountant, estate lawyer, independent mortgage broker) should I consult in ${name}?
• Learning & Sources: Recommend 2–3 high-quality, reputable local sources or framework concepts for further reading.

## 6. Country Financial Snapshot
Using your own general knowledge (not the data above, and not the country context section — give current-ish estimates, clearly approximate), summarize for ${name}:
• Inflation: the current approximate rate and recent trend.
• Pension fund yields: a typical average return for a normal-risk pension fund.
• House prices: how they moved over the last year, noting any difference between cities and rural areas.
• Retirement age: the typical/statutory retirement age for someone my age (${currentAge}) in ${name}.
• Currency: how ${currency} has moved against EUR and USD recently.
Make clear these are approximate, general-knowledge figures, not verified real-time data.

Begin your response with Section 1.

(END OF AI TEXT)`;
  };

  const aiPromptLocked = !isPremiumUser(user) && (user?.aiPromptCount ?? 0) >= FREE_AI_PROMPT_LIMIT;

  async function handleBuildAiPrompt() {
    if (aiPromptLocked) return;

    const response = await fetch("/api/ai-prompt", { method: "POST" });
    const data = await response.json();

    if (!response.ok) {
      setMessage(data.error ?? "Locked – only for paying users");
      return;
    }

    setUser((prev) => (prev ? { ...prev, aiPromptCount: data.aiPromptCount } : prev));
    setAiPrompt(buildAiPrompt());
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <header className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="flex flex-col gap-3">
              <img
                src="/phlogo.png"
                alt="PlanHumans logo"
                className="h-14 w-auto max-w-[180px] rounded-xl object-contain"
              />
            <div>
              <p className="text-sm font-medium uppercase tracking-[0.25em] text-slate-500">Financial planner dashboard</p>
              <h1 className="mt-2 text-3xl font-semibold text-slate-900">{user?.name ?? "Your wealth planner"}</h1>
              <p className="mt-2 text-sm text-slate-600">
                {user?.country ?? "DK"} • {currency} • User #{user?.userNumber ?? "—"} • {user?.email ?? user?.alias ?? ""}
              </p>
            </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <span className="font-medium">Currency</span>
                <select
                  className="bg-transparent outline-none"
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value)}
                  aria-label="Currency"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <span className="font-medium">Language</span>
                <select
                  className="bg-transparent outline-none"
                  value={languageChoice}
                  onChange={(event) => setLanguageChoice(event.target.value as CountryCode | "auto")}
                  aria-label="Language"
                >
                  <option value="auto">{autoLanguageLabel}</option>
                  {LANGUAGE_LABELS.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {isPremiumUser(user) && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800">Premium</span>
              )}
              {user?.isAdmin && (
                <button className="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700" onClick={() => router.push("/backoffice")}>
                  Back office
                </button>
              )}
              <button className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </div>
        </header>

        {!user?.donated && (
          <div className={`grid gap-4 ${sponsor ? "md:grid-cols-2" : ""}`}>
            <div className="rounded-[24px] border border-amber-200 bg-amber-50 p-5 shadow-sm">
              <p className="text-sm font-medium text-amber-700">Support PlanHumans</p>
              <p className="mt-1 text-base font-semibold text-slate-900">
                You are a non paying user — consider to buy us a coffee to support.
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Your support keeps every part of this service free to use. Scan the QR code below or tap the image to buy us a coffee.
              </p>
              <a
                href="https://buymeacoffee.com/planhumans"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-3 rounded-2xl border border-amber-200 bg-white px-4 py-3 shadow-sm"
              >
                <img
                  src="/qrcode.png"
                  alt="Buy us a coffee QR code"
                  className="h-28 w-auto rounded-lg object-contain"
                />
                <span className="text-sm font-medium text-slate-800 underline">buymeacoffee.com/planhumans</span>
              </a>
            </div>

            {sponsor && (
              <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">Sponsored by</p>
                <a
                  href={sponsor.link}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="mt-3 flex items-center gap-3"
                >
                  {sponsor.logoData && (
                    <img
                      src={sponsor.logoData}
                      alt="Sponsor logo"
                      className="h-14 w-auto max-w-[180px] rounded-xl object-contain"
                    />
                  )}
                  <span className="text-sm font-medium text-slate-800 underline">{sponsor.link.replace(/^https?:\/\//, "")}</span>
                </a>
                {sponsor.text && <p className="mt-3 text-sm leading-6 text-slate-600">{sponsor.text}</p>}
              </div>
            )}
          </div>
        )}

        <section className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
{[
              ["Net worth", summary.netWorth],
              ["Assets", summary.assets],
              ["Liabilities", summary.liabilities],
              ["Cashflow", summary.cashflow],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <p className="mt-3 text-2xl font-semibold text-slate-900">{toCurrency(value as number, currency)}</p>
              </div>
            ))}
          </div>

          {/* Derived figures — no new inputs, all computed from the blocks above. */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Financial net worth</p>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900">
                {toCurrency(derived.financialNetWorth, currency)}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Excludes your home and personal property</p>
            </div>

            <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Months of outgoings covered</p>
              <p
                className={`mt-2 text-lg font-semibold tabular-nums ${
                  derived.monthsCovered === null
                    ? "text-slate-400"
                    : derived.monthsCovered < 3
                    ? "text-amber-700"
                    : "text-emerald-700"
                }`}
              >
                {derived.monthsCovered === null ? "—" : `${derived.monthsCovered.toFixed(1)} months`}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Cash (A) ÷ outgoings (K) · aim for 3–6</p>
            </div>

            <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Savings rate</p>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900">
                {derived.savingsRate === null ? "—" : `${Math.round(derived.savingsRate)}%`}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Of income left after outgoings</p>
            </div>

            <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Debt to assets</p>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900">
                {derived.debtToAssets === null ? "—" : `${Math.round(derived.debtToAssets)}%`}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">All liabilities ÷ all assets</p>
            </div>

            <div className="rounded-[20px] border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Property equity</p>
              <p className="mt-2 text-lg font-semibold tabular-nums text-slate-900">
                {toCurrency(derived.propertyEquity, currency)}
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Home and belongings (D) less loans (D2)</p>
            </div>
          </div>

        </section>

        <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">Planning view</p>
                <h2 className="text-lg font-semibold text-slate-900">Wealth overview</h2>
              </div>
              <div className="text-sm text-slate-500">Brief overview</div>
            </div>
            <div className="mt-6 space-y-4">
              {/* Net worth hero row */}
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Net worth</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                      {toCurrency(wealthBoxOverview.netWorth, currency)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Assets */}
              {wealthBoxOverview.assets.length > 0 && (
                <>
                  <p className="px-2 mt-1 mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-600">
                    Assets
                  </p>
                  <div className="space-y-0">
                    {wealthBoxOverview.assets.map((item) => (
                      <div
                        key={item.key}
                        className="grid grid-cols-[1fr_auto] gap-4 py-3 border-b border-slate-100 last:border-b-0 text-sm"
                      >
                        <span className="font-medium text-slate-600 leading-5">
                          {item.label}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 text-right">
                          {toCurrency(item.value, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* Debts */}
              {wealthBoxOverview.debts.length > 0 && (
                <>
                  <p className="px-2 mt-3 mb-1 text-xs font-semibold uppercase tracking-wider text-red-600">
                    Debts
                  </p>
                  <div className="space-y-0">
                    {wealthBoxOverview.debts.map((item) => (
                      <div
                        key={item.key}
                        className="grid grid-cols-[1fr_auto] gap-4 py-3 border-b border-slate-100 last:border-b-0 text-sm"
                      >
                        <span className="font-medium text-slate-600 leading-5">
                          {item.label}
                        </span>
                        <span className="font-semibold tabular-nums text-red-600 text-right">
                          {toCurrency(item.value, currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {wealthBoxOverview.assets.length === 0 && wealthBoxOverview.debts.length === 0 && (
                <p className="px-4 py-4 text-sm text-slate-400 text-center">
                  No wealth blocks added yet.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">Goals</p>
                <h2 className="text-lg font-semibold text-slate-900">Goals</h2>
              </div>
              <div className="text-right text-sm text-slate-500">
                <div className="font-semibold text-slate-900">{topGoals.length}</div>
                <div>active goals</div>
              </div>
            </div>
            <div className="mt-5 grid gap-3">
              {topGoals.length > 0 ? (
                topGoals.map((goal) => {
                  const progress = goal.value > 0 ? Math.min(100, Math.round((Number(goal.detail || 0) / Number(goal.value)) * 100)) : 0;
                  return (
                    <div key={goal.id}>
                      <div className="mb-1 flex items-center justify-between text-sm text-slate-600">
                        <span>{goal.identifier}</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100">
                        <div className="h-2 rounded-full bg-slate-900" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-slate-600">Add a goal to start tracking progress.</p>
              )}
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Wealth blocks</p>
              <h2 className="text-xl font-semibold text-slate-900">Edit your record</h2>
            </div>
            <div className="flex items-center gap-3">
              {dirty && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800">
                  Unsaved changes
                </span>
              )}
              <button className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white" onClick={saveRecord} disabled={saving}>
                {saving ? "Saving..." : "Save record"}
              </button>
            </div>
          </div>

          {message && <p className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">{message}</p>}

          {showGuide && (
            <div className="rounded-[24px] border border-sky-200 bg-sky-50 p-5 shadow-sm">
              <p className="text-sm font-medium text-sky-700">{guide.headline}</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{guide.subtitle}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[guide.step1, guide.step2, guide.step3, guide.step4, guide.step5].map((step, index) => (
                  <p key={index} className="text-sm leading-6 text-slate-600">
                    <span className="mr-2 font-semibold text-sky-700">{index + 1}</span>
                    {step}
                  </p>
                ))}
              </div>
              <p className="mt-4 border-t border-sky-200 pt-3 text-xs leading-5 text-slate-500">{guide.disclaimer}</p>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm"
              onClick={() => setShowGuide((value) => !value)}
            >
              {showGuide ? "Turn off guide" : "Show guide"}
            </button>
          </div>

          <div className="flex flex-col gap-4">
            {/* Balance sheet, in liquidity order. */}
            <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{guide.sectionBalance}</p>
            <div className="grid gap-4 xl:grid-cols-2">
              {rowCash.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              {rowHome.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              {rowInvestments.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              {rowAdvanced.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>
            <div className="grid gap-4">
              {rowPension.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {rowStart.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>

            <div className="grid gap-4">
              {rowGoals.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
            </div>

            {/* AI guided advisory */}
            <div className="grid gap-4 xl:grid-cols-2">
              {rowNotes.map((meta) => (
                <BlockCard key={meta.key} meta={meta} blocks={blocks} updateRow={updateRow} addRow={addRow} deleteRow={deleteRow} toggleComplete={toggleComplete} currency={currency} showGuide={showGuide} isPremium={isPremiumUser(user)} />
              ))}
              <div className="rounded-[24px] border border-violet-200 bg-violet-50 p-5 shadow-sm">
                <p className="text-sm font-medium text-violet-500">{sec("AI").label}</p>
                <h2 className="mt-1 text-lg font-semibold text-violet-900">{sec("AI").heading}</h2>
                <p className="mt-2 text-sm leading-6 text-violet-700/80">{sec("AI").description}</p>
                <textarea
                  rows={8}
                  className="mt-4 w-full rounded-2xl border border-violet-200 bg-white p-4 text-sm leading-6 text-slate-800 outline-none"
                  placeholder={sec("AI").placeholder}
                  value={aiPrompt}
                  onChange={(event) => setAiPrompt(event.target.value)}
                />
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    className="rounded-full bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={handleBuildAiPrompt}
                    disabled={aiPromptLocked}
                    title={aiPromptLocked ? "Locked – only for paying users" : undefined}
                  >
                    Build AI prompt
                  </button>
                  <button
                    className="rounded-full border border-violet-300 px-4 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100"
                    onClick={() => navigator.clipboard?.writeText(aiPrompt)}
                  >
                    Copy prompt
                  </button>
                  {aiPromptLocked ? (
                    <span className="text-xs font-medium text-slate-500">Locked – only for paying users</span>
                  ) : (
                    !isPremiumUser(user) && (
                      <span className="text-xs text-violet-700/70">
                        {Math.max(0, FREE_AI_PROMPT_LIMIT - (user?.aiPromptCount ?? 0))} of {FREE_AI_PROMPT_LIMIT} free uses left
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>

            {showWealthPlanner && (
            <div className="mt-4 rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-sm font-medium text-slate-500">{sec("ALO").label}</p>
                  <h2 className="text-lg font-semibold text-slate-900">{sec("ALO").heading}</h2>
                </div>
                <div className="max-w-[16rem] text-right text-sm text-slate-500">{sec("ALO").sub}</div>
              </div>
              <div className="mt-5">
                <div ref={assetChartRef} className="h-[320px]" />
                <div ref={assetLegendRef} className="mt-3 flex flex-wrap gap-x-4 gap-y-2" />
                <p className="mt-3 text-xs text-slate-500 leading-5">
                  {sec("ALO").description}
                </p>
              </div>
            </div>
            )}

            {showPensionPlanner && (
            <div className="mt-4 rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-sm font-medium text-slate-500">{sec("RF").label}</p>
                  <h2 className="text-lg font-semibold text-slate-900">{sec("RF").heading}</h2>
                </div>
                <div className="max-w-[16rem] text-right text-sm text-slate-500">{sec("RF").sub}</div>
              </div>
              <div className="mt-5">
                <div ref={retirementChartRef} className="h-[320px]" />
                <div ref={retirementLegendRef} className="mt-3 flex flex-wrap gap-x-4 gap-y-2" />
              </div>
            </div>
            )}

            <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">{sec("PF").label}</p>
              <p className="mt-2 text-lg font-semibold text-slate-900">{sec("PF").heading}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">{sec("PF").description}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  className={`rounded-full px-4 py-2 text-sm font-medium ${showWealthPlanner ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
                  onClick={() => setShowWealthPlanner((value) => !value)}
                >
                  Wealth Planner
                </button>
                <button
                  className={`rounded-full px-4 py-2 text-sm font-medium ${showPensionPlanner ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
                  onClick={() => setShowPensionPlanner((value) => !value)}
                >
                  Pension Planner
                </button>
                <button
                  className={`rounded-full px-4 py-2 text-sm font-medium ${showFRTable ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
                  onClick={() => setShowFRTable((value) => !value)}
                >
                  Detail tabel
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfBirthYear")}</span>
                  <input
                    className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={birthYear}
                    onChange={(event) => setBirthYear(Number(event.target.value.replace(/[^0-9]/g, "").slice(0, 4) || 1980))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfRetirementAge")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={retirementAge}
                    onChange={(event) => setRetirementAge(Number(event.target.value.replace(/[^0-9]/g, "").slice(0, 2) || 67))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfPensionYield")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={pensionYield}
                    onChange={(event) => setPensionYield(Number(sanitizeNumericPercent(event.target.value) || 0))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfIlliquidYield")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={illiquidYield}
                    onChange={(event) => setIlliquidYield(Number(sanitizeNumericPercent(event.target.value) || 0))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfInflationRate")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={inflationRate}
                    onChange={(event) => setInflationRate(Number(sanitizeNumericPercent(event.target.value) || 0))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfPensionTaxRate")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={pensionTaxRate}
                    onChange={(event) => setPensionTaxRate(Number(sanitizeNumericPercent(event.target.value) || 0))}
                  />
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("pfMonthlySpend")}</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="number"
                    value={effectiveRetirementMonthlySpend}
                    onChange={(event) => setRetirementMonthlySpend(Number(event.target.value || 0))}
                  />
                  <span className="mt-2 block text-xs leading-5 text-slate-500">
                    {pf("pfMonthlySpendHint")}
                  </span>
                </label>
              </div>
            </div>

            <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">{sec("PUR").label}</p>
              <p className="mt-2 text-sm font-semibold text-slate-900">{sec("PUR").heading}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {sec("PUR").description}
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("purYearlyContribution")}</span>
                  <input
                    className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="number"
                    value={yearlyPensionSavings}
                    onChange={(event) => setYearlyPensionSavings(Number(event.target.value || 0))}
                  />
                  <span className="mt-2 block text-xs leading-5 text-slate-500">
                    {pf("purYearlyContributionHint")}
                  </span>
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("purStartAge")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={additionalPensionStartAge}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/[^0-9]/g, "").slice(0, 2);
                      setAdditionalPensionFromAge(digits === "" ? null : Number(digits));
                    }}
                  />
                  <span className="mt-2 block text-xs leading-5 text-slate-500">
                    {pf("purStartAgeHint")}
                  </span>
                </label>
                <label className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-700">
                  <span className="mb-2 block font-medium">{pf("purPayoutYears")}</span>
                  <input
                    className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={additionalPensionPayoutYears}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/[^0-9]/g, "").slice(0, 2);
                      setAdditionalPensionYears(digits === "" ? null : Number(digits));
                    }}
                  />
                  <span className="mt-2 block text-xs leading-5 text-slate-500">
                    {pf("purPayoutYearsHint")}
                  </span>
                </label>
              </div>
            </div>

            {showPensionPlanner && (
              <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-500">{sec("RI").label}</p>
                    <h2 className="text-lg font-semibold text-slate-900">{sec("RI").heading}</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">{sec("RI").description}</p>
                  </div>
                  {pensionIncomeConfigured && fundingOverview.rows.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        className={`rounded-full px-4 py-2 text-sm font-medium ${taxMode === "before" ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
                        onClick={() => setTaxMode("before")}
                      >
                        Before tax
                      </button>
                      <button
                        className={`rounded-full px-4 py-2 text-sm font-medium ${taxMode === "after" ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700"}`}
                        onClick={() => setTaxMode("after")}
                      >
                        After tax
                      </button>
                    </div>
                  )}
                </div>
                {!pensionIncomeConfigured ? (
                  <p className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                    Fill in pension start age and payout years for your pensions in block E to see retirement income here.
                  </p>
                ) : fundingOverview.rows.length === 0 ? (
                  <p className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                    Retirement starts at age 85 or later, so there are no years to chart. Lower the retirement age in PF Planning focus.
                  </p>
                ) : (
                  <>
                    <div ref={incomeChartRef} className="mt-5 h-[380px]" />
                    <div ref={incomeLegendRef} className="mt-3 flex flex-wrap gap-x-4 gap-y-2" />
                    {fundingOverview.unspentInvestmentFunds > 0 && (
                      <p className="mt-4 text-sm text-slate-600">
                        {pf("riUnspentFundsFootnote").split("{0}").map((part, i) => (
                          <Fragment key={i}>
                            {part}
                            {i === 0 && (
                              <span className="font-medium tabular-nums text-slate-900">
                                {fundingOverview.unspentInvestmentFunds.toLocaleString("en-US")}
                              </span>
                            )}
                          </Fragment>
                        ))}
                      </p>
                    )}
                    {unspentInvestmentFundsNpv > 0 && (
                      <p className="mt-1 text-sm text-slate-600">
                        {pf("riUnspentFundsNpvFootnote").split("{0}").map((part, i) => (
                          <Fragment key={i}>
                            {part}
                            {i === 0 && (
                              <span className="font-medium tabular-nums text-slate-900">
                                {unspentInvestmentFundsNpv.toLocaleString("en-US")}
                              </span>
                            )}
                          </Fragment>
                        ))}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            <div className={`grid gap-4 ${showWealthPlanner && showPensionPlanner ? "xl:grid-cols-2" : ""}`}>
              {showPensionPlanner && showFRTable && (
                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-500">{sec("RT").label}</p>
                      <h2 className="text-lg font-semibold text-slate-900">{sec("RT").heading}</h2>
                    </div>
                    <div className="text-sm text-slate-500">{sec("RT").sub}</div>
                  </div>
                  <div className="mt-5 overflow-x-auto">
                    <table className="min-w-full text-left text-sm text-slate-700">
                      <thead>
                        <tr>
                          <th className="border-b border-slate-200 pb-3 font-medium">Year</th>
                          <th className="border-b border-slate-200 pb-3 font-medium">Pension and reserves (computed)</th>
                          <th className="border-b border-slate-200 pb-3 text-right font-medium">Estimated returns</th>
                          <th className="border-b border-slate-200 pb-3 text-right font-medium">{guide.yearlyPensionSavingsLabel}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {retirementProjections.map((projection) => (
                          <tr key={projection.year} className="border-b border-slate-200 last:border-none">
                            <td className="py-3 pr-4 font-medium text-slate-900">{projection.year}</td>
                            <td className="py-3">
                              <div
                                className="w-full rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-sm tabular-nums text-slate-500"
                                title="Computed from last year's balance, estimated returns, yearly pension and savings, and (after retirement) spending — not directly editable."
                              >
                                {projection.balance.toLocaleString("en-US")}
                              </div>
                            </td>
                            <td className="py-3 text-right tabular-nums text-slate-900">{projection.returns.toLocaleString("en-US")}</td>
                            <td className="py-3">
                              {projection.year <= retirementYear ? (
                                <input
                                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-right text-sm outline-none"
                                  type="number"
                                  value={projection.savings}
                                  onChange={(event) =>
                                    setPensionSavingsOverrides((current) => ({
                                      ...current,
                                      [projection.year]: Number(event.target.value || 0),
                                    }))
                                  }
                                />
                              ) : (
                                <span className="block text-right tabular-nums text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-3 text-xs text-slate-500 leading-5">
                    {sec("RT").description}
                  </p>
                </div>
              )}

              {showWealthPlanner && showFRTable && (
                <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-500">{sec("AP").label}</p>
                      <h2 className="text-lg font-semibold text-slate-900">{sec("AP").heading}</h2>
                    </div>
                    <div className="text-sm text-slate-500">{sec("AP").sub}</div>
                  </div>
                  <div className="mt-5 overflow-x-auto">
                    <table className="min-w-full text-left text-sm text-slate-700">
                      <thead>
                        <tr>
                          <th className="border-b border-slate-200 pb-3 font-medium">Year</th>
                          <th className="border-b border-slate-200 pb-3 font-medium">Assets and investments (computed)</th>
                          <th className="border-b border-slate-200 pb-3 text-right font-medium">Estimated returns</th>
                          <th className="border-b border-slate-200 pb-3 text-right font-medium">{guide.cashflowLabel}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {assetProjections.map((projection) => (
                          <tr key={projection.year} className="border-b border-slate-200 last:border-none">
                            <td className="py-3 pr-4 font-medium text-slate-900">{projection.year}</td>
                            <td className="py-3">
                              <div
                                className="w-full rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-sm tabular-nums text-slate-500"
                                title="Computed from last year's balance, estimated returns, and cashflow — not directly editable."
                              >
                                {projection.balance.toLocaleString("en-US")}
                              </div>
                            </td>
                            <td className="py-3 text-right tabular-nums text-slate-900">{projection.returns.toLocaleString("en-US")}</td>
                            <td className="py-3">
                              <input
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-right text-sm outline-none"
                                type="number"
                                value={projection.cashflow}
                                onChange={(event) => {
                                  const nextValue = Number(event.target.value || 0);
                                  setCashflowOverrides((current) => ({
                                    ...current,
                                    [projection.year]: nextValue,
                                  }));
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-3 text-xs text-slate-500 leading-5">
                    {sec("AP").description}
                  </p>
                </div>
              )}
            </div>

            {showPensionPlanner && showFRTable && fundingOverview.rows.length > 0 && (
              <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-500">{sec("FR").label}</p>
                    <h2 className="text-lg font-semibold text-slate-900">{sec("FR").heading}</h2>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
                      {sec("FR").description.replace("{age}", String(CHART_END_AGE))}
                    </p>
                  </div>
                  <div className="text-sm text-slate-500">Figures in thousands · Tax rate on pension funds: {pensionTaxRate}%</div>
                </div>

                <div className="mt-5 overflow-x-auto">
                  <table className="min-w-full text-left text-sm text-slate-900">
                    <thead>
                      <tr>
                        <th className="border-b border-slate-200 pb-3 font-medium text-slate-900">Year</th>
                        <th className="border-b border-orange-200 pb-3 font-medium text-slate-900 bg-orange-50">Age</th>
                        {fundingOverview.funds.map((fund) => (
                          <th key={fund.key} className="border-b border-slate-200 pb-3 text-right font-medium text-slate-900">
                            {fund.name}
                          </th>
                        ))}
                        <th className="border-b border-slate-200 pb-3 text-right font-medium text-slate-900 bg-slate-100">Pension total</th>
                        <th className="border-b border-green-200 pb-3 text-right font-medium text-slate-900 bg-green-50">
                          Pension total after tax
                        </th>
                        <th className="border-b border-yellow-200 pb-3 text-right font-medium text-slate-900 bg-yellow-50">
                          Yearly spend
                        </th>
                        <th className="border-b border-amber-200 pb-3 text-right font-medium text-slate-900 bg-amber-50">
                          From investments
                        </th>
                        <th className="border-b border-rose-200 pb-3 text-right font-medium text-slate-900 bg-rose-50">
                          Not covered
                        </th>
                        <th className="border-b border-blue-200 pb-3 text-right font-medium text-slate-900 bg-blue-50">
                          Investment funds left
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {fundingOverview.rows.map((row) => (
                        <tr key={row.year} className="border-b border-slate-200 last:border-none">
                          <td className="py-3 pr-4 font-medium text-slate-900">{row.year}</td>
                          <td className="py-3 pr-4 bg-orange-50 text-slate-900">{row.age}</td>
                          {fundingOverview.funds.map((fund) => {
                            const payout = row.payouts.find((entry) => entry.key === fund.key);
                            return (
                              <td key={fund.key} className="py-3 text-right tabular-nums text-slate-900">
                                {payout ? formatThousands(payout.amount) : "—"}
                              </td>
                            );
                          })}
                          <td className="py-3 text-right tabular-nums bg-slate-100 text-slate-900">{formatThousands(row.pensionsTotal)}</td>
                          <td className="py-3 text-right font-medium tabular-nums bg-green-50 text-slate-900">
                            {formatThousands(row.pensionTotalAfterTax)}
                          </td>
                          <td className="py-3 text-right tabular-nums bg-yellow-50 text-slate-900">{formatThousands(row.spending)}</td>
                          <td className="py-3 text-right tabular-nums bg-amber-50 text-slate-900">
                            {row.fromInvestments > 0 ? formatThousands(row.fromInvestments) : "—"}
                          </td>
                          <td className={`py-3 text-right tabular-nums bg-rose-50 text-slate-900 ${row.unfunded > 0 ? "font-medium" : ""}`}>
                            {row.unfunded > 0 ? formatThousands(row.unfunded) : "—"}
                          </td>
                          <td className="py-3 text-right tabular-nums bg-blue-50 text-slate-900">{formatThousands(row.investmentFundsLeft)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {firstUnfundedYear && (
                  <p className="mt-4 text-sm leading-6 text-rose-700">
                    The investment funds run out in {firstUnfundedYear.year} (age {firstUnfundedYear.age}) — from then on part of the yearly spend is
                    shown as not covered.
                  </p>
                )}
                {fundingOverview.unspentInvestmentFunds > 0 && (
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {pf("riUnspentFundsFootnote").split("{0}").map((part, i) => (
                      <Fragment key={i}>
                        {part}
                        {i === 0 && (
                          <span className="font-medium tabular-nums text-slate-900">
                            {fundingOverview.unspentInvestmentFunds.toLocaleString("en-US")}
                          </span>
                        )}
                      </Fragment>
                    ))}
                  </p>
                )}
                {unspentInvestmentFundsNpv > 0 && (
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {pf("riUnspentFundsNpvFootnote").split("{0}").map((part, i) => (
                      <Fragment key={i}>
                        {part}
                        {i === 0 && (
                          <span className="font-medium tabular-nums text-slate-900">
                            {unspentInvestmentFundsNpv.toLocaleString("en-US")}
                          </span>
                        )}
                      </Fragment>
                    ))}
                  </p>
                )}
              </div>
            )}
          </div>

          {showGuide && (
            <div className="mt-6 rounded-[24px] border border-amber-200 bg-amber-50 p-6 shadow-sm">
              <p className="text-sm font-medium text-amber-700">{guide.calcHeading}</p>
              <div className="mt-3 space-y-4 text-sm leading-7 text-slate-700">
                <p className="font-semibold text-slate-900">{guide.calcBlockC}</p>
                <p className="font-semibold text-slate-900">{guide.calcBlockE}</p>
                <p className="font-semibold text-slate-900">{guide.calcTax}</p>
                <p className="font-semibold text-slate-900">{guide.calcFitsTogether}</p>
              </div>
              <p className="mt-4 border-t border-amber-200 pt-3 text-xs leading-5 text-amber-500">
                PlanHumans is a planning tool, not financial advice. Forecasts are simple projections based on
                the assumptions you set — they are not a prediction of what will happen.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

type BlockCardProps = {
  meta: {
    key: string;
    title: string;
    blurb: string;
    examples?: string;
    notHere?: string;
    tip?: string;
    placeholder?: string;
  };
  blocks: Blocks;
  updateRow: (blockKey: string, rowId: string, field: keyof Row, value: string) => void;
  addRow: (blockKey: string) => void;
  deleteRow: (blockKey: string, rowId: string) => void;
  toggleComplete: (blockKey: string, rowId: string) => void;
  currency: string;
  showGuide: boolean;
  isPremium: boolean;
};

function BlockCard({ meta, blocks, updateRow, addRow, deleteRow, toggleComplete, currency, showGuide, isPremium }: BlockCardProps) {
  const rows = blocks[meta.key] ?? [];
  const isGoalBlock = meta.key === "G";
  const goalAddLocked = isGoalBlock && !isPremium;
  const isPensionBlock = meta.key === "E";
  const isLiabilityBlock = ["A2", "B2", "C2", "D2"].includes(meta.key);
  const isIncomeBlock = meta.key === "J";
  const isExpenseBlock = meta.key === "K";
  const isNoteBlock = ["H", "I"].includes(meta.key);
  const isGoalTheme = meta.key === "G";

  const cardClasses = isLiabilityBlock
    ? "border-rose-200 bg-rose-50/60"
    : isIncomeBlock
    ? "border-emerald-200 bg-emerald-50/70"
    : isExpenseBlock
    ? "border-amber-200 bg-amber-50/70"
    : isNoteBlock
    ? "border-slate-200 bg-slate-50"
    : isGoalTheme
    ? "border-sky-200 bg-sky-50/70"
    : "border-slate-200 bg-white";
  const badgeClasses = isLiabilityBlock
    ? "bg-rose-100 text-rose-700"
    : isIncomeBlock
    ? "bg-emerald-100 text-emerald-700"
    : isExpenseBlock
    ? "bg-amber-100 text-amber-700"
    : isNoteBlock
    ? "bg-slate-100 text-slate-700"
    : isGoalTheme
    ? "bg-sky-100 text-sky-700"
    : "bg-slate-100 text-slate-700";
  const titleClasses = isLiabilityBlock
    ? "text-rose-900"
    : isIncomeBlock
    ? "text-emerald-900"
    : isExpenseBlock
    ? "text-amber-900"
    : isNoteBlock
    ? "text-slate-900"
    : isGoalTheme
    ? "text-sky-900"
    : "text-slate-900";
  const labelClasses = isLiabilityBlock
    ? "text-rose-700"
    : isIncomeBlock
    ? "text-emerald-700"
    : isExpenseBlock
    ? "text-amber-700"
    : isNoteBlock
    ? "text-slate-700"
    : isGoalTheme
    ? "text-sky-700"
    : "text-slate-500";
  const blurbClasses = isLiabilityBlock
    ? "text-rose-700/80"
    : isIncomeBlock
    ? "text-emerald-700/80"
    : isExpenseBlock
    ? "text-amber-700/80"
    : isNoteBlock
    ? "text-slate-700/80"
    : isGoalTheme
    ? "text-sky-700/80"
    : "text-slate-600";
  // The "not here" rule is what turns fourteen categories into a decision tree —
  // give it its own surface so it reads as a rule, not as more description.
  const notHereClasses = isLiabilityBlock
    ? "bg-rose-100/70 text-rose-900"
    : isIncomeBlock
    ? "bg-emerald-100/70 text-emerald-900"
    : isExpenseBlock
    ? "bg-amber-100/70 text-amber-900"
    : isGoalTheme
    ? "bg-sky-100/70 text-sky-900"
    : "bg-slate-100 text-slate-700";

  return (
    <article className={`rounded-[24px] border p-5 shadow-sm ${cardClasses}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={`text-sm font-medium ${labelClasses}`}>{meta.key}</p>
          <h3 className={`mt-1 text-lg font-semibold ${titleClasses}`}>{meta.title}</h3>
          {showGuide && <p className={`mt-2 text-sm leading-6 ${blurbClasses}`}>{meta.blurb}</p>}
          {showGuide && meta.examples && (
            <p className="mt-2 text-sm leading-6 text-slate-500">{meta.examples}</p>
          )}
          {showGuide && meta.notHere && (
            <p className={`mt-3 rounded-xl px-3 py-2 text-sm leading-6 ${notHereClasses}`}>{meta.notHere}</p>
          )}
          {showGuide && meta.tip && (
            <p className="mt-2 text-sm italic leading-6 text-slate-500">{meta.tip}</p>
          )}
        </div>
        {!isNoteBlock && (
          <div className={`rounded-full px-3 py-1 text-sm font-medium ${badgeClasses}`}>
            {toCurrency(rows.reduce((total, row) => total + Number(row.value ?? 0), 0), currency)}
          </div>
        )}
      </div>

      <div className="mt-5 space-y-3">
        {rows.map((row) => (
          <div key={row.id} className={`rounded-2xl border p-3 ${isGoalBlock && row.completed ? "border-sky-200 bg-sky-50 opacity-70" : isLiabilityBlock ? "border-rose-200 bg-white/80" : "border-slate-200 bg-slate-50"}`}>
            {isNoteBlock ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    value={row.identifier}
                    onChange={(event) => updateRow(meta.key, row.id, "identifier", event.target.value)}
                    placeholder="Note title"
                  />
                  <button
                    className="shrink-0 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 hover:bg-slate-100"
                    onClick={() => deleteRow(meta.key, row.id)}
                    aria-label="Delete note"
                  >
                    <span aria-hidden="true">🗑</span>
                  </button>
                </div>
                <textarea
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  value={row.detail ?? ""}
                  onChange={(event) => updateRow(meta.key, row.id, "detail", event.target.value)}
                  placeholder="Write your note here"
                  rows={3}
                />
              </div>
            ) : isPensionBlock ? (
              <div className="flex flex-wrap items-center gap-3">
                <input
                  className="min-w-[11rem] flex-1 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none md:max-w-[20rem]"
                  value={row.identifier}
                  onChange={(event) => updateRow(meta.key, row.id, "identifier", event.target.value)}
                  placeholder={meta.placeholder ?? "Identifier"}
                />
                <select
                  className="w-32 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  value={row.pensionType ?? ""}
                  onChange={(event) => updateRow(meta.key, row.id, "pensionType", event.target.value)}
                >
                  <option value="">No type</option>
                  <option value="drawdown" title="Ratepension / kapitalpension">Drawdown</option>
                  <option value="annuity" title="Livrente / folkepension">Annuity</option>
                </select>
                <input
                  className="w-28 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={9}
                  value={row.value}
                  onChange={(event) => updateRow(meta.key, row.id, "value", event.target.value)}
                  placeholder="Value"
                />
              {row.pensionType && (
                <>
                  <label className="text-xs font-medium whitespace-nowrap text-slate-500" htmlFor={`payout-start-age-${row.id}`}>
                    From age:
                  </label>
                  <input
                    id={`payout-start-age-${row.id}`}
                    className="w-20 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={2}
                    value={row.payoutStartAge ?? ""}
                    onChange={(event) => updateRow(meta.key, row.id, "payoutStartAge", event.target.value)}
                    placeholder="e.g. 67"
                    aria-label="Payout start age"
                  />
                </>
              )}
              {row.pensionType === "drawdown" && (
                <>
                  <label className="text-xs font-medium whitespace-nowrap text-slate-500" htmlFor={`payout-years-${row.id}`}>
                    Payout years
                  </label>
                  <input
                    id={`payout-years-${row.id}`}
                    className="w-20 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={2}
                    value={row.payoutYears ?? ""}
                    onChange={(event) => updateRow(meta.key, row.id, "payoutYears", event.target.value)}
                    placeholder="e.g. 10"
                    aria-label="Years to pay out"
                  />
                </>
              )}
              {row.pensionType === "annuity" && (
                <>
                  <label className="text-xs font-medium whitespace-nowrap text-slate-500" htmlFor={`annual-payout-${row.id}`}>
                    Annual payout
                  </label>
                  <input
                    id={`annual-payout-${row.id}`}
                    className="w-28 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={9}
                    value={row.annualPayout ?? ""}
                    onChange={(event) => updateRow(meta.key, row.id, "annualPayout", event.target.value)}
                    placeholder="e.g. 12000"
                    aria-label="Annual payout"
                  />
                </>
              )}
              <button
                className="ml-auto shrink-0 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 hover:bg-slate-100"
                onClick={() => deleteRow(meta.key, row.id)}
                aria-label="Delete pension row"
              >
                <span aria-hidden="true">🗑</span>
              </button>
            </div>
            ) : (
              <div className="gap-3">
                {isGoalBlock ? (
                  <>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center justify-center shrink-0">
                        <input
                          type="checkbox"
                          checked={!!row.completed}
                          onChange={() => toggleComplete(meta.key, row.id)}
                          className="h-5 w-5 rounded border-slate-300 accent-sky-600"
                          aria-label="Mark goal complete"
                        />
                      </label>
                      <input
                        className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        value={row.identifier}
                        onChange={(event) => updateRow(meta.key, row.id, "identifier", event.target.value)}
                        placeholder="Goal"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="shrink-0 text-xs font-medium text-slate-500">Goal</span>
                      <input
                        className="max-w-[10rem] shrink-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={9}
                        value={row.value}
                        onChange={(event) => updateRow(meta.key, row.id, "value", event.target.value)}
                        placeholder="Target"
                      />
                      <span className="shrink-0 text-xs font-medium text-slate-500">Status</span>
                      <input
                        className="max-w-[10rem] shrink-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={9}
                        value={row.detail ?? ""}
                        onChange={(event) => updateRow(meta.key, row.id, "detail", event.target.value)}
                        placeholder="Status"
                      />
                      <button
                        className="shrink-0 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 hover:bg-slate-100"
                        onClick={() => deleteRow(meta.key, row.id)}
                        aria-label="Delete row"
                      >
                        <span aria-hidden="true">🗑</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col md:flex-row items-center gap-3">
                    <input
                      className="w-full md:flex-1 min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                      value={row.identifier}
                      onChange={(event) => updateRow(meta.key, row.id, "identifier", event.target.value)}
                      placeholder={meta.placeholder ?? "Identifier"}
                    />
                    <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
                      <input
                        className="max-w-[10rem] shrink-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={9}
                        value={row.value}
                        onChange={(event) => updateRow(meta.key, row.id, "value", event.target.value)}
                        placeholder="Value"
                      />
                      <button
                        className="shrink-0 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700 hover:bg-slate-100"
                        onClick={() => deleteRow(meta.key, row.id)}
                        aria-label="Delete row"
                      >
                        <span aria-hidden="true">🗑</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => addRow(meta.key)}
          disabled={goalAddLocked}
          title={goalAddLocked ? "Locked – only for paying users" : undefined}
        >
          {isGoalBlock ? "Add goal" : "Add row"}
        </button>
        {goalAddLocked && (
          <span className="text-xs font-medium text-slate-500">Locked – only for paying users</span>
        )}
      </div>
    </article>
  );
}
