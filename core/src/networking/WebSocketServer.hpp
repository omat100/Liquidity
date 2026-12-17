#pragma once


#include <boost/asio.hpp>
#include <boost/beast.hpp>
#include <cstdint>
#include <string>

namespace networking {
    namespace asio = boost::asio;
    namespace beast = boost::beast;
    namespace websocket = beast::websocket;
    using tcp = asio::ip::tcp;
    class WebSocketServer {
    private:
        asio::io_context ioContext;
        tcp::acceptor acceptor;
        void handleConnection(tcp::socket socket);
    public:
        explicit WebSocketServer(std::uint16_t port);
        void run();
    };
}
