import { useRouter } from 'vue-router';

/** The way back from a sim page to the builder that opened it, if one did. */
export const useBuilderBack = () => {
    const router = useRouter();

    const builderBehind = (): string | null => {
        const back = window.history.state?.back;
        return typeof back === 'string' && back.startsWith('/teambuilder') ? back : null;
    };
    const cameFromBuilder = () => builderBehind() !== null;

    // A saved team reloads from its ?team= URL. An unsaved one was kept as the
    // draft when the game started, and the bare builder restores it, where going
    // back to a ?real= or ?players= URL would load that team afresh.
    const goBack = () => {
        const back = builderBehind();
        if (back && new URLSearchParams(back.split('?')[1] ?? '').has('team')) router.back();
        else if (back) void router.replace('/teambuilder');
        else void router.push('/teambuilder');
    };

    return { cameFromBuilder, goBack };
};
