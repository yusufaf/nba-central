import 'vue-i18n';

// Autocomplete for t() keys. It doesn't catch typos: t() accepts any string.
// Only `common` is required, because it is the only area loaded eagerly.
declare module 'vue-i18n' {
    export interface DefineLocaleMessage {
        common: (typeof import('./locales/en/common.json'))['common'];
        home?: (typeof import('./locales/en/home.json'))['home'];
        shell?: (typeof import('./locales/en/shell.json'))['shell'];
        teams?: (typeof import('./locales/en/teams.json'))['teams'];
        publicTeam?: (typeof import('./locales/en/publicTeam.json'))['publicTeam'];
        teamBuilder?: (typeof import('./locales/en/teamBuilder.json'))['teamBuilder'];
        teamPicker?: (typeof import('./locales/en/teamPicker.json'))['teamPicker'];
        scores?: (typeof import('./locales/en/scores.json'))['scores'];
        game?: (typeof import('./locales/en/game.json'))['game'];
        boxScore?: (typeof import('./locales/en/boxScore.json'))['boxScore'];
        standings?: (typeof import('./locales/en/standings.json'))['standings'];
        news?: (typeof import('./locales/en/news.json'))['news'];
        daily?: (typeof import('./locales/en/daily.json'))['daily'];
        sim?: (typeof import('./locales/en/sim.json'))['sim'];
        settings?: (typeof import('./locales/en/settings.json'))['settings'];
        scene3d?: (typeof import('./locales/en/scene3d.json'))['scene3d'];
    }
}
