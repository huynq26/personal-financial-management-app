import test from "node:test";
import assert from "node:assert/strict";
import {
  assessHousehold, blankSnapshot, formatVnd, validateDocument, validateSnapshot,
} from "../lib/household";

function sample() {
  return {
    ...blankSnapshot("2026-11"), income: "45000000", essential: "18000000",
    discretionary: "8000000", repayments: "5000000", outstandingDebt: "120000000",
    liquidSavings: "35000000", assets: "2300000000", liabilities: "120000000",
  };
}

test("household indicators use whole VND, distinguish debt repayments", () => {
  const result = assessHousehold(sample());
  assert.equal(result.surplus, "14000000");
  assert.equal(result.netWorth, "2180000000");
  assert.equal(result.emergencyMonths, "1.5");
  assert.equal(result.debtPercent, "11.1");
  assert.equal(result.missing.length, 0);
});

test("unknown is not zero; missing fields do not invent a financial status", () => {
  const result = assessHousehold(blankSnapshot("2026-11"));
  assert.equal(result.surplus, null);
  assert.equal(result.netWorth, null);
  assert.equal(result.emergencyMonths, null);
  assert.ok(result.missing.length > 0);
  assert.equal(result.overdue, "unknown");
});

test("exact VND works beyond JavaScript safe integer range", () => {
  const result = assessHousehold({
    ...sample(), income: "99999999999999999999", essential: "1",
    discretionary: "0", repayments: "0",
  });
  assert.equal(result.surplus, "99999999999999999998");
  assert.ok(formatVnd(result.surplus).includes("₫"));
});

test("zero income and zero household essential costs avoid divide by zero", () => {
  const result = assessHousehold({
    ...sample(), income: "0", essential: "0", repayments: "0",
  });
  assert.equal(result.debtPercent, null);
  assert.equal(result.emergencyMonths, null);
});

test("negative and fractional VND amounts are rejected", () => {
  assert.throws(() => validateSnapshot({ ...sample(), income: "-1" }));
  assert.throws(() => validateSnapshot({ ...sample(), income: "1.5" }));
  assert.throws(() => validateSnapshot({ ...sample(), income: "1,000" }));
});

test("vault documents reject mismatched or invalid monthly keys", () => {
  assert.throws(() => validateDocument({
    version: 1, snapshots: { "2026-10": sample() },
  }));
  validateDocument({ version: 1, snapshots: { "2026-11": sample() } });
});

test("EXP-01/02: only monthly outflows contribute, independent of income and balances", () => {
  const { expenses } = assessHousehold({ ...sample(), income: "" });
  assert.deepEqual(expenses, {
    total: "31000000",
    shares: { essential: "58.1", discretionary: "25.8", repayments: "16.1" },
  });
});

test("EXP-03: a missing category differs from zero and invalid input fails validation", () => {
  for (const key of ["essential", "discretionary", "repayments"]) {
    assert.equal(assessHousehold({ ...sample(), [key]: "" }).expenses, null);
    assert.throws(() => assessHousehold({ ...sample(), [key]: "-1" }));
  }
  const zero = { ...sample(), essential: "0", discretionary: "0", repayments: "0" };
  assert.deepEqual(assessHousehold(zero).expenses, {
    total: "0", shares: { essential: null, discretionary: null, repayments: null },
  });
  assert.deepEqual(assessHousehold({ ...zero, discretionary: "1" }).expenses?.shares,
    { essential: "0.0", discretionary: "100.0", repayments: "0.0" });
});

test("EXP-04: totals remain exact above 20 digits and shares round independently", () => {
  const max = "99999999999999999999";
  const result = assessHousehold({ ...sample(), essential: max, discretionary: max, repayments: max });
  assert.equal(result.expenses?.total, "299999999999999999997");
  assert.equal(result.expenses?.shares.repayments, "33.3");
  assert.equal(result.surplus, "-299999999999954999997");
});
