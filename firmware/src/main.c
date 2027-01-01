/*
 * OmegaSim Experimental Open-Source Firmware — Main Application Entry Point
 * Target: Nordic nRF52832 (Zephyr RTOS / nRF Connect SDK v2.7+)
 *
 * Control Architecture:
 *   - 200 Hz (5 ms) deterministic control & safety watchdog loop
 *   - 25 Hz (40 ms) BLE NUS telemetry TX stream matching OmegaSim byte-for-byte
 *   - 5 Hz (200 ms) battery SAADC voltage polling
 */

#include "ble_nus.h"
#include "board_pins.h"
#include "drive_hw.h"
#include "optical_sensor.h"
#include "physics_ctrl.h"
#include "protocol_ch.h"

#include <zephyr/kernel.h>
#include <zephyr/logging/log.h>

LOG_MODULE_REGISTER(omega_main, LOG_LEVEL_INF);

int main(void)
{
    optical_decoder_t   optical;
    physics_ctrl_t      ctrl;
    ble_nus_snapshot_t  ble;
    optical_state_t     opt_state;
    drive_imu_sample_t  imu;
    physics_actuators_t act;
    ch_telem_t          telem;

    uint32_t tick_count      = 0U;
    uint32_t last_batt_ms    = 0U;
    uint16_t battery_mv      = OMEGA_VBAT_FULL_MV;
    int64_t  next_tick_ms;

    LOG_INF("OmegaSim Open-Source Optical-Track Firmware starting (nRF52832 / Zephyr)");

    if (drive_hw_init() != 0) {
        LOG_ERR("Hardware driver init failed — halting safely");
        return -1;
    }

    optical_init(&optical, drive_hw_optical_ops(), NULL, CH_SENSOR_MODE_RAIL);
    physics_ctrl_init(&ctrl);

    if (ble_nus_init() != 0) {
        LOG_ERR("BLE NUS init failed — halting safely");
        return -1;
    }

    (void)drive_hw_wdt_init();

    next_tick_ms = k_uptime_get();

    for (;;) {
        /* 1. Feed hardware watchdog */
        drive_hw_wdt_feed();

        /* 2. Snapshot latest BLE command & link state BEFORE sampling now_ms
         *    so a concurrent BLE RX tick cannot make last_cmd_ms > now_ms. */
        ble_nus_get_snapshot(&ble);
        uint32_t now_ms = (uint32_t)k_uptime_get();

        /* 3. Keep optical sensor read mode synced with command byte 14 (rail vs print) */
        if (ble.connected && ble.latest_cmd.valid &&
            ble.latest_cmd.sensor_mode != CH_SENSOR_MODE_NONE) {
            optical_set_mode(&optical, ble.latest_cmd.sensor_mode);
        }

        /* 4. Poll IMU & battery (battery sampled at 5 Hz to save SAADC power) */
        drive_hw_read_imu(&imu);
        if ((uint32_t)(now_ms - last_batt_ms) >= OMEGA_BATTERY_POLL_MS) {
            battery_mv   = drive_hw_read_battery_mv();
            last_batt_ms = now_ms;
        }

        /* 5. Read optical state & advance 200 Hz control + 250 ms safety watchdog */
        optical_get_state(&optical, &opt_state);
        physics_ctrl_step(&ctrl,
                          &ble.latest_cmd,
                          ble.connected,
                          ble.last_cmd_ms,
                          now_ms,
                          &opt_state,
                          imu.yaw_rate,
                          &act);

        /* 6. Tick optical barcode decoder & finish-line/off-track timers */
        optical_tick(&optical, now_ms, act.is_moving);

        /* 7. Commit physical PWM outputs (H-bridge motor, servo, headlights, brake LED) */
        drive_hw_set_motor(act.motor_mode, act.motor_duty_permille);
        drive_hw_set_servo(act.steer_permille);
        drive_hw_set_lights(act.headlight_permille, act.brakelight_permille);

        /* Diagnostic status LED: solid when connected & active, slow blink when advertising */
        bool led_on = ble.connected ? (!act.failsafe_active || ((now_ms / 150U) & 1U))
                                    : (((now_ms / 500U) & 1U) != 0U);
        drive_hw_set_status_led(led_on);

        /* 8. Transmit 20-byte telemetry frame over BLE NUS TX at 25 Hz (every 8 ticks) */
        tick_count++;
        if ((tick_count % OMEGA_TELEM_DIVIDER) == 0U) {
            optical_get_state(&optical, &opt_state);

            telem.lateral_accel        = imu.lateral_accel;
            telem.status_byte2         = CH_TELEM_STATUS_BYTE2;
            telem.yaw_rate             = imu.yaw_rate;
            telem.omega_magic          = CH_OMEGA_FW_MAGIC;
            telem.omega_caps           = CH_OMEGA_CAP_DEFAULT;
#if defined(CONFIG_MCUMGR_GRP_IMG)
            telem.omega_caps          |= CH_OMEGA_CAP_MCUBOOT_OTA;
#endif
            telem.lateral_pos_i8       = opt_state.lateral_valid
                                         ? ch_lateral_float_to_i8(opt_state.lateral_error)
                                         : 0;
            telem.lateral_conf         = opt_state.lateral_valid ? opt_state.lateral_conf : 0U;
            telem.ext_tile_code        = opt_state.ext_tile_code;
            telem.battery_raw          = ch_battery_mv_to_raw(battery_mv);
            telem.tile_counter         = opt_state.tile_counter;
            telem.tile                 = opt_state.current_tile;
            telem.sensor_mode          = optical.sensor_mode;
            telem.speed_feedback_delta = act.speed_feedback_delta;
            telem.finish_line_active   = opt_state.finish_line_active;
            telem.fw_ver_major         = CH_OMEGA_FW_VER_MAJOR;
            telem.fw_ver_minor         = CH_OMEGA_FW_VER_MINOR;
            telem.fw_ver_patch         = CH_OMEGA_FW_VER_PATCH;

            (void)ble_nus_send_telemetry(&telem);
        }

        /* 9. Pace deterministic 200 Hz (5 ms) loop without drift */
        next_tick_ms += (int64_t)OMEGA_CTRL_DT_MS;
        int64_t remain_ms = next_tick_ms - k_uptime_get();
        if (remain_ms > 0) {
            k_sleep(K_MSEC((int32_t)remain_ms));
        } else {
            /* Resync deadline if loop overran */
            next_tick_ms = k_uptime_get();
        }
    }

    return 0;
}
