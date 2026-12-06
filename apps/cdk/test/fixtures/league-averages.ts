// Hand-written in the shape of basketball-reference.com's League Averages
// pages; no copy of a real page is kept in the repo.
export const leagueAveragesPage = (rows: string) => `
<html><body>
<table class="stats_table sortable " id="stats-Regular-Season">
	<thead><tr><th data-stat="ranker">Rk</th><th data-stat="season">Season</th></tr></thead>
	<tbody>${rows}</tbody>
</table>
<table class="stats_table sortable " id="stats-Playoffs">
	<tbody>${leagueAveragesRow({ year: 1996, pts: "99.0" })}</tbody>
</table>
</body></html>
`;

const cells = {
	mp_per_g: "241.0",
	fg_per_g: "37.0",
	fga_per_g: "80.0",
	fg3_per_g: "5.0",
	fg3a_per_g: "14.0",
	ft_per_g: "18.0",
	fta_per_g: "24.0",
	orb_per_g: "12.0",
	drb_per_g: "29.0",
	trb_per_g: "41.0",
	ast_per_g: "22.0",
	stl_per_g: "8.0",
	blk_per_g: "5.0",
	tov_per_g: "15.0",
	pf_per_g: "21.0",
	pts_per_g: "97.0",
	pace: "91.0",
};

export const leagueAveragesRow = ({
	year,
	league = "NBA",
	pts = "97.0",
	blank = [] as string[],
	values = {} as Record<string, string>,
}: {
	year: number;
	league?: string;
	pts?: string;
	blank?: string[];
	values?: Record<string, string>;
}) => {
	const all: Record<string, string> = { ...cells, pts_per_g: pts, ...values };
	for (const stat of blank) all[stat] = "";
	const label = `${year - 1}-${String(year % 100).padStart(2, "0")}`;
	return `
	<tr>
		<th data-stat="ranker">1</th>
		<td data-stat="season"><a href="/leagues/${league}_${year}.html">${label}</a></td>
		<td data-stat="lg_id"><a href="/leagues/${league}_${year}.html">${league}</a></td>
		${Object.entries(all)
			.map(([stat, value]) => `<td class="right ${value ? "" : "iz"}" data-stat="${stat}">${value}</td>`)
			.join("")}
	</tr>`;
};
