/*
 * OmegaSim Experimental Open-Source Firmware
 * 200 Hz Onboard Vehicle Dynamics, Lane-Keep & Safety Watchdog Controller
 *
 * 100% pure portable C99 — compiles cleanly in Zephyr RTOS and host unit tests.
 */

#ifndef OMEGA_PHYSICS_CTRL_H
#define OMEGA_PHYSICS_CTRL_H

#include "optical_sensor.h"
#include "protocol_ch.h"

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum {
    MOTOR_MODE_COAST   = 0, /* Both H-bridge legs low (freewheel) */
    MOTOR_MODE_FORWARD = 1, /* IN1 = PWM, IN2 = 0 */
    MOTOR_MODE_REVERSE = 2, /* IN1 = 0,   IN2 = PWM */
    MOTOR_MODE_BRAKE   = 3  /* Active regenerative/shorted H-bridge braking */
} motor_mode_t;

typedef struct {
    motor_mode_t motor_mode;
    uint16_t     motor_duty_permille;  /* 0..1000 */
    int16_t      steer_permille;       /* -1000 (left) .. 0 (center) .. +1000 (right) */
    uint16_t     headlight_permille;   /* 0..1000 */
    uint16_t     brakelight_permille;  /* 0..1000 (0 = off, ~220 = tail, 1000 = brake) */
    int16_t      speed_feedback_delta; /* -95..+144 for telemetry byte 14 */
    bool         failsafe_active;      /* True when BLE watchdog expired or disconnected */
    bool         is_braking;           /* True when actively braking / decelerating */
    bool         is_moving;            /* True when |speed_est| > standstill threshold */
} physics_actuators_t;

typedef struct {
    bool     has_valid_cmd;
    float    throttle_slew;   /* Slew-limited normalized command [-1.0..+1.0] */
    float    speed_est;       /* Estimated chassis longitudinal speed [-1.0..+1.0] */
    float    steer_filtered;  /* Rate-limited normalized steer [-1.0..+1.0] */
    float    prev_lat_err;    /* Previous lateral error for lane-keep D-term */
    float    lat_derr_filt;   /* Filtered lateral error derivative */
    bool     lat_prev_valid;
    uint32_t brake_hold_ticks;
} physics_ctrl_t;

/**
 * Initialize onboard controller in safe standstill / failsafe state.
 */
void physics_ctrl_init(physics_ctrl_t *ctrl);

/**
 * Advance the 200 Hz (dt = 5 ms) control loop by one step.
 *
 * Enforces:
 *   - Hard 250 ms BLE dead-man safety watchdog (disconnect or command silence -> brake + hazard)
 *   - Smooth throttle slew & brake-before-reverse gearbox protection
 *   - Speed-sensitive steering rate limiting + optional PD lateral lane-keep + lookahead feed-forward
 *   - Automatic brake-light illumination under braking / sharp deceleration / failsafe
 */
void physics_ctrl_step(physics_ctrl_t *ctrl,
                       const ch_cmd_t *cmd,
                       bool ble_connected,
                       uint32_t last_cmd_ms,
                       uint32_t now_ms,
                       const optical_state_t *opt,
                       int8_t imu_yaw_rate,
                       physics_actuators_t *out);

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_PHYSICS_CTRL_H */
