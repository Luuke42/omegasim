/*
 * OmegaSim Experimental Open-Source Firmware
 * Centralized Hardware Calibration & Timing Constants
 *
 * Pure C99 header (no Zephyr includes) so host unit tests share the exact
 * same calibration constants, limits, and safety timeouts as target builds.
 */

#ifndef OMEGA_BOARD_PINS_H
#define OMEGA_BOARD_PINS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* =========================================================================
 * Loop Rates & Safety Watchdogs
 * ========================================================================= */
#define OMEGA_CTRL_LOOP_HZ                200U     /* 200 Hz onboard control loop */
#define OMEGA_CTRL_DT_MS                  5U       /* 5 ms tick period */
#define OMEGA_CTRL_DT_SEC                 0.005f

#define OMEGA_TELEM_TX_HZ                 25U      /* 25 Hz BLE telemetry TX */
#define OMEGA_TELEM_DIVIDER               (OMEGA_CTRL_LOOP_HZ / OMEGA_TELEM_TX_HZ) /* 8 ticks = 40 ms */
#define OMEGA_BATTERY_POLL_MS             200U     /* 5 Hz battery ADC sampling */

/* Hard dead-man safety watchdog: stop & brake if no valid BLE command arrives */
#define OMEGA_BLE_CMD_WATCHDOG_MS         250U

/* Hardware WDT timeout (must exceed worst-case main loop tick latency) */
#define OMEGA_HW_WDT_TIMEOUT_MS           1000U

/* Optical finish-line latch & re-trigger lockout (matches OmegaSim PIT_DOUBLE_MIN_MS / TILE_REPEAT_BLOCK_MS) */
#define OMEGA_FINISH_LINE_LATCH_MS        1000U
#define OMEGA_OPTICAL_LOCKOUT_MS          1000U
#define OMEGA_OPTICAL_OFFTRACK_MS         650U     /* No bar/gap edges while moving -> off-track (0x00) */

/* =========================================================================
 * PWM Frequencies / Periods
 * ========================================================================= */
#define OMEGA_MOTOR_PWM_PERIOD_NS         50000U    /* 20 kHz ultrasonic H-bridge PWM */
#define OMEGA_SERVO_PWM_PERIOD_NS         20000000U /* 50 Hz standard steering servo */
#define OMEGA_LED_PWM_PERIOD_NS           1000000U  /* 1 kHz flicker-free LED dimming */

/* =========================================================================
 * Motor H-Bridge Calibration (Permille: 0..1000)
 * ========================================================================= */
#define OMEGA_MOTOR_DEADBAND_PERMILLE     50U       /* Minimum PWM to overcome gear stiction */
#define OMEGA_MOTOR_MAX_FWD_PERMILLE      1000U     /* 100% forward duty ceiling */
#define OMEGA_MOTOR_MAX_REV_PERMILLE      650U      /* 65% reverse duty ceiling (protects gearbox) */
#define OMEGA_MOTOR_BRAKE_PERMILLE        850U      /* Active H-bridge braking duty */

/* =========================================================================
 * Steering Servo Calibration (Microseconds)
 * TODO_PINOUT: Calibrate center/trim/endpoints on the physical donor chassis!
 * ========================================================================= */
#define OMEGA_SERVO_CENTER_US             1500U
#define OMEGA_SERVO_MIN_US                1050U     /* Full left lock */
#define OMEGA_SERVO_MAX_US                1950U     /* Full right lock */
#define OMEGA_SERVO_TRIM_US               0         /* Signed trim offset in microseconds */
#define OMEGA_SERVO_INVERT                0         /* Set to 1 if positive steer turns left */

/* =========================================================================
 * Lighting Calibration (Permille: 0..1000)
 * ========================================================================= */
#define OMEGA_LED_HEADLIGHT_ON_PERMILLE   1000U
#define OMEGA_LED_TAILLIGHT_DIM_PERMILLE  220U      /* Rear marker glow when headlights are on */
#define OMEGA_LED_BRAKE_FULL_PERMILLE     1000U     /* Full brightness when braking / failsafe */
#define OMEGA_LED_BLINK_HALF_PERIOD_MS    125U      /* 4 Hz blink cadence for bit 2 / hazard */

/* =========================================================================
 * Battery Voltage Divider & ADC Scaling (1S LiPo)
 * Matches OmegaSim battery scale:
 *   raw 111 = ~3000 mV (deep empty lower bound)
 *   raw 138 = ~3735 mV (AKKU_LEER low-battery warning threshold in OmegaSim)
 *   raw 155 =  4200 mV (AKKU_VOLL 100% charged 1S LiPo)
 * ========================================================================= */
#define OMEGA_VBAT_DIVIDER_NUM            2U        /* TODO_PINOUT: R_top=100k, R_bot=100k -> x2 */
#define OMEGA_VBAT_DIVIDER_DEN            1U
#define OMEGA_VBAT_EMPTY_MV               3000U
#define OMEGA_VBAT_LOW_MV                 3700U
#define OMEGA_VBAT_FULL_MV                4200U
#define OMEGA_VBAT_AVG_SAMPLES            8U

/* =========================================================================
 * I2C IMU Placeholder Address
 * TODO_PINOUT: Replace once IMU IC on donor PCB is identified (e.g. 0x68/0x6A)
 * ========================================================================= */
#define OMEGA_IMU_I2C_ADDR                0x68U

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_BOARD_PINS_H */
