<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMediaQuery } from '@vueuse/core';
import PlayerSlot from './PlayerSlot.vue';
import CourtStage from '@/components/court/CourtStage.vue';
import { ratingTier, averageRating } from '@/constants/ratings';
import type { RatingSource } from '@/models/types';
import type { CourtDesign } from '@/models/api';

interface Player {
  id: string;
  fullName: string;
  first_name: string;
  last_name: string;
  position: string;
  team: {
    full_name: string;
    abbreviation: string;
  };
  playerStats?: any[];
  rating?: number;
  ratingSource?: RatingSource;
  overallRating?: number;
}

interface Props {
  selectedPlayers: Map<number, Player>;
  cardsFlipped: Map<number, boolean>;
  /** Slot index -> name of the player currently being fetched into that slot. */
  pendingPlayers?: Map<number, string>;
  draggingSlot?: number | null;
  dropTargetSlot?: number | null;
  pickedUpSlot?: number | null;
  liveMessage?: string;
  /** The team's arena court, drawn behind the starters. */
  court?: CourtDesign | null;
  courtLogoUrl?: string;
  courtDrawingUrl?: string;
}

const props = withDefaults(defineProps<Props>(), {
  pendingPlayers: () => new Map(),
  draggingSlot: null,
  dropTargetSlot: null,
  pickedUpSlot: null,
  liveMessage: '',
  court: null,
  courtLogoUrl: undefined,
  courtDrawingUrl: undefined,
});

const emit = defineEmits<{
  'addPlayer': [index: number];
  'removePlayer': [index: number];
  'flipCard': [index: number];
  'viewStats': [index: number];
  'retryStats': [index: number];
  'compare': [index: number];
  'dragStart': [index: number, event: DragEvent];
  'dragEnd': [];
  'dragOver': [index: number, event: DragEvent];
  'dragLeave': [index: number];
  'dropSlot': [index: number, event: DragEvent];
  'pickup': [index: number];
  'cancelPickup': [];
}>();

const { t } = useI18n();

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
const STARTER_INDICES = [1, 2, 3, 4, 5];
const BENCH_INDICES = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

const starterCount = computed(() => {
  return STARTER_INDICES.filter(i => props.selectedPlayers.has(i)).length;
});

const benchCount = computed(() => {
  return BENCH_INDICES.filter(i => props.selectedPlayers.has(i)).length;
});

const ratingOf = (index: number): number | undefined => {
  const player = props.selectedPlayers.get(index);
  return player?.rating ?? player?.overallRating;
};

// The headline number for the lineup. Averages only the starters that have a
// rating, so an unrated player doesn't drag the team down to zero - and shows
// how many of the five it's actually based on.
const starterRating = computed(() =>
  averageRating(STARTER_INDICES.map(ratingOf)),
);

const ratedStarterCount = computed(
  () => STARTER_INDICES.filter(i => ratingOf(i) !== undefined).length,
);

const isPickupActive = computed(() => props.pickedUpSlot !== null);

// The same query as the starters' five-column rule below, in px like it:
// the floor only tilts back when the five cards stand in one row.
const startersInOneRow = useMediaQuery('(min-width: 1280px)'); // style-guard-allow: px-unit

// Escape cancels a keyboard pickup from anywhere in the roster, so it's bound
// once here rather than on every slot.
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isPickupActive.value) {
    event.stopPropagation();
    emit('cancelPickup');
  }
};
</script>

