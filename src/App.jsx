import React, { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const FMP_API_KEY = "t8WeUiY3ezpaZH6fzgSg0Q0eEVIz4pPH";

const CHARTS = [
  ["revenue", "Revenue", "currency"],
  ["netIncome", "Net Income", "currency"],
  ["eps", "EPS", "number"],
  ["grossMargin", "Gross Margin", "percent"],
  ["operatingCashFlow", "Operating Cash Flow", "currency"],
  ["freeCashFlow", "Free Cash Flow", "currency"],
  ["returnOnAssets", "Return on Assets", "percent"],
  ["returnOnEquity", "Return on Equity", "percent"],
  ["debtToEquity", "Debt / Equity", "ratio"],
];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function fmt(value, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function compact(value) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

function sanitizeTicker(value) {
  let out = "";
  for (const ch of value.toUpperCase()) {
    const isLetter = ch >= "A" && ch <= "Z";
    const isDigit = ch >= "0" && ch <= "9";
    const isSymbol = ch === "." || ch === "-";
    if (isLetter || isDigit || isSymbol) out += ch;
  }
  return out;
}

function sanitizeNumeric(value, allowDecimal) {
  let out = "";
  let hasDot = false;
  for (const ch of value) {
    if (ch >= "0" && ch <= "9") out += ch;
    if (allowDecimal && ch === "." && !hasDot) {
      out += ch;
      hasDot = true;
    }
  }
  if (out === ".") return "0.";
  return out;
}

function splitParts(line) {
  return line
    .split(",").join(" ")
    .split(":").join(" ")
    .split(" ")
    .filter(Boolean);
}

function parseManualEps(text) {
  return text
    .split(String.fromCharCode(10))
    .map((line) => line.trim())
    .filter(Boolean)
    .map(splitParts)
    .filter((parts) => parts.length >= 2)
    .map((parts) => ({ yearEnd: String(parts[0]), eps: Number(parts[1]) }))
    .filter((row) => row.yearEnd && Number.isFinite(row.eps))
    .sort((a, b) => String(a.yearEnd).localeCompare(String(b.yearEnd)))
    .slice(-10);
}

function applyEpsRows(rows, setPastEPS, setPresentEPS, setYearsToCompound, setRows) {
  setRows(rows);
  if (rows.length >= 2) {
    setPastEPS(String(Number(rows[0].eps.toFixed(2))));
    setPresentEPS(String(Number(rows[rows.length - 1].eps.toFixed(2))));
    setYearsToCompound(String(Math.max(rows.length - 1, 1)));
  }
}

async function fetchJson(url, signal) {
  const response = await fetch(url, { signal });
  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message = data && typeof data === "object" && data["Error Message"]
      ? data["Error Message"]
      : typeof data === "string" && data
        ? data
        : "HTTP " + response.status;
    throw new Error(url.split("?")[0].split("/").pop() + " failed (" + response.status + "): " + message);
  }

  return data;
}

function buildHistory(incomeRows, cashRows, balanceRows) {
  const cashMap = new Map();
  const balanceMap = new Map();

  for (const row of cashRows) {
    cashMap.set(String(row && row.date ? row.date : ""), row);
  }

  for (const row of balanceRows) {
    balanceMap.set(String(row && row.date ? row.date : ""), row);
  }

  return incomeRows
    .map((row) => {
      const yearEnd = String(row && (row.date || row.calendarYear) ? row.date || row.calendarYear : "");
      const year = Number(String(yearEnd).slice(0, 4));
      const cash = cashMap.get(yearEnd) || {};
      const balance = balanceMap.get(yearEnd) || {};

      const revenue = num(row && row.revenue);
      const grossProfit = num(row && row.grossProfit);
      const grossProfitRatio = num(row && row.grossProfitRatio);
      const netIncome = num(row && row.netIncome);
      const eps = num(row && row.eps);
      const operatingCashFlow = num(cash.operatingCashFlow);
      const freeCashFlow = num(cash.freeCashFlow);
      const totalAssets = num(balance.totalAssets);
      const totalEquity = num(balance.totalStockholdersEquity);
      const totalDebt = num(balance.totalDebt);
      const shortTermDebt = num(balance.shortTermDebt);
      const longTermDebt = num(balance.longTermDebt);
      const currency = String(row && row.reportedCurrency ? row.reportedCurrency : "");

      if (!yearEnd || !Number.isFinite(eps) || !Number.isFinite(year) || year > 2024) return null;

      const grossMargin = Number.isFinite(grossProfitRatio)
        ? grossProfitRatio * 100
        : Number.isFinite(revenue) && Number.isFinite(grossProfit) && revenue !== 0
          ? grossProfit / revenue * 100
          : null;

      const combinedDebt = Number.isFinite(totalDebt)
        ? totalDebt
        : (Number.isFinite(shortTermDebt) ? shortTermDebt : 0) + (Number.isFinite(longTermDebt) ? longTermDebt : 0);

      const returnOnAssets = Number.isFinite(netIncome) && Number.isFinite(totalAssets) && totalAssets !== 0
        ? netIncome / totalAssets * 100
        : null;

      const returnOnEquity = Number.isFinite(netIncome) && Number.isFinite(totalEquity) && totalEquity !== 0
        ? netIncome / totalEquity * 100
        : null;

      const debtToEquity = Number.isFinite(combinedDebt) && Number.isFinite(totalEquity) && totalEquity !== 0
        ? combinedDebt / totalEquity
        : null;

      return {
        yearEnd,
        revenue,
        netIncome,
        eps,
        grossMargin,
        operatingCashFlow,
        freeCashFlow,
        returnOnAssets,
        returnOnEquity,
        debtToEquity,
        currency,
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(a.yearEnd).localeCompare(String(b.yearEnd)))
    .slice(-10);
}

function Field(props) {
  const { label, hint, value, onChange, suffix, placeholder, allowDecimal = true, readOnly = false } = props;

  return (
    <label className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-slate-800">{label}</span>
        {suffix ? <span className="text-xs text-slate-400">{suffix}</span> : null}
      </div>
      {hint ? <p className="mb-3 text-xs leading-5 text-slate-500">{hint}</p> : null}
      <input
        type="text"
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        inputMode={allowDecimal ? "decimal" : "numeric"}
        onChange={(e) => {
          if (!readOnly) onChange(sanitizeNumeric(e.target.value, allowDecimal));
        }}
        className={"w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none " + (readOnly ? "bg-slate-50 text-slate-600" : "focus:border-slate-400")}
      />
    </label>
  );
}

function getLatestMetricValue(data, key) {
  for (let i = data.length - 1; i >= 0; i -= 1) {
    const value = Number(data[i] && data[i][key]);
    if (Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function getPassedLabel(dataKey, latestValue) {
  if (!Number.isFinite(latestValue)) return null;
  if (dataKey === "returnOnAssets") return latestValue > 7 ? "Passed" : null;
  if (dataKey === "returnOnEquity") return latestValue > 15 ? "Passed" : null;
  if (dataKey === "grossMargin") return latestValue > 40 ? "Passed" : null;
  if (dataKey === "debtToEquity") return latestValue < 0.5 ? "Passed" : null;
  return null;
}

function MetricChart(props) {
  const { title, dataKey, data, type, currency } = props;

  const tickFormatter = (value) => {
    if (type === "percent") return Math.round(value) + "%";
    if (type === "ratio") return fmt(value, 1);
    if (type === "currency") return compact(value);
    return fmt(value, 1);
  };

  const latestValue = getLatestMetricValue(data, dataKey);
  const passedLabel = getPassedLabel(dataKey, latestValue);

  const tooltipFormatter = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    if (type === "percent") return fmt(n) + "%";
    if (type === "ratio") return fmt(n);
    if (type === "currency") return currency && currency !== "—" ? currency + " " + compact(n) : compact(n);
    return fmt(n);
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">Past 10 annual periods</p>
        </div>
        {passedLabel ? (
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
            {passedLabel}
          </span>
        ) : null}
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="year" tick={{ fontSize: 12 }} />
            <YAxis width={72} tick={{ fontSize: 12 }} tickFormatter={tickFormatter} />
            <Tooltip formatter={(value) => tooltipFormatter(value)} labelFormatter={(label) => "Year End: " + label} />
            <Line type="monotone" dataKey={dataKey} stroke="#0f172a" strokeWidth={2} dot={false} connectNulls={true} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export default function ViaDcfCalculator() {
  const [ticker, setTicker] = useState("");
  const [lookupTicker, setLookupTicker] = useState("");
  const [pastEPS, setPastEPS] = useState("1.20");
  const [presentEPS, setPresentEPS] = useState("2.40");
  const [yearsToCompound, setYearsToCompound] = useState("5");
  const [yearsOfGrowth, setYearsOfGrowth] = useState("10");
  const [discountRate, setDiscountRate] = useState("10");
  const [inflationRate, setInflationRate] = useState("2");
  const [yearsAfterGrowth, setYearsAfterGrowth] = useState("10");
  const [marginOfSafety, setMarginOfSafety] = useState("30");
  const [epsRows, setEpsRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [liveFailed, setLiveFailed] = useState(false);
  const [diagnostic, setDiagnostic] = useState("");
  const [chartDiagnostic, setChartDiagnostic] = useState("");
  const [currency, setCurrency] = useState("");
  const [manualCurrency, setManualCurrency] = useState("");
  const [manualEpsText, setManualEpsText] = useState([
    "2015-12-31 1.24",
    "2016-12-31 1.85",
    "2017-12-31 2.30",
    "2018-12-31 3.00",
    "2019-12-31 2.97",
    "2020-12-31 3.28",
    "2021-12-31 5.61",
    "2022-12-31 6.11",
    "2023-12-31 6.13",
    "2024-12-31 6.75",
  ].join(String.fromCharCode(10)));

  useEffect(() => {
    const symbol = lookupTicker.trim().toUpperCase();
    if (!symbol) {
      setEpsRows([]);
      setHistory([]);
      setCurrency("");
      setDiagnostic("");
      setChartDiagnostic("");
      setLiveFailed(false);
      return;
    }

    const controller = new AbortController();

    const run = async () => {
      setLoading(true);
      setLiveFailed(false);
      setDiagnostic("");
      setChartDiagnostic("");
      setHistory([]);
      setCurrency("");

      try {
        const encoded = encodeURIComponent(symbol);
        const base = "https://financialmodelingprep.com/stable";
        const income = await fetchJson(base + "/income-statement?symbol=" + encoded + "&period=annual&limit=10&apikey=" + FMP_API_KEY, controller.signal);

        if (!Array.isArray(income)) {
          throw new Error("Income statement endpoint returned a non-array payload.");
        }

        const epsOnlyRows = income
          .map((row) => {
            const yearEnd = String(row && (row.date || row.calendarYear) ? row.date || row.calendarYear : "");
            const year = Number(String(yearEnd).slice(0, 4));
            const eps = num(row && row.eps);
            const statementCurrency = String(row && row.reportedCurrency ? row.reportedCurrency : "");
            if (!yearEnd || !Number.isFinite(eps) || !Number.isFinite(year) || year > 2024) return null;
            return { yearEnd, eps, currency: statementCurrency };
          })
          .filter(Boolean)
          .sort((a, b) => String(a.yearEnd).localeCompare(String(b.yearEnd)))
          .slice(-10);

        if (!epsOnlyRows.length) {
          throw new Error("FMP returned no annual EPS rows for this ticker.");
        }

        setCurrency(epsOnlyRows[epsOnlyRows.length - 1].currency || "");
        applyEpsRows(epsOnlyRows.map((row) => ({ yearEnd: row.yearEnd, eps: row.eps })), setPastEPS, setPresentEPS, setYearsToCompound, setEpsRows);

        try {
          const cash = await fetchJson(base + "/cash-flow-statement?symbol=" + encoded + "&period=annual&limit=20&apikey=" + FMP_API_KEY, controller.signal);
          const balance = await fetchJson(base + "/balance-sheet-statement?symbol=" + encoded + "&period=annual&limit=20&apikey=" + FMP_API_KEY, controller.signal);

          if (!Array.isArray(cash) || !Array.isArray(balance)) {
            throw new Error("One of the chart endpoints returned a non-array payload.");
          }

          const built = buildHistory(income, cash, balance);
          if (!built.length) {
            throw new Error("FMP returned no annual financial history rows for this ticker.");
          }

          setHistory(built);
          setChartDiagnostic("");
        } catch (chartError) {
          setHistory([]);
          setChartDiagnostic(String(chartError && chartError.message ? chartError.message : "Unable to load chart data from FMP."));
        }
      } catch (error) {
        if (error && error.name === "AbortError") return;
        setLiveFailed(true);
        setDiagnostic(String(error && error.message ? error.message : "Unable to load EPS data from FMP."));
        setChartDiagnostic("");
        setEpsRows([]);
        setHistory([]);
        setCurrency("");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    run();
    return () => controller.abort();
  }, [lookupTicker]);

  const manualRows = useMemo(() => parseManualEps(manualEpsText), [manualEpsText]);
  const displayCurrency = currency || manualCurrency || "—";

  const growthRate = useMemo(() => {
    const past = Number(pastEPS);
    const present = Number(presentEPS);
    const years = Number(yearsToCompound);
    if (!(past > 0 && present > 0 && years > 0)) return 0;
    return (Math.pow(present / past, 1 / years) - 1) * 100;
  }, [pastEPS, presentEPS, yearsToCompound]);

  const adjustedGrowthRate = useMemo(() => {
    return Math.max(0, Math.min(growthRate / 2, 12));
  }, [growthRate]);

  const calcScenario = (agr) => {
    const present = Number(presentEPS) || 0;
    const growthYears = Number(yearsOfGrowth) || 0;
    const discount = (Number(discountRate) || 0) / 100;
    const terminal = (Number(inflationRate) || 0) / 100;
    const terminalYears = Number(yearsAfterGrowth) || 0;
    const mos = (Number(marginOfSafety) || 0) / 100;
    const g = agr / 100;

    let growthValue = 0;
    let stableValue = 0;

    for (let year = 1; year <= growthYears; year += 1) {
      growthValue += present * Math.pow(1 + g, year) / Math.pow(1 + discount, year);
    }

    const baseAfterGrowth = present * Math.pow(1 + g, growthYears);
    for (let i = 1; i <= terminalYears; i += 1) {
      stableValue += baseAfterGrowth * Math.pow(1 + terminal, i) / Math.pow(1 + discount, growthYears + i);
    }

    const npv = growthValue + stableValue;
    return { growthValue, stableValue, npv, target: npv * (1 - mos) };
  };

  const scenarioBase = useMemo(() => calcScenario(adjustedGrowthRate), [adjustedGrowthRate, presentEPS, yearsOfGrowth, discountRate, inflationRate, yearsAfterGrowth, marginOfSafety]);
  const chartData = useMemo(() => history.map((row) => ({ ...row, year: String(row.yearEnd).slice(0, 4) })), [history]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-700 p-8 text-white shadow-xl">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Stock Target Price Calculator</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
            Simplified earnings-based DCF with FMP annual-report data and manual EPS fallback.
          </p>
        </div>

        {ticker ? (
          <section className="mb-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-semibold">Last 10 Years EPS</h2>
                <p className="text-sm text-slate-500">Annual EPS history for {ticker.trim().toUpperCase()}.</p>
              </div>
              {epsRows.length > 0 ? (
                <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  Oldest: <span className="font-semibold text-slate-900">{epsRows[0].yearEnd}</span>
                  <span className="mx-2 text-slate-300">to</span>
                  Latest: <span className="font-semibold text-slate-900">{epsRows[epsRows.length - 1].yearEnd}</span>
                </div>
              ) : null}
            </div>

            {loading ? (
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-sm text-slate-500">Loading EPS history...</div>
            ) : liveFailed ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-900">Manual EPS input</p>
                      <p className="text-xs text-slate-500">Paste one line per year-end in the format: 2024-12-31 6.75</p>
                      {diagnostic ? <p className="mt-2 text-xs text-amber-700">{diagnostic}</p> : null}
                    </div>
                    <div className="w-full sm:w-40">
                      <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">Annual Report Currency</label>
                      <input
                        type="text"
                        value={manualCurrency}
                        onChange={(e) => setManualCurrency(e.target.value.toUpperCase())}
                        placeholder="USD"
                        className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-slate-400"
                      />
                    </div>
                  </div>
                  <textarea
                    value={manualEpsText}
                    onChange={(e) => setManualEpsText(e.target.value)}
                    className="mt-3 min-h-[180px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-slate-400"
                  />
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <p className="text-xs text-slate-500">Parsed rows: {manualRows.length}</p>
                    <button
                      type="button"
                      disabled={manualRows.length < 2}
                      onClick={() => {
                        applyEpsRows(manualRows, setPastEPS, setPresentEPS, setYearsToCompound, setEpsRows);
                        setCurrency(manualCurrency.trim().toUpperCase());
                        setLiveFailed(false);
                      }}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      Use Manual EPS Data
                    </button>
                  </div>
                </div>
                {manualRows.length > 0 ? (
                  <div className="overflow-hidden rounded-2xl border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-sm">
                      <thead className="bg-slate-50 text-left text-slate-600">
                        <tr>
                          <th className="px-4 py-3 font-medium">Year End</th>
                          <th className="px-4 py-3 font-medium">EPS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {manualRows.map((row) => (
                          <tr key={row.yearEnd}>
                            <td className="px-4 py-3 font-medium text-slate-800">{row.yearEnd}</td>
                            <td className="px-4 py-3 text-slate-700">{fmt(row.eps)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            ) : epsRows.length > 0 ? (
              <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">Year End</th>
                      <th className="px-4 py-3 font-medium">EPS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {epsRows.map((row) => (
                      <tr key={row.yearEnd}>
                        <td className="px-4 py-3 font-medium text-slate-800">{row.yearEnd}</td>
                        <td className="px-4 py-3 text-slate-700">{fmt(row.eps)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-8 text-sm text-slate-500">Enter a stock ticker symbol to load EPS history.</div>
            )}
          </section>
        ) : null}

        <div className="grid gap-8 xl:grid-cols-2">
          <div className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-xl font-semibold">Inputs</h2>
                  <p className="text-sm text-slate-500">Fill in the same sequence shown in the original VIA calculator.</p>
                </div>
                <div className="w-full sm:w-56">
                  <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">Stock Ticker Symbol</label>
                  <input
                    type="text"
                    value={ticker}
                    onChange={(e) => setTicker(sanitizeTicker(e.target.value))}
                    onBlur={(e) => setLookupTicker(sanitizeTicker(e.target.value))}
                    placeholder="AAPL"
                    className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-slate-400"
                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Past EPS" hint="Starting earnings per share." value={pastEPS} onChange={setPastEPS} placeholder="1.20" />
                <Field label="Present EPS" hint="Latest normalized earnings per share." value={presentEPS} onChange={setPresentEPS} placeholder="2.40" />
                <Field label="Number of Years" hint="Years from past EPS to present EPS." value={yearsToCompound} onChange={setYearsToCompound} suffix="years" allowDecimal={false} placeholder="5" />
                <Field label="Adjusted Growth Rate" hint="Growth Rate divided by 2, capped at 12%." value={fmt(adjustedGrowthRate)} onChange={() => {}} suffix="%" readOnly={true} placeholder="12" />
                <Field label="Years of Continuous Growth" hint="How long growth continues." value={yearsOfGrowth} onChange={setYearsOfGrowth} suffix="years" allowDecimal={false} placeholder="10" />
                <Field label="Discount Rate" hint="Required return." value={discountRate} onChange={setDiscountRate} suffix="%" placeholder="10" />
                <Field label="Inflation / Stable Growth Rate" hint="Lower terminal growth." value={inflationRate} onChange={setInflationRate} suffix="%" placeholder="2" />
                <Field label="Years of Survival After Growth Ends" hint="Stable growth period." value={yearsAfterGrowth} onChange={setYearsAfterGrowth} suffix="years" allowDecimal={false} placeholder="10" />
                <Field label="Margin of Safety" hint="Conservative haircut." value={marginOfSafety} onChange={setMarginOfSafety} suffix="%" placeholder="30" />
              </div>
            </section>
          </div>

          <div className="space-y-6">
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-semibold">Results</h2>
              <p className="mt-1 text-sm text-slate-500">This version treats EPS as the per-share cash-like stream being discounted.</p>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">GROWTH RATE(%)</p><p className="mt-2 text-2xl font-semibold">{fmt(growthRate)}%</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Growth Value</p><p className="mt-2 text-2xl font-semibold">{fmt(scenarioBase.growthValue)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Stagnant Value</p><p className="mt-2 text-2xl font-semibold">{fmt(scenarioBase.stableValue)}</p></div>
                <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Net Present Value</p><p className="mt-2 text-2xl font-semibold">{fmt(scenarioBase.npv)}</p></div>
              </div>

              <div className="mt-6 rounded-3xl bg-slate-900 p-5 text-white">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Target Buy Price</p>
                <div className="mt-2 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-4xl font-semibold">{fmt(scenarioBase.target)}</p>
                    <p className="mt-2 text-sm text-slate-300">NPV x (1 - Margin of Safety)</p>
                  </div>
                  {ticker ? (
                    <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3 text-right">
                      <p className="text-xs uppercase tracking-wide text-slate-300">Ticker</p>
                      <p className="mt-1 text-lg font-semibold">{ticker.trim().toUpperCase()}</p>
                      <p className="mt-2 text-xs uppercase tracking-wide text-slate-400">Annual Report Currency</p>
                      <p className="mt-1 text-sm font-medium text-slate-200">{displayCurrency}</p>
                    </div>
                  ) : null}
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-xs uppercase tracking-wide text-slate-400">AGR 12%</p><p className="mt-2 text-2xl font-semibold">{fmt(calcScenario(12).target)}</p></div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-xs uppercase tracking-wide text-slate-400">AGR 6%</p><p className="mt-2 text-2xl font-semibold">{fmt(calcScenario(6).target)}</p></div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><p className="text-xs uppercase tracking-wide text-slate-400">AGR 2%</p><p className="mt-2 text-2xl font-semibold">{fmt(calcScenario(2).target)}</p></div>
                </div>
              </div>
            </section>
          </div>
        </div>

        <section className="mt-8 rounded-3xl border border-slate-200 bg-slate-50 p-6 shadow-sm">
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold text-slate-900">10-Year Financial Trend Charts</h2>
              <p className="text-sm text-slate-500">Revenue, profitability, cash flow, efficiency, and leverage trends from annual statements.</p>
            </div>
            <div className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">Currency: <span className="font-semibold text-slate-900">{displayCurrency}</span></div>
          </div>

          {chartData.length > 0 ? (
            <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
              {CHARTS.map((item) => (
                <MetricChart key={item[0]} title={item[1]} dataKey={item[0]} data={chartData} type={item[2]} currency={displayCurrency} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-sm text-slate-500">
              {chartDiagnostic ? (
                <div className="space-y-2">
                  <p className="font-medium text-slate-800">Live endpoint error</p>
                  <p className="text-amber-700">{chartDiagnostic}</p>
                  <p>Once the live FMP call succeeds, the 10-year trend charts will appear here.</p>
                </div>
              ) : (
                <p>Live statement data is needed for the multi-metric charts. Once FMP data loads for a ticker, the 10-year trend charts will appear here.</p>
              )}
            </div>
          )}
        </section>

        <section className="mt-8 rounded-3xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-amber-900">Important</h2>
          <p className="mt-2 text-sm leading-6 text-amber-800">
            This version uses annual-report statement data from FMP and limits the displayed trend history to year-end 2024. Revenue, Net Income, EPS, and Gross Margin come from the income statement, Operating Cash Flow and Free Cash Flow come from the cash flow statement, and Return on Assets, Return on Equity, and Debt / Equity are calculated from the annual income statement plus balance sheet. Adjusted Growth Rate is Growth Rate divided by 2, capped at 12%. If FMP rejects the key or returns no data, you can still paste year-end EPS manually and enter the annual report currency yourself.
          </p>
        </section>
      </div>
    </div>
  );
}
