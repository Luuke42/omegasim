/*
 * OmegaSim Experimental Open-Source Firmware
 * Wire Protocol Implementation (Pure Portable C99)
 */

#include "protocol_ch.h"
#include "board_pins.h"

#include <string.h>

uint8_t ch_crc8(const uint8_t *data, size_t len)
{
    uint8_t crc = CH_CRC8_INIT;

    if (data == NULL) {
        return crc;
    }

    for (size_t i = 0U; i < len; ++i) {
        crc ^= data[i];
        for (uint8_t bit = 0U; bit < 8U; ++bit) {
            if ((crc & 0x80U) != 0U) {
                crc = (uint8_t)((uint8_t)(crc << 1U) ^ CH_CRC8_POLY);
            } else {
                crc = (uint8_t)(crc << 1U);
            }
        }
    }

    return crc;
}

int16_t ch_decode_throttle(uint8_t raw, bool *in_guard_band)
{
    if (in_guard_band != NULL) {
        *in_guard_band = false;
    }

    if (raw == CH_THROTTLE_NEUTRAL) {
        return 0;
    }
    if (raw > CH_THROTTLE_NEUTRAL) {
        /* 0xE0..0xFF -> +1..+32 */
        return (int16_t)((uint16_t)raw - (uint16_t)CH_THROTTLE_NEUTRAL);
    }
    if (raw <= 0x6FU) {
        /* 0x00..0x6F -> +33..+144 */
        return (int16_t)((uint16_t)raw + (256U - (uint16_t)CH_THROTTLE_NEUTRAL));
    }
    if (raw >= 0x80U) {
        /* 0x80..0xDE -> -95..-1 */
        return (int16_t)raw - (int16_t)CH_THROTTLE_NEUTRAL;
    }

    /* 0x70..0x7F guard band: reject ambiguity and return safe neutral */
    if (in_guard_band != NULL) {
        *in_guard_band = true;
    }
    return 0;
}

uint8_t ch_encode_throttle(int16_t delta)
{
    int16_t clamped = delta;

    if (clamped < CH_THROTTLE_MIN_DELTA) {
        clamped = CH_THROTTLE_MIN_DELTA;
    } else if (clamped > CH_THROTTLE_MAX_DELTA) {
        clamped = CH_THROTTLE_MAX_DELTA;
    }

    return (uint8_t)((uint16_t)((int16_t)CH_THROTTLE_NEUTRAL + clamped) & 0xFFU);
}

int8_t ch_decode_steer(uint8_t raw)
{
    int16_t v = (raw >= 128U) ? ((int16_t)raw - 256) : (int16_t)raw;

    if (v < CH_STEER_MIN_DELTA) {
        v = CH_STEER_MIN_DELTA;
    } else if (v > CH_STEER_MAX_DELTA) {
        v = CH_STEER_MAX_DELTA;
    }

    return (int8_t)v;
}

uint8_t ch_encode_steer(int8_t delta)
{
    int16_t v = (int16_t)delta;

    if (v < CH_STEER_MIN_DELTA) {
        v = CH_STEER_MIN_DELTA;
    } else if (v > CH_STEER_MAX_DELTA) {
        v = CH_STEER_MAX_DELTA;
    }

    return (uint8_t)((uint16_t)(v + 256) & 0xFFU);
}

