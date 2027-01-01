# Host C99 Unit Test Makefile (GCC / Clang on Linux, macOS, MSYS2/MinGW)
CC      ?= gcc
CFLAGS  := -std=c99 -Wall -Wextra -Wpedantic -Wshadow -Wdouble-promotion -Werror -O2 -I../src
LDFLAGS := -lm

SRCS := test_firmware.c \
        ../src/protocol_ch.c \
        ../src/optical_sensor.c \
        ../src/physics_ctrl.c

TARGET := test_firmware

.PHONY: all test clean

all: $(TARGET)

$(TARGET): $(SRCS)
	$(CC) $(CFLAGS) $(SRCS) -o $(TARGET) $(LDFLAGS)

test: $(TARGET)
	./$(TARGET)

clean:
	rm -f $(TARGET) $(TARGET).exe
