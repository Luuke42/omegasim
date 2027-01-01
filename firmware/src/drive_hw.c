/*
 * OmegaSim Experimental Open-Source Firmware
 * Zephyr RTOS Hardware Driver Layer Implementation (nRF52832)
 */

#include "drive_hw.h"
#include "board_pins.h"

#include <zephyr/device.h>
#include <zephyr/devicetree.h>
#include <zephyr/drivers/adc.h>
#include <zephyr/drivers/gpio.h>
#include <zephyr/drivers/i2c.h>
#include <zephyr/drivers/pwm.h>
#include <zephyr/drivers/watchdog.h>
#include <zephyr/kernel.h>
#include <zephyr/logging/log.h>

LOG_MODULE_REGISTER(drive_hw, LOG_LEVEL_INF);

/* =========================================================================
 * Devicetree Peripheral Handles (from boards/omega_ch_nrf52832.overlay)
 * ========================================================================= */
static const struct pwm_dt_spec pwm_motor_in1 = PWM_DT_SPEC_GET(DT_ALIAS(motor_in1));
static const struct pwm_dt_spec pwm_motor_in2 = PWM_DT_SPEC_GET(DT_ALIAS(motor_in2));
static const struct pwm_dt_spec pwm_servo     = PWM_DT_SPEC_GET(DT_ALIAS(steering_servo));
static const struct pwm_dt_spec pwm_headlight = PWM_DT_SPEC_GET(DT_ALIAS(led_headlight));
static const struct pwm_dt_spec pwm_brakelight = PWM_DT_SPEC_GET(DT_ALIAS(led_brake));

static const struct gpio_dt_spec gpio_motor_nsleep =
    GPIO_DT_SPEC_GET_OR(DT_PATH(zephyr_user), motor_nsleep_gpios, {0});
static const struct gpio_dt_spec gpio_opt_ir_led =
    GPIO_DT_SPEC_GET_OR(DT_PATH(zephyr_user), opt_ir_led_gpios, {0});
static const struct gpio_dt_spec gpio_opt_digital =
    GPIO_DT_SPEC_GET_OR(DT_PATH(zephyr_user), opt_digital_gpios, {0});
static const struct gpio_dt_spec gpio_status_led =
    GPIO_DT_SPEC_GET_OR(DT_PATH(zephyr_user), status_led_gpios, {0});

static const struct adc_dt_spec adc_vbat =
    ADC_DT_SPEC_GET_BY_NAME(DT_PATH(zephyr_user), vbat);
static const struct adc_dt_spec adc_opt_analog =
    ADC_DT_SPEC_GET_BY_NAME(DT_PATH(zephyr_user), opt_analog);

static const struct device *const i2c_imu_dev = DEVICE_DT_GET(DT_NODELABEL(i2c0));
static const struct device *const wdt_dev     = DEVICE_DT_GET(DT_ALIAS(watchdog0));

/* =========================================================================
 * Driver State
 * ========================================================================= */
static int      wdt_channel_id = -1;
static bool     imu_present    = false;
static uint16_t vbat_ring[OMEGA_VBAT_AVG_SAMPLES];
static uint8_t  vbat_ring_idx  = 0U;
static uint8_t  vbat_ring_cnt  = 0U;
static uint16_t vbat_last_mv   = OMEGA_VBAT_FULL_MV;

/* =========================================================================
 * Internal Helpers
 * ========================================================================= */
static uint32_t permille_to_pulse_ns(uint32_t period_ns, uint16_t permille)
{
    if (permille >= 1000U) {
        return period_ns;
    }
    return (uint32_t)(((uint64_t)period_ns * (uint64_t)permille) / 1000ULL);
}

/* =========================================================================
 * Pluggable Optical Hardware Backend (GPIO comparator / SAADC placeholder)
 * Replace read_sample() once the physical donor sensor IC (e.g. PixArt PAW
 * over SPI1 or dual IR photodiode array) is identified on the donor PCB.
 * ========================================================================= */
