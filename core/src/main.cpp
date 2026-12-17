#include "networking/WebSocketServer.hpp"

int main() {
    networking::WebSocketServer server(6050);
    server.run();
    return 0;
}
