/*
 * OmegaSim Experimental Open-Source Firmware
 * Optical-Track BLE Race Car Wire Protocol (HYBRID-compatible 20-byte NUS frames)
 *
 * 100% pure portable C99 — compiles identically in Zephyr RTOS and host unit tests.
 *
 * Verified bit-for-bit against OmegaSim:
 *   - src/10-ble-explorer.js (crc8, NUS UUIDs, MIN_THROTTLE_DELTA)
 *   - src/20-protocol.js     (20-byte command packet, flags byte 14, CRC-8 vectors)
 *   - src/60-track.js        (dual rail-mode vs print-mode tile tables, AUTO/RAIL modes)
 *   - src/70-race.js         (telemetry bytes 3, 10, 11, 12, 14, 15, battery 111..155)
 */

#ifndef OMEGA_PROTOCOL_CH_H
#define OMEGA_PROTOCOL_CH_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* =========================================================================
 * Frame Geometry & Checksum Constants
 * ========================================================================= */
#define CH_FRAME_LEN                 20U
#define CH_PAYLOAD_LEN               19U  /* Bytes 0..18 covered by CRC-8 */
#define CH_HEADER_BYTE               0xAFU
#define CH_TELEM_STATUS_BYTE2        0x9CU

#define CH_CRC8_POLY                 0x31U
#define CH_CRC8_INIT                 0xFFU

/* =========================================================================
 * Throttle & Steering Wire Limits
 * ========================================================================= */
#define CH_THROTTLE_NEUTRAL          0xDFU
#define CH_THROTTLE_MIN_DELTA        (-95) /* Wire 0x80..0xDE: 95 reverse/brake steps */
#define CH_THROTTLE_MAX_DELTA        144   /* Wire 0xE0..0xFF, 0x00..0x6F: 144 fwd steps */
#define CH_THROTTLE_SAFE_REV_DELTA   (-64) /* OmegaSim MIN_THROTTLE_DELTA (wire 0x9F) */
#define CH_THROTTLE_GUARD_MIN        0x70U /* Unused guard band 0x70..0x7F -> clamp to 0 */
#define CH_THROTTLE_GUARD_MAX        0x7FU

#define CH_STEER_MIN_DELTA           (-127)
#define CH_STEER_MAX_DELTA           127

/* =========================================================================
 * Command Byte 14 (Lights & Optical Sensor Read Mode)
 * Verified real-car idle CRC-8 vectors:
 *   byte14 = 0x80 -> CRC 0xA4
 *   byte14 = 0x82 -> CRC 0x33
 *   byte14 = 0x83 -> CRC 0xE0
 * ========================================================================= */
#define CH_FLAG_BRAKE_LIGHT          0x01U /* Bit 0: Rear brake light */
#define CH_FLAG_HEADLIGHT            0x02U /* Bit 1: Front headlights */
#define CH_FLAG_BLINK_LIGHT          0x04U /* Bit 2: Blinking / hazard lights */
#define CH_FLAG_TRACK_MODE           0x20U /* Bit 5: Rail/track sensor + lane-keep mode */
#define CH_FLAG_PRINT_MODE           0x80U /* Bit 7: Printed-sheet barcode mode */

/* =========================================================================
 * Command Mode Bytes (Bytes 8, 10, 11, 12, 15)
 * ========================================================================= */
#define CH_STYLE_DEFAULT             0x80U /* OmegaSim default drive style */
#define CH_STYLE_ARCADE              0x64U
#define CH_STYLE_REALISTIC           0x78U

#define CH_ASSIST_MANUAL             0x60U /* Human manual driving */
#define CH_ASSIST_AUTO               0x20U /* Autopilot / ghost lane-keep (AUTO_MODE.b10) */
#define CH_ASSIST_RAIL               0x30U /* Guard-rail mode (RAIL_MODE.b10) */

#define CH_MODE11_PIT_LIMIT_BIT      0x01U /* Optional pit-speed-limiter hint */

#define CH_CTRL_BASE                 0x04U /* Standard human control flags */
#define CH_CTRL_LANE_KEEP_BIT        0x08U /* Bit 3 set (0x0C) -> onboard lane-keep active */

/* =========================================================================
 * Telemetry Constants (Car -> App, NUS TX)
 * ========================================================================= */
