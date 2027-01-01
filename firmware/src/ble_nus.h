/*
 * OmegaSim Experimental Open-Source Firmware
 * Zephyr BLE Peripheral + Nordic UART Service (NUS) Transport Layer
 *
 * Exposes standard Nordic UART Service:
 *   Service UUID : 6e400001-b5a3-f393-e0a9-e50e24dcca9e
 *   RX Char UUID : 6e400002-b5a3-f393-e0a9-e50e24dcca9e (App -> Car commands)
 *   TX Char UUID : 6e400003-b5a3-f393-e0a9-e50e24dcca9e (Car -> App telemetry)
 */

#ifndef OMEGA_BLE_NUS_H
#define OMEGA_BLE_NUS_H

#include "protocol_ch.h"

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    bool     connected;
    bool     notify_enabled;
    uint32_t last_cmd_ms;
    uint32_t rx_valid_count;
    uint32_t rx_error_count;
    ch_cmd_t latest_cmd;
} ble_nus_snapshot_t;

/**
 * Enable BLE stack, register Nordic UART Service callbacks, and start connectable
 * advertising as "HYBRID-OMEGA01" (matches OmegaSim namePrefix: 'HYBRID').
 */
int ble_nus_init(void);

/**
 * Thread-safe snapshot of current BLE link state and most recently validated RX command.
 */
void ble_nus_get_snapshot(ble_nus_snapshot_t *out);

/**
 * Encode ch_telem_t into a 20-byte frame (with CRC-8) and transmit over NUS TX
 * notify if connected and the host has subscribed to notifications.
 */
int ble_nus_send_telemetry(const ch_telem_t *telem);

#ifdef __cplusplus
}
#endif

#endif /* OMEGA_BLE_NUS_H */
