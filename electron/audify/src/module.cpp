// audify's module entry (node_modules/audify/src/audify.cpp) without the Opus
// encoder/decoder: the desktop engine only uses RtAudio, and dropping Opus
// is what lets electron/audify/build.mjs compile the addon with cl.exe alone,
// with no CMake step.
#include <napi.h>

#include "rt_audio.h"

Napi::Object Init(Napi::Env env, Napi::Object exports)
{
    RtAudioWrap::Init(env, exports);

    const napi_status status = napi_add_env_cleanup_hook(
        env,
        [](void*) { RtAudioWrap::Destroy(); },
        nullptr);
    NAPI_THROW_IF_FAILED(env, status, exports);

    return exports;
}

NODE_API_MODULE(audify, Init)
