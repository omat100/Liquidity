#include "WebSocketServer.hpp"

#include <iostream>
#include <utility>

namespace networking {
    WebSocketServer::WebSocketServer(std::uint16_t port)
        : acceptor(ioContext, tcp::endpoint(tcp::v4(), port)) {}
    void WebSocketServer::run() {
        std::cout << "WebSocket server listening on port "
                  << acceptor.local_endpoint().port() << '\n';
        while (true) {
            tcp::socket socket(ioContext);
            acceptor.accept(socket);
            handleConnection(std::move(socket));
        }
    }
    void WebSocketServer::handleConnection(tcp::socket socket) {
        try {
            websocket::stream<tcp::socket> ws(std::move(socket));
            // Upgrade TCP connection to WebSocket
            ws.accept();
            std::cout << "Client connected!\n";
            while (true) {
                beast::flat_buffer buffer;
                // Receive message
                ws.read(buffer);
                std::string message = beast::buffers_to_string(buffer.data());
                std::cout << "Received: " << message << '\n';
                // Send message back
                ws.text(ws.got_text());
                ws.write(buffer.data());
            }
        }
        catch (const beast::system_error& error) {
            if (error.code() != websocket::error::closed) {
                std::cerr << "WebSocket error: "
                          << error.what() << '\n';
            }
        }
    }
}
