/*
 * OmegaSim Experimental Open-Source Firmware
 * Modular Optical Track Barcode & Lateral-Offset Decoder (Pure Portable C99)
 */

#include "optical_sensor.h"
#include "board_pins.h"

#include <string.h>

/* Minimum interval before re-counting consecutive identical non-finish tiles */
#define OPTICAL_SAME_TILE_RECOUNT_MS 120U

static bool optical_try_decode_window(const optical_decoder_t *dec,
                                      ch_logical_tile_t *matched_tile,
                                      uint8_t *matched_ext)
{
    uint32_t min_bar = UINT32_MAX;
    uint32_t max_bar = 0U;
    uint32_t min_gap = UINT32_MAX;
    uint32_t max_gap = 0U;
    uint32_t bar_thresh;
    uint32_t gap_thresh;
    uint16_t bars_mask = 0U;
    uint8_t  gaps_mask = 0U;

    if (dec->win_count < OPTICAL_WORD_ELEMENTS) {
        return false;
    }

    /* Word must start and end with a dark bar (alternating bar/gap x 17) */
    if (!dec->window[0].is_bar || !dec->window[OPTICAL_WORD_ELEMENTS - 1U].is_bar) {
        return false;
    }

    for (uint8_t i = 0U; i < OPTICAL_WORD_ELEMENTS; ++i) {
        bool expect_bar = ((i & 1U) == 0U);
        uint32_t dur    = dec->window[i].duration_us;

        if (dec->window[i].is_bar != expect_bar) {
            return false;
        }
        if (expect_bar) {
            if (dur < min_bar) {
                min_bar = dur;
            }
            if (dur > max_bar) {
                max_bar = dur;
            }
        } else {
            if (dur < min_gap) {
                min_gap = dur;
            }
            if (dur > max_gap) {
                max_gap = dur;
            }
        }
    }

    if (min_bar == 0U || min_gap == 0U) {
        return false;
    }

    /* Verify wide/narrow ratio around measured 1.83x (accept 1.35x .. 2.65x) */
    if ((max_bar * 100U) < (min_bar * OPTICAL_RATIO_MIN_PCT) ||
        (max_bar * 100U) > (min_bar * OPTICAL_RATIO_MAX_PCT)) {
        return false;
    }
    if ((max_gap * 100U) < (min_gap * OPTICAL_RATIO_MIN_PCT) ||
        (max_gap * 100U) > (min_gap * OPTICAL_RATIO_MAX_PCT)) {
        return false;
    }

    bar_thresh = (min_bar + max_bar) / 2U;
    gap_thresh = (min_gap + max_gap) / 2U;

    for (uint8_t i = 0U; i < OPTICAL_WORD_ELEMENTS; ++i) {
        if ((i & 1U) == 0U) {
            bars_mask = (uint16_t)(bars_mask << 1U);
            if (dec->window[i].duration_us > bar_thresh) {
                bars_mask |= 1U;
            }
        } else {
            gaps_mask = (uint8_t)(gaps_mask << 1U);
            if (dec->window[i].duration_us > gap_thresh) {
                gaps_mask |= 1U;
            }
        }
    }

    for (size_t idx = 0U; idx < dec->pattern_count; ++idx) {
        const optical_pattern_entry_t *entry = &dec->patterns[idx];
        if (entry->active &&
            entry->bars_mask == bars_mask &&
            entry->gaps_mask == gaps_mask) {
            *matched_tile = entry->tile;
            if (matched_ext != NULL) {
                *matched_ext = entry->ext_code;
            }
            return true;
        }
    }

    return false;
}