#define CH_TELEM_FINISH_LINE_BIT     0x08U /* Byte 15 bit 3: Start/Finish latch (~1 s) */
#define CH_BATT_RAW_MIN              111U  /* Lower bound of OmegaSim battery scale */
#define CH_BATT_RAW_LOW              138U  /* OmegaSim AKKU_LEER warning threshold */
#define CH_BATT_RAW_MAX              155U  /* OmegaSim AKKU_VOLL (100% charged) */

/* OmegaSim Open-Firmware Telemetry Extension (uses stock-unused bytes 4..8, 16..18)
 * 100% backwards-compatible: stock cars always send 0x00 in bytes 4..8. */
#define CH_OMEGA_FW_MAGIC            0x4FU /* Byte 4: ASCII 'O' identifies OmegaSim firmware */
#define CH_OMEGA_CAP_LATERAL_POS     0x01U /* Byte 5 bit 0: Byte 6 int8 Querlage (-127..+127) valid */
#define CH_OMEGA_CAP_EXT_PRINT_TILES 0x02U /* Byte 5 bit 1: Byte 8 extended printable tile IDs */
#define CH_OMEGA_CAP_PIT_AUTO_STOP   0x04U /* Byte 5 bit 2: Clean pit-bay 0x0E/0x0F stop + Querlage */
#define CH_OMEGA_CAP_IMU_FULL        0x08U /* Byte 5 bit 3: Live lateral-G (b1) + yaw-rate (b3) */
#define CH_OMEGA_CAP_MCUBOOT_OTA     0x10U /* Byte 5 bit 4: Wireless BLE MCUboot OTA enabled */
#define CH_OMEGA_CAP_DEFAULT         (CH_OMEGA_CAP_LATERAL_POS | \
                                      CH_OMEGA_CAP_EXT_PRINT_TILES | \
                                      CH_OMEGA_CAP_PIT_AUTO_STOP | \
                                      CH_OMEGA_CAP_IMU_FULL)

#define CH_OMEGA_FW_VER_MAJOR        0U
#define CH_OMEGA_FW_VER_MINOR        2U
#define CH_OMEGA_FW_VER_PATCH        0U

/* Extended Printable Optical Pattern Codes (Telemetry Byte 8) */
#define CH_EXT_TILE_NONE             0x00U
#define CH_EXT_TILE_PRINT_PIT_ENTRY  0x10U /* Printable Pit Entry (also reports 0x0E in Byte 12) */
#define CH_EXT_TILE_PRINT_PIT_BAY    0x11U /* Printable Pit Bay   (also reports 0x0F in Byte 12) */
#define CH_EXT_TILE_PRINT_PIT_EXIT   0x12U /* Printable Pit Exit */
#define CH_EXT_TILE_SECTOR_1         0x21U /* Printable Sector 1 timing strip */
#define CH_EXT_TILE_SECTOR_2         0x22U /* Printable Sector 2 timing strip */
#define CH_EXT_TILE_SECTOR_3         0x23U /* Printable Sector 3 timing strip */
#define CH_EXT_TILE_ZONE_WET         0x30U /* Printable Rain / Low-Grip Zone */
#define CH_EXT_TILE_ZONE_GRAVEL      0x31U /* Printable Gravel / Offroad Zone */
#define CH_EXT_TILE_ZONE_BOOST       0x32U /* Printable DRS / Boost Zone */

/* Wire tile codes */
#define CH_WIRE_OFFTRACK             0x00U
#define CH_WIRE_START_RAIL           0x01U /* Start/Finish on molded track rail */
#define CH_WIRE_STRAIGHT             0x02U
#define CH_WIRE_CURVE_LEFT_60        0x03U
#define CH_WIRE_CURVE_RIGHT_60       0x04U
#define CH_WIRE_HAIRPIN_LEFT         0x05U
#define CH_WIRE_HAIRPIN_RIGHT        0x06U
#define CH_WIRE_PIT_LEGACY           0x07U
#define CH_WIRE_WIDE_LEFT_30         0x08U
#define CH_WIRE_WIDE_RIGHT_30        0x09U
#define CH_WIRE_NARROW_RAIL          0x0AU /* Narrow section in rail mode */
#define CH_WIRE_START_PRINT          0x0AU /* Start/Finish on printed sheet (print mode) */
#define CH_WIRE_SMALL_LEFT_30        0x0BU
#define CH_WIRE_SMALL_RIGHT_30       0x0CU
#define CH_WIRE_PIT_ENTRY            0x0EU
#define CH_WIRE_PIT_BAY              0x0FU
#define CH_WIRE_UNKNOWN              0xFFU

