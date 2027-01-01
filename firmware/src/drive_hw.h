/*
 * OmegaSim Experimental Open-Source Firmware
 * Zephyr RTOS Hardware Driver Layer (PWM Motor/Servo/LEDs, SAADC Battery, IMU, WDT)
 */

#ifndef OMEGA_DRIVE_HW_H
#define OMEGA_DRIVE_HW_H

#include "optical_sensor.h"
#include "physics_ctrl.h"

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int8_t lateral_accel; /* Scaled signed 8-bit lateral motion for telemetry byte 1 */
    int8_t yaw_rate;      /* Scaled signed 8-bit yaw/gyro rate for telemetry byte 3 */
    bool   valid;         /* True if physical I2C IMU responded */
} drive_imu_sample_t;

/**
 * Initialize PWM channels (motor, servo, lights), GPIOs, SAADC battery channel,
 * I2C IMU probe, and optical sensor GPIO/ADC interface.
 * Safe-stops actuators immediately on startup.
 */
int drive_hw_init(void);

/**
 * Initialize and arm the nRF52832 hardware watchdog (OMEGA_HW_WDT_TIMEOUT_MS).
 */
int drive_hw_wdt_init(void);

/**
 * Feed the hardware watchdog from the 200 Hz control loop.
 */
void drive_hw_wdt_feed(void);

/**
 * Apply motor H-bridge mode (coast, forward, reverse, active brake) and PWM duty (0..1000).
 */
void drive_hw_set_motor(motor_mode_t mode, uint16_t duty_permille);

/**
 * Set steering servo position from normalized permille (-1000 left .. 0 center .. +1000 right).
 */
void drive_hw_set_servo(int16_t steer_permille);

/**
 * Set front headlight and rear taillight/brake LED PWM brightness (0..1000 permille).
 */
void drive_hw_set_lights(uint16_t head_permille, uint16_t brake_permille);

/**
 * Set onboard diagnostic / BLE status LED.
 */
void drive_hw_set_status_led(bool on);

/**
 * Sample battery SAADC channel with moving average and return pack voltage in millivolts.
 */
uint16_t drive_hw_read_battery_mv(void);

/**
 * Read 6-axis IMU over I2C0 (graceful zeroed fallback if IC is not yet populated/identified).
 */
void drive_hw_read_imu(drive_imu_sample_t *out);

/**
 * Return the pluggable optical sensor backend ops struct wired to Zephyr GPIO/ADC/SPI.
 */
const optical_hw_ops_t *drive_hw_optical_ops(void);

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_DRIVE_HW_H */
