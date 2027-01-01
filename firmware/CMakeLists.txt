cmake_minimum_required(VERSION 3.20.0)

find_package(Zephyr REQUIRED HINTS $ENV{ZEPHYR_BASE})
project(omega_ch_firmware LANGUAGES C)

# Strict C99 warnings on application sources
target_compile_options(app PRIVATE
    -Wall
    -Wextra
    -Wshadow
    -Wdouble-promotion
)

target_sources(app PRIVATE
    src/main.c
    src/protocol_ch.c
    src/optical_sensor.c
    src/physics_ctrl.c
    src/drive_hw.c
    src/ble_nus.c
)

target_include_directories(app PRIVATE
    src
)
