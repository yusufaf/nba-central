// What one flipped shot does to a finished game's score, for the link preview
// of /game/:id?whatif=<playId>. Mirrors apps/web's src/whatIf/plays.ts,
// src/whatIf/ripple.ts and src/utils/whatIf.ts without the win model, which a
// preview doesn't show; what-if.test.ts compares the two, so change both.

export interface EspnPlay {
	id: string;
	type: { text: string };
	text: string;
	period: { number: number };
	clock: { displayValue: string };
	homeScore?: number;
	awayScore?: number;
	team?: { id: string };
	scoringPlay?: boolean;
	shootingPlay?: boolean;
	pointsAttempted?: number;
	scoreValue?: number;
	participants?: { athlete?: { id?: string } }[];
}

export interface EspnSummary {
	header?: {
		competitions?: {
			competitors?: { homeAway: string; team: { id: string; abbreviation: string } }[];
			status?: { type?: { state?: string } };
		}[];
	};
	plays?: EspnPlay[];
	winprobability?: { playId: string; homeWinPercentage?: number }[];
	boxscore?: {
		players?: {
			statistics?: { athletes?: { athlete?: { id?: string; displayName?: string } }[] }[];
		}[];
	};
}

type Side = "home" | "away";

interface Shot {
	kind: "fg" | "ft";
	points: 1 | 2 | 3;
	made: boolean;
}

export interface ScoredPlay {
	id: string;
	period: number;
	side: Side | null;
	homeScore: number;
	awayScore: number;
	shot: Shot | null;
	type: string;
	text: string;
	// ESPN's id for the acting player: the shooter on every shot
	actorId: string | null;
}

export interface Score {
	home: number;
	away: number;
}

export interface Flip {
	play: ScoredPlay;
	// the real shot
	shot: Shot;
	// the shot was a make with an and-one, which goes with it
	andOne: boolean;
	real: Score;
	edited: Score & { overtime: boolean };
}

const REGULATION_PERIODS = 4;
// "5:12" above a minute, "34.2" below it. ESPN sends some plays without one.
const CLOCK = /^(?:\d+:)?\d+(?:\.\d+)?$/;
const AND_ONE_FREE_THROW = "Free Throw - 1 of 1";
// ESPN labels these free throws "1 of 1" too, so the foul before tells them apart.
const NOT_AND_ONE_FOUL = /technical|flagrant|clear path|away from play|transition take/i;
const POSSESSION_CHANGE = /turnover|traveling/i;

const hasClock = (play: EspnPlay): boolean => CLOCK.test(play.clock.displayValue.trim());

// ESPN repeats some plays verbatim; the score tells apart consecutive
// technical free throws, which share their text.
const duplicateKey = (play: EspnPlay): string =>
	[play.period.number, play.clock.displayValue, play.text, play.awayScore, play.homeScore].join("|");

const shotOf = (play: EspnPlay): Shot | null => {
	const made = play.scoringPlay === true;
	if (/free throw/i.test(play.type.text)) return { kind: "ft", points: 1, made };
	const shooting =
		play.shootingPlay === undefined ? /\b(makes|misses)\b/i.test(play.text) : play.shootingPlay === true;
	if (!shooting) return null;
	let points: 2 | 3 = 2;
	if (play.pointsAttempted === 2 || play.pointsAttempted === 3) points = play.pointsAttempted;
	else if (made && (play.scoreValue === 2 || play.scoreValue === 3)) points = play.scoreValue;
	else if (/three point/i.test(play.text)) points = 3;
	return { kind: "fg", points, made };
};

export const scoredPlays = (
	summary: EspnSummary,
): { home: string; away: string; plays: ScoredPlay[] } | null => {
	const competitors = summary.header?.competitions?.[0]?.competitors ?? [];
	const home = competitors.find((c) => c.homeAway === "home");
	const away = competitors.find((c) => c.homeAway === "away");
	if (!home || !away) return null;

	const seen = new Set<string>();
	const plays: ScoredPlay[] = [];
	let homeScore = 0;
	let awayScore = 0;
	for (const play of summary.plays ?? []) {
		const key = duplicateKey(play);
		if (seen.has(key)) continue;
		seen.add(key);
		if (!hasClock(play)) continue;
		homeScore = play.homeScore ?? homeScore;
		awayScore = play.awayScore ?? awayScore;
		const teamId = play.team?.id;
		plays.push({
			id: play.id,
			period: play.period.number,
			side: teamId === home.team.id ? "home" : teamId === away.team.id ? "away" : null,
			homeScore,
			awayScore,
			shot: shotOf(play),
			type: play.type.text.trim(),
			text: play.text,
			actorId: play.participants?.[0]?.athlete?.id ?? null,
		});
	}
	return { home: home.team.abbreviation, away: away.team.abbreviation, plays };
};

