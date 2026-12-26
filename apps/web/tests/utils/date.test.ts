import { describe, it, expect, vi, afterEach } from "vitest";
import {
    formatDateForEspn,
    espnGameDay,
    espnGameWeekday,
    toIsoDate,
    parseIsoDate,
    addDays,
    daysBetween,
    isSameDay,
    formatNumericDate,
    formatDate,
    formatTime,
    formatDateTime,
    formatTimeAgo,
    replaySearchDate,
} from "@/utils/date";
import { i18n, loadLocale } from "@/i18n";

describe("formatDateForEspn", () => {
    it("formats as YYYYMMDD with no separators", () => {
        expect(formatDateForEspn(new Date(2026, 5, 8))).toBe("20260608");
    });

    it("pads single-digit months and days", () => {
        expect(formatDateForEspn(new Date(2026, 0, 5))).toBe("20260105");
    });
});

describe("espnGameWeekday", () => {
    it("names the Eastern weekday of a game that is already Tuesday in UTC", () => {
        expect(espnGameWeekday("2026-10-27T00:00:00Z")).toBe("Mon");
        expect(espnGameWeekday("2026-10-27T00:00Z")).toBe("Mon");
    });

    it("names the weekday in the app language, still on the Eastern date", () => {
        expect(espnGameWeekday("2026-10-27T00:00:00Z", "es")).toBe("lun");
    });

    it("is empty for a date that doesn't parse, like espnGameDay", () => {
        expect(espnGameWeekday("not a date")).toBe("");
    });
});

describe("espnGameDay", () => {
    it("keeps an 8:30pm ET game on its Eastern day", () => {
        expect(espnGameDay("2026-02-01T01:30Z")).toBe("20260131");
    });

    it("returns the same day for an afternoon UTC tip-off", () => {
        expect(espnGameDay("2026-01-15T19:00Z")).toBe("20260115");
    });

    it("uses the EST offset before the March DST switch", () => {
        expect(espnGameDay("2026-03-08T04:30Z")).toBe("20260307");
    });

    it("uses the EDT offset in summer", () => {
        expect(espnGameDay("2026-07-01T03:30Z")).toBe("20260630");
    });

    it("accepts a Date", () => {
        expect(espnGameDay(new Date("2026-10-18T02:00Z"))).toBe("20261017");
    });

    it("returns an empty string for a missing or malformed date", () => {
        expect(espnGameDay("")).toBe("");
        expect(espnGameDay("TBD")).toBe("");
    });

    describe("when the formatter leaves out a date part", () => {
        afterEach(() => vi.restoreAllMocks());

        it("returns an empty string rather than a short key", () => {
            vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockReturnValue([
                { type: "year", value: "2026" },
                { type: "literal", value: "-" },
                { type: "month", value: "10" },
            ]);
            expect(espnGameDay("2026-10-17T16:00Z")).toBe("");
        });
    });
});