/* =========================================================================
 * Types
 * ========================================================================= */

typedef enum {
    CH_SENSOR_MODE_NONE  = 0,
    CH_SENSOR_MODE_RAIL  = 1, /* Byte 14 bit 5 (0x20): plastic track rail */
    CH_SENSOR_MODE_PRINT = 2  /* Byte 14 bit 7 (0x80): printed paper pattern */
} ch_sensor_mode_t;

typedef enum {
    CH_TILE_OFFTRACK = 0,
    CH_TILE_START_FINISH,
    CH_TILE_STRAIGHT,
    CH_TILE_CURVE_LEFT_60,
    CH_TILE_CURVE_RIGHT_60,
    CH_TILE_HAIRPIN_LEFT,
    CH_TILE_HAIRPIN_RIGHT,
    CH_TILE_PIT_LEGACY,
    CH_TILE_WIDE_LEFT_30,
    CH_TILE_WIDE_RIGHT_30,
    CH_TILE_NARROW_SECTION,
    CH_TILE_SMALL_LEFT_30,
    CH_TILE_SMALL_RIGHT_30,
    CH_TILE_PIT_ENTRY,
    CH_TILE_PIT_BAY,
    CH_TILE_UNKNOWN
} ch_logical_tile_t;

typedef enum {
    CH_PARSE_OK = 0,
    CH_PARSE_ERR_NULL,
    CH_PARSE_ERR_LEN,
    CH_PARSE_ERR_HEADER,
    CH_PARSE_ERR_CRC
} ch_parse_status_t;

typedef struct {
    bool              valid;
    bool              throttle_guard_band; /* True if byte 6 was in unused 0x70..0x7F */
    int16_t           throttle_delta;      /* -95..+144 (0 = neutral 0xDF) */
    int8_t            steer_delta;         /* -127..+127 (0 = center, + right, - left) */
    int8_t            steer_aux;           /* Byte 9 duplicate/aux steer */
    uint8_t           drive_style;         /* Byte 8 (0x80 default / 0x64 / 0x78) */
    uint8_t           assist_mode;         /* Byte 10 (0x60 manual, 0x20 auto, 0x30 rail) */
    uint8_t           mode_ext;            /* Byte 11 (pit/aux mode byte) */
    uint8_t           chassis_profile;     /* Byte 12 (0x01..0x03 chassis profile) */
    uint8_t           flags_raw;           /* Byte 14 raw bitmask */
    uint8_t           ctrl_flags;          /* Byte 15 raw control flags (0x04 / 0x0C) */
    uint8_t           lookahead[3];        /* Bytes 16..18: [0]=curr, [1]=next, [2]=next+1 */

    /* Decoded convenience flags */
    bool              headlight;           /* Byte 14 bit 1 */
    bool              brake_light;         /* Byte 14 bit 0 */
    bool              blink_light;         /* Byte 14 bit 2 */
    ch_sensor_mode_t  sensor_mode;         /* Derived from byte 14 bit 5 / bit 7 */
    bool              lane_keep_active;    /* True in rail mode with auto/rail/ctrl bit 3 */
    bool              pit_limiter_active;  /* Derived from byte 11 / pit lookahead */
} ch_cmd_t;

