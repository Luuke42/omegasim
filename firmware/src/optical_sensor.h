/*
 * OmegaSim Experimental Open-Source Firmware
 * Modular Optical Track Barcode & Lateral-Offset Decoder
 *
 * 100% pure portable C99 — decoupled from hardware via optical_hw_ops_t so any
 * physical underbody sensor IC (PixArt optical flow, dual IR photodiode array,
 * reflective optocoupler + comparator) can be plugged in with ~60 lines of glue.
 *
 * Barcode Geometry (measured from target_finish.pdf in CARRERA_HYBRID.md):
 *   - Thin bar  : 3.598 mm   |  Wide bar  : 6.604 mm   (ratio 1.835)
 *   - Thin gap  : 3.514 mm   |  Wide gap  : 6.530 mm   (ratio 1.858)
 *   - Word      : 17 alternating elements = 9 bars + 8 gaps (75.5 mm length)
 *   - Start/Finish reading order:
 *       Bars (9 bits, MSB first): 000010010 (0x012)
 *       Gaps (8 bits, MSB first): 00010110  (0x16)
 */

#ifndef OMEGA_OPTICAL_SENSOR_H
#define OMEGA_OPTICAL_SENSOR_H

#include "protocol_ch.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* =========================================================================
 * Barcode Decoder Parameters
 * ========================================================================= */
#define OPTICAL_WORD_ELEMENTS        17U    /* 9 bars + 8 gaps */
#define OPTICAL_NUM_BARS             9U
#define OPTICAL_NUM_GAPS             8U
#define OPTICAL_MAX_PATTERNS         32U    /* Extensible LUT for rail 0x01..0x0F + printable OmegaSim strips */

/* Measured Start/Finish pattern masks (MSB = first element in reading direction) */
#define OPTICAL_START_BARS_MASK      0x012U /* Binary 000010010 (9 bits) */
#define OPTICAL_START_GAPS_MASK      0x16U  /* Binary 00010110  (8 bits) */

/* Printable OmegaSim Paper-Track Extension Barcodes (17-element wide/narrow,
 * Hamming-separated from Start/Finish 0x012/0x16 & its reverse 0x090/0x68!) */
#define OPTICAL_PRINT_PIT_ENTRY_BARS 0x105U /* 100000101 -> Pit Entry (0x0E) */
#define OPTICAL_PRINT_PIT_ENTRY_GAPS 0x42U  /* 01000010 */
#define OPTICAL_PRINT_PIT_BAY_BARS   0x124U /* 100100100 -> Pit Bay   (0x0F) */
#define OPTICAL_PRINT_PIT_BAY_GAPS   0x24U  /* 00100100 */
#define OPTICAL_PRINT_PIT_EXIT_BARS  0x142U /* 101000010 -> Pit Exit */
#define OPTICAL_PRINT_PIT_EXIT_GAPS  0x81U  /* 10000001 */
#define OPTICAL_PRINT_SEC1_BARS      0x049U /* 001001001 -> Sector 1 */
#define OPTICAL_PRINT_SEC1_GAPS      0x52U  /* 01010010 */
#define OPTICAL_PRINT_SEC2_BARS      0x092U /* 010010010 -> Sector 2 */
#define OPTICAL_PRINT_SEC2_GAPS      0x29U  /* 00101001 */
#define OPTICAL_PRINT_SEC3_BARS      0x111U /* 100010001 -> Sector 3 */
#define OPTICAL_PRINT_SEC3_GAPS      0x49U  /* 01001001 */
#define OPTICAL_PRINT_WET_BARS       0x0A5U /* 010100101 -> Wet/Rain Zone */
#define OPTICAL_PRINT_WET_GAPS       0x34U  /* 00110100 */
#define OPTICAL_PRINT_GRAVEL_BARS    0x0C3U /* 011000011 -> Gravel Zone */
#define OPTICAL_PRINT_GRAVEL_GAPS    0x62U  /* 01100010 */
#define OPTICAL_PRINT_BOOST_BARS     0x183U /* 110000011 -> DRS/Boost Zone */
#define OPTICAL_PRINT_BOOST_GAPS     0x19U  /* 00011001 */

/* Wide/narrow ratio acceptance window around nominal 1.83 (percent * 100) */
#define OPTICAL_RATIO_MIN_PCT        135U   /* 1.35x minimum ratio */
#define OPTICAL_RATIO_MAX_PCT        265U   /* 2.65x maximum ratio */

/* Edge duration sanity bounds (microseconds) */
#define OPTICAL_MIN_PULSE_US         200U   /* Reject optical glitches (< 0.2 ms) */
#define OPTICAL_MAX_PULSE_US         250000U /* > 250 ms means car stopped / left pattern */

/* =========================================================================
 * Pluggable Hardware Backend Interface
 * ========================================================================= */
