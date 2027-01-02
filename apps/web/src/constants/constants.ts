import type { DrawerSide } from "@/models/types";

/* UI */
export const ROUTES = [
    { id: "home", path: "/", labelKey: "common.nav.home" },
    { id: "teams", path: "/teams", labelKey: "common.nav.teams", titleKey: "common.pageTitle.teams" },
    {
        id: "teamBuilder",
        path: "/teambuilder",
        labelKey: "common.nav.teamBuilder",
        titleKey: "common.pageTitle.teamBuilder",
    },
    { id: "scores", path: "/scores", labelKey: "common.nav.scores", titleKey: "common.pageTitle.scores" },
    { id: "standings", path: "/standings", labelKey: "common.nav.standings", titleKey: "common.pageTitle.standings" },
    { id: "news", path: "/news", labelKey: "common.nav.news", titleKey: "common.pageTitle.news" },
    { id: "login", path: "/login", labelKey: "common.nav.login", class: "login" },
];

export const DAILY_GAMES = [
    {
        id: "dailyEra",
        path: "/daily",
        nameKey: "common.dailyGames.dailyEra.name",
        blurbKey: "common.dailyGames.dailyEra.blurb",
    },
    {
        id: "capFive",
        path: "/cap-five",
        nameKey: "common.dailyGames.capFive.name",
        blurbKey: "common.dailyGames.capFive.blurb",
    },
    {
        id: "bankShot",
        path: "/bank-shot",
        nameKey: "common.dailyGames.bankShot.name",
        blurbKey: "common.dailyGames.bankShot.blurb",
    },
];

// Ids of Home's hero words: each has a whole-sentence message in home.hero.
export const TYPE_WRITER_WORDS = ["goat", "best", "greatest", "coldest", "dopest", "coolest", "hottest"] as const;

export const VIEWS = {
    DEFAULT: "Default",
    LIST: "List",
};
export const VIEW_OPTIONS = [
    { labelKey: "common.viewMode.default", value: VIEWS.DEFAULT },
    { labelKey: "common.viewMode.list", value: VIEWS.LIST },
];

export const DEFAULT_NOTIFICATION_PROPS = {
    position: "bottom-left",
    closeBtn: true,
    timeout: 2500,
    textColor: "white",
};

// Stored as the description of a team saved without one, so it stays this exact
// English text. My Teams translates it when it shows it.
export const DEFAULT_TEAM_DESCRIPTION = "Custom NBA Team";

export const DRAWER_SIDES: { [key: string]: DrawerSide } = {
    LEFT: "left",
    RIGHT: "right",
};
export const DRAWER_OPTIONS = [
    { labelKey: "common.drawerSide.left", value: DRAWER_SIDES.LEFT },
    { labelKey: "common.drawerSide.right", value: DRAWER_SIDES.RIGHT },
];

export const NOTIFICATION_GRANTED = "granted";
export const NOTIFICATION_DENIED = "denied";

/* NBA Info */
export const NUM_TEAMS = 30;

export const WESTERN_TEAMS = [
    "Dallas Mavericks",
    "Denver Nuggets",
    "Golden State Warriors",
    "Houston Rockets",
    "Los Angeles Clippers",
    "LA Clippers", // API returns this variant
    "Los Angeles Lakers",
    "Memphis Grizzlies",
    "Minnesota Timberwolves",
    "New Orleans Pelicans",
    "Oklahoma City Thunder",
    "Phoenix Suns",
    "Portland Trail Blazers",
    "Sacramento Kings",
    "San Antonio Spurs",
    "Utah Jazz",
];

export const EASTERN_TEAMS = [
    "Atlanta Hawks",
    "Boston Celtics",
    "Brooklyn Nets",
    "Charlotte Hornets",
    "Chicago Bulls",
    "Cleveland Cavaliers",
    "Detroit Pistons",
    "Indiana Pacers",
    "Miami Heat",
    "Milwaukee Bucks",
    "New York Knicks",
    "Orlando Magic",
    "Philadelphia 76ers",
    "Toronto Raptors",
    "Washington Wizards",
];

// Shared by ArenaSection/GMSection's "Filters" dropdown: maps a filter label
// to the team list it matches against, so selecting multiple filters ORs
// them together instead of ANDing them - used to be declared identically in
// both components.
export const CONFERENCE_FILTER_TEAMS: Record<string, string[]> = {
    "Western Conference": WESTERN_TEAMS,
    "Eastern Conference": EASTERN_TEAMS,
};

export const HOME = "home";
export const AWAY = "away";

/* Scoreboard */
export const ZERO_CLOCK = "0.0";
export const GAME_STATUS = {
    SCHEDULED: "STATUS_SCHEDULED",
    IN_PROGRESS: "STATUS_IN_PROGRESS",
    COMPLETED: "STATUS_COMPLETED",
    FINAL: "STATUS_FINAL",
};

export const STAT_COLUMNS = {
    STANDARD: ["MIN", "PTS", "FG", "3PT", "FT", "REB", "AST", "TO", "STL", "BLK", "PF", "+/-"],
    ADVANCED: ["OREB", "DREB", "FG%", "3P%", "FT%"],
} as const;

export const PLAY_TYPES = {
    ALL: "all",
    SHOT: "shot",
    FOUL: "foul",
    TURNOVER: "turnover",
    SUBSTITUTION: "substitution",
} as const;

/* API URLs for reference
- https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/7
- ESPN Scoreboard: http://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard
- ESPN News: http://site.api.espn.com/apis/site/v2/sports/basketball/nba/news
- NBA.com Scoreboard: https://nba-prod-us-east-1-mediaops-stats.s3.amazonaws.com/NBA/liveData/scoreboard/todaysScoreboard_00.json
- NBA.com Standings: http://data.nba.net/prod/v1/current/standings_conference.json
*/

export const WIKIPEDIA_PREFIX = "https://en.wikipedia.org/wiki/";

/* Coaches Data Function:
const coachesData = [];

const flattenedData = coachesData.map(coach => {
    const [rank, name, from, to, yrs, g, w, l, wlPercent, wGreaterThan500, playoffG = 0, playoffW = 0, playoffL = 0, playoffWLPercent = 0, confTitles = 0, championships = 0] = coach[Object.keys(coach)[0]];
    return {
      rank,
      name,
      from,
      to,
      yrs,
      g,
      w,
      l,
      wlPercent,
      wGreaterThan500,
      playoffG,
      playoffW,
      playoffL,
      playoffWLPercent,
      confTitles,
      championships
    };
  });
  
  console.log(flattenedData);

*/
