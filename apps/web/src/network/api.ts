import axios from 'axios';
import { createLimiter } from '@/utils/limit';
import type {
    InitiateMultipartUploadPayload,
    InitiateMultipartUploadResponse,
    CompleteMultipartUploadPayload,
    CompleteMultipartUploadResponse,
    GetMultipartSignedUrlsPayload,
    GetMultipartSignedUrlsResponse,
    DeleteFilePayload,
    DeleteFileResponse,
    GetUserSettingsResponse,
    UpdateUserSettingsResponse,
    GetUserStatsResponse,
    UploadAvatarResponse,
    ExportUserDataResponse,
    DeleteUserDataResponse,
    SaveTeamPayload,
    UpdateTeamPayload,
    CreateTeamResponse,
    ListTeamsResponse,
    GetTeamResponse,
    UpdateTeamResponse,
    DeleteTeamResponse,
    PublishTeamPayload,
    PublishTeamResponse,
    GetPublicTeamResponse,
    SendFeedbackPayload,
    SendFeedbackResponse,
    GetNewsResponse,
    GetPlayersParams,
    GetPlayersResponse,
    GetPlayerStatsResponse,
    ArenaImageSlot,
    CustomArenaPayload,
    CreateCustomArenaResponse,
    ListCustomArenasResponse,
    UpdateCustomArenaResponse,
    DeleteCustomArenaResponse,
    UploadArenaImageResponse,
    DeleteArenaImageResponse,
    GetDailyEraResponse,
    DailyEraGuessPayload,
    GuessDailyEraResponse,
    GetCapFiveResponse,
    CapFiveSubmitPayload,
    SubmitCapFiveResponse,
} from '@/models/api';
import type { SettingsMap } from '@/constants/settings';
import type { PersonAppearance, StaffAppearance } from '@/constants/appearance';
import type { SimProfilesResponse, SimSeasonProfilesResponse } from '@/sim/types';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Wired up by App.vue on mount, once useLogto() is available inside a
// component's setup context (this module isn't one). Before that happens —
// or if the user isn't signed in — requests simply go out unauthenticated,
// same as today; apiAuthorizer.ts is what actually enforces auth.
type AccessTokenGetter = () => Promise<string | undefined>;
let getAccessToken: AccessTokenGetter | undefined;

export const setAccessTokenGetter = (getter: AccessTokenGetter): void => {
    getAccessToken = getter;
};