describe("toIsoDate", () => {
    it("formats as YYYY-MM-DD", () => {
        expect(toIsoDate(new Date(2026, 5, 8))).toBe("2026-06-08");
    });

    it("pads single-digit months and days", () => {
        expect(toIsoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
    });
});

describe("parseIsoDate", () => {
    it("round-trips with toIsoDate", () => {
        const original = new Date(2026, 5, 8);
        expect(parseIsoDate(toIsoDate(original))!.getTime()).toBe(original.getTime());
    });

    it("parses as a local date, not UTC", () => {
        // new Date("2026-06-08") parses as UTC midnight and renders as
        // June 7th in any timezone west of Greenwich - this is the bug
        // parseIsoDate exists to avoid.
        const parsed = parseIsoDate("2026-06-08")!;
        expect(parsed.getFullYear()).toBe(2026);
        expect(parsed.getMonth()).toBe(5);
        expect(parsed.getDate()).toBe(8);
    });

    it("returns null for a malformed string", () => {
        expect(parseIsoDate("not-a-date")).toBeNull();
        expect(parseIsoDate("2026/06/08")).toBeNull();
        expect(parseIsoDate("")).toBeNull();
    });

    it("returns null for a calendar date that doesn't exist", () => {
        // Date silently rolls Feb 30 into March - reject rather than
        // silently accepting the wrong day.
        expect(parseIsoDate("2026-02-30")).toBeNull();
    });
});

describe("addDays", () => {
    it("steps across month, year and leap-day boundaries", () => {
        expect(addDays("2026-11-01", -1)).toBe("2026-10-31");
        expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
        expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    });

    it("throws on a malformed day", () => {
        expect(() => addDays("junk", 1)).toThrow();
    });
});

describe("daysBetween", () => {
    it("counts whole calendar days, signed", () => {
        expect(daysBetween("2026-10-05", "2026-11-06")).toBe(32);
        expect(daysBetween("2026-11-06", "2026-10-05")).toBe(-32);
        expect(daysBetween("2026-11-06", "2026-11-06")).toBe(0);
    });

    it("throws on a malformed day", () => {
        expect(() => daysBetween("junk", "2026-11-06")).toThrow();
    });
});

describe("isSameDay", () => {
    it("is true for the same calendar day at different times", () => {
        expect(
            isSameDay(new Date(2026, 5, 8, 1, 0), new Date(2026, 5, 8, 23, 59)),
        ).toBe(true);
    });

    it("is false across a day boundary", () => {
        expect(isSameDay(new Date(2026, 5, 8), new Date(2026, 5, 9))).toBe(false);
    });
});

// Intl puts a narrow no-break space before AM/PM in recent ICU versions.
const spaces = (s: string) => s.replace(/\s/g, " ");

// Thursday, October 1 2026, 7:30 PM local time.
const evening = new Date(2026, 9, 1, 19, 30);
// Monday, January 5 2026, 12:05 AM local time.
const pastMidnight = new Date(2026, 0, 5, 0, 5);

describe("formatNumericDate", () => {
    it("writes each format with zero-padded days and months", () => {
        expect(formatNumericDate(pastMidnight, "YYYY-MM-DD")).toBe("2026-01-05");
        expect(formatNumericDate(pastMidnight, "DD/MM/YYYY")).toBe("05/01/2026");
        expect(formatNumericDate(pastMidnight, "MM/DD/YYYY")).toBe("01/05/2026");
    });

    it("uses the local calendar day, not UTC", () => {
        expect(formatNumericDate(new Date(2026, 9, 1, 23, 59), "YYYY-MM-DD")).toBe("2026-10-01");
    });
});

describe("formatDate", () => {
    describe("automatic, as each page showed it before the setting", () => {
        it("long: the Scores header, always en-US", () => {
            expect(formatDate(evening, "long", "auto")).toBe(
                evening.toLocaleDateString("en-us", {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                }),
            );
            expect(formatDate(evening, "long", "auto")).toBe("Thursday, October 1, 2026");
        });

        it("medium: My Teams and the News fallback, in the browser locale", () => {
            expect(formatDate(evening, "medium", "auto")).toBe(
                evening.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                }),
            );
        });

        it("short: the public team page, the browser locale's default", () => {
            expect(formatDate(evening, "short", "auto")).toBe(evening.toLocaleDateString());
        });

        it("accepts timestamps and ISO strings like the old call sites did", () => {
            const iso = evening.toISOString();
            expect(formatDate(iso, "short", "auto")).toBe(new Date(iso).toLocaleDateString());
            expect(formatDate(evening.getTime(), "medium", "YYYY-MM-DD")).toBe("2026-10-01");
        });
    });

    it("long keeps the weekday and writes the date in the chosen format", () => {
        expect(formatDate(evening, "long", "YYYY-MM-DD")).toBe("Thursday, 2026-10-01");
        expect(formatDate(evening, "long", "DD/MM/YYYY")).toBe("Thursday, 01/10/2026");
        expect(formatDate(evening, "long", "MM/DD/YYYY")).toBe("Thursday, 10/01/2026");
    });

    it("medium and short are just the chosen format", () => {
        for (const style of ["medium", "short"] as const) {
            expect(formatDate(evening, style, "YYYY-MM-DD")).toBe("2026-10-01");
            expect(formatDate(evening, style, "DD/MM/YYYY")).toBe("01/10/2026");
            expect(formatDate(evening, style, "MM/DD/YYYY")).toBe("10/01/2026");
        }
    });
});

describe("formatTime", () => {
    it("automatic is the score card's old browser-locale time", () => {
        expect(formatTime(evening, "auto")).toBe(
            evening.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
        );
    });

    it("12h and 24h override the locale's clock", () => {
        expect(spaces(formatTime(evening, "12h", "en-GB"))).toMatch(/^07:30 pm$/i);
        expect(formatTime(evening, "24h", "en-US")).toBe("19:30");
    });

    it("24h writes the hour after midnight as 00, not 24", () => {
        expect(formatTime(pastMidnight, "24h", "en-US")).toBe("00:05");
    });

    it("12h writes the hour after midnight as 12", () => {
        expect(spaces(formatTime(pastMidnight, "12h", "en-US"))).toBe("12:05 AM");
    });
});