typedef struct {
    uint32_t timestamp_us;   /* Monotonic microsecond timestamp */
    bool     is_dark;        /* True when sensor sees a dark bar, false on light gap */
    bool     lateral_valid;  /* True if sensor provides lateral track offset */
    float    lateral_error;  /* -1.0 (left edge) .. 0.0 (center) .. +1.0 (right edge) */
} optical_raw_sample_t;

typedef struct {
    int  (*init)(void *hw_ctx);
    bool (*read_sample)(void *hw_ctx, optical_raw_sample_t *out);
    void (*set_ir_led)(void *hw_ctx, bool enable);
} optical_hw_ops_t;

/* =========================================================================
 * Barcode Lookup Entry & Decoder State
 * ========================================================================= */
typedef struct {
    uint16_t          bars_mask; /* 9-bit bar pattern (MSB = bar 0) */
    uint8_t           gaps_mask; /* 8-bit gap pattern (MSB = gap 0) */
    ch_logical_tile_t tile;      /* Resulting logical tile */
    uint8_t           ext_code;  /* Optional CH_EXT_TILE_* code (byte 8) */
    bool              active;    /* Slot populated */
} optical_pattern_entry_t;

typedef struct {
    uint32_t duration_us;
    bool     is_bar;
} optical_element_t;

typedef struct {
    ch_logical_tile_t current_tile;
    uint8_t           wire_code;
    uint8_t           ext_tile_code;      /* Byte 8 extended printable tile ID */
    uint8_t           tile_counter;
    bool              finish_line_active; /* Byte 15 bit 3 (0x08), ~1 s pulse */
    bool              offtrack;           /* True when tile == CH_TILE_OFFTRACK */
    bool              lateral_valid;
    float             lateral_error;      /* -1.0 (left) .. +1.0 (right) */
    uint8_t           lateral_conf;       /* 0..255 optical track lateral confidence */
    uint32_t          total_decodes;
} optical_state_t;

typedef struct {
    const optical_hw_ops_t *hw_ops;
    void                   *hw_ctx;
    ch_sensor_mode_t        sensor_mode;

    /* Pattern lookup table (pre-seeded with Start/Finish, extensible for 0x02..0x0F) */
    optical_pattern_entry_t patterns[OPTICAL_MAX_PATTERNS];
    size_t                  pattern_count;

    /* Edge capture & 17-element sliding window */
    bool                    have_edge;
    bool                    prev_is_dark;
    uint32_t                last_edge_us;
    uint32_t                last_edge_ms;
    optical_element_t       window[OPTICAL_WORD_ELEMENTS];
    uint8_t                 win_count;

    /* Finish-line 1000 ms latch & re-trigger lockout (PIT_DOUBLE_MIN_MS) */
    bool                    finish_seen_once;
    uint32_t                last_finish_ms;
    uint32_t                finish_latch_until_ms;

    /* Tile commit debounce & off-track motion tracking */
    uint32_t                last_tile_commit_ms;
    bool                    moving_tracked;
    uint32_t                moving_since_ms;
    optical_state_t         state;
} optical_decoder_t;

/* =========================================================================
 * API
 * ========================================================================= */

/**
 * Initialize decoder with optional hardware backend (may be NULL in host tests).
 * Automatically registers the verified Start/Finish 17-element barcode pattern.
 */
void optical_init(optical_decoder_t *dec,
                  const optical_hw_ops_t *hw_ops,
                  void *hw_ctx,
                  ch_sensor_mode_t initial_mode);

/**
 * Register or update a 17-element barcode pattern (9-bit bars + 8-bit gaps)
 * in the extensible lookup table (for track tiles 0x02..0x0F once flatbed-scanned).
 */
bool optical_register_pattern(optical_decoder_t *dec,
                              uint16_t bars_mask,
                              uint8_t gaps_mask,
                              ch_logical_tile_t tile);

/**
 * Register a 17-element barcode pattern with an optional extended printable
 * telemetry code (CH_EXT_TILE_* reported in telemetry byte 8).
 */
bool optical_register_pattern_ext(optical_decoder_t *dec,
                                  uint16_t bars_mask,
                                  uint8_t gaps_mask,
                                  ch_logical_tile_t tile,
                                  uint8_t ext_code);

/**
 * Update active optical read mode (Rail vs Print) from incoming BLE command byte 14.
 */
void optical_set_mode(optical_decoder_t *dec, ch_sensor_mode_t mode);

/**
 * Feed a single reflectance sample (from ISR, hardware backend, or unit test).
 * Returns true if a new 17-element barcode word was matched on this edge.
 */
bool optical_feed_sample(optical_decoder_t *dec,
                         const optical_raw_sample_t *sample,
                         uint32_t now_ms);

/**
 * Poll hardware backend (if attached) and update latch / off-track timers.
 * Call from the 200 Hz control loop (or faster sensor task).
 */
void optical_tick(optical_decoder_t *dec, uint32_t now_ms, bool is_moving);

/**
 * Read current decoded optical state snapshot.
 */
void optical_get_state(const optical_decoder_t *dec, optical_state_t *out);

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_OPTICAL_SENSOR_H */