typedef struct {
    int8_t            lateral_accel;       /* Byte 1: signed lateral/motion sample */
    uint8_t           status_byte2;        /* Byte 2: protocol status (0x9C default) */
    int8_t            yaw_rate;            /* Byte 3: signed yaw/gyro rate */
    uint8_t           omega_magic;         /* Byte 4: CH_OMEGA_FW_MAGIC (0x4F) or 0x00 stock */
    uint8_t           omega_caps;          /* Byte 5: CH_OMEGA_CAP_* capability bitmask */
    int8_t            lateral_pos_i8;      /* Byte 6: measured Querlage -127 (L) .. +127 (R) */
    uint8_t           lateral_conf;        /* Byte 7: optical lateral confidence 0..255 */
    uint8_t           ext_tile_code;       /* Byte 8: CH_EXT_TILE_* extended printable code */
    uint8_t           battery_raw;         /* Byte 10: battery raw (111..155) */
    uint8_t           tile_counter;        /* Byte 11: wrapping tile boundary counter */
    ch_logical_tile_t tile;                /* Logical tile -> mapped via sensor_mode to byte 12 */
    ch_sensor_mode_t  sensor_mode;         /* Active read mode selecting rail vs print table */
    int16_t           speed_feedback_delta;/* Byte 14: encoded as (0xDF + delta) & 0xFF */
    bool              finish_line_active;  /* Byte 15 bit 3 (0x08): ~1 s Start/Finish latch */
    uint8_t           fw_ver_major;        /* Byte 16: firmware major version */
    uint8_t           fw_ver_minor;        /* Byte 17: firmware minor version */
    uint8_t           fw_ver_patch;        /* Byte 18: firmware patch version */
} ch_telem_t;

/* =========================================================================
 * API
 * ========================================================================= */

/**
 * Compute CRC-8 with polynomial 0x31, init 0xFF, MSB-first, no final XOR.
 * Matches OmegaSim crc8() in src/10-ble-explorer.js bit-for-bit.
 */
uint8_t ch_crc8(const uint8_t *data, size_t len);

/**
 * Decode byte 6 throttle wire value into signed delta [-95..+144].
 * Values inside the unused guard band [0x70..0x7F] safely return 0 and set
 * *in_guard_band = true (if non-NULL).
 */
int16_t ch_decode_throttle(uint8_t raw, bool *in_guard_band);

/**
 * Encode signed throttle delta [-95..+144] into wire byte (0xDF + delta) & 0xFF.
 * Out-of-range deltas are clamped to [-95..+144].
 */
uint8_t ch_encode_throttle(int16_t delta);

/**
 * Decode byte 7 / byte 9 signed steering byte into [-127..+127].
 * Wire 0x80 (-128) is safely clamped to -127.
 */
int8_t ch_decode_steer(uint8_t raw);

/**
 * Encode signed steering delta [-127..+127] into two's complement wire byte.
 */
uint8_t ch_encode_steer(int8_t delta);

/**
 * Map a logical track tile to its wire code for byte 12, honoring the dual
 * Track (rail) vs Print-sheet code table (0x01 vs 0x0A for Start/Finish).
 */
uint8_t ch_tile_to_wire_code(ch_logical_tile_t tile, ch_sensor_mode_t mode);

/**
 * Reverse-map a wire tile code (byte 12 or lookahead bytes 16..18) to a
 * logical tile using the active sensor mode.
 */
ch_logical_tile_t ch_wire_code_to_tile(uint8_t wire_code, ch_sensor_mode_t mode);

/**
 * Convert battery voltage in millivolts (3000..4200 mV) to OmegaSim telemetry
 * byte 10 raw value (111..155, with ~3735 mV matching AKKU_LEER = 138).
 */
uint8_t ch_battery_mv_to_raw(uint16_t mv);

/**
 * Parse and validate a 20-byte RX command frame received over BLE NUS RX.
 */
ch_parse_status_t ch_parse_cmd(const uint8_t *frame, size_t len, ch_cmd_t *out);

/**
 * Encode a ch_cmd_t structure into a 20-byte wire frame with valid CRC-8.
 * Primarily used by host verification tests and loopback diagnostics.
 */
void ch_encode_cmd(const ch_cmd_t *in, uint8_t out[CH_FRAME_LEN]);

/**
 * Convert normalized lateral track position [-1.0 (left) .. +1.0 (right)] into
 * signed int8 wire value [-127..+127] for telemetry byte 6 (Querlage).
 */
int8_t ch_lateral_float_to_i8(float lateral_err);

/**
 * Encode vehicle telemetry into a 20-byte TX notification frame for BLE NUS TX.
 */
void ch_encode_telemetry(const ch_telem_t *in, uint8_t out[CH_FRAME_LEN]);

/**
 * Decode a 20-byte TX telemetry frame (verifies 0xAF header and CRC-8).
 */
ch_parse_status_t ch_decode_telemetry(const uint8_t *frame,
                                      size_t len,
                                      ch_sensor_mode_t mode,
                                      ch_telem_t *out);

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_PROTOCOL_CH_H */
