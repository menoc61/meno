#pragma once
#include <stdint.h>

#define MENO_VCAM_MAPPING_NAME L"Global\\MenoVirtualCameraFrame"
#define MENO_VCAM_MAPPING_NAME_LOCAL L"Local\\MenoVirtualCameraFrame"
#define MENO_VCAM_EVENT_NAME L"Global\\MenoVirtualCameraFrameEvent"
#define MENO_VCAM_EVENT_NAME_LOCAL L"Local\\MenoVirtualCameraFrameEvent"
#define MENO_VCAM_MAGIC 0x4D454E4Fu /* MENO */
#define MENO_VCAM_VERSION 1
#define MENO_VCAM_MAX_WIDTH 1920
#define MENO_VCAM_MAX_HEIGHT 1080
#define MENO_VCAM_BYTES_PER_PIXEL 4

#pragma pack(push, 1)
struct MenoSharedFrameHeader {
    uint32_t magic;
    uint32_t version;
    uint32_t width;
    uint32_t height;
    uint32_t stride;      // bytes per row, BGRA
    uint32_t seq;
    uint64_t timestamp100ns;
};
#pragma pack(pop)

static inline uint32_t MenoSharedFrameSize(uint32_t width, uint32_t height) {
    return (uint32_t)sizeof(MenoSharedFrameHeader) + width * height * MENO_VCAM_BYTES_PER_PIXEL;
}
