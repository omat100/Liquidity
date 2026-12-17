#pragma once

#include <boost/asio.hpp>
#include <boost/beast.hpp>
#include <cstdint>
#include <memory>
#include <set>
#include <string>

#include "SimulationController.hpp"

namespace networking {
    namespace asio = boost::asio;
    namespace beast = boost::beast;
    namespace websocket = beast::websocket;
    using tcp = asio::ip::tcp;

    class WebSocketServer {
    public:
        explicit WebSocketServer(std::uint16_t port);
        void run();

    private:
        class Session;

        asio::io_context ioContext;
        tcp::acceptor acceptor;
        asio::steady_timer tickTimer;
        SimulationController controller;
        std::set<std::shared_ptr<Session>> sessions;

        void doAccept();
        void startTick();
        void broadcast(const std::string& message);
        void removeSession(const std::shared_ptr<Session>& session);
    };
}