uint8_t ch_tile_to_wire_code(ch_logical_tile_t tile, ch_sensor_mode_t mode)
{
    switch (tile) {
    case CH_TILE_OFFTRACK:
        return CH_WIRE_OFFTRACK;
    case CH_TILE_START_FINISH:
        /* Dual table: molded rail reports 0x01, printed sheet reports 0x0A */
        return (mode == CH_SENSOR_MODE_PRINT) ? CH_WIRE_START_PRINT : CH_WIRE_START_RAIL;
    case CH_TILE_STRAIGHT:
        return CH_WIRE_STRAIGHT;
    case CH_TILE_CURVE_LEFT_60:
        return CH_WIRE_CURVE_LEFT_60;
    case CH_TILE_CURVE_RIGHT_60:
        return CH_WIRE_CURVE_RIGHT_60;
    case CH_TILE_HAIRPIN_LEFT:
        return CH_WIRE_HAIRPIN_LEFT;
    case CH_TILE_HAIRPIN_RIGHT:
        return CH_WIRE_HAIRPIN_RIGHT;
    case CH_TILE_PIT_LEGACY:
        return CH_WIRE_PIT_LEGACY;
    case CH_TILE_WIDE_LEFT_30:
        return CH_WIRE_WIDE_LEFT_30;
    case CH_TILE_WIDE_RIGHT_30:
        return CH_WIRE_WIDE_RIGHT_30;
    case CH_TILE_NARROW_SECTION:
        /* Narrow section only exists on molded rail; fallback to straight in print mode */
        return (mode == CH_SENSOR_MODE_PRINT) ? CH_WIRE_STRAIGHT : CH_WIRE_NARROW_RAIL;
    case CH_TILE_SMALL_LEFT_30:
        return CH_WIRE_SMALL_LEFT_30;
    case CH_TILE_SMALL_RIGHT_30:
        return CH_WIRE_SMALL_RIGHT_30;
    case CH_TILE_PIT_ENTRY:
        return CH_WIRE_PIT_ENTRY;
    case CH_TILE_PIT_BAY:
        return CH_WIRE_PIT_BAY;
    case CH_TILE_UNKNOWN:
    default:
        return CH_WIRE_UNKNOWN;
    }
}

ch_logical_tile_t ch_wire_code_to_tile(uint8_t wire_code, ch_sensor_mode_t mode)
{
    switch (wire_code) {
    case CH_WIRE_OFFTRACK:
        return CH_TILE_OFFTRACK;
    case CH_WIRE_START_RAIL:
        return CH_TILE_START_FINISH;
    case CH_WIRE_STRAIGHT:
        return CH_TILE_STRAIGHT;
    case CH_WIRE_CURVE_LEFT_60:
        return CH_TILE_CURVE_LEFT_60;
    case CH_WIRE_CURVE_RIGHT_60:
        return CH_TILE_CURVE_RIGHT_60;
    case CH_WIRE_HAIRPIN_LEFT:
        return CH_TILE_HAIRPIN_LEFT;
    case CH_WIRE_HAIRPIN_RIGHT:
        return CH_TILE_HAIRPIN_RIGHT;
    case CH_WIRE_PIT_LEGACY:
        return CH_TILE_PIT_LEGACY;
    case CH_WIRE_WIDE_LEFT_30:
        return CH_TILE_WIDE_LEFT_30;
    case CH_WIRE_WIDE_RIGHT_30:
        return CH_TILE_WIDE_RIGHT_30;
    case CH_WIRE_NARROW_RAIL: /* Same byte 0x0A as CH_WIRE_START_PRINT */
        return (mode == CH_SENSOR_MODE_PRINT) ? CH_TILE_START_FINISH : CH_TILE_NARROW_SECTION;
    case CH_WIRE_SMALL_LEFT_30:
        return CH_TILE_SMALL_LEFT_30;
    case CH_WIRE_SMALL_RIGHT_30:
        return CH_TILE_SMALL_RIGHT_30;
    case CH_WIRE_PIT_ENTRY:
        return CH_TILE_PIT_ENTRY;
    case CH_WIRE_PIT_BAY:
        return CH_TILE_PIT_BAY;
    default:
        return CH_TILE_UNKNOWN;
    }
}

uint8_t ch_battery_mv_to_raw(uint16_t mv)
{
    if (mv <= OMEGA_VBAT_EMPTY_MV) {
        return CH_BATT_RAW_MIN;
    }
    if (mv >= OMEGA_VBAT_FULL_MV) {
        return CH_BATT_RAW_MAX;
    }

    uint32_t span_mv  = (uint32_t)(OMEGA_VBAT_FULL_MV - OMEGA_VBAT_EMPTY_MV);
    uint32_t span_raw = (uint32_t)(CH_BATT_RAW_MAX - CH_BATT_RAW_MIN);
    uint32_t delta_mv = (uint32_t)(mv - OMEGA_VBAT_EMPTY_MV);
    uint32_t scaled   = (delta_mv * span_raw + (span_mv / 2U)) / span_mv;

    return (uint8_t)(CH_BATT_RAW_MIN + scaled);
}

