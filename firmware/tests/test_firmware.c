/*
 * OmegaSim Experimental Open-Source Firmware — Portable C99 Host Unit Test Suite
 *
 * Compiles & runs on Windows/Linux/macOS with zero Zephyr dependencies:
 *   gcc -std=c99 -Wall -Wextra -Wpedantic -Wshadow -Werror -I../src \
 *       test_firmware.c ../src/protocol_ch.c ../src/optical_sensor.c \
 *       ../src/physics_ctrl.c -lm -o test_firmware && ./test_firmware
 */

#include "board_pins.h"
#include "optical_sensor.h"
#include "physics_ctrl.h"
#include "protocol_ch.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

static int g_tests_run    = 0;
static int g_tests_failed = 0;

#define CHECK(expr)                                                           \
    do {                                                                      \
        g_tests_run++;                                                        \
        if (!(expr)) {                                                        \
            g_tests_failed++;                                                 \
            fprintf(stderr, "FAIL [%s:%d]: %s\n", __FILE__, __LINE__, #expr); \
        }                                                                     \
    } while (0)

/* =========================================================================
 * Helper: Feed a physical 17-element wide/narrow barcode at speed_mm_per_s
 * Measured geometry from target_finish.pdf (CARRERA_HYBRID.md):
 *   thin bar 3.598 mm, thick bar 6.604 mm (ratio 1.835)
 *   thin gap 3.514 mm, thick gap 6.530 mm (ratio 1.858)
 * ========================================================================= */
static bool feed_barcode_mm(optical_decoder_t *dec,
                            uint16_t bars_mask,
                            uint8_t gaps_mask,
                            float speed_mm_per_s,
                            uint32_t *t_us,
                            uint32_t *now_ms)
{
    static const float THIN_BAR_MM  = 3.598f;
    static const float THICK_BAR_MM = 6.604f;
    static const float THIN_GAP_MM  = 3.514f;
    static const float THICK_GAP_MM = 6.530f;

    optical_raw_sample_t s;
    bool matched = false;

    memset(&s, 0, sizeof(s));

    /* Leading white space before first dark bar */
    s.timestamp_us = *t_us;
    s.is_dark      = false;
    (void)optical_feed_sample(dec, &s, *now_ms);
    *t_us   += 20000U;
    *now_ms += 20U;

    /* Walk 17 elements: bar 0, gap 0, bar 1, gap 1, ..., bar 8 */
    for (uint8_t i = 0U; i < OPTICAL_WORD_ELEMENTS; ++i) {
        bool  is_bar = ((i & 1U) == 0U);
        float len_mm;

        if (is_bar) {
            uint8_t bar_idx = (uint8_t)(i / 2U);
            bool    is_wide = ((bars_mask >> (8U - bar_idx)) & 1U) != 0U;
            len_mm          = is_wide ? THICK_BAR_MM : THIN_BAR_MM;
        } else {
            uint8_t gap_idx = (uint8_t)(i / 2U);
            bool    is_wide = ((gaps_mask >> (7U - gap_idx)) & 1U) != 0U;
            len_mm          = is_wide ? THICK_GAP_MM : THIN_GAP_MM;
        }

        /* Enter element */
        s.timestamp_us = *t_us;
        s.is_dark      = is_bar;
        if (optical_feed_sample(dec, &s, *now_ms)) {
            matched = true;
        }

        uint32_t dur_us = (uint32_t)((len_mm / speed_mm_per_s) * 1000000.0f + 0.5f);
        *t_us   += dur_us;
        *now_ms += (dur_us / 1000U);
    }

    /* Trailing edge out of final bar 8 completes element 16 */
    s.timestamp_us = *t_us;
    s.is_dark      = false;
    if (optical_feed_sample(dec, &s, *now_ms)) {
        matched = true;
    }

    return matched;
}

/* =========================================================================
 * 1. CRC-8 Real-Car Vectors & Frame Validation
 * ========================================================================= */
static void test_crc8_real_car_vectors(void)
{
    /* Recorded real-car HCI snoop frames (src/20-protocol.js lines 14-16 & 95-selftest.js) */
    uint8_t pkt_80[CH_FRAME_LEN] = {
        0xAF, 0x00, 0x00, 0x00, 0x00, 0x00, 0xDF, 0x00, 0x80, 0x00,
        0x60, 0x00, 0x01, 0x00, 0x80, 0x04, 0x00, 0x00, 0x00, 0xA4
    };
    uint8_t pkt_82[CH_FRAME_LEN] = {
        0xAF, 0x00, 0x00, 0x00, 0x00, 0x00, 0xDF, 0x00, 0x80, 0x00,
        0x60, 0x00, 0x01, 0x00, 0x82, 0x04, 0x00, 0x00, 0x00, 0x33
    };
    uint8_t pkt_83[CH_FRAME_LEN] = {
        0xAF, 0x00, 0x00, 0x00, 0x00, 0x00, 0xDF, 0x00, 0x80, 0x00,
        0x60, 0x00, 0x01, 0x00, 0x83, 0x04, 0x00, 0x00, 0x00, 0xE0
    };
    /* Track-mode idle vectors verified against OmegaSim crc8() */
    uint8_t pkt_20[CH_FRAME_LEN] = {
        0xAF, 0x00, 0x00, 0x00, 0x00, 0x00, 0xDF, 0x00, 0x80, 0x00,
        0x60, 0x00, 0x01, 0x00, 0x20, 0x04, 0x00, 0x00, 0x00, 0xEF
    };
    uint8_t pkt_22[CH_FRAME_LEN] = {
        0xAF, 0x00, 0x00, 0x00, 0x00, 0x00, 0xDF, 0x00, 0x80, 0x00,
        0x60, 0x00, 0x01, 0x00, 0x22, 0x04, 0x00, 0x00, 0x00, 0x78
    };

    CHECK(ch_crc8(pkt_80, CH_PAYLOAD_LEN) == 0xA4U);
    CHECK(ch_crc8(pkt_82, CH_PAYLOAD_LEN) == 0x33U);
    CHECK(ch_crc8(pkt_83, CH_PAYLOAD_LEN) == 0xE0U);
    CHECK(ch_crc8(pkt_20, CH_PAYLOAD_LEN) == 0xEFU);
    CHECK(ch_crc8(pkt_22, CH_PAYLOAD_LEN) == 0x78U);

    ch_cmd_t cmd;
    CHECK(ch_parse_cmd(pkt_80, CH_FRAME_LEN, &cmd) == CH_PARSE_OK);
    CHECK(cmd.valid && !cmd.headlight && !cmd.brake_light);
    CHECK(cmd.sensor_mode == CH_SENSOR_MODE_PRINT);

    CHECK(ch_parse_cmd(pkt_82, CH_FRAME_LEN, &cmd) == CH_PARSE_OK);
    CHECK(cmd.headlight && !cmd.brake_light);

    CHECK(ch_parse_cmd(pkt_83, CH_FRAME_LEN, &cmd) == CH_PARSE_OK);
    CHECK(cmd.headlight && cmd.brake_light);

    /* Corrupt a single payload bit -> CRC failure */
    pkt_82[6] ^= 0x01U;
    CHECK(ch_parse_cmd(pkt_82, CH_FRAME_LEN, &cmd) == CH_PARSE_ERR_CRC);

    /* Wrong header & wrong length */
    pkt_80[0] = 0xBFU;
    CHECK(ch_parse_cmd(pkt_80, CH_FRAME_LEN, &cmd) == CH_PARSE_ERR_HEADER);
    CHECK(ch_parse_cmd(pkt_20, 19U, &cmd) == CH_PARSE_ERR_LEN);
    CHECK(ch_parse_cmd(NULL, CH_FRAME_LEN, &cmd) == CH_PARSE_ERR_NULL);
}

/* =========================================================================
 * 2. Throttle (-95..+144 + Guard Band) & Steering (-127..+127)
 * ========================================================================= */
static void test_throttle_and_steer_boundaries(void)
{
    bool guard = false;

    /* Exact boundary wire values */
    CHECK(ch_encode_throttle(0) == 0xDFU);
    CHECK(ch_encode_throttle(1) == 0xE0U);
    CHECK(ch_encode_throttle(32) == 0xFFU);
    CHECK(ch_encode_throttle(33) == 0x00U);
    CHECK(ch_encode_throttle(127) == 0x5EU);
    CHECK(ch_encode_throttle(144) == 0x6FU);
    CHECK(ch_encode_throttle(-1) == 0xDEU);
    CHECK(ch_encode_throttle(-64) == 0x9FU); /* OmegaSim MIN_THROTTLE_DELTA */
    CHECK(ch_encode_throttle(-95) == 0x80U);

    /* Clamp out-of-range inputs */
    CHECK(ch_encode_throttle(200) == 0x6FU);
    CHECK(ch_encode_throttle(-127) == 0x80U);

    /* Exhaustive round-trip across entire valid range [-95..+144] */
    for (int16_t d = CH_THROTTLE_MIN_DELTA; d <= CH_THROTTLE_MAX_DELTA; ++d) {
        uint8_t wire = ch_encode_throttle(d);
        int16_t dec  = ch_decode_throttle(wire, &guard);
        CHECK(dec == d);
        CHECK(!guard);
    }

    /* Guard band 0x70..0x7F must safely return 0 and raise guard flag */
    for (uint16_t raw = CH_THROTTLE_GUARD_MIN; raw <= CH_THROTTLE_GUARD_MAX; ++raw) {
        int16_t dec = ch_decode_throttle((uint8_t)raw, &guard);
        CHECK(dec == 0);
        CHECK(guard);
    }

    /* Exhaustive steering round-trip [-127..+127] */
    CHECK(ch_encode_steer(0) == 0x00U);
    CHECK(ch_encode_steer(127) == 0x7FU);
    CHECK(ch_encode_steer(-1) == 0xFFU);
    CHECK(ch_encode_steer(-127) == 0x81U);
    CHECK(ch_decode_steer(0x80U) == -127); /* -128 clamped to -127 */

    for (int16_t s = CH_STEER_MIN_DELTA; s <= CH_STEER_MAX_DELTA; ++s) {
        uint8_t wire = ch_encode_steer((int8_t)s);
        int8_t  dec  = ch_decode_steer(wire);
        CHECK(dec == (int8_t)s);
    }
}

/* =========================================================================
 * 3. Command Flags, Assist Modes & 3-Tile Lookahead
 * ========================================================================= */
static void test_cmd_modes_and_lookahead(void)
{
    ch_cmd_t in;
    ch_cmd_t out;
    uint8_t  frame[CH_FRAME_LEN];

    memset(&in, 0, sizeof(in));
    in.throttle_delta  = 85;
    in.steer_delta     = -42;
    in.steer_aux       = -42;
    in.drive_style     = CH_STYLE_DEFAULT;
    in.assist_mode     = CH_ASSIST_AUTO;
    in.mode_ext        = 0x00U;
    in.chassis_profile = 0x01U;
    in.headlight       = true;
    in.blink_light     = true;
    in.sensor_mode     = CH_SENSOR_MODE_RAIL;
    in.ctrl_flags      = CH_CTRL_BASE | CH_CTRL_LANE_KEEP_BIT; /* 0x0C */
    in.lookahead[0]    = CH_WIRE_CURVE_RIGHT_60;
    in.lookahead[1]    = CH_WIRE_HAIRPIN_LEFT;
    in.lookahead[2]    = CH_WIRE_STRAIGHT;

    ch_encode_cmd(&in, frame);
    CHECK(ch_parse_cmd(frame, CH_FRAME_LEN, &out) == CH_PARSE_OK);
    CHECK(out.throttle_delta == 85);
    CHECK(out.steer_delta == -42);
    CHECK(out.headlight && out.blink_light && !out.brake_light);
    CHECK(out.sensor_mode == CH_SENSOR_MODE_RAIL);
    CHECK(out.lane_keep_active);
    CHECK(!out.pit_limiter_active);
    CHECK(out.lookahead[0] == CH_WIRE_CURVE_RIGHT_60);
    CHECK(out.lookahead[1] == CH_WIRE_HAIRPIN_LEFT);
    CHECK(out.lookahead[2] == CH_WIRE_STRAIGHT);

    /* Pit bay lookahead activates pit limiter hint */
    in.lookahead[0] = CH_WIRE_PIT_BAY;
    ch_encode_cmd(&in, frame);
    CHECK(ch_parse_cmd(frame, CH_FRAME_LEN, &out) == CH_PARSE_OK);
    CHECK(out.pit_limiter_active);
}

/* =========================================================================
 * 4. Dual Rail/Print Tile Code Tables & Telemetry Round-Trip
 * ========================================================================= */
static void test_dual_tables_and_telemetry(void)
{
    /* Dual Start/Finish vs Narrow Section mapping */
    CHECK(ch_tile_to_wire_code(CH_TILE_START_FINISH, CH_SENSOR_MODE_RAIL) == 0x01U);
    CHECK(ch_tile_to_wire_code(CH_TILE_START_FINISH, CH_SENSOR_MODE_PRINT) == 0x0AU);
    CHECK(ch_tile_to_wire_code(CH_TILE_NARROW_SECTION, CH_SENSOR_MODE_RAIL) == 0x0AU);
    CHECK(ch_wire_code_to_tile(0x0AU, CH_SENSOR_MODE_RAIL) == CH_TILE_NARROW_SECTION);
    CHECK(ch_wire_code_to_tile(0x0AU, CH_SENSOR_MODE_PRINT) == CH_TILE_START_FINISH);
    CHECK(ch_wire_code_to_tile(0x01U, CH_SENSOR_MODE_PRINT) == CH_TILE_START_FINISH);
    CHECK(ch_tile_to_wire_code(CH_TILE_PIT_ENTRY, CH_SENSOR_MODE_RAIL) == 0x0EU);
    CHECK(ch_tile_to_wire_code(CH_TILE_PIT_BAY, CH_SENSOR_MODE_RAIL) == 0x0FU);
    CHECK(ch_tile_to_wire_code(CH_TILE_OFFTRACK, CH_SENSOR_MODE_RAIL) == 0x00U);

    /* Battery millivolt -> OmegaSim raw scale [111..155] */
    CHECK(ch_battery_mv_to_raw(2800U) == CH_BATT_RAW_MIN);
    CHECK(ch_battery_mv_to_raw(3000U) == CH_BATT_RAW_MIN);
    CHECK(ch_battery_mv_to_raw(3736U) == CH_BATT_RAW_LOW); /* 138 = AKKU_LEER */
    CHECK(ch_battery_mv_to_raw(4200U) == CH_BATT_RAW_MAX); /* 155 = AKKU_VOLL */
    CHECK(ch_battery_mv_to_raw(4350U) == CH_BATT_RAW_MAX);

    /* Telemetry 20-byte packet encoding verification */
    ch_telem_t telem;
    uint8_t    tx[CH_FRAME_LEN];
    bool       guard = false;

    memset(&telem, 0, sizeof(telem));
    telem.lateral_accel        = -15;
    telem.status_byte2         = CH_TELEM_STATUS_BYTE2;
    telem.yaw_rate             = -42;
    telem.battery_raw          = 146U;
    telem.tile_counter         = 19U;
    telem.tile                 = CH_TILE_START_FINISH;
    telem.sensor_mode          = CH_SENSOR_MODE_RAIL;
    telem.speed_feedback_delta = 72;
    telem.finish_line_active   = true;

    ch_encode_telemetry(&telem, tx);
    CHECK(tx[0] == CH_HEADER_BYTE);
    CHECK(ch_decode_steer(tx[1]) == -15);
    CHECK(tx[2] == CH_TELEM_STATUS_BYTE2);
    CHECK(ch_decode_steer(tx[3]) == -42);
    CHECK(tx[10] == 146U);
    CHECK(tx[11] == 19U);
    CHECK(tx[12] == 0x01U); /* Start/Finish in RAIL mode */
    CHECK(ch_decode_throttle(tx[14], &guard) == 72 && !guard);
    CHECK(tx[15] == CH_TELEM_FINISH_LINE_BIT);
    CHECK(tx[19] == ch_crc8(tx, CH_PAYLOAD_LEN));

    /* Same tile in PRINT mode must emit 0x0A on byte 12 */
    telem.sensor_mode        = CH_SENSOR_MODE_PRINT;
    telem.finish_line_active = false;
    ch_encode_telemetry(&telem, tx);
    CHECK(tx[12] == 0x0AU);
    CHECK(tx[15] == 0x00U);
    CHECK(tx[19] == ch_crc8(tx, CH_PAYLOAD_LEN));
}

/* =========================================================================
 * 5. Optical 17-Element Wide/Narrow Barcode Decoder
 * ========================================================================= */
static void test_optical_barcode_decoder(void)
{
    optical_decoder_t dec;
    optical_state_t   st;
    uint32_t          t_us   = 100000U;
    uint32_t          now_ms = 100U;

    optical_init(&dec, NULL, NULL, CH_SENSOR_MODE_RAIL);

    /* Slow Start/Finish crossing (500 mm/s = 0.5 m/s) */
    bool hit = feed_barcode_mm(&dec,
                               OPTICAL_START_BARS_MASK,
                               OPTICAL_START_GAPS_MASK,
                               500.0f,
                               &t_us,
                               &now_ms);
    optical_get_state(&dec, &st);
    CHECK(hit);
    CHECK(st.current_tile == CH_TILE_START_FINISH);
    CHECK(st.wire_code == CH_WIRE_START_RAIL); /* 0x01 */
    CHECK(st.finish_line_active);
    CHECK(st.tile_counter == 1U);
    CHECK(!st.offtrack);

    /* Switching mode to PRINT remaps latched wire code to 0x0A */
    optical_set_mode(&dec, CH_SENSOR_MODE_PRINT);
    optical_get_state(&dec, &st);
    CHECK(st.wire_code == CH_WIRE_START_PRINT); /* 0x0A */
    optical_set_mode(&dec, CH_SENSOR_MODE_RAIL);

    /* Second crossing 400 ms later -> inside 1000 ms lockout -> must NOT recount */
    t_us   += 400000U;
    now_ms += 400U;
    hit = feed_barcode_mm(&dec,
                          OPTICAL_START_BARS_MASK,
                          OPTICAL_START_GAPS_MASK,
                          1200.0f,
                          &t_us,
                          &now_ms);
    optical_get_state(&dec, &st);
    CHECK(hit);
    CHECK(st.tile_counter == 1U); /* Locked out! */

    /* After 1050 ms from first trigger, finish-line bit 0x08 expires */
    now_ms += 700U;
    t_us   += 700000U;
    optical_tick(&dec, now_ms, false);
    optical_get_state(&dec, &st);
    CHECK(!st.finish_line_active);

    /* Fast crossing (2500 mm/s = 2.5 m/s) after lockout -> triggers lap 2! */
    hit = feed_barcode_mm(&dec,
                          OPTICAL_START_BARS_MASK,
                          OPTICAL_START_GAPS_MASK,
                          2500.0f,
                          &t_us,
                          &now_ms);
    optical_get_state(&dec, &st);
    CHECK(hit);
    CHECK(st.finish_line_active);
    CHECK(st.tile_counter == 2U);

    /* Reversed Start/Finish pattern (010010000 / 01101000) must NOT match */
    t_us   += 1500000U;
    now_ms += 1500U;
    optical_tick(&dec, now_ms, false);
    hit = feed_barcode_mm(&dec, 0x090U, 0x68U, 1000.0f, &t_us, &now_ms);
    CHECK(!hit);

    /* Extensible lookup table: register custom Straight (0x02) & Curve Left (0x03) */
    CHECK(optical_register_pattern(&dec, 0x105U, 0x52U, CH_TILE_STRAIGHT));
    CHECK(optical_register_pattern(&dec, 0x0A9U, 0x2DU, CH_TILE_CURVE_LEFT_60));

    hit = feed_barcode_mm(&dec, 0x105U, 0x52U, 1500.0f, &t_us, &now_ms);
    optical_get_state(&dec, &st);
    CHECK(hit);
    CHECK(st.current_tile == CH_TILE_STRAIGHT);
    CHECK(st.wire_code == CH_WIRE_STRAIGHT);
    CHECK(st.tile_counter == 3U);

    hit = feed_barcode_mm(&dec, 0x0A9U, 0x2DU, 1500.0f, &t_us, &now_ms);
    optical_get_state(&dec, &st);
    CHECK(hit);
    CHECK(st.current_tile == CH_TILE_CURVE_LEFT_60);
    CHECK(st.wire_code == CH_WIRE_CURVE_LEFT_60);
    CHECK(st.tile_counter == 4U);

    /* Off-track timeout while moving with zero edges for > OMEGA_OPTICAL_OFFTRACK_MS */
    now_ms += OMEGA_OPTICAL_OFFTRACK_MS + 50U;
    optical_tick(&dec, now_ms, true);
    optical_get_state(&dec, &st);
    CHECK(st.current_tile == CH_TILE_OFFTRACK);
    CHECK(st.wire_code == CH_WIRE_OFFTRACK);
    CHECK(st.offtrack);
}

/* =========================================================================
 * 6. 200 Hz Physics Controller, Brake-Before-Reverse, Lane-Keep & Watchdog
 * ========================================================================= */
static void test_physics_controller_and_watchdog(void)
{
    physics_ctrl_t      ctrl;
    ch_cmd_t            cmd;
    optical_state_t     opt;
    physics_actuators_t act;
    uint32_t            now_ms = 1000U;

    physics_ctrl_init(&ctrl);
    memset(&cmd, 0, sizeof(cmd));
    memset(&opt, 0, sizeof(opt));

    /* Accelerate smoothly forward for 400 ms (80 ticks @ 200 Hz) */
    cmd.valid          = true;
    cmd.throttle_delta = 100;
    cmd.steer_delta    = 0;
    cmd.headlight      = true;
    cmd.sensor_mode    = CH_SENSOR_MODE_RAIL;

    for (int i = 0; i < 80; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 0, &act);
    }
    CHECK(!act.failsafe_active);
    CHECK(act.motor_mode == MOTOR_MODE_FORWARD);
    CHECK(act.motor_duty_permille > 500U);
    CHECK(act.speed_feedback_delta > 40);
    CHECK(act.headlight_permille == OMEGA_LED_HEADLIGHT_ON_PERMILLE);
    CHECK(act.brakelight_permille == OMEGA_LED_TAILLIGHT_DIM_PERMILLE);

    /* Slam reverse while moving forward -> MUST engage active brake first! */
    cmd.throttle_delta = -64;
    now_ms += OMEGA_CTRL_DT_MS;
    physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 0, &act);
    CHECK(act.motor_mode == MOTOR_MODE_BRAKE);
    CHECK(act.is_braking);
    CHECK(act.brakelight_permille == OMEGA_LED_BRAKE_FULL_PERMILLE);

    /* Hold reverse until car stops -> safely transitions into MOTOR_MODE_REVERSE */
    for (int i = 0; i < 120; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 0, &act);
    }
    CHECK(act.motor_mode == MOTOR_MODE_REVERSE);
    CHECK(act.motor_duty_permille > 0U && act.motor_duty_permille <= OMEGA_MOTOR_MAX_REV_PERMILLE);

    /* Always-on onboard gyro yaw damping: active whenever motor runs, flips sign in reverse */
    for (int i = 0; i < 20; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 100, &act);
    }
    CHECK(act.steer_permille > 20); /* Reverse + positive yaw -> positive counter-steer (sign inverted!) */

    /* Forward + positive yaw (even without lane-keep) -> negative counter-steer, scales with speed */
    physics_ctrl_init(&ctrl);
    cmd.throttle_delta   = 110;
    cmd.steer_delta      = 0;
    cmd.lane_keep_active = false;
    for (int i = 0; i < 60; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 100, &act);
    }
    CHECK(act.motor_mode == MOTOR_MODE_FORWARD);
    CHECK(act.steer_permille < -20);

    /* Motor off (coast/standstill) -> gyro damping inactive, steering returns to 0 */
    physics_ctrl_init(&ctrl);
    cmd.throttle_delta = 0;
    for (int i = 0; i < 20; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 100, &act);
    }
    CHECK(act.motor_mode == MOTOR_MODE_COAST);
    CHECK(act.steer_permille == 0);

    /* PD Lane-Keep test: car drifted right (+0.5), command requests center (0) + hairpin left */
    cmd.throttle_delta   = 60;
    cmd.steer_delta      = 0;
    cmd.lane_keep_active = true;
    cmd.lookahead[0]     = CH_WIRE_HAIRPIN_LEFT;
    cmd.lookahead[1]     = CH_WIRE_CURVE_LEFT_60;
    opt.lateral_valid    = true;
    opt.lateral_error    = 0.50f;
    opt.offtrack         = false;

    for (int i = 0; i < 40; ++i) {
        now_ms += OMEGA_CTRL_DT_MS;
        physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 0, &act);
    }
    CHECK(act.steer_permille < -400); /* Strongly corrects left toward center + hairpin FF */

    /* Hard 250 ms dead-man watchdog failsafe test */
    uint32_t frozen_cmd_ms = now_ms;
    now_ms += OMEGA_BLE_CMD_WATCHDOG_MS + 10U;
    physics_ctrl_step(&ctrl, &cmd, true, frozen_cmd_ms, now_ms, &opt, 0, &act);
    CHECK(act.failsafe_active);
    CHECK(act.motor_mode == MOTOR_MODE_BRAKE);
    CHECK(act.motor_duty_permille == OMEGA_MOTOR_BRAKE_PERMILLE);
    CHECK(act.brakelight_permille == OMEGA_LED_BRAKE_FULL_PERMILLE);

    /* Clean recovery once valid commands resume */
    cmd.lane_keep_active = false;
    cmd.throttle_delta   = 50;
    now_ms += OMEGA_CTRL_DT_MS;
    physics_ctrl_step(&ctrl, &cmd, true, now_ms, now_ms, &opt, 0, &act);
    CHECK(!act.failsafe_active);

    /* Immediate disconnect failsafe (0 ms delay) */
    now_ms += OMEGA_CTRL_DT_MS;
    physics_ctrl_step(&ctrl, &cmd, false, now_ms, now_ms, &opt, 0, &act);
    CHECK(act.failsafe_active);
    CHECK(act.motor_mode == MOTOR_MODE_BRAKE);
}

int main(void)
{
    test_crc8_real_car_vectors();
    test_throttle_and_steer_boundaries();
    test_cmd_modes_and_lookahead();
    test_dual_tables_and_telemetry();
    test_optical_barcode_decoder();
    test_physics_controller_and_watchdog();

    printf("OmegaSim Firmware Unit Tests: %d assertions run, %d failed.\n",
           g_tests_run, g_tests_failed);
    return (g_tests_failed == 0) ? 0 : 1;
}