api.interceptors.request.use(async (config) => {
    const token = await getAccessToken?.();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Files API - matches FILES_ROUTES in CDK
export const fileApi = {
    initiateMultipartUpload: async (
        payload: InitiateMultipartUploadPayload,
    ): Promise<InitiateMultipartUploadResponse> => {
        const response = await api.post(
            '/api/files/initiate-multipart-upload',
            payload,
        );
        return response.data;
    },
    completeMultipartUpload: async (
        payload: CompleteMultipartUploadPayload,
    ): Promise<CompleteMultipartUploadResponse> => {
        const response = await api.post(
            '/api/files/complete-multipart-upload',
            payload,
        );
        return response.data;
    },
    getMultipartSignedUploadUrls: async (
        payload: GetMultipartSignedUrlsPayload,
    ): Promise<GetMultipartSignedUrlsResponse> => {
        const response = await api.post(
            '/api/files/get-multipart-signed-upload-urls',
            payload,
        );
        return response.data;
    },
    deleteFile: async (
        payload: DeleteFilePayload,
    ): Promise<DeleteFileResponse> => {
        const response = await api.post('/api/files/delete-file', payload);
        return response.data;
    },
};

// Settings API - matches USERS_ROUTES in CDK. The user is whoever the
// access token says; there is no user id to send.
export const settingsApi = {
    get: async (): Promise<GetUserSettingsResponse> => {
        const response = await api.get('/api/users/settings/get');
        return response.data;
    },
    update: async (
        settings: SettingsMap,
    ): Promise<UpdateUserSettingsResponse> => {
        const response = await api.put('/api/users/settings/update', {
            settings,
        });
        return response.data;
    },
    // The one-time upload of local preferences. Only writes if the account
    // has no settings yet, and returns whatever the server holds after.
    initialize: async (
        settings: SettingsMap,
    ): Promise<UpdateUserSettingsResponse> => {
        const response = await api.put('/api/users/settings/update', {
            settings,
            initialize: true,
        });
        return response.data;
    },
};

// Profile API - the rest of USERS_ROUTES. Also keyed by the access token.
export const profileApi = {
    getStats: async (): Promise<GetUserStatsResponse> => {
        const response = await api.get('/api/users/stats/get');
        return response.data;
    },
    // Base64 image bytes; the server reads the type from the bytes.
    uploadAvatar: async (image: string): Promise<UploadAvatarResponse> => {
        const response = await api.put('/api/users/avatar/upload', { image });
        return response.data;
    },
};

// Everything the account stores, exported or deleted. Also keyed by the
// access token: neither call takes a user id.
export const accountDataApi = {
    exportData: async (): Promise<ExportUserDataResponse> => {
        const response = await api.get('/api/users/data/export');
        return response.data;
    },
    deleteData: async (): Promise<DeleteUserDataResponse> => {
        const response = await api.delete('/api/users/data');
        return response.data;
    },
};

// Teams API - matches TEAMS_ROUTES in CDK
export const teamApi = {
    createTeam: async (
        payload: SaveTeamPayload,
    ): Promise<CreateTeamResponse> => {
        const response = await api.post('/api/teams/create', payload);
        return response.data;
    },
    listTeams: async (): Promise<ListTeamsResponse> => {
        const response = await api.get('/api/teams/list');
        return response.data;
    },
    getTeam: async (teamUUID: string): Promise<GetTeamResponse> => {
        const response = await api.get(`/api/teams/get/${teamUUID}`);
        return response.data;
    },
    updateTeam: async (
        payload: UpdateTeamPayload,
    ): Promise<UpdateTeamResponse> => {
        const response = await api.put('/api/teams/update', payload);
        return response.data;
    },
    deleteTeam: async (teamUUID: string): Promise<DeleteTeamResponse> => {
        const response = await api.delete(`/api/teams/delete/${teamUUID}`);
        return response.data;
    },
    // Anonymous — no Authorization header is needed and none is required.
    getPublicTeam: async (teamUUID: string): Promise<GetPublicTeamResponse> => {
        const response = await api.get(`/api/teams/public/${teamUUID}`);
        return response.data;
    },
    publish: async (
        payload: PublishTeamPayload,
    ): Promise<PublishTeamResponse> => {
        const response = await api.put('/api/teams/publish', payload);
        return response.data;
    },
};

// Feedback API - matches FEEDBACK_ROUTES in CDK
export const feedbackApi = {
    send: async (
        payload: SendFeedbackPayload,
    ): Promise<SendFeedbackResponse> => {
        const response = await api.post('/api/feedback/send', payload);
        return response.data;
    },
};

// A remix or loaded team fetches every slot's stats at once; spread those
// reads rather than firing 13 Lambda calls together.
export const PLAYER_STATS_CONCURRENCY = 3;
// A request that never settles would hold one of those slots for good, so cap
// it. The deadline covers the whole task, the token interceptor included, and
// aborts the request, so a token that turns up late never sends it.
export const PLAYER_STATS_TIMEOUT_MS = 20_000;
const limitPlayerStats = createLimiter(PLAYER_STATS_CONCURRENCY, {
    timeoutMs: PLAYER_STATS_TIMEOUT_MS,
});

// Data API - matches DATA_ROUTES in CDK
export const dataApi = {
    getPlayers: async (
        params: GetPlayersParams = {},
    ): Promise<GetPlayersResponse> => {
        const response = await api.get<GetPlayersResponse>(
            '/api/data/get-players',
            { params },
        );
        return response.data;
    },
    getPlayerStats: (playerId: string): Promise<GetPlayerStatsResponse> =>
        limitPlayerStats(async (signal) => {
            const response = await api.get<GetPlayerStatsResponse>(
                '/api/data/get-player-stats',
                { params: { playerId }, signal },
            );
            return response.data;
        }),
    // Both sides of an exhibition game. `players` holds 5-15 player ids or
    // "custom", in roster order; `opp` names a team-season, e.g. "CHI-1996".
    // A `team`, also a team-season, plays the user's side instead of `players`.
    getSimProfiles: async (opp: string, players: string[], team: string | null = null): Promise<SimProfilesResponse> => {
        const response = await api.get<SimProfilesResponse>('/api/data/get-sim-profiles', {
            params: team ? { opp, team } : { opp, players: players.join(',') },
        });
        return response.data;
    },
    // A whole season: every other team of `season` (a team-season, e.g.
    // "CHI-1996") and the visitor's `players` in that team's place.
    getSimSeason: async (season: string, players: string[]): Promise<SimSeasonProfilesResponse> => {
        const response = await api.get<SimSeasonProfilesResponse>('/api/data/get-sim-profiles', {
            params: { season, players: players.join(',') },
        });
        return response.data;
    },
};

// News API
export const newsApi = {
    getNews: async (): Promise<GetNewsResponse> => {
        const response = await api.get<GetNewsResponse>('/api/news/get');
        return response.data;
    },
};

// Daily Era API - matches DAILY_ERA_ROUTES in CDK. Anonymous.
export const dailyEraApi = {
    getPuzzle: async (date: string): Promise<GetDailyEraResponse> => {
        const response = await api.get<GetDailyEraResponse>(`/api/daily/era/${date}`);
        return response.data;
    },
    guess: async (payload: DailyEraGuessPayload): Promise<GuessDailyEraResponse> => {
        const response = await api.post<GuessDailyEraResponse>('/api/daily/era/guess', payload);
        return response.data;
    },
};

// Cap Five API - matches CAP_FIVE_ROUTES in CDK. Anonymous.
export const capFiveApi = {
    getPuzzle: async (date: string): Promise<GetCapFiveResponse> => {
        const response = await api.get<GetCapFiveResponse>(`/api/daily/cap-five/${date}`);
        return response.data;
    },
    submit: async (payload: CapFiveSubmitPayload): Promise<SubmitCapFiveResponse> => {
        const response = await api.post<SubmitCapFiveResponse>('/api/daily/cap-five/submit', payload);
        return response.data;
    },
};

// Custom GM API
export const customGMApi = {
    create: async (data: { name: string; teams: string[]; appearance?: StaffAppearance | null }) => {
        const response = await api.post('/api/custom-entities/gm/create', data);
        return response.data;
    },
    list: async () => {
        const response = await api.get('/api/custom-entities/gm/list');
        return response.data;
    },
    update: async (gmUUID: string, data: { name: string; teams: string[]; appearance?: StaffAppearance | null }) => {
        const response = await api.put('/api/custom-entities/gm/update', { gmUUID, ...data });
        return response.data;
    },
    delete: async (gmUUID: string) => {
        const response = await api.delete(`/api/custom-entities/gm/delete/${gmUUID}`);
        return response.data;
    },
};

// Custom Coach API
export const customCoachApi = {
    create: async (data: { name: string; overallRating: number; specialty: string; appearance?: StaffAppearance | null }) => {
        const response = await api.post('/api/custom-entities/coach/create', data);
        return response.data;
    },
    list: async () => {
        const response = await api.get('/api/custom-entities/coach/list');
        return response.data;
    },
    update: async (
        coachUUID: string,
        data: { name: string; overallRating: number; specialty: string; appearance?: StaffAppearance | null },
    ) => {
        const response = await api.put('/api/custom-entities/coach/update', { coachUUID, ...data });
        return response.data;
    },
    delete: async (coachUUID: string) => {
        const response = await api.delete(`/api/custom-entities/coach/delete/${coachUUID}`);
        return response.data;
    },
};

// Custom Arena API. Images are their own calls: base64 bytes for one slot,
// whose type the server reads from the bytes.
export const customArenaApi = {
    create: async (data: CustomArenaPayload): Promise<CreateCustomArenaResponse> => {
        const response = await api.post('/api/custom-entities/arena/create', data);
        return response.data;
    },
    list: async (): Promise<ListCustomArenasResponse> => {
        const response = await api.get('/api/custom-entities/arena/list');
        return response.data;
    },
    update: async (arenaUUID: string, data: CustomArenaPayload): Promise<UpdateCustomArenaResponse> => {
        const response = await api.put('/api/custom-entities/arena/update', { arenaUUID, ...data });
        return response.data;
    },
    delete: async (arenaUUID: string): Promise<DeleteCustomArenaResponse> => {
        const response = await api.delete(`/api/custom-entities/arena/delete/${arenaUUID}`);
        return response.data;
    },
    uploadImage: async (
        arenaUUID: string,
        slot: ArenaImageSlot,
        image: string,
    ): Promise<UploadArenaImageResponse> => {
        const response = await api.put(`/api/custom-entities/arena/${arenaUUID}/image`, { slot, image });
        return response.data;
    },
    deleteImage: async (arenaUUID: string, slot: ArenaImageSlot): Promise<DeleteArenaImageResponse> => {
        const response = await api.delete(`/api/custom-entities/arena/${arenaUUID}/image/${slot}`);
        return response.data;
    },
};

// Custom Player API
export const customPlayerApi = {
    create: async (data: {
        name: string;
        position: string;
        heightFeet: number;
        heightInches: number;
        weightPounds: number;
        overallRating: number;
        appearance?: PersonAppearance | null;
    }) => {
        const response = await api.post('/api/custom-entities/player/create', data);
        return response.data;
    },
    list: async () => {
        const response = await api.get('/api/custom-entities/player/list');
        return response.data;
    },
    update: async (playerUUID: string, data: {
        name: string;
        position: string;
        heightFeet: number;
        heightInches: number;
        weightPounds: number;
        overallRating: number;
        appearance?: PersonAppearance | null;
    }) => {
        const response = await api.put('/api/custom-entities/player/update', { playerUUID, ...data });
        return response.data;
    },
    delete: async (playerUUID: string) => {
        const response = await api.delete(`/api/custom-entities/player/delete/${playerUUID}`);
        return response.data;
    },
};
