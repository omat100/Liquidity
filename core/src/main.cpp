#include "networking/WebSocketServer.hpp"

#include <cstdlib>
#include <string>

int main(int argc, char** argv) {
    unsigned tickMs = 33;

    if (const char* envTick = std::getenv("WS_TICK_MS")) {
        const unsigned parsed = static_cast<unsigned>(std::strtoul(envTick, nullptr, 10));
        if (parsed > 0) tickMs = parsed;
    }
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--tick-ms" && i + 1 < argc) {
            const unsigned parsed = static_cast<unsigned>(std::strtoul(argv[++i], nullptr, 10));
            if (parsed > 0) tickMs = parsed;
        }
    }

    networking::WebSocketServer server(6050, tickMs);
    server.run();
    return 0;
}