describe("formatDateTime", () => {
    it("automatic is the game header's old en-US date and time", () => {
        expect(formatDateTime(evening, "auto", "auto")).toBe(
            evening.toLocaleDateString("en-US", {
                weekday: "long",
                year: "numeric",
                month: "long",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
            }),
        );
    });

    it("keeps the long date and applies the time format", () => {
        expect(formatDateTime(evening, "auto", "24h")).toBe("Thursday, October 1, 2026 at 19:30");
        expect(spaces(formatDateTime(evening, "auto", "12h"))).toBe(
            "Thursday, October 1, 2026 at 7:30 PM",
        );
    });

    it("writes the weekday, the chosen date format and the time", () => {
        expect(formatDateTime(evening, "DD/MM/YYYY", "24h")).toBe("Thursday, 01/10/2026, 19:30");
        expect(spaces(formatDateTime(evening, "YYYY-MM-DD", "auto"))).toBe(
            "Thursday, 2026-10-01, 7:30 PM",
        );
        expect(spaces(formatDateTime(evening, "MM/DD/YYYY", "12h"))).toBe(
            "Thursday, 10/01/2026, 7:30 PM",
        );
        expect(formatDateTime(pastMidnight, "YYYY-MM-DD", "24h")).toBe("Monday, 2026-01-05, 00:05");
    });
});

describe("dates in the app language", () => {
    it("writes Spanish dates with the language's date locale", () => {
        expect(formatDate(evening, "long", "auto", "es")).toBe("jueves, 1 de octubre de 2026");
        expect(formatDate(evening, "medium", "auto", "es")).toBe("1 oct 2026");
        expect(formatDate(evening, "short", "auto", "es")).toBe("1/10/2026");
    });

    it("keeps an explicit date format, with the weekday in Spanish", () => {
        expect(formatDate(evening, "long", "DD/MM/YYYY", "es")).toBe("jueves, 01/10/2026");
        expect(formatDate(evening, "short", "DD/MM/YYYY", "es")).toBe("01/10/2026");
    });

    it("keeps the English long date en-US", () => {
        expect(formatDate(evening, "long", "auto", "en")).toBe("Thursday, October 1, 2026");
    });

    it("follows the app language by default", () => {
        i18n.global.locale.value = "es";
        expect(formatDate(evening, "long", "auto")).toBe("jueves, 1 de octubre de 2026");
        expect(spaces(formatTime(evening, "auto"))).toBe("07:30 p.m.");
        expect(formatTime(evening, "24h")).toBe("19:30");
    });

    it("writes the Spanish game header", () => {
        expect(spaces(formatDateTime(evening, "auto", "auto", "es"))).toBe(
            "jueves, 1 de octubre de 2026, 7:30 p.m.",
        );
        expect(formatDateTime(evening, "DD/MM/YYYY", "24h", "es")).toBe("jueves, 01/10/2026, 19:30");
    });
});

describe("formatTimeAgo", () => {
    const ago = (ms: number) => new Date(evening.getTime() - ms);
    const MINUTE = 60_000;
    const HOUR = 60 * MINUTE;
    const DAY = 24 * HOUR;

    it("says how long ago in English, as the news cards did", () => {
        expect(formatTimeAgo(ago(30_000), evening)).toBe("just now");
        expect(formatTimeAgo(ago(5 * MINUTE), evening)).toBe("5m ago");
        expect(formatTimeAgo(ago(3 * HOUR), evening)).toBe("3h ago");
        expect(formatTimeAgo(ago(2 * DAY), evening)).toBe("2d ago");
    });

    it("says just now for a date in the future", () => {
        expect(formatTimeAgo(ago(-HOUR), evening)).toBe("just now");
    });

    it("leaves a week or more, or no date at all, to the caller", () => {
        expect(formatTimeAgo(ago(7 * DAY), evening)).toBeNull();
        expect(formatTimeAgo("not a date", evening)).toBeNull();
    });

    it("says how long ago in Spanish", async () => {
        await loadLocale("es");
        expect(formatTimeAgo(ago(30_000), evening)).toBe("hace un momento");
        expect(formatTimeAgo(ago(5 * MINUTE), evening)).toBe("hace 5 min");
        expect(formatTimeAgo(ago(3 * HOUR), evening)).toBe("hace 3 h");
        expect(formatTimeAgo(ago(2 * DAY), evening)).toBe("hace 2 d");
    });
});

describe("replaySearchDate", () => {
    it("stays en-US whatever the app language: it searches an English site", () => {
        i18n.global.locale.value = "es";
        expect(replaySearchDate(evening)).toBe("Oct 1, 2026");
    });
});