static void optical_commit_tile(optical_decoder_t *dec,
                                ch_logical_tile_t tile,
                                uint8_t ext_code,
                                uint32_t now_ms)
{
    dec->state.total_decodes++;
    dec->state.offtrack      = (tile == CH_TILE_OFFTRACK);
    dec->state.ext_tile_code = ext_code;
    if (dec->state.offtrack) {
        dec->state.lateral_valid = false;
        dec->state.lateral_conf  = 0U;
    }

    if (tile == CH_TILE_START_FINISH) {
        /* 1.0 s re-trigger lockout matches OmegaSim PIT_DOUBLE_MIN_MS / TILE_REPEAT_BLOCK_MS */
        bool locked_out = dec->finish_seen_once &&
                          ((uint32_t)(now_ms - dec->last_finish_ms) < OMEGA_OPTICAL_LOCKOUT_MS);
        dec->state.current_tile = CH_TILE_START_FINISH;
        dec->state.wire_code    = ch_tile_to_wire_code(CH_TILE_START_FINISH, dec->sensor_mode);

        if (!locked_out) {
            dec->finish_seen_once          = true;
            dec->last_finish_ms            = now_ms;
            dec->finish_latch_until_ms     = now_ms + OMEGA_FINISH_LINE_LATCH_MS;
            dec->state.finish_line_active  = true;
            dec->state.tile_counter        = (uint8_t)(dec->state.tile_counter + 1U);
            dec->last_tile_commit_ms       = now_ms;
        }
        return;
    }

    /* Non-finish tile commit */
    bool tile_changed = (tile != dec->state.current_tile);
    bool recount_due  = ((uint32_t)(now_ms - dec->last_tile_commit_ms) >= OPTICAL_SAME_TILE_RECOUNT_MS);

    dec->state.current_tile = tile;
    dec->state.wire_code    = ch_tile_to_wire_code(tile, dec->sensor_mode);

    if (tile != CH_TILE_OFFTRACK && (tile_changed || recount_due)) {
        dec->state.tile_counter  = (uint8_t)(dec->state.tile_counter + 1U);
        dec->last_tile_commit_ms = now_ms;
    }
}

void optical_init(optical_decoder_t *dec,
                  const optical_hw_ops_t *hw_ops,
                  void *hw_ctx,
                  ch_sensor_mode_t initial_mode)
{
    if (dec == NULL) {
        return;
    }

    memset(dec, 0, sizeof(*dec));
    dec->hw_ops             = hw_ops;
    dec->hw_ctx             = hw_ctx;
    dec->sensor_mode        = initial_mode;
    dec->state.current_tile = CH_TILE_UNKNOWN;
    dec->state.wire_code    = CH_WIRE_UNKNOWN;

    /* Pre-register the verified Start/Finish 17-element barcode (target_finish.pdf)
     * plus printable OmegaSim paper-track Pit-Lane, Sector & Surface patterns! */
    (void)optical_register_pattern_ext(dec, OPTICAL_START_BARS_MASK,      OPTICAL_START_GAPS_MASK,      CH_TILE_START_FINISH, CH_EXT_TILE_NONE);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_PIT_ENTRY_BARS, OPTICAL_PRINT_PIT_ENTRY_GAPS, CH_TILE_PIT_ENTRY,    CH_EXT_TILE_PRINT_PIT_ENTRY);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_PIT_BAY_BARS,   OPTICAL_PRINT_PIT_BAY_GAPS,   CH_TILE_PIT_BAY,      CH_EXT_TILE_PRINT_PIT_BAY);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_PIT_EXIT_BARS,  OPTICAL_PRINT_PIT_EXIT_GAPS,  CH_TILE_STRAIGHT,     CH_EXT_TILE_PRINT_PIT_EXIT);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_SEC1_BARS,      OPTICAL_PRINT_SEC1_GAPS,      CH_TILE_STRAIGHT,     CH_EXT_TILE_SECTOR_1);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_SEC2_BARS,      OPTICAL_PRINT_SEC2_GAPS,      CH_TILE_STRAIGHT,     CH_EXT_TILE_SECTOR_2);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_SEC3_BARS,      OPTICAL_PRINT_SEC3_GAPS,      CH_TILE_STRAIGHT,     CH_EXT_TILE_SECTOR_3);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_WET_BARS,       OPTICAL_PRINT_WET_GAPS,       CH_TILE_STRAIGHT,     CH_EXT_TILE_ZONE_WET);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_GRAVEL_BARS,    OPTICAL_PRINT_GRAVEL_GAPS,    CH_TILE_STRAIGHT,     CH_EXT_TILE_ZONE_GRAVEL);
    (void)optical_register_pattern_ext(dec, OPTICAL_PRINT_BOOST_BARS,     OPTICAL_PRINT_BOOST_GAPS,     CH_TILE_STRAIGHT,     CH_EXT_TILE_ZONE_BOOST);

    if (dec->hw_ops != NULL) {
        if (dec->hw_ops->init != NULL) {
            (void)dec->hw_ops->init(dec->hw_ctx);
        }
        if (dec->hw_ops->set_ir_led != NULL) {
            dec->hw_ops->set_ir_led(dec->hw_ctx, initial_mode != CH_SENSOR_MODE_NONE);
        }
    }
}