<template>
  <div class="roster-section" @keydown="onKeydown">
    <!-- Announces the keyboard move flow, which has no visible text of its own. -->
    <div class="sr-only" role="status" aria-live="polite">{{ liveMessage }}</div>

    <!-- Starting Lineup Section -->
    <div class="lineup-section">
      <div class="section-header">
        <h3 class="section-subtitle">{{ t('teamBuilder.roster.startingLineup') }}</h3>
        <div class="header-meta">
          <div
            v-if="starterRating !== null"
            class="team-rating"
            :class="`rating-${ratingTier(starterRating)}`"
            :title="t('teamBuilder.roster.averageRating', { count: ratedStarterCount }, ratedStarterCount)"
          >
            <span class="team-rating-value">{{ starterRating }}</span>
            <span class="team-rating-label">{{ t('teamBuilder.roster.overall') }}</span>
          </div>
          <div class="starter-count">{{ starterCount }}/5</div>
          <slot name="lineup-actions" />
        </div>
      </div>
      <CourtStage :court="court" :logo-url="courtLogoUrl" :drawing-url="courtDrawingUrl" :tilted="startersInOneRow">
        <div class="starters-grid">
          <PlayerSlot
            v-for="(index, posIndex) in STARTER_INDICES"
            :key="index"
            :slot-index="index"
            :position="POSITIONS[posIndex]"
            :player="selectedPlayers.get(index)"
            :is-flipped="cardsFlipped.get(index)"
            :pending-name="pendingPlayers.get(index)"
            :is-dragging="draggingSlot === index"
            :is-drop-target="dropTargetSlot === index"
            :is-picked-up="pickedUpSlot === index"
            :is-pickup-active="isPickupActive"
            @add="emit('addPlayer', $event)"
            @remove="emit('removePlayer', $event)"
            @flip="emit('flipCard', $event)"
            @view-stats="emit('viewStats', $event)"
            @retry-stats="emit('retryStats', $event)"
            @compare="emit('compare', $event)"
            @drag-start="(slot, event) => emit('dragStart', slot, event)"
            @drag-end="emit('dragEnd')"
            @drag-over="(slot, event) => emit('dragOver', slot, event)"
            @drag-leave="emit('dragLeave', $event)"
            @drop="(slot, event) => emit('dropSlot', slot, event)"
            @pickup="emit('pickup', $event)"
          />
        </div>
      </CourtStage>
    </div>

    <!-- Bench Section -->
    <div class="lineup-section">
      <div class="section-header">
        <h3 class="section-subtitle">{{ t('teamBuilder.roster.bench') }}</h3>
        <div class="starter-count">{{ benchCount }}/10</div>
      </div>
      <div class="bench-grid">
        <PlayerSlot
          v-for="index in BENCH_INDICES"
          :key="index"
          :slot-index="index"
          :player="selectedPlayers.get(index)"
          :is-flipped="cardsFlipped.get(index)"
          :pending-name="pendingPlayers.get(index)"
          :is-dragging="draggingSlot === index"
          :is-drop-target="dropTargetSlot === index"
          :is-picked-up="pickedUpSlot === index"
          :is-pickup-active="isPickupActive"
          @add="emit('addPlayer', $event)"
          @remove="emit('removePlayer', $event)"
          @flip="emit('flipCard', $event)"
          @view-stats="emit('viewStats', $event)"
          @retry-stats="emit('retryStats', $event)"
          @compare="emit('compare', $event)"
          @drag-start="(slot, event) => emit('dragStart', slot, event)"
          @drag-end="emit('dragEnd')"
          @drag-over="(slot, event) => emit('dragOver', slot, event)"
          @drag-leave="emit('dragLeave', $event)"
          @drop="(slot, event) => emit('dropSlot', slot, event)"
          @pickup="emit('pickup', $event)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.roster-section {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 3rem;
}

.lineup-section {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 0.75rem;
  border-bottom: 0.125rem solid hsl(var(--border));
}

.section-subtitle {
  font-size: 1.25rem;
  font-weight: 700;
  color: hsl(var(--foreground));
  letter-spacing: -0.025em;
  margin: 0;
}

.header-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

/* Team Rating */
.team-rating {
  display: inline-flex;
  align-items: baseline;
  gap: 0.25rem;
  padding: 0.25rem 0.625rem;
  border-radius: 0.375rem;
  border: 0.0625rem solid;
  cursor: default;
}

.team-rating-value {
  font-size: 1.125rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.team-rating-label {
  font-size: 0.625rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  opacity: 0.75;
}

.team-rating.rating-elite {
  color: hsl(var(--rating-elite));
  border-color: hsl(var(--rating-elite) / 0.5);
  background-color: hsl(var(--rating-elite) / 0.12);
}

.team-rating.rating-great {
  color: hsl(var(--rating-great));
  border-color: hsl(var(--rating-great) / 0.5);
  background-color: hsl(var(--rating-great) / 0.12);
}

.team-rating.rating-good {
  color: hsl(var(--rating-good));
  border-color: hsl(var(--rating-good) / 0.5);
  background-color: hsl(var(--rating-good) / 0.12);
}

.team-rating.rating-average {
  color: hsl(var(--muted-foreground));
  border-color: hsl(var(--muted-foreground) / 0.4);
  background-color: hsl(var(--muted-foreground) / 0.1);
}

.starter-count {
  font-size: 0.875rem;
  font-weight: 600;
  color: hsl(var(--muted-foreground));
  background-color: hsl(var(--muted) / 0.3);
  padding: 0.375rem 0.75rem;
  border-radius: 0.375rem;
}

.starters-grid,
.bench-grid {
  display: grid;
  gap: 1rem;
}

.starters-grid {
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
}

.bench-grid {
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
}

/* Desktop - 5 columns for starters */
@media (min-width: 1280px) {
  .starters-grid {
    grid-template-columns: repeat(5, 1fr);
  }

  .bench-grid {
    grid-template-columns: repeat(5, 1fr);
  }
}

/* Large tablets - 4 columns */
@media (min-width: 1024px) and (max-width: 1279px) {
  .starters-grid {
    grid-template-columns: repeat(4, 1fr);
  }

  .bench-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

/* Tablets - 3 columns */
@media (min-width: 768px) and (max-width: 1023px) {
  .starters-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .bench-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

/* Small tablets - 2 columns */
@media (min-width: 640px) and (max-width: 767px) {
  .starters-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .bench-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* Mobile - 1 column */
@media (max-width: 639px) {
  .starters-grid {
    grid-template-columns: 1fr;
  }

  .bench-grid {
    grid-template-columns: 1fr;
  }

  .roster-section {
    gap: 2rem;
  }
}
</style>
