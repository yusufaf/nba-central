<script setup lang="ts">
import { ref } from 'vue';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MapPin, Flag, Paperclip } from 'lucide-vue-next';
import HistoricalTeamCombobox from './HistoricalTeamCombobox.vue';
import HistoricalLogoPicker from './HistoricalLogoPicker.vue';
import HistoricalJerseyPicker from './HistoricalJerseyPicker.vue';
import JerseyDrawingCanvas from './JerseyDrawingCanvas.vue';
import UniformColourFields from './UniformColourFields.vue';
import RosterNumberFields from './RosterNumberFields.vue';
import type { TeamUniform } from '@/models/api';
import type { RosterNumbers, RosterRow } from '@/utils/rosterNumbers';
import type { CurrentTeamLogo } from '@/models/types';
import currentTeamLogosData from '@/assets/data/currentTeamLogos.json';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

interface HistoricalTeam {
    name: string;
    city: string;
    country: string;
}

const currentTeamLogos = currentTeamLogosData as CurrentTeamLogo[];

const showTeamCustomizationDialog = defineModel<boolean>(
    'showTeamCustomizationDialog',
);
const teamDescription = defineModel<string>('teamDescription');
const teamCity = defineModel<string>('teamCity');
const teamCountry = defineModel<string>('teamCountry');
const teamLogo = defineModel<string>('teamLogo');
const teamJersey = defineModel<string>('teamJersey');
const teamUniform = defineModel<TeamUniform | null>('teamUniform', { default: null });
const teamNumbers = defineModel<RosterNumbers>('teamNumbers', { default: () => ({}) });
withDefaults(defineProps<{ roster?: RosterRow[] }>(), { roster: () => [] });
const selectedFile = ref<File | null>(null);

/**
 * The all-time logo/jersey pickers' fullscreen overlays teleport to <body>,
 * outside this DialogContent's own DOM subtree, so reka-ui's
 * dismissable-layer logic sees every click inside either as a click
 * "outside" the dialog and closes it instantly. Track each picker's expanded
 * state and swallow those outside interactions while either is up.
 */
const historicalLogoPickerExpanded = ref(false);
const historicalJerseyPickerExpanded = ref(false);

const onDialogInteractOutside = (event: Event) => {
    if (historicalLogoPickerExpanded.value || historicalJerseyPickerExpanded.value) {
        event.preventDefault();
    }
};

const handleLogoClick = (value: any) => {
    teamLogo.value = value;
};

const handleHistoricalTeamSelect = (team: HistoricalTeam) => {
    teamCity.value = team.city;
    teamCountry.value = team.country;
};

const handleFileChange = (event: Event) => {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files[0]) {
        selectedFile.value = target.files[0];
    }
};
</script>