ch_parse_status_t ch_parse_cmd(const uint8_t *frame, size_t len, ch_cmd_t *out)
{
    if (frame == NULL || out == NULL) {
        return CH_PARSE_ERR_NULL;
    }
    if (len != CH_FRAME_LEN) {
        return CH_PARSE_ERR_LEN;
    }
    if (frame[0] != CH_HEADER_BYTE) {
        return CH_PARSE_ERR_HEADER;
    }

    uint8_t expected_crc = ch_crc8(frame, CH_PAYLOAD_LEN);
    if (frame[CH_PAYLOAD_LEN] != expected_crc) {
        return CH_PARSE_ERR_CRC;
    }

    memset(out, 0, sizeof(*out));
    out->valid           = true;
    out->throttle_delta  = ch_decode_throttle(frame[6], &out->throttle_guard_band);
    out->steer_delta     = ch_decode_steer(frame[7]);
    out->drive_style     = frame[8];
    out->steer_aux       = ch_decode_steer(frame[9]);
    out->assist_mode     = frame[10];
    out->mode_ext        = frame[11];
    out->chassis_profile = frame[12];
    out->flags_raw       = frame[14];
    out->ctrl_flags      = frame[15];
    out->lookahead[0]    = frame[16];
    out->lookahead[1]    = frame[17];
    out->lookahead[2]    = frame[18];

    out->brake_light = (frame[14] & CH_FLAG_BRAKE_LIGHT) != 0U;
    out->headlight   = (frame[14] & CH_FLAG_HEADLIGHT) != 0U;
    out->blink_light = (frame[14] & CH_FLAG_BLINK_LIGHT) != 0U;

    /* Byte 14 selects optical read mode: bit 5 = track rail, bit 7 = printed sheet */
    if ((frame[14] & CH_FLAG_TRACK_MODE) != 0U) {
        out->sensor_mode = CH_SENSOR_MODE_RAIL;
    } else if ((frame[14] & CH_FLAG_PRINT_MODE) != 0U) {
        out->sensor_mode = CH_SENSOR_MODE_PRINT;
    } else {
        out->sensor_mode = CH_SENSOR_MODE_NONE;
    }

    /* Onboard lane-keep / guard-rail activates in rail mode when AUTO/RAIL or b15 bit 3 is set */
    out->lane_keep_active =
        (out->sensor_mode == CH_SENSOR_MODE_RAIL) &&
        (((frame[15] & CH_CTRL_LANE_KEEP_BIT) != 0U) ||
         (frame[10] == CH_ASSIST_AUTO) ||
         (frame[10] == CH_ASSIST_RAIL));

    out->pit_limiter_active =
        ((frame[11] & CH_MODE11_PIT_LIMIT_BIT) != 0U) ||
        (frame[16] == CH_WIRE_PIT_ENTRY) ||
        (frame[16] == CH_WIRE_PIT_BAY);

    return CH_PARSE_OK;
}

void ch_encode_cmd(const ch_cmd_t *in, uint8_t out[CH_FRAME_LEN])
{
    uint8_t flags = 0U;

    if (in == NULL || out == NULL) {
        return;
    }

    memset(out, 0, CH_FRAME_LEN);
    out[0] = CH_HEADER_BYTE;
    out[6] = ch_encode_throttle(in->throttle_delta);
    out[7] = ch_encode_steer(in->steer_delta);
    out[8] = (in->drive_style != 0U) ? in->drive_style : CH_STYLE_DEFAULT;
    out[9] = ch_encode_steer(in->steer_aux);
    out[10] = (in->assist_mode != 0U) ? in->assist_mode : CH_ASSIST_MANUAL;
    out[11] = in->mode_ext;
    out[12] = (in->chassis_profile != 0U) ? in->chassis_profile : 0x01U;

    if (in->flags_raw != 0U) {
        flags = in->flags_raw;
    } else {
        if (in->brake_light) {
            flags |= CH_FLAG_BRAKE_LIGHT;
        }
        if (in->headlight) {
            flags |= CH_FLAG_HEADLIGHT;
        }
        if (in->blink_light) {
            flags |= CH_FLAG_BLINK_LIGHT;
        }
        if (in->sensor_mode == CH_SENSOR_MODE_RAIL) {
            flags |= CH_FLAG_TRACK_MODE;
        } else if (in->sensor_mode == CH_SENSOR_MODE_PRINT) {
            flags |= CH_FLAG_PRINT_MODE;
        }
    }

    out[14] = flags;
    out[15] = (in->ctrl_flags != 0U) ? in->ctrl_flags : CH_CTRL_BASE;
    out[16] = in->lookahead[0];
    out[17] = in->lookahead[1];
    out[18] = in->lookahead[2];
    out[19] = ch_crc8(out, CH_PAYLOAD_LEN);
}