// The index of the and-one free throw of the made field goal at `index`, or -1:
// a "1 of 1" by the shooter's team after a shooting foul by the other team,
// before the next field goal, rebound, turnover or jump ball.
const andOneIndex = (plays: ScoredPlay[], index: number): number => {
	const shooting = plays[index];
	if (shooting.shot?.kind !== "fg" || !shooting.shot.made) return -1;
	let fouled = false;
	let lastFoul = "";
	for (let i = index + 1; i < plays.length; i++) {
		const play = plays[i];
		if (play.period !== shooting.period || play.shot?.kind === "fg") return -1;
		if (/rebound|jump ?ball/i.test(play.type)) return -1;
		if (POSSESSION_CHANGE.test(play.type) || POSSESSION_CHANGE.test(play.text)) return -1;
		if (play.shot?.kind === "ft") {
			if (
				fouled &&
				play.side === shooting.side &&
				play.type === AND_ONE_FREE_THROW &&
				!NOT_AND_ONE_FOUL.test(lastFoul)
			) {
				return i;
			}
			continue;
		}
		if (/foul|technical/i.test(play.type)) lastFoul = play.type;
		if (play.type === "Shooting Foul" && play.side !== null && play.side !== shooting.side) fouled = true;
	}
	return -1;
};

// The final score of the edited plays. The game ends after the first period
// from the 4th on that no longer finishes level, so an overtime it doesn't
// need is dropped.
const finalOf = (plays: ScoredPlay[]): Score => {
	let end = plays[plays.length - 1];
	for (let i = 0; i < plays.length - 1; i++) {
		const play = plays[i];
		const endsPeriod = plays[i + 1].period !== play.period;
		if (endsPeriod && play.period >= REGULATION_PERIODS && play.homeScore !== play.awayScore) {
			end = play;
			break;
		}
	}
	return { home: end.homeScore, away: end.awayScore };
};

// Flips one shot, keeps every later play as it happened and shifts the score
// from that play on. Null when the play isn't a team's shot.
export const flipShot = (plays: ScoredPlay[], playId: string): Flip | null => {
	const index = plays.findIndex((play) => play.id === playId);
	const play = plays[index];
	if (!play?.shot || play.side === null) return null;
	const { shot, side } = play;

	const freeThrow = andOneIndex(plays, index);
	const shotShift = shot.made ? -shot.points : shot.points;
	const freeThrowShift = freeThrow >= 0 && plays[freeThrow].shot?.made ? -1 : 0;
	const edited = finalOf(
		plays.map((p, i) => {
			if (i < index) return p;
			const shift = shotShift + (freeThrow >= 0 && i >= freeThrow ? freeThrowShift : 0);
			return side === "home"
				? { ...p, homeScore: p.homeScore + shift }
				: { ...p, awayScore: p.awayScore + shift };
		}),
	);
	const last = plays[plays.length - 1];
	return {
		play,
		shot,
		andOne: freeThrow >= 0,
		real: { home: last.homeScore, away: last.awayScore },
		edited: { ...edited, overtime: edited.home === edited.away },
	};
};

// The app offers what-if only on a game with a win probability chart: two
// distinct plays with a WP entry (buildWpSeries in apps/web's
// src/utils/winProbability.ts).
const hasWinProbability = (summary: EspnSummary): boolean => {
	const withWp = new Set(
		(summary.winprobability ?? [])
			.filter((entry) => entry.homeWinPercentage !== undefined)
			.map((entry) => entry.playId),
	);
	const distinct = new Set(
		(summary.plays ?? []).filter((play) => withWp.has(play.id) && hasClock(play)).map(duplicateKey),
	);
	return distinct.size >= 2;
};

// "Brunson's". From the player's id, never the play's text: a blocked shot's
// text starts with the blocker. Without a name, the app's own wording: "that".
const shooterOf = (summary: EspnSummary, actorId: string | null): string => {
	const athletes = (summary.boxscore?.players ?? []).flatMap((team) =>
		(team.statistics ?? []).flatMap((group) => group.athletes ?? []),
	);
	const name = athletes.find((a) => actorId !== null && a.athlete?.id === actorId)?.athlete?.displayName?.trim();
	if (!name) return "that";
	const last = name.split(/\s+/).slice(1).join(" ") || name;
	return `${last}${/s$/i.test(last) ? "'" : "'s"}`;
};

export interface WhatIfPreview {
	title: string;
	description: string;
}

// Null for an edit the app would ignore too: an unfinished game, one without
// win probability, or a play that isn't a shot.
export const whatIfPreview = (summary: EspnSummary, playId: string): WhatIfPreview | null => {
	if (summary.header?.competitions?.[0]?.status?.type?.state !== "post") return null;
	if (!hasWinProbability(summary)) return null;
	const game = scoredPlays(summary);
	const flip = game && flipShot(game.plays, playId);
	if (!flip) return null;

	const { shot, andOne, real, edited } = flip;
	const what = shot.kind === "ft" ? "free throw" : String(shot.points);
	const change = shot.made ? `misses${andOne ? " (no and-one)" : ""}` : "goes in";
	const winner = edited.home > edited.away ? game.home : game.away;
	const result = edited.overtime
		? "the game goes to overtime"
		: `${winner} win by ${Math.abs(edited.home - edited.away)}`;
	const score = (s: Score) => `${game.away} ${s.away} – ${s.home} ${game.home}`;
	return {
		title: `If ${shooterOf(summary, flip.play.actorId)} ${what} ${change}, ${result}`,
		description: `Real final: ${score(real)}. What-if final: ${score(edited)}. Every later play is kept as it happened.`,
	};
};
