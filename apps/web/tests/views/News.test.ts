import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import type { NewsArticle } from "@/models/api";

vi.mock("@/network/api", () => ({ newsApi: { getNews: vi.fn() } }));

import News from "@/views/News.vue";
import { newsApi } from "@/network/api";
import { loadLocale } from "@/i18n";

const ARTICLES: NewsArticle[] = [
    {
        id: "1",
        source: "ESPN",
        headline: "Knicks win in overtime",
        url: "https://example.com/1",
        author: "Reporter One",
        publishedAt: "2026-10-26T12:00:00Z",
    },
    {
        id: "2",
        source: "Bluesky",
        headline: "Spurs sign a guard",
        url: "https://example.com/2",
        author: "Reporter Two",
        publishedAt: "2026-10-26T13:00:00Z",
    },
];

const getNews = vi.mocked(newsApi.getNews);

const mountNews = async () => {
    const wrapper = mount(News, { global: { stubs: { PageTitle: true } } });
    await flushPromises();
    return wrapper;
};

const summary = (wrapper: Awaited<ReturnType<typeof mountNews>>) => wrapper.find(".result-summary").text();

beforeEach(() => {
    getNews.mockResolvedValue(ARTICLES);
    vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("News", () => {
    it("counts articles in the singular and plural", async () => {
        const wrapper = await mountNews();
        expect(summary(wrapper)).toBe("Showing 2 articles");

        await wrapper.findAll(".filter-pill").find((pill) => pill.text().startsWith("Bluesky"))!.trigger("click");
        expect(summary(wrapper)).toBe("Showing 1 article");
    });

    it("says when a search finds nothing", async () => {
        const wrapper = await mountNews();
        await wrapper.find("input").setValue("zzz");
        expect(summary(wrapper)).toBe('Showing 0 articles for "zzz"');
        expect(wrapper.find(".state-empty").text()).toBe('No results for "zzz"');
    });

    it("reads in Spanish and leaves headlines in their own language", async () => {
        await loadLocale("es");
        const wrapper = await mountNews();

        expect(summary(wrapper)).toBe("Mostrando 2 artículos");
        expect(wrapper.find(".filter-pill").text()).toContain("Todas");
        expect(wrapper.text()).toContain("Knicks win in overtime");
    });

    it("says in Spanish when the news can't load", async () => {
        getNews.mockRejectedValue(new Error("offline"));
        await loadLocale("es");
        const wrapper = await mountNews();

        expect(wrapper.find(".state-error").text()).toContain("No se pudieron cargar las noticias. Inténtalo de nuevo.");
    });
});
