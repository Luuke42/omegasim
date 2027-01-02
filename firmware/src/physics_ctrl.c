/*
 * OmegaSim Experimental Open-Source Firmware
 * 200 Hz Onboard Vehicle Dynamics, Lane-Keep & Safety Watchdog Controller (Pure C99)
 */

#include "physics_ctrl.h"
#include "board_pins.h"

#include <math.h>
#include <string.h>

/* Slew rates & first-order longitudinal speed model constants */
#define CTRL_ACCEL_SLEW_PER_SEC     4.5f   /* Normalized units/sec ramp up */
#define CTRL_DECEL_SLEW_PER_SEC     9.0f   /* Normalized units/sec ramp down */
#define CTRL_TAU_ACCEL_SEC          0.25f  /* Motor spin-up time constant */
#define CTRL_TAU_COAST_SEC          0.70f  /* Freewheel coast-down time constant */
#define CTRL_TAU_BRAKE_SEC          0.12f  /* Active H-bridge braking time constant */

#define CTRL_STOP_EPS               0.04f  /* Speed threshold considered standstill */
#define CTRL_PIT_SPEED_CAP          0.31f  /* ~84 km/h scale pit-lane throttle ceiling */

/* Steering slew & lane-keep PD gains */
#define CTRL_STEER_RATE_LOW_SPD     14.0f  /* Units/sec at standstill */
#define CTRL_STEER_RATE_HIGH_SPD    6.5f   /* Units/sec at top speed */
#define CTRL_LANE_KP                1.15f  /* Proportional lateral gain */
#define CTRL_LANE_KD                0.08f  /* Derivative lateral damping */
#define CTRL_YAW_DAMP               0.12f  /* Gyro yaw damping gain */

static float clampf(float v, float lo, float hi)
{
    if (v < lo) {
        return lo;
    }
    if (v > hi) {
        return hi;
    }
    return v;
}

static float lookahead_curve_ff(uint8_t wire_code)
{
    switch (wire_code) {
    case CH_WIRE_CURVE_LEFT_60:
        return -0.22f;
    case CH_WIRE_CURVE_RIGHT_60:
        return 0.22f;
    case CH_WIRE_HAIRPIN_LEFT:
        return -0.45f;
    case CH_WIRE_HAIRPIN_RIGHT:
        return 0.45f;
    case CH_WIRE_WIDE_LEFT_30:
    case CH_WIRE_SMALL_LEFT_30:
        return -0.12f;
    case CH_WIRE_WIDE_RIGHT_30:
    case CH_WIRE_SMALL_RIGHT_30:
        return 0.12f;
    default:
        return 0.0f;
    }
}

static uint16_t scale_motor_duty(float mag, uint16_t max_permille)
{
    float clamped = clampf(mag, 0.0f, 1.0f);

    if (clamped < 0.01f) {
        return 0U;
    }

    float span = (float)(max_permille - OMEGA_MOTOR_DEADBAND_PERMILLE);
    float duty = (float)OMEGA_MOTOR_DEADBAND_PERMILLE + clamped * span;
    if (duty > (float)max_permille) {
        duty = (float)max_permille;
    }
    return (uint16_t)(duty + 0.5f);
}

void physics_ctrl_init(physics_ctrl_t *ctrl)
{
    if (ctrl == NULL) {
        return;
    }
    memset(ctrl, 0, sizeof(*ctrl));
}

