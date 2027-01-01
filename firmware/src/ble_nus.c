/*
 * OmegaSim Experimental Open-Source Firmware
 * Zephyr BLE Peripheral + Nordic UART Service (NUS) Implementation
 */

#include "ble_nus.h"

#include <bluetooth/services/nus.h>
#include <zephyr/bluetooth/bluetooth.h>
#include <zephyr/bluetooth/conn.h>
#include <zephyr/bluetooth/gatt.h>
#include <zephyr/bluetooth/uuid.h>
#include <zephyr/kernel.h>
#include <zephyr/logging/log.h>

#include <string.h>

LOG_MODULE_REGISTER(ble_nus, LOG_LEVEL_INF);

static struct bt_conn   *current_conn = NULL;
static struct k_spinlock state_lock;
static ble_nus_snapshot_t g_state;
static struct k_work     adv_restart_work;

static const struct bt_data ad[] = {
    BT_DATA_BYTES(BT_DATA_FLAGS, (BT_LE_AD_GENERAL | BT_LE_AD_NO_BREDR)),
    BT_DATA(BT_DATA_NAME_COMPLETE, CONFIG_BT_DEVICE_NAME, sizeof(CONFIG_BT_DEVICE_NAME) - 1),
};

static const struct bt_data sd[] = {
    BT_DATA_BYTES(BT_DATA_UUID128_ALL, BT_UUID_NUS_VAL),
};

static void start_advertising(void)
{
#ifdef BT_LE_ADV_OPT_CONN
    const uint32_t adv_opts = BT_LE_ADV_OPT_CONN;
#else
    const uint32_t adv_opts = BT_LE_ADV_OPT_CONNECTABLE;
#endif
    const struct bt_le_adv_param adv_param = BT_LE_ADV_PARAM_INIT(
        adv_opts,
        BT_GAP_ADV_FAST_INT_MIN_2,
        BT_GAP_ADV_FAST_INT_MAX_2,
        NULL);

    int err = bt_le_adv_start(&adv_param, ad, ARRAY_SIZE(ad), sd, ARRAY_SIZE(sd));
    if (err != 0 && err != -EALREADY) {
        LOG_ERR("Advertising start failed (%d)", err);
    } else {
        LOG_INF("Advertising started as '%s'", CONFIG_BT_DEVICE_NAME);
    }
}

static void adv_restart_work_handler(struct k_work *work)
{
    ARG_UNUSED(work);
    start_advertising();
}

static void on_connected(struct bt_conn *conn, uint8_t err)
{
    if (err != 0U) {
        LOG_ERR("BLE connection failed (err 0x%02x)", err);
        k_work_submit(&adv_restart_work);
        return;
    }

    /* Request low-latency 15..30 ms connection interval for multi-car (1..4 players + NPCs) */
    const struct bt_le_conn_param conn_param = BT_LE_CONN_PARAM_INIT(12, 24, 0, 400);
    (void)bt_conn_le_param_update(conn, &conn_param);

    k_spinlock_key_t key = k_spin_lock(&state_lock);
    current_conn          = bt_conn_ref(conn);
    g_state.connected     = true;
    g_state.notify_enabled = false;
    g_state.latest_cmd.valid = false;
    k_spin_unlock(&state_lock, key);

    LOG_INF("BLE host connected (unencrypted NUS — fast multi-car compatible)");
}

static void on_disconnected(struct bt_conn *conn, uint8_t reason)
{
    struct bt_conn *old_conn = NULL;

    k_spinlock_key_t key = k_spin_lock(&state_lock);
    old_conn                 = current_conn;
    current_conn             = NULL;
    g_state.connected        = false;
    g_state.notify_enabled   = false;
    g_state.latest_cmd.valid = false; /* Immediate failsafe on disconnect */
    k_spin_unlock(&state_lock, key);

    if (old_conn != NULL) {
        bt_conn_unref(old_conn);
    }
    ARG_UNUSED(conn);

    LOG_WRN("BLE disconnected (reason 0x%02x) — failsafe engaged", reason);
    k_work_submit(&adv_restart_work);
}

BT_CONN_CB_DEFINE(conn_callbacks) = {
    .connected    = on_connected,
    .disconnected = on_disconnected,
};

static void nus_rx_cb(struct bt_conn *conn, const uint8_t *const data, uint16_t len)
{
    ARG_UNUSED(conn);

    ch_cmd_t parsed;
    ch_parse_status_t st = ch_parse_cmd(data, (size_t)len, &parsed);
    uint32_t now_ms      = (uint32_t)k_uptime_get();

    k_spinlock_key_t key = k_spin_lock(&state_lock);
    if (st == CH_PARSE_OK) {
        g_state.latest_cmd   = parsed;
        g_state.last_cmd_ms  = now_ms;
        g_state.rx_valid_count++;
    } else {
        g_state.rx_error_count++;
    }
    k_spin_unlock(&state_lock, key);
}

static void nus_send_enabled_cb(enum bt_nus_send_status status)
{
    k_spinlock_key_t key = k_spin_lock(&state_lock);
    g_state.notify_enabled = (status == BT_NUS_SEND_STATUS_ENABLED);
    k_spin_unlock(&state_lock, key);

    LOG_INF("NUS telemetry notifications %s",
            (status == BT_NUS_SEND_STATUS_ENABLED) ? "ENABLED" : "DISABLED");
}

static struct bt_nus_cb nus_callbacks = {
    .received     = nus_rx_cb,
    .sent         = NULL,
    .send_enabled = nus_send_enabled_cb,
};

int ble_nus_init(void)
{
    int err;

    memset(&g_state, 0, sizeof(g_state));
    k_work_init(&adv_restart_work, adv_restart_work_handler);

    err = bt_enable(NULL);
    if (err != 0) {
        LOG_ERR("Bluetooth init failed (%d)", err);
        return err;
    }

    err = bt_nus_init(&nus_callbacks);
    if (err != 0) {
        LOG_ERR("NUS service init failed (%d)", err);
        return err;
    }

    start_advertising();
    return 0;
}

void ble_nus_get_snapshot(ble_nus_snapshot_t *out)
{
    if (out == NULL) {
        return;
    }

    k_spinlock_key_t key = k_spin_lock(&state_lock);
    *out = g_state;
    k_spin_unlock(&state_lock, key);
}

int ble_nus_send_telemetry(const ch_telem_t *telem)
{
    struct bt_conn *conn_ref = NULL;
    bool            can_send = false;
    uint8_t         frame[CH_FRAME_LEN];

    if (telem == NULL) {
        return -EINVAL;
    }

    k_spinlock_key_t key = k_spin_lock(&state_lock);
    if (current_conn != NULL && g_state.connected && g_state.notify_enabled) {
        conn_ref = bt_conn_ref(current_conn);
        can_send = true;
    }
    k_spin_unlock(&state_lock, key);

    if (!can_send || conn_ref == NULL) {
        return -ENOTCONN;
    }

    ch_encode_telemetry(telem, frame);
    int err = bt_nus_send(conn_ref, frame, sizeof(frame));
    bt_conn_unref(conn_ref);
    return err;
}
