/**
 * Camera pin config — kies je board door één van onderstaande te uncommenten.
 * Zorg dat PSRAM aan staat: Arduino IDE > Tools > PSRAM > "OPI PSRAM" of "Enabled"
 */

// XIAO ESP32S3 Sense (Seeed) — standaard
#define CAMERA_MODEL_XIAO_ESP32S3

// ESP32-S3-EYE (Espressif) — uncomment als je dat board hebt
// #define CAMERA_MODEL_ESP32S3_EYE

// —————————————————————————————————————————————————————————————————————————
#if defined(CAMERA_MODEL_XIAO_ESP32S3)
#define PWDN_GPIO_NUM  -1
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM  10
#define SIOD_GPIO_NUM  40
#define SIOC_GPIO_NUM  39
#define Y9_GPIO_NUM    48
#define Y8_GPIO_NUM    11
#define Y7_GPIO_NUM    12
#define Y6_GPIO_NUM    14
#define Y5_GPIO_NUM    16
#define Y4_GPIO_NUM    18
#define Y3_GPIO_NUM    17
#define Y2_GPIO_NUM    15
#define VSYNC_GPIO_NUM 38
#define HREF_GPIO_NUM  47
#define PCLK_GPIO_NUM  13

#elif defined(CAMERA_MODEL_ESP32S3_EYE)
#define PWDN_GPIO_NUM  -1
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM  15
#define SIOD_GPIO_NUM  4
#define SIOC_GPIO_NUM  5
#define Y2_GPIO_NUM    11
#define Y3_GPIO_NUM    9
#define Y4_GPIO_NUM    8
#define Y5_GPIO_NUM    10
#define Y6_GPIO_NUM    12
#define Y7_GPIO_NUM    18
#define Y8_GPIO_NUM    17
#define Y9_GPIO_NUM    16
#define VSYNC_GPIO_NUM 6
#define HREF_GPIO_NUM  7
#define PCLK_GPIO_NUM  13

#else
#error "Geen camera model geselecteerd. Uncomment CAMERA_MODEL_XIAO_ESP32S3 of CAMERA_MODEL_ESP32S3_EYE in camera_pins.h"
#endif
