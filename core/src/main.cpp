#include "networking/WebSocketServer.hpp"

#include <cstdint>
#include <cstdlib>
#include <string>

int main(int argc, char** argv) {
    unsigned tickMs = 33;
    std::uint16_t port = 6050;

    if (const char* envTick = std::getenv("WS_TICK_MS")) {
        const unsigned parsed = static_cast<unsigned>(std::strtoul(envTick, nullptr, 10));
        if (parsed > 0) tickMs = parsed;
    }
    if (const char* envPort = std::getenv("MARKETTWIN_WS_PORT")) {
        const unsigned long parsed = std::strtoul(envPort, nullptr, 10);
        if (parsed > 0 && parsed <= 65535) port = static_cast<std::uint16_t>(parsed);
    }
    std::string host = "0.0.0.0";
    if (const char* envHost = std::getenv("MARKETTWIN_WS_HOST")) host = envHost;
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--tick-ms" && i + 1 < argc) {
            const unsigned parsed = static_cast<unsigned>(std::strtoul(argv[++i], nullptr, 10));
            if (parsed > 0) tickMs = parsed;
        }
    }

    networking::WebSocketServer server(port, tickMs, host);
    server.run();
    return 0;
}