static int hw_optical_init(void *hw_ctx)
{
    ARG_UNUSED(hw_ctx);

    if (gpio_opt_ir_led.port != NULL && gpio_is_ready_dt(&gpio_opt_ir_led)) {
        (void)gpio_pin_configure_dt(&gpio_opt_ir_led, GPIO_OUTPUT_INACTIVE);
    }
    if (gpio_opt_digital.port != NULL && gpio_is_ready_dt(&gpio_opt_digital)) {
        (void)gpio_pin_configure_dt(&gpio_opt_digital, GPIO_INPUT);
    }
    if (adc_is_ready_dt(&adc_opt_analog)) {
        (void)adc_channel_setup_dt(&adc_opt_analog);
    }
    return 0;
}

static bool hw_optical_read_sample(void *hw_ctx, optical_raw_sample_t *out)
{
    ARG_UNUSED(hw_ctx);

    if (out == NULL) {
        return false;
    }

    out->timestamp_us  = k_cyc_to_us_floor32(k_cycle_get_32());
    out->lateral_valid = false;
    out->lateral_error = 0.0f;

    /* Default bench stub: read digital comparator GPIO if configured */
    if (gpio_opt_digital.port != NULL && gpio_is_ready_dt(&gpio_opt_digital)) {
        int level = gpio_pin_get_dt(&gpio_opt_digital);
        if (level >= 0) {
            out->is_dark = (level > 0);
            return true;
        }
    }

    return false;
}

static void hw_optical_set_ir_led(void *hw_ctx, bool enable)
{
    ARG_UNUSED(hw_ctx);

    if (gpio_opt_ir_led.port != NULL && gpio_is_ready_dt(&gpio_opt_ir_led)) {
        (void)gpio_pin_set_dt(&gpio_opt_ir_led, enable ? 1 : 0);
    }
}

static const optical_hw_ops_t g_optical_hw_ops = {
    .init        = hw_optical_init,
    .read_sample = hw_optical_read_sample,
    .set_ir_led  = hw_optical_set_ir_led,
};

const optical_hw_ops_t *drive_hw_optical_ops(void)
{
    return &g_optical_hw_ops;
}

/* =========================================================================
 * Public Driver API
 * ========================================================================= */
int drive_hw_init(void)
{
    int err;

    if (!pwm_is_ready_dt(&pwm_motor_in1) || !pwm_is_ready_dt(&pwm_motor_in2) ||
        !pwm_is_ready_dt(&pwm_servo) || !pwm_is_ready_dt(&pwm_headlight) ||
        !pwm_is_ready_dt(&pwm_brakelight)) {
        LOG_ERR("One or more PWM devices not ready");
        return -ENODEV;
    }

    if (gpio_motor_nsleep.port != NULL && gpio_is_ready_dt(&gpio_motor_nsleep)) {
        err = gpio_pin_configure_dt(&gpio_motor_nsleep, GPIO_OUTPUT_INACTIVE);
        if (err < 0) {
            LOG_WRN("Failed to configure motor nSLEEP GPIO (%d)", err);
        }
    }

    if (gpio_status_led.port != NULL && gpio_is_ready_dt(&gpio_status_led)) {
        (void)gpio_pin_configure_dt(&gpio_status_led, GPIO_OUTPUT_INACTIVE);
    }

    if (adc_is_ready_dt(&adc_vbat)) {
        err = adc_channel_setup_dt(&adc_vbat);
        if (err < 0) {
            LOG_WRN("Battery SAADC setup failed (%d)", err);
        }
    } else {
        LOG_WRN("Battery SAADC device not ready — using fallback voltage");
    }

    /* Probe optional I2C IMU (WHO_AM_I register 0x75 typical for MPU/ICM parts) */
    if (device_is_ready(i2c_imu_dev)) {
        uint8_t who_reg = 0x75U;
        uint8_t who_val = 0x00U;
        err = i2c_write_read(i2c_imu_dev, OMEGA_IMU_I2C_ADDR, &who_reg, 1U, &who_val, 1U);
        if (err == 0) {
            imu_present = true;
            LOG_INF("I2C IMU detected at 0x%02x (WHO_AM_I=0x%02x)",
                    OMEGA_IMU_I2C_ADDR, who_val);
        } else {
            imu_present = false;
            LOG_INF("No I2C IMU responding at 0x%02x (stub mode active)", OMEGA_IMU_I2C_ADDR);
        }
    }

    /* Place all actuators in safe neutral state before enabling motor driver */
    drive_hw_set_motor(MOTOR_MODE_COAST, 0U);
    drive_hw_set_servo(0);
    drive_hw_set_lights(0U, 0U);

    if (gpio_motor_nsleep.port != NULL && gpio_is_ready_dt(&gpio_motor_nsleep)) {
        (void)gpio_pin_set_dt(&gpio_motor_nsleep, 1);
    }

    LOG_INF("drive_hw initialized (motor 20 kHz, servo 50 Hz, LEDs 1 kHz)");
    return 0;
}