<template>
    <Dialog v-model:open="showTeamCustomizationDialog">
        <DialogContent
            class="max-w-2xl max-h-[90vh] overflow-y-auto"
            @interact-outside="onDialogInteractOutside"
        >
            <DialogHeader>
                <DialogTitle>{{ t('teamBuilder.customize.title') }}</DialogTitle>
            </DialogHeader>

            <div class="space-y-8">
                <!-- Team Description -->
                <div class="space-y-2 pb-4">
                    <Label for="team-description" class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.description') }}</Label>
                    <textarea
                        id="team-description"
                        v-model="teamDescription"
                        class="flex min-h-[7.5rem] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus:!border-primary-strong focus-visible:!border-primary-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        :placeholder="t('teamBuilder.customize.descriptionPlaceholder')"
                    />
                </div>

                <!-- Historical Team -->
                <div class="space-y-2 pb-4">
                    <Label class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.historical') }}</Label>
                    <HistoricalTeamCombobox @select="handleHistoricalTeamSelect" />
                    <p class="text-xs text-muted-foreground">
                        {{ t('teamBuilder.customize.historicalHint') }}
                    </p>
                </div>

                <!-- City -->
                <div class="space-y-2 pb-4">
                    <Label for="team-city" class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.city') }}</Label>
                    <div class="relative">
                        <MapPin class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            id="team-city"
                            v-model="teamCity"
                            :placeholder="t('teamBuilder.customize.cityPlaceholder')"
                            class="pl-10"
                        />
                    </div>
                </div>

                <!-- Country -->
                <div class="space-y-2 pb-4">
                    <Label for="team-country" class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.country') }}</Label>
                    <div class="relative">
                        <Flag class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            id="team-country"
                            v-model="teamCountry"
                            :placeholder="t('teamBuilder.customize.countryPlaceholder')"
                            class="pl-10"
                        />
                    </div>
                </div>

                <!-- Team Logo Upload -->
                <div class="space-y-2 pb-4">
                    <Label for="team-logo-upload" class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.logo') }}</Label>
                    <div class="relative">
                        <Paperclip class="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                        <input
                            id="team-logo-upload"
                            type="file"
                            accept="image/*,.jpg,.png"
                            @change="handleFileChange"
                            class="flex h-10 w-full rounded-md border border-input bg-background px-10 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus:!border-primary-strong focus-visible:!border-primary-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                    </div>
                </div>

                <!-- Existing Team Logos -->
                <div class="space-y-2 pb-4">
                    <Label class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.existingLogo') }}</Label>
                    <Tabs default-value="current">
                        <TabsList class="grid w-full grid-cols-2">
                            <TabsTrigger value="current">{{ t('teamBuilder.customize.current') }}</TabsTrigger>
                            <TabsTrigger value="all-time">{{ t('teamBuilder.customize.allTime') }}</TabsTrigger>
                        </TabsList>
                        <TabsContent value="current" class="mt-4">
                            <div class="team-logos">
                                <template v-for="team in currentTeamLogos" :key="team.slug">
                                    <img
                                        :src="team.logo"
                                        :alt="team.name"
                                        class="team-logo"
                                        :class="{ selected: team.logo === teamLogo }"
                                        @click="() => handleLogoClick(team.logo)"
                                    />
                                </template>
                            </div>
                        </TabsContent>
                        <TabsContent value="all-time" class="mt-4">
                            <HistoricalLogoPicker
                                v-model:teamLogo="teamLogo"
                                v-model:expanded="historicalLogoPickerExpanded"
                            />
                        </TabsContent>
                    </Tabs>
                </div>

                <!-- Team Jersey -->
                <div class="space-y-2">
                    <Label class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.jersey') }}</Label>
                    <div v-if="teamJersey" class="jersey-preview">
                        <img :src="teamJersey" :alt="t('teamBuilder.customize.jerseyAlt')" class="jersey-preview-image" />
                    </div>
                    <Tabs :default-value="(teamJersey ?? '').startsWith('data:') ? 'draw' : 'pick'">
                        <TabsList class="grid w-full grid-cols-2">
                            <TabsTrigger value="pick">{{ t('teamBuilder.customize.pickJersey') }}</TabsTrigger>
                            <TabsTrigger value="draw">{{ t('teamBuilder.customize.drawJersey') }}</TabsTrigger>
                        </TabsList>
                        <TabsContent value="pick" class="mt-4">
                            <HistoricalJerseyPicker
                                v-model:teamJersey="teamJersey"
                                v-model:expanded="historicalJerseyPickerExpanded"
                            />
                        </TabsContent>
                        <TabsContent value="draw" class="mt-4">
                            <JerseyDrawingCanvas v-model:teamJersey="teamJersey" />
                        </TabsContent>
                    </Tabs>
                </div>

                <div class="space-y-2">
                    <h3 class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.uniform') }}</h3>
                    <p class="text-sm text-muted-foreground">{{ t('teamBuilder.customize.shownIn3d') }}</p>
                    <UniformColourFields v-model:uniform="teamUniform" :jersey-url="teamJersey" />
                </div>

                <div class="space-y-2">
                    <h3 class="text-base font-semibold text-foreground">{{ t('teamBuilder.customize.numbers') }}</h3>
                    <p class="text-sm text-muted-foreground">{{ t('teamBuilder.customize.shownIn3d') }}</p>
                    <RosterNumberFields v-model:numbers="teamNumbers" :roster="roster" />
                </div>
            </div>
        </DialogContent>
    </Dialog>
</template>

<style scoped>
/* Force orange focus borders for inputs and textareas */
input:focus,
input:focus-visible,
textarea:focus,
textarea:focus-visible {
    border-color: hsl(var(--primary-strong));
    box-shadow: none;
    outline: none;
}

.jersey-preview {
    display: flex;
    justify-content: center;
    padding: 0.75rem;
    border: 0.0625rem solid hsl(var(--border));
    border-radius: var(--radius);
    background: hsl(var(--foreground) / 0.04);
}

.jersey-preview-image {
    max-height: 8rem;
    object-fit: contain;
}

.team-logos {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.25rem, 1fr));
    gap: 0.75rem;
}

.team-logo {
    border: 0.125rem solid hsl(var(--border));
    border-radius: 0.5rem;
    cursor: pointer;
    height: 6.25rem;
    width: 6.25rem;
    object-fit: contain;
    transition: border-color 0.2s;
}

.team-logo:hover {
    border-color: hsl(var(--primary-strong));
}

.team-logo.selected {
    border: 0.25rem solid hsl(var(--primary-strong));
    box-shadow: 0 0 0 0.125rem hsl(var(--primary) / 0.2);
}

</style>
