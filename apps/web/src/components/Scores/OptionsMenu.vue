<script setup lang="ts">
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import CustomSwitch from "./CustomSwitch.vue";
import { MoreVertical } from "lucide-vue-next";
import { useI18n } from "vue-i18n";

interface Props {
    hideScores: boolean;
    useShortNames: boolean;
    hideFinishedGames: boolean;
}

const props = defineProps<Props>();
const { t } = useI18n();

const emit = defineEmits<{
    'update:hideScores': [value: boolean];
    'update:useShortNames': [value: boolean];
    'update:hideFinishedGames': [value: boolean];
}>();

const handleHideScoresChange = (value: boolean) => {
    emit('update:hideScores', value);
};

const handleUseShortNamesChange = (value: boolean) => {
    emit('update:useShortNames', value);
};

const handleHideFinishedGamesChange = (value: boolean) => {
    emit('update:hideFinishedGames', value);
};
</script>

<template>
    <DropdownMenu>
        <DropdownMenuTrigger as-child>
            <Button variant="ghost" size="icon" :title="t('scores.options.more')">
                <MoreVertical class="h-5 w-5" />
            </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-60">
            <div class="cursor-default px-4 py-3 text-foreground hover:bg-accent/15">
                <div class="flex items-center justify-between w-full gap-4">
                    <Label for="hide-scores" class="cursor-pointer text-[0.95rem] font-medium">{{ t("scores.options.hideScores") }}</Label>
                    <CustomSwitch
                        id="hide-scores"
                        :checked="props.hideScores"
                        @update:checked="handleHideScoresChange"
                    />
                </div>
            </div>
            <div class="cursor-default px-4 py-3 text-foreground hover:bg-accent/15">
                <div class="flex items-center justify-between w-full gap-4">
                    <Label for="hide-finished" class="cursor-pointer text-[0.95rem] font-medium">{{ t("scores.options.hideFinished") }}</Label>
                    <CustomSwitch
                        id="hide-finished"
                        :checked="props.hideFinishedGames"
                        @update:checked="handleHideFinishedGamesChange"
                    />
                </div>
            </div>
            <div class="cursor-default px-4 py-3 text-foreground hover:bg-accent/15">
                <div class="flex items-center justify-between w-full gap-4">
                    <Label for="short-names" class="cursor-pointer text-[0.95rem] font-medium">{{ t("scores.options.shortNames") }}</Label>
                    <CustomSwitch
                        id="short-names"
                        :checked="props.useShortNames"
                        @update:checked="handleUseShortNamesChange"
                    />
                </div>
            </div>
            <DropdownMenuSeparator />
        </DropdownMenuContent>
    </DropdownMenu>
</template>