int drive_hw_wdt_init(void)
{
    if (!device_is_ready(wdt_dev)) {
        LOG_WRN("Hardware WDT device not ready");
        return -ENODEV;
    }

    struct wdt_timeout_cfg cfg = {
        .window = {
            .min = 0U,
            .max = OMEGA_HW_WDT_TIMEOUT_MS,
        },
        .callback = NULL,
        .flags    = WDT_FLAG_RESET_SOC,
    };

    wdt_channel_id = wdt_install_timeout(wdt_dev, &cfg);
    if (wdt_channel_id < 0) {
        LOG_ERR("wdt_install_timeout failed (%d)", wdt_channel_id);
        return wdt_channel_id;
    }

    int err = wdt_setup(wdt_dev, WDT_OPT_PAUSE_HALTED_BY_DBG);
    if (err < 0) {
        LOG_ERR("wdt_setup failed (%d)", err);
        wdt_channel_id = -1;
        return err;
    }

    LOG_INF("Hardware WDT armed (%u ms)", OMEGA_HW_WDT_TIMEOUT_MS);
    return 0;
}

void drive_hw_wdt_feed(void)
{
    if (wdt_channel_id >= 0) {
        (void)wdt_feed(wdt_dev, wdt_channel_id);
    }
}

void drive_hw_set_motor(motor_mode_t mode, uint16_t duty_permille)
{
    uint32_t period = OMEGA_MOTOR_PWM_PERIOD_NS;
    uint32_t pulse1 = 0U;
    uint32_t pulse2 = 0U;

    switch (mode) {
    case MOTOR_MODE_FORWARD:
        pulse1 = permille_to_pulse_ns(period, duty_permille);
        pulse2 = 0U;
        break;
    case MOTOR_MODE_REVERSE:
        pulse1 = 0U;
        pulse2 = permille_to_pulse_ns(period, duty_permille);
        break;
    case MOTOR_MODE_BRAKE:
        /* Symmetric slow-decay active H-bridge braking (DRV8833/DRV8837: IN1=IN2=HIGH) */
        pulse1 = permille_to_pulse_ns(period, duty_permille);
        pulse2 = pulse1;
        break;
    case MOTOR_MODE_COAST:
    default:
        pulse1 = 0U;
        pulse2 = 0U;
        break;
    }

    (void)pwm_set_dt(&pwm_motor_in1, period, pulse1);
    (void)pwm_set_dt(&pwm_motor_in2, period, pulse2);
}

void drive_hw_set_servo(int16_t steer_permille)
{
    int32_t s = (int32_t)steer_permille;

    if (s < -1000) {
        s = -1000;
    } else if (s > 1000) {
        s = 1000;
    }

#if OMEGA_SERVO_INVERT
    s = -s;
#endif

    int32_t half_span_us = (int32_t)(OMEGA_SERVO_MAX_US - OMEGA_SERVO_MIN_US) / 2;
    int32_t pulse_us     = (int32_t)OMEGA_SERVO_CENTER_US + OMEGA_SERVO_TRIM_US +
                           ((s * half_span_us) / 1000);

    if (pulse_us < (int32_t)OMEGA_SERVO_MIN_US) {
        pulse_us = (int32_t)OMEGA_SERVO_MIN_US;
    } else if (pulse_us > (int32_t)OMEGA_SERVO_MAX_US) {
        pulse_us = (int32_t)OMEGA_SERVO_MAX_US;
    }

    (void)pwm_set_dt(&pwm_servo, OMEGA_SERVO_PWM_PERIOD_NS, (uint32_t)pulse_us * 1000U);
}