void physics_ctrl_step(physics_ctrl_t *ctrl,
                       const ch_cmd_t *cmd,
                       bool ble_connected,
                       uint32_t last_cmd_ms,
                       uint32_t now_ms,
                       const optical_state_t *opt,
                       int8_t imu_yaw_rate,
                       physics_actuators_t *out)
{
    const float dt = OMEGA_CTRL_DT_SEC;
    bool blink_phase;
    bool watchdog_tripped;

    if (ctrl == NULL || out == NULL) {
        return;
    }

    memset(out, 0, sizeof(*out));
    blink_phase = ((now_ms / OMEGA_LED_BLINK_HALF_PERIOD_MS) & 1U) != 0U;

    if (!ble_connected) {
        ctrl->has_valid_cmd = false;
    } else if (cmd != NULL && cmd->valid) {
        ctrl->has_valid_cmd = true;
    }

    /* Hard 250 ms dead-man safety watchdog (signed delta avoids 1 ms RX-thread underflow) */
    watchdog_tripped = (!ble_connected) ||
                       (!ctrl->has_valid_cmd) ||
                       (cmd == NULL) ||
                       (!cmd->valid) ||
                       ((int32_t)(now_ms - last_cmd_ms) > (int32_t)OMEGA_BLE_CMD_WATCHDOG_MS);

    if (watchdog_tripped) {
        float brake_step = dt / CTRL_TAU_BRAKE_SEC;

        ctrl->throttle_slew  = 0.0f;
        ctrl->lat_prev_valid = false;
        ctrl->speed_est     *= (1.0f - clampf(brake_step, 0.0f, 1.0f));
        if (fabsf(ctrl->speed_est) < CTRL_STOP_EPS) {
            ctrl->speed_est = 0.0f;
        }

        /* Smoothly re-center steering while engaging active H-bridge brake */
        float recenter = clampf(CTRL_STEER_RATE_LOW_SPD * dt, 0.0f, 1.0f);
        if (ctrl->steer_filtered > recenter) {
            ctrl->steer_filtered -= recenter;
        } else if (ctrl->steer_filtered < -recenter) {
            ctrl->steer_filtered += recenter;
        } else {
            ctrl->steer_filtered = 0.0f;
        }

        out->failsafe_active     = true;
        out->is_braking          = true;
        out->is_moving           = (fabsf(ctrl->speed_est) >= CTRL_STOP_EPS);
        out->motor_mode          = MOTOR_MODE_BRAKE;
        out->motor_duty_permille = OMEGA_MOTOR_BRAKE_PERMILLE;
        out->steer_permille      = (int16_t)(ctrl->steer_filtered * 1000.0f);
        out->headlight_permille  = blink_phase ? OMEGA_LED_HEADLIGHT_ON_PERMILLE : 0U;
        out->brakelight_permille = OMEGA_LED_BRAKE_FULL_PERMILLE;
        out->speed_feedback_delta = (int16_t)((ctrl->speed_est >= 0.0f)
                                              ? (ctrl->speed_est * 127.0f)
                                              : (ctrl->speed_est * 95.0f));
        return;
    }

    /* =====================================================================
     * 1. Longitudinal Throttle Slew, Active Braking & Safe Reverse Guard
     * ===================================================================== */
    float target_norm;
    if (cmd->throttle_delta >= 0) {
        target_norm = clampf((float)cmd->throttle_delta / 127.0f, 0.0f, 1.0f);
        if (cmd->pit_limiter_active && target_norm > CTRL_PIT_SPEED_CAP) {
            target_norm = CTRL_PIT_SPEED_CAP;
        }
    } else {
        target_norm = clampf((float)cmd->throttle_delta / 95.0f, -1.0f, 0.0f);
    }

    /* Apply directional slew limiting */
    float max_step = ((fabsf(target_norm) > fabsf(ctrl->throttle_slew))
                      ? CTRL_ACCEL_SLEW_PER_SEC
                      : CTRL_DECEL_SLEW_PER_SEC) * dt;
    float diff = target_norm - ctrl->throttle_slew;
    if (diff > max_step) {
        ctrl->throttle_slew += max_step;
    } else if (diff < -max_step) {
        ctrl->throttle_slew -= max_step;
    } else {
        ctrl->throttle_slew = target_norm;
    }

    float prev_speed = ctrl->speed_est;
    bool  active_brake = false;
    bool  in_pit_bay = (opt != NULL) &&
                       (opt->current_tile == CH_TILE_PIT_BAY ||
                        opt->current_tile == CH_TILE_PIT_LEGACY ||
                        opt->ext_tile_code == CH_EXT_TILE_PRINT_PIT_BAY);
    bool  race_pause_hold = (cmd->throttle_delta == 0 && cmd->brake_light && cmd->steer_delta == 0);

    /* Instant clean stop on Race Pause or Pit-Bay standstill command (prevents double-stop creep on 0x0F!) */
    if (race_pause_hold || (in_pit_bay && cmd->throttle_delta == 0)) {
        float alpha = clampf((dt / CTRL_TAU_BRAKE_SEC) * 1.4f, 0.0f, 1.0f);
        active_brake          = (fabsf(ctrl->speed_est) > CTRL_STOP_EPS) || race_pause_hold;
        ctrl->speed_est      *= (1.0f - alpha);
        if (fabsf(ctrl->speed_est) < CTRL_STOP_EPS) {
            ctrl->speed_est = 0.0f;
        }
        ctrl->throttle_slew   = 0.0f;
        out->motor_mode       = MOTOR_MODE_BRAKE;
        out->motor_duty_permille = OMEGA_MOTOR_BRAKE_PERMILLE;
    } else if ((target_norm < -0.02f && ctrl->speed_est > CTRL_STOP_EPS) ||
        (target_norm > 0.02f && ctrl->speed_est < -CTRL_STOP_EPS)) {
        float brake_mag = clampf(fabsf(target_norm), 0.25f, 1.0f);
        float alpha     = clampf((dt / CTRL_TAU_BRAKE_SEC) * (0.5f + 0.5f * brake_mag), 0.0f, 1.0f);

        active_brake          = true;
        ctrl->speed_est      *= (1.0f - alpha);
        if (fabsf(ctrl->speed_est) < CTRL_STOP_EPS) {
            ctrl->speed_est = 0.0f;
        }
        ctrl->throttle_slew   = 0.0f;
        out->motor_mode       = MOTOR_MODE_BRAKE;
        out->motor_duty_permille = (uint16_t)(350.0f + brake_mag * (float)(OMEGA_MOTOR_BRAKE_PERMILLE - 350U));
    } else if (ctrl->throttle_slew > 0.015f) {
        float alpha = clampf(dt / CTRL_TAU_ACCEL_SEC, 0.0f, 1.0f);
        ctrl->speed_est += (ctrl->throttle_slew - ctrl->speed_est) * alpha;
        out->motor_mode          = MOTOR_MODE_FORWARD;
        out->motor_duty_permille = scale_motor_duty(ctrl->throttle_slew, OMEGA_MOTOR_MAX_FWD_PERMILLE);
    } else if (ctrl->throttle_slew < -0.015f) {
        float alpha = clampf(dt / CTRL_TAU_ACCEL_SEC, 0.0f, 1.0f);
        ctrl->speed_est += (ctrl->throttle_slew - ctrl->speed_est) * alpha;
        out->motor_mode          = MOTOR_MODE_REVERSE;
        out->motor_duty_permille = scale_motor_duty(-ctrl->throttle_slew, OMEGA_MOTOR_MAX_REV_PERMILLE);
    } else {
        /* Neutral throttle -> gentle coast */
        float alpha = clampf(dt / CTRL_TAU_COAST_SEC, 0.0f, 1.0f);
        ctrl->speed_est *= (1.0f - alpha);
        if (fabsf(ctrl->speed_est) < 0.01f) {
            ctrl->speed_est = 0.0f;
        }
        out->motor_mode          = MOTOR_MODE_COAST;
        out->motor_duty_permille = 0U;
    }

    float decel_rate = (fabsf(prev_speed) - fabsf(ctrl->speed_est)) / dt;
    bool  sharp_decel = (fabsf(prev_speed) > 0.12f) && (decel_rate > 1.2f);
    if (active_brake || sharp_decel) {
        ctrl->brake_hold_ticks = 20U; /* Keep brake light lit >= 100 ms to avoid flicker */
    } else if (ctrl->brake_hold_ticks > 0U) {
        ctrl->brake_hold_ticks--;
    }

    out->is_braking = active_brake || (ctrl->brake_hold_ticks > 0U);
    out->is_moving  = (fabsf(ctrl->speed_est) >= CTRL_STOP_EPS);

    /* =====================================================================
     * 2. Steering, Onboard 200 Hz Gyro Damping & Optional PD Lane-Keep
     * ===================================================================== */
    float steer_input  = clampf((float)cmd->steer_delta / 127.0f, -1.0f, 1.0f);
    float steer_target = steer_input;
    float speed_abs    = clampf(fabsf(ctrl->speed_est), 0.0f, 1.0f);

    if (cmd->lane_keep_active && opt != NULL && opt->lateral_valid && !opt->offtrack) {
        /* In lane-keep / guard-rail mode, byte 7 is desired lateral lane offset */
        float lat_err = steer_input - opt->lateral_error;
        float derr    = 0.0f;

        if (ctrl->lat_prev_valid) {
            derr = (lat_err - ctrl->prev_lat_err) / dt;
            ctrl->lat_derr_filt += (derr - ctrl->lat_derr_filt) * 0.25f;
        } else {
            ctrl->lat_derr_filt  = 0.0f;
            ctrl->lat_prev_valid = true;
        }
        ctrl->prev_lat_err = lat_err;

        /* Curve feed-forward from 3-tile lookahead (bytes 16..18) */
        float ff = 0.70f * lookahead_curve_ff(cmd->lookahead[0]) +
                   0.30f * lookahead_curve_ff(cmd->lookahead[1]);

        steer_target = clampf((CTRL_LANE_KP * lat_err) +
                              (CTRL_LANE_KD * ctrl->lat_derr_filt) +
                              ff,
                              -1.0f, 1.0f);
    } else {
        ctrl->lat_prev_valid = false;
    }

    /* Onboard gyro yaw damping (runs locally at 200 Hz — BLE latency is too high for closed-loop
     * gyro control): ALWAYS active whenever the motor is running, with speed-dependent sensitivity
     * and direction-inverted sign (negative in forward, positive in reverse for reverse stability). */
    bool motor_running = (out->motor_mode == MOTOR_MODE_FORWARD) ||
                         (out->motor_mode == MOTOR_MODE_REVERSE);
    if (motor_running && imu_yaw_rate != 0) {
        float dir_sign   = (out->motor_mode == MOTOR_MODE_REVERSE || ctrl->speed_est < -CTRL_STOP_EPS)
                           ? -1.0f
                           :  1.0f;
        float gyro_gain  = CTRL_YAW_DAMP * (0.65f + 0.55f * speed_abs);
        float yaw_damp   = dir_sign * gyro_gain * ((float)imu_yaw_rate / 127.0f);
        steer_target     = clampf(steer_target - yaw_damp, -1.0f, 1.0f);
    }

    /* Speed-sensitive steering slew limiter */
    float steer_rate = CTRL_STEER_RATE_LOW_SPD -
                       speed_abs * (CTRL_STEER_RATE_LOW_SPD - CTRL_STEER_RATE_HIGH_SPD);
    float max_steer_step = steer_rate * dt;
    float steer_diff     = steer_target - ctrl->steer_filtered;

    if (steer_diff > max_steer_step) {
        ctrl->steer_filtered += max_steer_step;
    } else if (steer_diff < -max_steer_step) {
        ctrl->steer_filtered -= max_steer_step;
    } else {
        ctrl->steer_filtered = steer_target;
    }

    out->steer_permille = (int16_t)(clampf(ctrl->steer_filtered, -1.0f, 1.0f) * 1000.0f);

    /* =====================================================================
     * 3. Headlight, Blink Mode & Automatic Brake-Light Control
     * ===================================================================== */
    if (cmd->blink_light) {
        out->headlight_permille = blink_phase ? OMEGA_LED_HEADLIGHT_ON_PERMILLE : 0U;
    } else if (cmd->headlight) {
        out->headlight_permille = OMEGA_LED_HEADLIGHT_ON_PERMILLE;
    } else {
        out->headlight_permille = 0U;
    }

    if (cmd->brake_light || out->is_braking) {
        out->brakelight_permille = OMEGA_LED_BRAKE_FULL_PERMILLE;
    } else if (cmd->headlight) {
        out->brakelight_permille = OMEGA_LED_TAILLIGHT_DIM_PERMILLE;
    } else {
        out->brakelight_permille = 0U;
    }

    /* =====================================================================
     * 4. Speed Feedback Encoding (Telemetry Byte 14)
     * ===================================================================== */
    if (ctrl->speed_est >= 0.0f) {
        out->speed_feedback_delta = (int16_t)(ctrl->speed_est * 127.0f + 0.5f);
    } else {
        out->speed_feedback_delta = (int16_t)(ctrl->speed_est * 95.0f - 0.5f);
    }
}
