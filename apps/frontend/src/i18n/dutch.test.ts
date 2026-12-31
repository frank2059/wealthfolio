import { describe, expect, it } from "vitest";
import { NAMESPACES } from "./locales";

type Translation = string | { [key: string]: Translation };

const english = import.meta.glob<Translation>("./locales/en/*.json", {
  eager: true,
  import: "default",
});
const dutch = import.meta.glob<Translation>("./locales/nl/*.json", {
  eager: true,
  import: "default",
});

function flatten(value: Translation, prefix = ""): Map<string, string> {
  if (typeof value === "string") return new Map([[prefix, value]]);

  return new Map(
    Object.entries(value).flatMap(([key, nested]) => [
      ...flatten(nested, prefix ? `${prefix}.${key}` : key).entries(),
    ]),
  );
}

function interpolations(value: string) {
  return [...value.matchAll(/{{[^}]+}}/g)].map((match) => match[0]).sort();
}

/** Every nl string as `namespace:key` -> value, for whole-catalog sweeps. */
const allStrings = new Map<string, string>(
  Object.entries(dutch).flatMap(([path, translation]) => {
    const namespace = path.replace("./locales/nl/", "").replace(".json", "");
    return [...flatten(translation).entries()].map(
      ([key, value]) => [`${namespace}:${key}`, value] as const,
    );
  }),
);

const fold = (value: string) => value.replace(/{{[^}]+}}/g, "").toLocaleLowerCase("nl");

// Match at a word start only: "actief" must not flag "interactief".
function matches(term: string) {
  const pattern = new RegExp(`(^|[^\\p{L}])${term}`, "u");
  return [...allStrings]
    .filter(([, value]) => pattern.test(fold(value)))
    .map(([key, value]) => `${key} = ${value}`);
}

/**
 * The house glossary for this catalog: the term the catalog standardises on must
 * be present, and its known alternates absent, so a later contributor cannot
 * reintroduce a second word for the same concept.
 */
const GLOSSARY: readonly {
  concept: string;
  use: string;
  insteadOf: readonly string[];
  note?: string;
}[] = [
  {
    concept: "Activity",
    use: "transactie",
    insteadOf: ["activiteiten"],
    note: "an activity is a recorded transaction, not an activity in general",
  },
  { concept: "Holdings", use: "posities", insteadOf: ["holding", "deelneming"] },
  { concept: "Asset", use: "bezitting", insteadOf: ["asset", "activum"] },
  { concept: "Portfolio", use: "portefeuille", insteadOf: ["portfolio"] },
  { concept: "Cost basis", use: "kostprijs", insteadOf: ["kostenbasis", "kostbasis"] },
  { concept: "Rebalancing", use: "herbalanceren", insteadOf: ["rebalanc", "herverdel"] },
  { concept: "Snapshot", use: "momentopname", insteadOf: ["snapshot"] },
  { concept: "Exchange rate", use: "wisselkoers", insteadOf: ["valutakoers"] },
  { concept: "Payee", use: "tegenpartij", insteadOf: ["begunstigde"] },
  {
    concept: "The user",
    use: "je",
    insteadOf: ["u(?!\\p{L})", "uw(?!\\p{L})"],
    note: "the catalog addresses the user informally",
  },
];

describe("Dutch translations", () => {
  it("matches every English namespace, key, and interpolation", () => {
    expect(Object.keys(dutch)).toHaveLength(NAMESPACES.length);

    for (const namespace of NAMESPACES) {
      const englishFile = flatten(english[`./locales/en/${namespace}.json`]);
      const dutchFile = flatten(dutch[`./locales/nl/${namespace}.json`]);

      expect([...dutchFile.keys()]).toEqual([...englishFile.keys()]);

      for (const [key, source] of englishFile) {
        expect(interpolations(dutchFile.get(key) ?? "")).toEqual(interpolations(source));
      }
    }
  });

  it.each(GLOSSARY)("says $concept as $use everywhere", ({ use, insteadOf, note }) => {
    expect(matches(use).length, `expected the catalog to use ${use}`).toBeGreaterThan(0);

    for (const alternate of insteadOf) {
      const found = matches(alternate);
      expect(found, `use ${use}${note ? ` (${note})` : ""}:\n  ${found.join("\n  ")}`).toEqual([]);
    }
  });

  it("uses the standard financial terms for core labels", () => {
    expect(allStrings.get("common:holdings")).toBe("Posities");
    expect(allStrings.get("common:performance")).toBe("Prestaties");
    expect(allStrings.get("common:activities")).toBe("Transacties");
  });

  it("tells apart English words that need two Dutch terms", () => {
    // "Open" and "Close" are actions in menus but prices in a quote.
    expect(allStrings.get("common:close")).toBe("Sluiten");
    expect(allStrings.get("asset:quoteTable.close")).toBe("Slot");
    expect(allStrings.get("asset:quoteTable.open")).toBe("Opening");
    // "Rate" is an exchange rate in settings but a request to rate an add-on.
    expect(allStrings.get("settings:fx_col_rate")).toBe("Koers");
    expect(allStrings.get("settings:addon_card_rate")).toBe("Beoordelen");
    // "Drawdown" pays out a pension fund, but is a price fall in performance.
    expect(allStrings.get("goals:sidebar.income.drawdown")).toBe("Opname");
    expect(allStrings.get("performance:metric.drawdown_short")).toBe("Daling");
    // "Cost" is the cost basis of a sale, not the fees paid.
    expect(allStrings.get("performance:realized.cost")).toBe("Kostprijs");
    expect(allStrings.get("performance:attribution.fees")).toBe("Kosten");
    // "Principal" is the repaid part of a payment, or what is still owed.
    expect(allStrings.get("asset:loanExport.principal")).toBe("Aflossing");
    expect(allStrings.get("asset:loanOverview.principal_to_repay")).toBe("Af te lossen hoofdsom");
    // "Activity" lists sync runs in Connect and transactions elsewhere.
    expect(allStrings.get("connect:page.noActivity")).toBe("Nog geen synchronisaties");
    expect(allStrings.get("account:empty.no_activity_title")).toBe("Nog geen transacties");
    // "Saved" is money put aside, or a change that was stored.
    expect(allStrings.get("ai:spendingCards.saved")).toBe("Gespaard");
    expect(allStrings.get("ai:spendingReview.saved")).toBe("Opgeslagen");
    // "Start" is a button for the server and the first point of a period.
    expect(allStrings.get("settings:agentAccess.start")).toBe("Starten");
    expect(allStrings.get("ai:performance.start")).toBe("Begin");
    // "Afsluiten" takes out a loan in Dutch, so closing one is marking it repaid.
    expect(allStrings.get("asset:loanActions.close_loan")).toBe("Lening als afgelost markeren");
    // A matured bond is past its date, which does not prove it was repaid.
    expect(allStrings.get("asset:noQuote.matured")).toBe(
      "De vervaldatum van de obligatie is verstreken",
    );
  });
});