void drive_hw_set_lights(uint16_t head_permille, uint16_t brake_permille)
{
    uint32_t period = OMEGA_LED_PWM_PERIOD_NS;

    (void)pwm_set_dt(&pwm_headlight, period, permille_to_pulse_ns(period, head_permille));
    (void)pwm_set_dt(&pwm_brakelight, period, permille_to_pulse_ns(period, brake_permille));
}

void drive_hw_set_status_led(bool on)
{
    if (gpio_status_led.port != NULL && gpio_is_ready_dt(&gpio_status_led)) {
        (void)gpio_pin_set_dt(&gpio_status_led, on ? 1 : 0);
    }
}

uint16_t drive_hw_read_battery_mv(void)
{
    int16_t raw_buf = 0;
    struct adc_sequence seq = {
        .buffer      = &raw_buf,
        .buffer_size = sizeof(raw_buf),
    };

    if (!adc_is_ready_dt(&adc_vbat)) {
        return vbat_last_mv;
    }

    (void)adc_sequence_init_dt(&adc_vbat, &seq);
    int err = adc_read_dt(&adc_vbat, &seq);
    if (err < 0) {
        return vbat_last_mv;
    }

    int32_t mv = (int32_t)raw_buf;
    err = adc_raw_to_millivolts_dt(&adc_vbat, &mv);
    if (err < 0 || mv < 0) {
        return vbat_last_mv;
    }

    uint32_t pack_mv = ((uint32_t)mv * OMEGA_VBAT_DIVIDER_NUM) / OMEGA_VBAT_DIVIDER_DEN;
    if (pack_mv > 6000U) {
        pack_mv = 6000U;
    }

    vbat_ring[vbat_ring_idx] = (uint16_t)pack_mv;
    vbat_ring_idx = (uint8_t)((vbat_ring_idx + 1U) % OMEGA_VBAT_AVG_SAMPLES);
    if (vbat_ring_cnt < OMEGA_VBAT_AVG_SAMPLES) {
        vbat_ring_cnt++;
    }

    uint32_t sum = 0U;
    for (uint8_t i = 0U; i < vbat_ring_cnt; ++i) {
        sum += vbat_ring[i];
    }
    vbat_last_mv = (uint16_t)(sum / vbat_ring_cnt);
    return vbat_last_mv;
}

void drive_hw_read_imu(drive_imu_sample_t *out)
{
    if (out == NULL) {
        return;
    }

    out->lateral_accel = 0;
    out->yaw_rate      = 0;
    out->valid         = false;

    if (!imu_present || !device_is_ready(i2c_imu_dev)) {
        return;
    }

    /*
     * TODO_PINOUT / IMU DRIVER HOOK:
     * Once the exact 6-axis IMU IC on the donor PCB is identified (e.g. ICM-42670,
     * LSM6DSL, BMI270, MPU-6050), read lateral accel + Z-axis gyro raw registers
     * here and scale to signed int8_t (-127..+127) matching OmegaSim telemetry
     * bytes 1 (lateral) and 3 (yaw).
     */
    uint8_t reg_start = 0x3BU;
    uint8_t raw[14];
    if (i2c_write_read(i2c_imu_dev, OMEGA_IMU_I2C_ADDR, &reg_start, 1U, raw, sizeof(raw)) == 0) {
        int16_t accel_y = (int16_t)(((uint16_t)raw[2] << 8U) | raw[3]);
        int16_t gyro_z  = (int16_t)(((uint16_t)raw[12] << 8U) | raw[13]);

        /* Conservative shift scaling into signed 8-bit telemetry range */
        int32_t lat_s8 = accel_y / 256;
        int32_t yaw_s8 = gyro_z / 256;
        if (lat_s8 < -127) {
            lat_s8 = -127;
        } else if (lat_s8 > 127) {
            lat_s8 = 127;
        }
        if (yaw_s8 < -127) {
            yaw_s8 = -127;
        } else if (yaw_s8 > 127) {
            yaw_s8 = 127;
        }

        out->lateral_accel = (int8_t)lat_s8;
        out->yaw_rate      = (int8_t)yaw_s8;
        out->valid         = true;
    }
}