bool optical_register_pattern(optical_decoder_t *dec,
                              uint16_t bars_mask,
                              uint8_t gaps_mask,
                              ch_logical_tile_t tile)
{
    return optical_register_pattern_ext(dec, bars_mask, gaps_mask, tile, CH_EXT_TILE_NONE);
}

bool optical_register_pattern_ext(optical_decoder_t *dec,
                                  uint16_t bars_mask,
                                  uint8_t gaps_mask,
                                  ch_logical_tile_t tile,
                                  uint8_t ext_code)
{
    uint16_t masked_bars = (uint16_t)(bars_mask & 0x01FFU);

    if (dec == NULL) {
        return false;
    }

    /* Overwrite existing slot if same bit pattern already registered */
    for (size_t i = 0U; i < dec->pattern_count; ++i) {
        if (dec->patterns[i].active &&
            dec->patterns[i].bars_mask == masked_bars &&
            dec->patterns[i].gaps_mask == gaps_mask) {
            dec->patterns[i].tile     = tile;
            dec->patterns[i].ext_code = ext_code;
            return true;
        }
    }

    if (dec->pattern_count >= OPTICAL_MAX_PATTERNS) {
        return false;
    }

    dec->patterns[dec->pattern_count].bars_mask = masked_bars;
    dec->patterns[dec->pattern_count].gaps_mask = gaps_mask;
    dec->patterns[dec->pattern_count].tile      = tile;
    dec->patterns[dec->pattern_count].ext_code  = ext_code;
    dec->patterns[dec->pattern_count].active    = true;
    dec->pattern_count++;
    return true;
}

void optical_set_mode(optical_decoder_t *dec, ch_sensor_mode_t mode)
{
    if (dec == NULL) {
        return;
    }

    if (dec->sensor_mode != mode) {
        dec->sensor_mode = mode;
        /* Re-map currently latched tile code to the newly active rail/print table */
        dec->state.wire_code = ch_tile_to_wire_code(dec->state.current_tile, mode);

        if (dec->hw_ops != NULL && dec->hw_ops->set_ir_led != NULL) {
            dec->hw_ops->set_ir_led(dec->hw_ctx, mode != CH_SENSOR_MODE_NONE);
        }
    }
}