int8_t ch_lateral_float_to_i8(float lateral_err)
{
    float clamped = lateral_err;
    if (clamped < -1.0f) {
        clamped = -1.0f;
    } else if (clamped > 1.0f) {
        clamped = 1.0f;
    }
    int16_t scaled = (int16_t)((clamped >= 0.0f) ? (clamped * 127.0f + 0.5f)
                                                 : (clamped * 127.0f - 0.5f));
    if (scaled < CH_STEER_MIN_DELTA) {
        scaled = CH_STEER_MIN_DELTA;
    } else if (scaled > CH_STEER_MAX_DELTA) {
        scaled = CH_STEER_MAX_DELTA;
    }
    return (int8_t)scaled;
}

void ch_encode_telemetry(const ch_telem_t *in, uint8_t out[CH_FRAME_LEN])
{
    uint8_t batt;

    if (in == NULL || out == NULL) {
        return;
    }

    memset(out, 0, CH_FRAME_LEN);
    out[0] = CH_HEADER_BYTE;
    out[1] = (uint8_t)((uint16_t)((int16_t)in->lateral_accel + 256) & 0xFFU);
    out[2] = (in->status_byte2 != 0U) ? in->status_byte2 : CH_TELEM_STATUS_BYTE2;
    out[3] = (uint8_t)((uint16_t)((int16_t)in->yaw_rate + 256) & 0xFFU);

    /* OmegaSim Open-Firmware Telemetry Extension (bytes 4..8 & 16..18) */
    if (in->omega_magic != 0U) {
        out[4]  = in->omega_magic;
        out[5]  = in->omega_caps;
        out[6]  = ch_encode_steer(in->lateral_pos_i8);
        out[7]  = in->lateral_conf;
        out[8]  = in->ext_tile_code;
        out[16] = in->fw_ver_major;
        out[17] = in->fw_ver_minor;
        out[18] = in->fw_ver_patch;
    }

    batt = in->battery_raw;
    if (batt < CH_BATT_RAW_MIN) {
        batt = CH_BATT_RAW_MIN;
    } else if (batt > CH_BATT_RAW_MAX) {
        batt = CH_BATT_RAW_MAX;
    }
    out[10] = batt;

    out[11] = in->tile_counter;
    out[12] = ch_tile_to_wire_code(in->tile, in->sensor_mode);
    out[14] = ch_encode_throttle(in->speed_feedback_delta);
    out[15] = in->finish_line_active ? CH_TELEM_FINISH_LINE_BIT : 0x00U;
    out[19] = ch_crc8(out, CH_PAYLOAD_LEN);
}

ch_parse_status_t ch_decode_telemetry(const uint8_t *frame,
                                      size_t len,
                                      ch_sensor_mode_t mode,
                                      ch_telem_t *out)
{
    if (frame == NULL || out == NULL) {
        return CH_PARSE_ERR_NULL;
    }
    if (len != CH_FRAME_LEN) {
        return CH_PARSE_ERR_LEN;
    }
    if (frame[0] != CH_HEADER_BYTE) {
        return CH_PARSE_ERR_HEADER;
    }
    if (frame[CH_PAYLOAD_LEN] != ch_crc8(frame, CH_PAYLOAD_LEN)) {
        return CH_PARSE_ERR_CRC;
    }

    memset(out, 0, sizeof(*out));
    out->lateral_accel        = ch_decode_steer(frame[1]);
    out->status_byte2         = frame[2];
    out->yaw_rate             = ch_decode_steer(frame[3]);
    out->omega_magic          = frame[4];
    out->omega_caps           = frame[5];
    out->lateral_pos_i8       = ch_decode_steer(frame[6]);
    out->lateral_conf         = frame[7];
    out->ext_tile_code        = frame[8];
    out->battery_raw          = frame[10];
    out->tile_counter         = frame[11];
    out->sensor_mode          = mode;
    out->tile                 = ch_wire_code_to_tile(frame[12], mode);
    out->speed_feedback_delta = ch_decode_throttle(frame[14], NULL);
    out->finish_line_active   = (frame[15] & CH_TELEM_FINISH_LINE_BIT) != 0U;
    out->fw_ver_major         = frame[16];
    out->fw_ver_minor         = frame[17];
    out->fw_ver_patch         = frame[18];
    return CH_PARSE_OK;
}