bool optical_feed_sample(optical_decoder_t *dec,
                         const optical_raw_sample_t *sample,
                         uint32_t now_ms)
{
    if (dec == NULL || sample == NULL) {
        return false;
    }

    /* Update lateral-offset lane-keep hook + Querlage confidence (0..255) */
    dec->state.lateral_valid = sample->lateral_valid;
    if (sample->lateral_valid) {
        float err = sample->lateral_error;
        if (err < -1.0f) {
            err = -1.0f;
        } else if (err > 1.0f) {
            err = 1.0f;
        }
        dec->state.lateral_error = err;
        dec->state.lateral_conf  = 255U;
    } else if (dec->state.lateral_conf > 8U) {
        dec->state.lateral_conf = (uint8_t)(dec->state.lateral_conf - 8U);
    } else {
        dec->state.lateral_conf = 0U;
    }

    if (!dec->have_edge) {
        dec->have_edge    = true;
        dec->prev_is_dark = sample->is_dark;
        dec->last_edge_us = sample->timestamp_us;
        dec->last_edge_ms = now_ms;
        return false;
    }

    /* No level change -> stay on current bar/gap run */
    if (sample->is_dark == dec->prev_is_dark) {
        return false;
    }

    uint32_t dur_us = sample->timestamp_us - dec->last_edge_us; /* Wrap-safe unsigned diff */
    bool finished_was_bar = dec->prev_is_dark;

    dec->prev_is_dark = sample->is_dark;
    dec->last_edge_us = sample->timestamp_us;
    dec->last_edge_ms = now_ms;

    /* Reject optical noise spikes and stalled-car gaps */
    if (dur_us < OPTICAL_MIN_PULSE_US) {
        return false;
    }
    if (dur_us > OPTICAL_MAX_PULSE_US) {
        dec->win_count = 0U;
        return false;
    }

    /* Shift element into 17-slot sliding window */
    if (dec->win_count < OPTICAL_WORD_ELEMENTS) {
        dec->window[dec->win_count].duration_us = dur_us;
        dec->window[dec->win_count].is_bar      = finished_was_bar;
        dec->win_count++;
    } else {
        for (uint8_t i = 0U; i < (OPTICAL_WORD_ELEMENTS - 1U); ++i) {
            dec->window[i] = dec->window[i + 1U];
        }
        dec->window[OPTICAL_WORD_ELEMENTS - 1U].duration_us = dur_us;
        dec->window[OPTICAL_WORD_ELEMENTS - 1U].is_bar      = finished_was_bar;
    }

    ch_logical_tile_t matched = CH_TILE_UNKNOWN;
    uint8_t matched_ext       = CH_EXT_TILE_NONE;
    if (optical_try_decode_window(dec, &matched, &matched_ext)) {
        optical_commit_tile(dec, matched, matched_ext, now_ms);
        dec->win_count = 0U; /* Consume matched word cleanly */
        return true;
    }

    return false;
}

void optical_tick(optical_decoder_t *dec, uint32_t now_ms, bool is_moving)
{
    if (dec == NULL) {
        return;
    }

    if (dec->hw_ops != NULL && dec->hw_ops->read_sample != NULL) {
        optical_raw_sample_t sample;
        if (dec->hw_ops->read_sample(dec->hw_ctx, &sample)) {
            (void)optical_feed_sample(dec, &sample, now_ms);
        }
    }

    /* Expire ~1 s finish-line pulse (byte 15 bit 3) */
    if (dec->state.finish_line_active &&
        (int32_t)(now_ms - dec->finish_latch_until_ms) >= 0) {
        dec->state.finish_line_active = false;
    }

    /* Off-track detector: while moving in rail mode, absence of transitions -> 0x00 */
    if (!is_moving) {
        dec->moving_tracked = false;
    } else if (dec->sensor_mode == CH_SENSOR_MODE_RAIL) {
        if (!dec->moving_tracked) {
            dec->moving_tracked  = true;
            dec->moving_since_ms = now_ms;
        }
        uint32_t ref_ms = dec->moving_since_ms;
        if (dec->have_edge && (int32_t)(dec->last_edge_ms - ref_ms) > 0) {
            ref_ms = dec->last_edge_ms;
        }
        if ((int32_t)(now_ms - ref_ms) >= (int32_t)OMEGA_OPTICAL_OFFTRACK_MS) {
            if (dec->state.current_tile != CH_TILE_OFFTRACK) {
                dec->state.current_tile  = CH_TILE_OFFTRACK;
                dec->state.wire_code     = CH_WIRE_OFFTRACK;
                dec->state.offtrack      = true;
                dec->state.lateral_valid = false;
                dec->state.lateral_conf  = 0U;
                dec->win_count           = 0U;
            }
        }
    }
}

void optical_get_state(const optical_decoder_t *dec, optical_state_t *out)
{
    if (dec == NULL || out == NULL) {
        return;
    }
    *out = dec->state;
}
